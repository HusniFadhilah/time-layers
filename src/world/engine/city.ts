import type { Model, CustomShader, ImageBasedLighting } from "cesium";
import type { Cs } from "./cesium";
import { Pool, Cancelled, tileKey } from "./pool";
import type { ChunkMeta, ChunkResult, TreesResult } from "@/world/workers/build";
import { latToY, lonToX, pointInRing, xToLon, yToLat, geodesic, R, DEG } from "@/world/lib/geo";
import { BUILDING_FS, BUILDING_VS, TREE_FS, TREE_VS } from "./shaders";

interface Chunk {
  key: string;
  cx: number;
  cy: number;
  meta?: ChunkMeta;
  model?: Model;
  trees?: Model;
  treeDetail?: boolean;
  treeCount: number;
  treeBasis: TreesResult["basis"];
  ac: AbortController;
  treeAc?: AbortController;
  state: "loading" | "ready" | "failed" | "empty";
  dist: number;
}
export interface Hit {
  meta: ChunkMeta;
  index: number;
  props: ChunkMeta["props"][number];
  h: number;
  base: number;
  ring: Float64Array;
}
export interface CityLimits {
  radius: number;
  treeRadius: number;
  detailRadius: number;
  density: number;
  maxAlt: number;
}

/** Streams building and tree chunks (z16 cells) around the point being looked at. */
export class City {
  static serial = 0;
  chunks = new Map<string, Chunk>();
  shader: CustomShader;
  treeShader: CustomShader;
  limits: CityLimits;
  showB = true;
  showT = true;
  shadows = true;
  failures = 0;
  lastError = "";
  private active = 0;
  onChange: () => void = () => {};
  private focusKey = "";
  constructor(
    private C: Cs,
    private scene: import("cesium").Scene,
    private pool: Pool,
    private ibl: ImageBasedLighting,
    limits: CityLimits,
  ) {
    this.limits = limits;
    const T = C.UniformType,
      V = C.VaryingType;
    const u = () => ({
      u_night: { type: T.FLOAT, value: 0 },
      u_view: { type: T.FLOAT, value: 0 },
      u_wet: { type: T.FLOAT, value: 0 },
      u_yearL: { type: T.FLOAT, value: 0 },
      u_yearR: { type: T.FLOAT, value: 0 },
      u_splitPx: { type: T.FLOAT, value: 0 },
      u_hist: { type: T.FLOAT, value: 0 },
    });
    this.shader = new C.CustomShader({
      uniforms: { ...u(), u_cover: { type: T.VEC3, value: new C.Cartesian3() } },
      varyings: { v_wuv: V.VEC4, v_inf: V.VEC4 },
      vertexShaderText: BUILDING_VS,
      fragmentShaderText: BUILDING_FS,
    });
    this.treeShader = new C.CustomShader({
      uniforms: { ...u(), u_wind: { type: T.FLOAT, value: 1 } },
      varyings: { v_loc: V.VEC3 },
      vertexShaderText: TREE_VS,
      fragmentShaderText: TREE_FS,
    });
  }
  /** Hides the blocks that a study model replaces (one component per landmark). */
  cover(v: [number, number, number]) {
    this.shader.setUniform("u_cover", new this.C.Cartesian3(...v));
  }
  uniform(k: string, v: number) {
    this.shader.setUniform(k, v);
    this.treeShader.setUniform(k, v);
  }

  update(lon: number, lat: number, agl: number, force = false) {
    const m16 = (2 * Math.PI * R * Math.cos(lat * DEG)) / 2 ** 16,
      fx = lonToX(lon, 16),
      fy = latToY(lat, 16),
      on = agl < this.limits.maxAlt && Math.abs(lat) < 84;
    const k = `${Math.floor(fx * 2)}/${Math.floor(fy * 2)}/${on}/${this.limits.radius}`;
    if (k === this.focusKey && !force) return;
    this.focusKey = k;
    const rad = this.limits.radius / m16,
      want = new Set<string>();
    if (on)
      for (let y = Math.floor(fy - rad); y <= fy + rad; y++)
        for (let x = Math.floor(fx - rad); x <= fx + rad; x++) {
          const d = Math.hypot(x + 0.5 - fx, y + 0.5 - fy);
          if (d > rad + 0.3) continue;
          const key = `${x}/${y}`;
          want.add(key);
          const c = this.chunks.get(key);
          if (c) c.dist = d * m16;
          else
            this.chunks.set(key, {
              key,
              cx: x,
              cy: y,
              ac: new AbortController(),
              state: "loading",
              dist: d * m16,
              treeCount: 0,
              treeBasis: "none",
            });
        }
    for (const [key, c] of this.chunks)
      if (!want.has(key)) {
        const d = Math.hypot(c.cx + 0.5 - fx, c.cy + 0.5 - fy);
        if (!on || d > rad * 1.35 + 0.5 || c.state === "loading") this.drop(c);
        else c.dist = d * m16;
      }
    this.pump();
    this.onChange();
  }
  private drop(c: Chunk) {
    c.ac.abort();
    c.treeAc?.abort();
    if (c.model) this.scene.primitives.remove(c.model);
    if (c.trees) this.scene.primitives.remove(c.trees);
    this.chunks.delete(c.key);
    this.scene.requestRender();
  }
  clear() {
    for (const c of [...this.chunks.values()]) this.drop(c);
    this.focusKey = "";
  }

