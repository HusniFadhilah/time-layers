/** Turns footprints and tree detections into GLB chunks. Runs inside the worker. */
import earcut from "earcut";
import { cityTile, treeTile, type Feat, type Pt } from "@/world/lib/city";
import { enuFrame, pointInRing, xToLon, yToLat, R, DEG } from "@/world/lib/geo";
import { heightNow, sourceTile } from "@/world/lib/terrain";
import { writeGlb, type Mesh } from "@/world/lib/glb";
import { landmarkIndex } from "@/world/lib/landmarks";
import { hash, lin, look, rng, type RGB } from "@/world/lib/look";

export interface ChunkMeta {
  cx: number;
  cy: number;
  origin: [number, number, number];
  tileOrigin: string;
  release: string;
  count: number;
  props: Feat["p"][];
  h: Float32Array;
  base: Float32Array;
  off: Uint32Array;
  rings: Float64Array;
}
export interface ChunkResult {
  glb: ArrayBuffer | null;
  meta: ChunkMeta;
}

class Sink {
  p: number[] = [];
  n: number[] = [];
  c: number[] = [];
  a: number[] = [];
  b: number[] = [];
  i: number[] = [];
  v(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    c: RGB,
    a: [number, number, number, number],
    b: [number, number, number, number],
  ) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.c.push(c[0], c[1], c[2], 255);
    this.a.push(...a);
    this.b.push(...b);
    return this.p.length / 3 - 1;
  }
  mesh(): Mesh {
    return {
      positions: new Float32Array(this.p),
      normals: new Float32Array(this.n),
      colors: new Uint8Array(this.c),
      fa: new Float32Array(this.a),
      fb: new Float32Array(this.b),
      indices: new Uint32Array(this.i),
      doubleSided: true,
    };
  }
}
type V2 = [number, number];
const area2 = (r: V2[]) => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i],
      b = r[(i + 1) % r.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};

/** Minimum-area oriented bounding box over the polygon's edge directions. */
export function obb(r: V2[]) {
  let best = { area: Infinity, ux: 1, uy: 0, a0: 0, a1: 0, b0: 0, b1: 0 };
  for (let i = 0; i < r.length; i++) {
    const p = r[i],
      q = r[(i + 1) % r.length],
      l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 0.5) continue;
    const ux = (q[0] - p[0]) / l,
      uy = (q[1] - p[1]) / l;
    let a0 = 1e9,
      a1 = -1e9,
      b0 = 1e9,
      b1 = -1e9;
    for (const [x, y] of r) {
      const a = x * ux + y * uy,
        b = -x * uy + y * ux;
      if (a < a0) a0 = a;
      if (a > a1) a1 = a;
      if (b < b0) b0 = b;
      if (b > b1) b1 = b;
    }
    const ar = (a1 - a0) * (b1 - b0);
    if (ar < best.area) best = { area: ar, ux, uy, a0, a1, b0, b1 };
  }
  return best;
}

/** Moves every edge inward by d. Returns null when the result folds over itself. */
export function inset(r: V2[], d: number): V2[] | null {
  const n = r.length,
    o: V2[] = [];
  for (let i = 0; i < n; i++) {
    const a = r[(i + n - 1) % n],
      b = r[i],
      c = r[(i + 1) % n],
      l1 = Math.hypot(b[0] - a[0], b[1] - a[1]),
      l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (l1 < 0.05 || l2 < 0.05) return null;
    const n1: V2 = [-(b[1] - a[1]) / l1, (b[0] - a[0]) / l1],
      n2: V2 = [-(c[1] - b[1]) / l2, (c[0] - b[0]) / l2],
      k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    if (k < 0.25) return null;
    o.push([b[0] + ((n1[0] + n2[0]) * d) / k, b[1] + ((n1[1] + n2[1]) * d) / k]);
  }
  for (let i = 0; i < n; i++) {
    const a = r[i],
      b = r[(i + 1) % n],
      c = o[i],
      e = o[(i + 1) % n];
    if ((b[0] - a[0]) * (e[0] - c[0]) + (b[1] - a[1]) * (e[1] - c[1]) <= 0) return null;
  }
  return area2(o) > 0 ? o : null;
}

const L3 = (c: RGB): RGB => [lin(c[0]), lin(c[1]), lin(c[2])];

