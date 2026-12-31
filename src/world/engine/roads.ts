import type { RoadSeg } from "@/world/workers/tile.worker";
import { Pool, tileKey } from "./pool";
import { bearing, geodesic, latToY, lonToX, DEG, type LonLat } from "@/world/lib/geo";

interface Node {
  p: LonLat;
  e: { to: number; len: number; seg: RoadSeg }[];
}
const SPEED: Record<string, number> = {
  motorway: 80,
  trunk: 60,
  primary: 50,
  secondary: 45,
  tertiary: 40,
  unclassified: 30,
  residential: 25,
  living_street: 15,
  service: 15,
};

/** Drivable graph built from mapped road geometry. Used for free driving and as a routing fallback. */
export class RoadNet {
  nodes: Node[] = [];
  private grid = new Map<string, number[]>();
  private tiles = new Map<string, Promise<void>>();
  constructor(private pool: Pool) {}
  private node(lon: number, lat: number): number {
    const gx = Math.floor(lon / 1e-5),
      gy = Math.floor(lat / 1e-5),
      kx = 111320 * Math.cos(lat * DEG);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const i of this.grid.get(`${gx + a}/${gy + b}`) ?? []) {
          const q = this.nodes[i].p;
          if (Math.hypot((q[0] - lon) * kx, (q[1] - lat) * 110574) < 0.45) return i;
        }
    const i = this.nodes.push({ p: [lon, lat], e: [] }) - 1,
      k = `${gx}/${gy}`;
    const l = this.grid.get(k);
    if (l) l.push(i);
    else this.grid.set(k, [i]);
    return i;
  }
  load(x: number, y: number) {
    const k = `${x}/${y}`;
    let p = this.tiles.get(k);
    if (!p)
      this.tiles.set(
        k,
        (p = this.pool
          .run<RoadSeg[]>(tileKey(x, y), { k: "roads", x, y })
          .then((segs) => {
            for (const s of segs) this.add(s);
          })
          .catch(() => {
            this.tiles.delete(k);
          })),
      );
    return p;
  }
  add(s: RoadSeg) {
    let a = this.node(s.pts[0], s.pts[1]);
    for (let i = 2; i < s.pts.length; i += 2) {
      const b = this.node(s.pts[i], s.pts[i + 1]);
      if (a !== b) {
        const len = geodesic(this.nodes[a].p, this.nodes[b].p);
        if (s.ow >= 0 && !this.nodes[a].e.some((e) => e.to === b)) this.nodes[a].e.push({ to: b, len, seg: s });
        if (s.ow <= 0 && !this.nodes[b].e.some((e) => e.to === a)) this.nodes[b].e.push({ to: a, len, seg: s });
      }
      a = b;
    }
  }
  ensure(lon: number, lat: number, ring = 1) {
    const x = Math.floor(lonToX(lon, 14)),
      y = Math.floor(latToY(lat, 14)),
      j: Promise<void>[] = [];
    for (let a = -ring; a <= ring; a++) for (let b = -ring; b <= ring; b++) j.push(this.load(x + a, y + b));
    return Promise.all(j);
  }
  nearest(lon: number, lat: number, minClass = 0): { from: number; to: number; seg: RoadSeg; p: LonLat; d: number } | null {
    let best: ReturnType<RoadNet["nearest"]> = null;
    const kx = 111320 * Math.cos(lat * DEG),
      ky = 110574;
    this.nodes.forEach((n, i) => {
      const ax = (n.p[0] - lon) * kx,
        ay = (n.p[1] - lat) * ky;
      if (Math.abs(ax) > 1500 || Math.abs(ay) > 1500) return;
      for (const e of n.e) {
        if ((SPEED[e.seg.c] ?? 10) < minClass) continue;
        const q = this.nodes[e.to].p,
          dx = (q[0] - n.p[0]) * kx,
          dy = (q[1] - n.p[1]) * ky,
          l = dx * dx + dy * dy || 1,
          s = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)),
          d = Math.hypot(ax + dx * s, ay + dy * s);
        if (!best || d < best.d)
          best = { from: i, to: e.to, seg: e.seg, p: [n.p[0] + (q[0] - n.p[0]) * s, n.p[1] + (q[1] - n.p[1]) * s], d };
      }
    });
    return best;
  }
  /** Next edge at a node: the exit closest to straight ahead, shifted by the requested turn (-1 left, 1 right). */
  next(from: number, at: number, turn: number) {
    const h = bearing(this.nodes[from].p, this.nodes[at].p),
      out = this.nodes[at].e.filter((e) => e.to !== from);
    if (!out.length) return this.nodes[at].e.find((e) => e.to === from) ?? null;
    const want = turn * 85,
      rel = (e: Node["e"][number]) => ((bearing(this.nodes[at].p, this.nodes[e.to].p) - h + 540) % 360) - 180;
    return out.map((e) => ({ e, c: Math.abs(rel(e) - want) - (turn ? 0 : (SPEED[e.seg.c] ?? 10) * 0.25) })).sort((a, b) => a.c - b.c)[0].e;
  }
  route(a: LonLat, b: LonLat): { path: LonLat[]; distance: number; duration: number } | null {
    const s = this.nearest(...a),
      t = this.nearest(...b);
    if (!s || !t) return null;
    const N = this.nodes.length,
      dist = new Float64Array(N).fill(Infinity),
      prev = new Int32Array(N).fill(-1),
      done = new Uint8Array(N),
      heap: [number, number][] = [[0, s.to]];
    dist[s.to] = 0;
    const push = (v: [number, number]) => {
      heap.push(v);
      let i = heap.length - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const r = heap[0],
        l = heap.pop()!;
      if (heap.length) {
        heap[0] = l;
        let i = 0;
        for (;;) {
          let m = i;
          const x = 2 * i + 1;
          if (x < heap.length && heap[x][0] < heap[m][0]) m = x;
          if (x + 1 < heap.length && heap[x + 1][0] < heap[m][0]) m = x + 1;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return r;
    };
    while (heap.length) {
      const [d, u] = pop();
      if (done[u]) continue;
      done[u] = 1;
      if (u === t.from) break;
      for (const e of this.nodes[u].e) {
        const w = d + e.len / (SPEED[e.seg.c] ?? 15);
        if (w < dist[e.to]) {
          dist[e.to] = w;
          prev[e.to] = u;
          push([w, e.to]);
        }
      }
    }
    if (!done[t.from]) return null;
    const path: LonLat[] = [t.p];
    for (let u = t.from; u >= 0; u = prev[u]) path.push(this.nodes[u].p);
    path.push(s.p);
    path.reverse();
    let L = 0;
    for (let i = 1; i < path.length; i++) L += geodesic(path[i - 1], path[i]);
    return { path, distance: L, duration: dist[t.from] * 3.6 };
  }
}