  private started = new Set<string>();
  private pump() {
    const q = [...this.chunks.values()].sort((a, b) => a.dist - b.dist);
    for (const c of q) {
      if (this.active >= 4) return;
      if (c.state === "loading" && !this.started.has(c.key)) {
        this.started.add(c.key);
        void this.load(c);
      }
    }
    if (this.showT && this.limits.treeRadius > 0)
      for (const c of q) {
        if (this.active >= 4) return;
        if (c.state !== "ready" && c.state !== "empty") continue;
        if (c.dist > this.limits.treeRadius || c.treeAc) continue;
        const detail = c.dist < this.limits.detailRadius;
        if (c.treeDetail === detail || (c.treeDetail === true && c.dist < this.limits.detailRadius * 1.5)) continue;
        void this.loadTrees(c, detail);
      }
  }
  private matrix(o: [number, number, number]) {
    return this.C.Transforms.eastNorthUpToFixedFrame(this.C.Cartesian3.fromDegrees(o[0], o[1], o[2]));
  }
  private async model(glb: ArrayBuffer, o: [number, number, number], shader: CustomShader, tag: unknown, cast: boolean) {
    // Cesium caches loaded models by address, so every in-memory chunk needs its own.
    const C = this.C,
      m = await C.Model.fromGltfAsync({
        gltf: new Uint8Array(glb),
        basePath: `https://chunk.invalid/${City.serial++}/`,
        modelMatrix: this.matrix(o),
        upAxis: C.Axis.Z,
        forwardAxis: C.Axis.X,
        customShader: shader,
        imageBasedLighting: this.ibl,
        environmentMapOptions: { enabled: false },
        shadows: cast ? C.ShadowMode.ENABLED : C.ShadowMode.RECEIVE_ONLY,
        id: tag,
        releaseGltfJson: true,
        backFaceCulling: true,
      } as never);
    return m;
  }
  private async load(c: Chunk) {
    this.active++;
    try {
      const r = await this.pool.run<ChunkResult>(tileKey(c.cx >> 2, c.cy >> 2), { k: "chunk", cx: c.cx, cy: c.cy }, c.ac.signal);
      c.meta = r.meta;
      if (r.glb) {
        const m = await this.model(r.glb, r.meta.origin, this.shader, { chunk: c.key, kind: "building" }, true);
        if (c.ac.signal.aborted) m.destroy();
        else {
          m.show = this.showB;
          c.model = this.scene.primitives.add(m);
          c.state = "ready";
        }
      } else c.state = "empty";
    } catch (e) {
      if (!(e instanceof Cancelled)) {
        c.state = "failed";
        this.failures++;
        this.lastError = (e as Error).message;
      }
    }
    this.active--;
    this.started.delete(c.key);
    this.scene.requestRender();
    this.onChange();
    this.pump();
  }
  private async loadTrees(c: Chunk, detail: boolean) {
    this.active++;
    const ac = (c.treeAc = new AbortController());
    try {
      const r = await this.pool.run<TreesResult>(
        tileKey(c.cx >> 2, c.cy >> 2),
        { k: "trees", cx: c.cx, cy: c.cy, detail, density: this.limits.density },
        ac.signal,
      );
      const m = r.glb
        ? await this.model(r.glb, r.origin, this.treeShader, { chunk: c.key, kind: "tree", basis: r.basis }, detail)
        : undefined;
      if (ac.signal.aborted || !this.chunks.has(c.key)) m?.destroy();
      else {
        if (c.trees) this.scene.primitives.remove(c.trees);
        c.trees = m ? this.scene.primitives.add(m) : undefined;
        if (m) m.show = this.showT;
        c.treeCount = r.count;
        c.treeBasis = r.basis;
        c.treeDetail = detail;
      }
    } catch (e) {
      if (!(e instanceof Cancelled)) c.treeDetail = detail;
    }
    c.treeAc = undefined;
    this.active--;
    this.scene.requestRender();
    this.onChange();
    this.pump();
  }
  visible(b: boolean, t: boolean) {
    this.showB = b;
    this.showT = t;
    for (const c of this.chunks.values()) {
      if (c.model) c.model.show = b;
      if (c.trees) c.trees.show = t;
    }
    this.pump();
    this.scene.requestRender();
  }