function addBuilding(S: Sink, rings: V2[][], ground: number, zc: number, p: Feat["p"], lat: number, lm = 0) {
  let outer = rings[0];
  if (area2(outer) < 0) outer = outer.slice().reverse();
  const holes = rings.slice(1).map((h) => (area2(h) > 0 ? h.slice().reverse() : h)),
    A = area2(outer);
  if (A < 3) return;
  const lk = look(p, A, lat),
    h = Math.max(2.2, Number(p.h)),
    mh = Number(p.mh ?? 0),
    wall = L3(lk.wall),
    roof = L3(lk.roof),
    conf = Number(p.hs ?? 4),
    fy = Number(p.fy ?? 0) || 0;
  const z0 = mh > 0 ? zc + mh : ground - 1.5,
    rs = String(p.rs ?? ""),
    box = obb(outer),
    rect = A / box.area;
  let rise = 0,
    form: "flat" | "hip" | "inset" | "point" = "flat";
  if (["pyramidal", "dome", "cone", "onion", "round"].includes(rs)) form = "point";
  else if (lk.pitched && !holes.length) form = rect > 0.8 ? "hip" : "inset";
  const da = box.a1 - box.a0,
    db = box.b1 - box.b0,
    sh = Math.min(da, db),
    lg = Math.max(da, db);
  let ins: V2[] | null = null;
  if (form === "inset") {
    ins = inset(outer, Math.min(2.6, Math.sqrt(A) * 0.2));
    if (!ins) form = "flat";
  }
  if (form === "hip") rise = Math.min(sh * 0.5 * 0.55, h * 0.45, 4.2);
  if (form === "inset") rise = Math.min(1.5, h * 0.3);
  if (form === "point") rise = Math.min(sh * (rs === "dome" || rs === "onion" ? 0.5 : 0.6), h * 0.7);
  const eave = zc + h - rise,
    par = form === "flat" && h > 5 && !lk.metal ? 0.7 : 0,
    // The kind also carries which study model stands here (0 = none), so the block can be hidden without a rebuild.
    B = (k: number): [number, number, number, number] => [k + 8 * lm, conf, fy, lk.style];
  // Walls
  for (const r of [outer, ...holes]) {
    for (let i = 0; i < r.length; i++) {
      const a = r[i],
        b = r[(i + 1) % r.length],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.02) continue;
      const nx = (b[1] - a[1]) / l,
        ny = -(b[0] - a[0]) / l,
        v0 = z0 - zc,
        v1 = eave - zc;
      // u is centred on each wall so that window columns stay symmetric
      const q = S.v(a[0], a[1], z0, nx, ny, 0, wall, [-l / 2, v0, lk.seed, h - rise], B(0));
      S.v(b[0], b[1], z0, nx, ny, 0, wall, [l / 2, v0, lk.seed, h - rise], B(0));
      S.v(b[0], b[1], eave, nx, ny, 0, wall, [l / 2, v1, lk.seed, h - rise], B(0));
      S.v(a[0], a[1], eave, nx, ny, 0, wall, [-l / 2, v1, lk.seed, h - rise], B(0));
      S.i.push(q, q + 1, q + 2, q, q + 2, q + 3);
    }
  }
  const cap = (poly: V2[], hs: V2[][], z: number, kind: number) => {
    const flat: number[] = [],
      hi: number[] = [];
    for (const q of poly) flat.push(q[0], q[1]);
    for (const q of hs) {
      hi.push(flat.length / 2);
      for (const w of q) flat.push(w[0], w[1]);
    }
    const t = earcut(flat, hi),
      s = S.p.length / 3;
    for (let i = 0; i < flat.length; i += 2)
      S.v(
        flat[i],
        flat[i + 1],
        z,
        0,
        0,
        1,
        roof,
        [flat[i] * box.ux + flat[i + 1] * box.uy, -flat[i] * box.uy + flat[i + 1] * box.ux, lk.seed, h],
        B(kind),
      );
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i] * 2,
        b = t[i + 1] * 2,
        c = t[i + 2] * 2,
        ccw = (flat[b] - flat[a]) * (flat[c + 1] - flat[a + 1]) - (flat[c] - flat[a]) * (flat[b + 1] - flat[a + 1]) > 0;
      S.i.push(s + t[i], s + t[ccw ? i + 1 : i + 2], s + t[ccw ? i + 2 : i + 1]);
    }
  };
  const face = (q: [number, number, number][], kind: number) => {
    const [a, b, c] = q,
      e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const l = Math.hypot(...n) || 1;
    const down = n[2] < 0;
    n = n.map((x) => (x / l) * (down ? -1 : 1));
    const L = Math.hypot(e[0], e[1]) || 1,
      tx = e[0] / L,
      ty = e[1] / L,
      s = S.p.length / 3;
    for (const w of q)
      S.v(
        w[0],
        w[1],
        w[2],
        n[0],
        n[1],
        n[2],
        roof,
        [(w[0] - a[0]) * tx + (w[1] - a[1]) * ty, Math.hypot(-(w[0] - a[0]) * ty + (w[1] - a[1]) * tx, w[2] - a[2]), lk.seed, h],
        B(kind),
      );
    for (let i = 1; i < q.length - 1; i++) S.i.push(s, s + (down ? i + 1 : i), s + (down ? i : i + 1));
  };
  const kind = lk.metal ? 3 : 2;
  if (form === "flat") cap(outer, holes, eave - par, lk.metal ? 3 : 1);
  else if (form === "hip") {
    const o = 0.55,
      a0 = box.a0 - o,
      a1 = box.a1 + o,
      b0 = box.b0 - o,
      b1 = box.b1 + o,
      W = (a: number, b: number, z: number): [number, number, number] => [a * box.ux - b * box.uy, a * box.uy + b * box.ux, z];
    const ze = eave - (o * rise) / (sh / 2),
      zr = eave + rise,
      along = da >= db,
      gable = rs === "gabled" || (rs === "" && lk.seed > 0.62),
      run = gable ? 0 : Math.min(sh / 2, lg / 2) * 0.95;
    const am = (a0 + a1) / 2,
      bm = (b0 + b1) / 2;
    if (along) {
      const r0 = W(a0 + run, bm, zr),
        r1 = W(a1 - run, bm, zr);
      face([W(a0, b0, ze), W(a1, b0, ze), r1, r0], kind);
      face([W(a1, b1, ze), W(a0, b1, ze), r0, r1], kind);
      face([W(a0, b1, ze), W(a0, b0, ze), r0], kind);
      face([W(a1, b0, ze), W(a1, b1, ze), r1], kind);
    } else {
      const r0 = W(am, b0 + run, zr),
        r1 = W(am, b1 - run, zr);
      face([W(a1, b0, ze), W(a1, b1, ze), r1, r0], kind);
      face([W(a0, b1, ze), W(a0, b0, ze), r0, r1], kind);
      face([W(a0, b0, ze), W(a1, b0, ze), r0], kind);
      face([W(a1, b1, ze), W(a0, b1, ze), r1], kind);
    }
  } else if (form === "inset" && ins) {
    const e = inset(outer, -0.45) ?? outer;
    for (let i = 0; i < outer.length; i++) {
      const j = (i + 1) % outer.length;
      face(
        [
          [e[i][0], e[i][1], eave - 0.12],
          [e[j][0], e[j][1], eave - 0.12],
          [ins[j][0], ins[j][1], eave + rise],
          [ins[i][0], ins[i][1], eave + rise],
        ],
        kind,
      );
    }
    cap(ins, [], eave + rise, kind);
  } else {
    const cx = outer.reduce((s, q) => s + q[0], 0) / outer.length,
      cy = outer.reduce((s, q) => s + q[1], 0) / outer.length,
      dome = rs === "dome" || rs === "onion" || rs === "round",
      N = dome ? 6 : 1;
    let prev = outer.map((q) => [q[0], q[1], eave] as [number, number, number]);
    for (let k = 1; k <= N; k++) {
      const t = k / N,
        f = dome ? Math.cos((t * Math.PI) / 2) : 1 - t,
        z = eave + rise * (dome ? Math.sin((t * Math.PI) / 2) : t),
        nx = outer.map((q) => [cx + (q[0] - cx) * f, cy + (q[1] - cy) * f, z] as [number, number, number]);
      for (let i = 0; i < prev.length; i++) {
        const j = (i + 1) % prev.length;
        face(k === N ? [prev[i], prev[j], nx[j]] : [prev[i], prev[j], nx[j], nx[i]], 1);
      }
      prev = nx;
    }
  }
}

