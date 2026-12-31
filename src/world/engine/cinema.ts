import type { Controller, Engine } from "./Engine";
import { S } from "@/world/lib/store";
import { bearing, DEG, geodesic, offset, type LonLat } from "@/world/lib/geo";
import type { CamState, Journey } from "@/world/lib/types";
import { heightAt, heightNow } from "@/world/lib/terrain";

export type Shot = "orbit" | "flyover" | "street" | "descent" | "coast";
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const cat = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
const turn = (a: number, b: number) => ((b - a + 540) % 360) - 180;

/** Camera moves computed in real time from terrain and mapped roads. Nothing here is a recording. */
export class Cinema implements Controller {
  playing = false;
  private fn: ((t: number) => CamState) | null = null;
  private t = 0;
  private dur = 1;
  keys: CamState[] = [];
  constructor(private e: Engine) {}
  private run(fn: (t: number) => CamState, dur: number, label: string) {
    const e = this.e;
    e.halt();
    this.fn = fn;
    this.dur = dur;
    this.t = 0;
    this.playing = true;
    e.ctl = this;
    S().set({ touring: label, inspect: null });
    e.render();
  }
  stop() {
    this.playing = false;
    this.fn = null;
    if (S().touring) S().set({ touring: null });
    if (this.e.ctl === this) this.e.ctl = null;
  }
  frame(dt: number): boolean {
    if (!this.fn) return false;
    this.t += dt;
    const u = Math.min(1, this.t / this.dur),
      c = this.fn(u);
    this.e.setCam({ ...c, height: Math.max(c.height, (heightNow(c.lon, c.lat) ?? -1e3) + 1.6) });
    if (u >= 1) {
      this.stop();
      S().say("Camera move finished.");
    }
    return true;
  }