  get stats() {
    let n = 0,
      known = 0,
      est = 0,
      trees = 0,
      ready = 0,
      basis: TreesResult["basis"] = "none",
      origin: "snapshot" | "overture" | "none" = "none",
      release = "";
    for (const c of this.chunks.values()) {
      if (c.state !== "loading") ready++;
      if (c.meta) {
        n += c.meta.count;
        origin = c.meta.tileOrigin === "snapshot" ? "snapshot" : origin === "snapshot" ? origin : "overture";
        release = c.meta.release;
        for (const p of c.meta.props) {
          if (Number(p.hs) <= 2) known++;
          else if (Number(p.hs) === 3) est++;
        }
      }
      trees += c.treeCount;
      if (c.treeBasis !== "none" && basis !== "detected") basis = c.treeBasis;
    }
    return { n, known, est, trees, ready, total: this.chunks.size, basis, origin, release };
  }
  private near(lon: number, lat: number, ring = 0) {
    const x = Math.floor(lonToX(lon, 16)),
      y = Math.floor(latToY(lat, 16)),
      o: ChunkMeta[] = [];
    for (let a = -ring; a <= ring; a++)
      for (let b = -ring; b <= ring; b++) {
        const m = this.chunks.get(`${x + a}/${y + b}`)?.meta;
        if (m) o.push(m);
      }
    return o;
  }
  private hit(m: ChunkMeta, i: number): Hit {
    return { meta: m, index: i, props: m.props[i], h: m.h[i], base: m.base[i], ring: m.rings.slice(m.off[i], m.off[i + 1]) };
  }
  /** Footprint under a coordinate, with a tolerance in metres for clicks on facades and eaves. */
  find(lon: number, lat: number, tol = 1.2): Hit | null {
    let best: Hit | null = null,
      bd = tol;
    for (const m of this.near(lon, lat, 1))
      for (let i = 0; i < m.count; i++) {
        const a = m.off[i],
          b = m.off[i + 1];
        if (Math.abs(m.rings[a] - lon) > 0.004 || Math.abs(m.rings[a + 1] - lat) > 0.004) continue;
        if (pointInRing(lon, lat, m.rings, a, b)) return this.hit(m, i);
        const d = edgeDist(lon, lat, m.rings, a, b).d;
        if (d < bd) {
          bd = d;
          best = this.hit(m, i);
        }
      }
    return best;
  }
  /** Nearest named building to a point. */
  named(name: string, lon: number, lat: number): Hit | null {
    const n = name.toLowerCase();
    let r: Hit | null = null,
      bd = 400;
    for (const m of this.near(lon, lat, 1))
      for (let i = 0; i < m.count; i++) {
        const q = String(m.props[i].n ?? "").toLowerCase();
        if (!q || !(q.includes(n) || n.includes(q)) || q.length < 4) continue;
        const d = geodesic([lon, lat], [m.rings[m.off[i]], m.rings[m.off[i] + 1]]);
        if (d < bd) {
          bd = d;
          r = this.hit(m, i);
        }
      }
    return r;
  }
  /** Pushes a walking position out of footprints. */
  collide(lon: number, lat: number, radius: number): [number, number] {
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const m of this.near(lon, lat, 1))
        for (let i = 0; i < m.count; i++) {
          const a = m.off[i],
            b = m.off[i + 1];
          if (Math.abs(m.rings[a] - lon) > 0.004 || Math.abs(m.rings[a + 1] - lat) > 0.004 || Number(m.props[i].mh ?? 0) > 2.5) continue;
          const inside = pointInRing(lon, lat, m.rings, a, b),
            e = edgeDist(lon, lat, m.rings, a, b);
          if (!inside && e.d >= radius) continue;
          const k = inside ? (e.d + radius) / (e.d || 1e-6) : -(radius - e.d) / (e.d || 1e-6);
          lon += (e.x - lon) * k;
          lat += (e.y - lat) * k;
          moved = true;
        }
      if (!moved) break;
    }
    return [lon, lat];
  }
  insideAny(lon: number, lat: number) {
    return this.near(lon, lat, 1).some((m) => {
      for (let i = 0; i < m.count; i++) if (pointInRing(lon, lat, m.rings, m.off[i], m.off[i + 1])) return true;
      return false;
    });
  }
  count(key: string) {
    return this.chunks.get(key)?.meta?.count;
  }
  static cell = (lon: number, lat: number) => ({ x: Math.floor(lonToX(lon, 14)), y: Math.floor(latToY(lat, 14)) });
  static cellCentre = (x: number, y: number) => [xToLon(x + 0.5, 16), yToLat(y + 0.5, 16)];
}

export function edgeDist(lon: number, lat: number, r: ArrayLike<number>, from: number, to: number) {
  const kx = 111320 * Math.cos(lat * DEG),
    ky = 110574;
  let d = Infinity,
    x = lon,
    y = lat;
  for (let i = from, j = to - 2; i < to; j = i, i += 2) {
    const ax = (r[j] - lon) * kx,
      ay = (r[j + 1] - lat) * ky,
      dx = (r[i] - r[j]) * kx,
      dy = (r[i + 1] - r[j + 1]) * ky,
      l = dx * dx + dy * dy,
      s = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0,
      px = ax + dx * s,
      py = ay + dy * s,
      q = Math.hypot(px, py);
    if (q < d) {
      d = q;
      x = lon + px / kx;
      y = lat + py / ky;
    }
  }
  return { d, x, y };
}