export async function buildChunk(cx: number, cy: number): Promise<ChunkResult> {
  const tx = cx >> 2,
    ty = cy >> 2,
    ox = (cx & 3) / 4,
    oy = (cy & 3) / 4,
    tile = await cityTile(tx, ty);
  const lon0 = xToLon(cx + 0.5, 16),
    lat0 = yToLat(cy + 0.5, 16);
  // Neighbours are loaded too because footprints can cross a terrain tile edge.
  await Promise.all(
    [
      [0.02, 0.02],
      [0.98, 0.02],
      [0.02, 0.98],
      [0.98, 0.98],
    ].map(([a, b]) => sourceTile(16, Math.floor(cx + a), Math.floor(cy + b))),
  );
  const h0 = heightNow(lon0, lat0) ?? 0,
    F = enuFrame(lon0, lat0, h0),
    ll = (q: Pt): [number, number] => [xToLon(tx + q[0], 14), yToLat(ty + q[1], 14)];
  const mine = (f: Feat) => {
    let a = 9,
      b = 9,
      c = -9,
      d = -9;
    for (const [X, Y] of f.g[0]) {
      if (X < a) a = X;
      if (X > c) c = X;
      if (Y < b) b = Y;
      if (Y > d) d = Y;
    }
    const X = (a + c) / 2,
      Y = (b + d) / 2;
    return X >= ox && X < ox + 0.25 && Y >= oy && Y < oy + 0.25;
  };
  const parts = (tile.layers.building_part ?? []).filter(mine),
    withParts = new Set((tile.layers.building_part ?? []).map((p) => p.p.bid)),
    list = (tile.layers.building ?? []).filter(mine);
  const S = new Sink(),
    props: Feat["p"][] = [],
    hh: number[] = [],
    bs: number[] = [],
    off = [0],
    rings: number[] = [];
  const place = (f: Feat, draw: boolean, register: boolean) => {
    for (const poly of f.polys ?? []) {
      const geo = poly
        .map((r) => {
          const q = r.map(ll);
          if (q.length > 1 && q[0][0] === q[q.length - 1][0] && q[0][1] === q[q.length - 1][1]) q.pop();
          return q;
        })
        .filter((r) => r.length >= 3);
      if (!geo.length) continue;
      let lo = Infinity,
        sum = 0;
      const o = geo[0];
      for (const [a, b] of o) {
        const v = heightNow(a, b) ?? h0;
        if (v < lo) lo = v;
        sum += v;
      }
      const mid = sum / o.length;
      if (draw) {
        const k = F(o[0][0], o[0][1], mid);
        addBuilding(
          S,
          geo.map((r) =>
            r.map(([a, b]) => {
              const e = F(a, b, mid);
              return [e[0], e[1]] as V2;
            }),
          ),
          k[2] - (mid - lo),
          k[2],
          f.p,
          lat0,
          landmarkIndex(o),
        );
      }
      if (register) {
        props.push(f.p);
        hh.push(Number(f.p.h));
        bs.push(mid);
        for (const [a, b] of o) rings.push(a, b);
        off.push(rings.length);
      }
    }
  };
  for (const f of list) place(f, !withParts.has(String(f.p.i)), true);
  for (const f of parts) place(f, true, false);
  return {
    glb: S.i.length ? writeGlb([S.mesh()]) : null,
    meta: {
      cx,
      cy,
      origin: [lon0, lat0, h0],
      tileOrigin: tile.origin,
      release: tile.release,
      count: props.length,
      props,
      h: new Float32Array(hh),
      base: new Float32Array(bs),
      off: new Uint32Array(off),
      rings: new Float64Array(rings),
    },
  };
}