  async play(k: Shot, at?: LonLat) {
    const e = this.e,
      c = e.cam(),
      p = at ?? e.look(),
      h = await heightAt(p[0], p[1]).catch(() => 0);
    if (e.hud().agl > 60000 && k !== "descent") {
      S().say("Fly closer to a place first.");
      return;
    }
    if (k === "orbit") {
      const hit = e.city.find(p[0], p[1], 60),
        top = hit ? hit.h : 12,
        r = Math.max(110, Math.min(900, at ? 150 + top * 2.6 : geodesic([c.lon, c.lat], p))),
        z = h + Math.max(38, top * 0.9 + r * 0.3),
        a0 = bearing(p, [c.lon, c.lat]);
      this.run(
        (t) => {
          const a = (a0 + t * 360) * DEG,
            q = offset(p, Math.sin(a) * r, Math.cos(a) * r);
          return { lon: q[0], lat: q[1], height: z, heading: (a0 + t * 360 + 180) % 360, pitch: -Math.atan2(z - h - top * 0.45, r) / DEG };
        },
        48,
        "Landmark orbit",
      );
    }
    if (k === "flyover") {
      const d = c.heading * DEG,
        L = 2600,
        s = offset(p, -Math.sin(d) * L * 0.5, -Math.cos(d) * L * 0.5);
      await Promise.all([0, 0.5, 1].map((u) => heightAt(...offset(s, Math.sin(d) * L * u, Math.cos(d) * L * u))));
      let z = (heightNow(...s) ?? h) + 190;
      this.run(
        (t) => {
          const u = t * t * (3 - 2 * t),
            q = offset(
              s,
              Math.sin(d) * L * u + Math.cos(d) * Math.sin(t * 5) * 130,
              Math.cos(d) * L * u - Math.sin(d) * Math.sin(t * 5) * 130,
            ),
            w = offset(q, Math.sin(d) * 350, Math.cos(d) * 350),
            g = Math.max(heightNow(...q) ?? h, heightNow(...w) ?? h) + 150 + Math.cos(t * 6.28) * 40;
          z = lerp(z, g, 0.02);
          return { lon: q[0], lat: q[1], height: z, heading: c.heading + Math.cos(t * 5) * 9, pitch: -17 - Math.sin(t * 3.14) * 6 };
        },
        46,
        "City flyover",
      );
    }
    if (k === "descent") {
      const top = await this.highest(p),
        d = (c.heading + 180) * DEG,
        z0 = top.h;
      this.run(
        (t) => {
          const u = t * t * (3 - 2 * t),
            r = lerp(500, 5200, u),
            a = d + t * 0.9,
            q = offset(top.p, Math.sin(a) * r, Math.cos(a) * r),
            g = heightNow(...q) ?? 0,
            back = bearing(q, top.p);
          return { lon: q[0], lat: q[1], height: Math.max(g + 160, lerp(z0 + 420, g + 260, u)), heading: back, pitch: lerp(-26, 3, u) };
        },
        40,
        "Mountain descent",
      );
    }
    if (k === "coast") {
      const pts = await this.shore(p);
      if (pts.length < 4) {
        S().say("No coastline or large water edge was found within 6 km.");
        return;
      }
      this.path(
        pts.map((q, i) => {
          const n = pts[Math.min(pts.length - 1, i + 1)],
            m = pts[Math.max(0, i - 1)];
          return { lon: q[0], lat: q[1], height: (heightNow(...q) ?? 0) + 95, heading: bearing(m, n), pitch: -14 };
        }),
        24 + pts.length * 2.4,
        "Coastal flight",
      );
    }
    if (k === "street") {
      await e.roads.ensure(p[0], p[1], 0);
      const r = e.roads.nearest(p[0], p[1], 25) ?? e.roads.nearest(p[0], p[1]);
      if (!r) {
        S().say("No mapped road was found here.");
        return;
      }
      let a = r.from,
        b = r.to;
      const N = e.roads.nodes,
        l: LonLat[] = [N[a].p, N[b].p];
      let len = geodesic(l[0], l[1]);
      while (len < 420) {
        const n = e.roads.next(a, b, 0);
        if (!n || n.to === a) break;
        a = b;
        b = n.to;
        l.push(N[b].p);
        len += n.len;
      }
      const cum = [0];
      for (let i = 1; i < l.length; i++) cum.push(cum[i - 1] + geodesic(l[i - 1], l[i]));
      const P = (s: number): LonLat => {
        s = Math.max(0, Math.min(len, s));
        let i = 1;
        while (i < cum.length - 1 && cum[i] < s) i++;
        const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
        return [lerp(l[i - 1][0], l[i][0], t), lerp(l[i - 1][1], l[i][1], t)];
      };
      let hd = bearing(P(0), P(12)),
        z = (heightNow(...P(0)) ?? h) + 1.7;
      this.run(
        (t) => {
          const s = t * len,
            q = P(s),
            w = P(s + 14);
          if (geodesic(q, w) > 2) hd += turn(hd, bearing(q, w)) * 0.05;
          z = lerp(z, (e.groundAt(...q) || 0) + 1.7, 0.15);
          return { lon: q[0], lat: q[1], height: z, heading: hd, pitch: 1 };
        },
        len / 5.5,
        "Street walkthrough",
      );
    }
  }
  private async highest(p: LonLat) {
    let best = { p, h: -1e4 };
    for (let i = -8; i <= 8; i++)
      for (let j = -8; j <= 8; j++) {
        const q = offset(p, i * 450, j * 450),
          h = heightNow(...q) ?? (await heightAt(...q).catch(() => 0));
        if (h > best.h) best = { p: q, h };
      }
    return best;
  }
  /** Traces the sea-level edge in the elevation model. */
  private async shore(p: LonLat): Promise<LonLat[]> {
    const N = 48,
      st = 250,
      sea: boolean[][] = [];
    for (let j = 0; j < N; j++) {
      sea.push([]);
      for (let i = 0; i < N; i++) {
        const q = offset(p, (i - N / 2) * st, (j - N / 2) * st),
          h = heightNow(...q) ?? (await heightAt(...q).catch(() => 1));
        sea[j].push(Math.abs(h) < 0.03);
      }
    }
    let edge: LonLat[] = [];
    for (let j = 1; j < N - 1; j++)
      for (let i = 1; i < N - 1; i++)
        if (sea[j][i] && (!sea[j][i + 1] || !sea[j][i - 1] || !sea[j + 1][i] || !sea[j - 1][i]))
          edge.push(offset(p, (i - N / 2) * st, (j - N / 2) * st));
    if (!edge.length) return [];
    edge.sort((a, b) => geodesic(a, p) - geodesic(b, p));
    const grow = (s: LonLat, avail: LonLat[]) => {
      const o = [s];
      for (;;) {
        const l = o[o.length - 1];
        let k = -1,
          d = 620;
        avail.forEach((q, i) => {
          const x = geodesic(l, q);
          if (x < d) {
            d = x;
            k = i;
          }
        });
        if (k < 0 || o.length > 40) return o;
        o.push(avail.splice(k, 1)[0]);
      }
    };
    const s = edge[0];
    edge = edge.slice(1);
    const a = grow(s, edge),
      b = grow(s, edge);
    return [...b.reverse(), ...a.slice(1)].filter((_, i) => i % 3 === 0);
  }
  path(k: CamState[], dur: number, label: string) {
    if (k.length < 2) {
      S().say("Record at least two camera positions.");
      return;
    }
    const hs = [k[0].heading];
    for (let i = 1; i < k.length; i++) hs.push(hs[i - 1] + turn(hs[i - 1], k[i].heading));
    this.run(
      (t) => {
        const x = t * (k.length - 1),
          i = Math.min(k.length - 2, Math.floor(x)),
          u = x - i,
          g = (f: (c: CamState, n: number) => number) => {
            const v = (n: number) => {
              const m = Math.max(0, Math.min(k.length - 1, n));
              return f(k[m], m);
            };
            return cat(v(i - 1), v(i), v(i + 1), v(i + 2), u);
          };
        return {
          lon: g((c) => c.lon),
          lat: g((c) => c.lat),
          height: g((c) => c.height),
          heading: g((_, n) => hs[n]),
          pitch: g((c) => c.pitch),
        };
      },
      dur,
      label,
    );
  }
  addKey() {
    this.keys.push(this.e.cam());
    S().set({ recording: this.keys.length });
  }
  clearKeys() {
    this.keys = [];
    S().set({ recording: 0 });
  }
  save(name: string) {
    if (this.keys.length < 2) {
      S().say("Record at least two camera positions.");
      return;
    }
    const j: Journey = { id: crypto.randomUUID(), name, keys: this.keys, created: new Date().toISOString() };
    S().set({ journeys: [j, ...S().journeys] });
    this.clearKeys();
  }
  replay(j: Journey) {
    let d = 0;
    for (let i = 1; i < j.keys.length; i++) d += geodesic([j.keys[i - 1].lon, j.keys[i - 1].lat], [j.keys[i].lon, j.keys[i].lat]);
    this.path(j.keys, Math.max(6, Math.min(90, 4 * (j.keys.length - 1) + d / 600)), j.name);
  }
}