// ---- vegetation -------------------------------------------------------------------------------------------------
function ico(sub: number): { v: number[][]; f: number[][] } {
  const t = (1 + Math.sqrt(5)) / 2;
  let v = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map((p) => p.map((q) => q / Math.hypot(1, t)));
  let f = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  for (let s = 0; s < sub; s++) {
    const m = new Map<string, number>(),
      nf: number[][] = [],
      mid = (a: number, b: number) => {
        const k = a < b ? `${a},${b}` : `${b},${a}`;
        let i = m.get(k);
        if (i === undefined) {
          const q = v[a].map((x, j) => x + v[b][j]),
            l = Math.hypot(...q);
          v = [...v, q.map((x) => x / l)];
          m.set(k, (i = v.length - 1));
        }
        return i;
      };
    for (const [a, b, c] of f) {
      const x = mid(a, b),
        y = mid(b, c),
        z = mid(c, a);
      nf.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]);
    }
    f = nf;
  }
  return { v, f };
}
/** Unit tree: crown radius 1, height 1. Generic broadleaf form. */
function treeMesh(variant: number, detail: boolean): Omit<Mesh, "instances"> {
  const p: number[] = [],
    n: number[] = [],
    c: number[] = [],
    idx: number[] = [],
    r = rng(variant * 991 + 7),
    G = ico(detail ? 1 : 0);
  const blobs = detail
    ? [
        [0, 0, 0.62, 0.78, 0.34],
        [0.42, 0.18, 0.52, 0.55, 0.24],
        [-0.35, 0.32, 0.55, 0.56, 0.25],
        [0.02, -0.45, 0.53, 0.55, 0.24],
        [-0.1, 0.05, 0.8, 0.5, 0.2],
      ]
    : [[0, 0, 0.62, 0.95, 0.38]];
  const base = [
    [38, 62, 24],
    [47, 70, 27],
    [33, 56, 26],
  ][variant % 3];
  for (const [bx, by, bz, br, bh] of blobs) {
    const s = p.length / 3,
      jx = detail ? (r() - 0.5) * 0.25 : 0,
      jy = detail ? (r() - 0.5) * 0.25 : 0;
    for (const q of G.v) {
      const w = 0.84 + r() * 0.32,
        z = bz + q[2] * bh * w;
      p.push(bx + jx + q[0] * br * w, by + jy + q[1] * br * w, z);
      const N = [q[0] * 0.9 + bx * 0.4, q[1] * 0.9 + by * 0.4, q[2] + 0.35],
        l = Math.hypot(...N);
      n.push(N[0] / l, N[1] / l, N[2] / l);
      const sh = (0.5 + 0.65 * Math.max(0, Math.min(1, (z - 0.25) / 0.7))) * (0.86 + r() * 0.28);
      c.push(lin(base[0] * 1.5 * sh), lin(base[1] * 1.45 * sh), lin(base[2] * 1.4 * sh), 255);
    }
    for (const t of G.f) idx.push(s + t[0], s + t[1], s + t[2]);
  }
  if (detail) {
    const s = p.length / 3,
      k = 5;
    for (let i = 0; i < k; i++) {
      const a = (i / k) * Math.PI * 2;
      for (const [z, w] of [
        [-0.05, 0.075],
        [0.55, 0.045],
      ]) {
        p.push(Math.cos(a) * w, Math.sin(a) * w, z);
        n.push(Math.cos(a), Math.sin(a), 0);
        c.push(lin(92), lin(76), lin(60), 255);
      }
    }
    for (let i = 0; i < k; i++) {
      const a = s + i * 2,
        b = s + ((i + 1) % k) * 2;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  return {
    positions: new Float32Array(p),
    normals: new Float32Array(n),
    colors: new Uint8Array(c),
    indices: new Uint32Array(idx),
    roughness: 1,
  };
}
const templates = new Map<string, Omit<Mesh, "instances">>();
const template = (v: number, d: boolean) => {
  const k = `${v}${d}`;
  let t = templates.get(k);
  if (!t) templates.set(k, (t = treeMesh(v, d)));
  return t;
};

export interface TreesResult {
  glb: ArrayBuffer | null;
  origin: [number, number, number];
  count: number;
  basis: "detected" | "mapped" | "scattered" | "none";
}

export async function buildTrees(cx: number, cy: number, detail: boolean, density: number): Promise<TreesResult> {
  const tx = cx >> 2,
    ty = cy >> 2,
    ox = (cx & 3) / 4,
    oy = (cy & 3) / 4,
    lon0 = xToLon(cx + 0.5, 16),
    lat0 = yToLat(cy + 0.5, 16);
  const [tile, det] = await Promise.all([cityTile(tx, ty), treeTile(tx, ty), sourceTile(16, cx, cy)]);
  const h0 = heightNow(lon0, lat0) ?? 0,
    F = enuFrame(lon0, lat0, h0),
    out: [number, number, number, number][] = [];
  let basis: TreesResult["basis"] = "none";
  if (det) {
    basis = "detected";
    for (let i = 0; i < det.length; i += 4) {
      const x = det[i] / 65535,
        y = det[i + 1] / 65535;
      if (x >= ox && x < ox + 0.25 && y >= oy && y < oy + 0.25 && ((i / 4) * 0.618034) % 1 < density)
        out.push([x, y, det[i + 2] / 10, det[i + 3] / 100]);
    }
  } else {
    const m = (2 * Math.PI * R * Math.cos(lat0 * DEG)) / 2 ** 14,
      r = rng(cx * 7919 + cy),
      inCell = (x: number, y: number) => x >= ox && x < ox + 0.25 && y >= oy && y < oy + 0.25;
    for (const f of tile.layers.land ?? [])
      if (f.t === 1 && f.p.s === "tree")
        for (const [x, y] of f.g[0])
          if (inCell(x, y)) {
            const h = Number(f.p.h) || 7 + hash(String(f.p.i)) * 5;
            out.push([x, y, h, h * 0.32]);
            basis = "mapped";
          }
    // Woodland and park polygons say that trees exist, not where: positions inside them are a visual enhancement.
    const roads = (tile.layers.segment ?? []).filter((s) => s.p.st === "road"),
      blds = (tile.layers.building ?? []).map((b) => b.g[0].flat());
    const bb = blds.map((b) => {
      let a = 9,
        c = -9,
        d = 9,
        e = -9;
      for (let i = 0; i < b.length; i += 2) {
        a = Math.min(a, b[i]);
        c = Math.max(c, b[i]);
        d = Math.min(d, b[i + 1]);
        e = Math.max(e, b[i + 1]);
      }
      return [a, c, d, e];
    });
    const near = blds
        .map((b, i) => [b, bb[i]] as const)
        .filter(([, q]) => q[1] >= ox && q[0] < ox + 0.25 && q[3] >= oy && q[2] < oy + 0.25),
      rp = roads.flatMap((s) => s.g.flat()).filter(([x, y]) => inCell(x, y));
    const zones: [Feat, number][] = [
      ...(tile.layers.land_cover ?? [])
        .filter((f) => ["forest", "mangrove"].includes(String(f.p.s)))
        .map((f) => [f, 110] as [Feat, number]),
      ...(tile.layers.land ?? []).filter((f) => f.t === 3 && f.p.s === "forest").map((f) => [f, 110] as [Feat, number]),
      ...(tile.layers.land_use ?? [])
        .filter((f) => f.t === 3 && ["park", "cemetery", "nature_reserve", "forest"].includes(String(f.p.c)))
        .map((f) => [f, 420] as [Feat, number]),
    ];
    const cell = (m / 4) ** 2;
    for (const [f, per] of zones)
      for (const poly of f.polys ?? []) {
        const ro = poly[0].flat(),
          hs = poly.slice(1).map((h) => h.flat());
        let a = 9,
          c = -9,
          d = 9,
          e = -9;
        for (let i = 0; i < ro.length; i += 2) {
          a = Math.min(a, ro[i]);
          c = Math.max(c, ro[i]);
          d = Math.min(d, ro[i + 1]);
          e = Math.max(e, ro[i + 1]);
        }
        if (c < ox || a > ox + 0.25 || e < oy || d > oy + 0.25) continue;
        for (let k = Math.min(cell / per, 2600) * density; k > 0 && out.length < 3200; k--) {
          const x = ox + r() * 0.25,
            y = oy + r() * 0.25;
          if (
            !pointInRing(x, y, ro) ||
            hs.some((h) => pointInRing(x, y, h)) ||
            near.some(([b, q]) => x > q[0] && x < q[1] && y > q[2] && y < q[3] && pointInRing(x, y, b)) ||
            rp.some((q) => Math.hypot(q[0] - x, q[1] - y) * m < 7)
          )
            continue;
          const h = 7 + r() * 9;
          out.push([x, y, h, h * 0.3 + r()]);
          if (basis === "none") basis = "scattered";
        }
      }
  }
  if (!out.length) return { glb: null, origin: [lon0, lat0, h0], count: 0, basis };
  const groups: (typeof out)[] = [[], [], []];
  out.forEach((q, i) => groups[i % 3].push(q));
  const meshes = groups
    .filter((g) => g.length)
    .map((g, v) => {
      const t = new Float32Array(g.length * 3),
        r = new Float32Array(g.length * 4),
        s = new Float32Array(g.length * 3);
      g.forEach(([x, y, h, w], i) => {
        const lo = xToLon(tx + x, 14),
          la = yToLat(ty + y, 14),
          e = F(lo, la, heightNow(lo, la) ?? h0),
          a = ((x * 91733 + y * 7331) % 1) * Math.PI * 2;
        t.set(e, i * 3);
        r.set([0, 0, Math.sin(a / 2), Math.cos(a / 2)], i * 4);
        s.set([w, w, h], i * 3);
      });
      return { ...template(v, detail), instances: { t, r, s } };
    });
  return { glb: writeGlb(meshes), origin: [lon0, lat0, h0], count: out.length, basis };
}
