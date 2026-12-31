import type { Model } from "cesium";
import type { Controller, Engine } from "./Engine";
import { S } from "@/world/lib/store";
import { writeGlb, type Mesh } from "@/world/lib/glb";
import { bearing, DEG, geodesic, offset, type LonLat } from "@/world/lib/geo";
import type { Target } from "@/world/lib/types";

/** Moves along mapped roads, either on a computed route or freely with a turn choice at every junction. */
export class Drive implements Controller {
  active = false;
  v = 0;
  street = "";
  path: LonLat[] = [];
  private cum: number[] = [];
  private s = 0;
  private car?: Model;
  private head = 0;
  private z = 0;
  private cam = 0;
  private free: { from: number; to: number } | null = null;
  private line?: import("cesium").Entity;
  private look = 0;
  private off: (() => void)[] = [];
  private ensureAt = 0;
  private pz = 0;
  constructor(private e: Engine) {}
  async start() {
    const e = this.e,
      p = e.look();
    e.halt();
    S().set({ busy: "Finding the nearest road", panel: innerWidth > 760 ? "route" : null });
    await e.roads.ensure(p[0], p[1], 1);
    S().set({ busy: null });
    if (S().mode !== "vehicle") return;
    if (this.path.length > 1) {
      this.begin(false);
      return;
    }
    const n = e.roads.nearest(p[0], p[1], 20) ?? e.roads.nearest(p[0], p[1]);
    if (!n || n.d > 1500) {
      S().say("No mapped road was found near this point.");
      S().set({ mode: "drone" });
      return;
    }
    this.freeFrom(n);
    this.begin(true);
  }
  private freeFrom(n: { from: number; to: number; seg: { n?: string } }) {
    const N = this.e.roads.nodes,
      h = bearing(N[n.from].p, N[n.to].p),
      c = this.e.cam().heading,
      back = Math.abs(((h - c + 540) % 360) - 180) > 90 && N[n.to].e.some((x) => x.to === n.from);
    this.free = back ? { from: n.to, to: n.from } : { from: n.from, to: n.to };
    this.street = n.seg.n ?? "";
    this.path = [N[this.free.from].p, N[this.free.to].p];
    this.index();
    this.s = 0;
    this.extend();
  }
  private index() {
    this.cum = [0];
    for (let i = 1; i < this.path.length; i++) this.cum.push(this.cum[i - 1] + geodesic(this.path[i - 1], this.path[i]));
  }
  /** Keeps at least 60 m of road ahead in free mode. */
  private extend() {
    const f = this.free;
    if (!f) return;
    const k = this.e.keys,
      turn =
        (k.has("d") || k.has("arrowright") || this.e.stick.x > 0.4 ? 1 : 0) -
        (k.has("a") || k.has("arrowleft") || this.e.stick.x < -0.4 ? 1 : 0);
    let guard = 0;
    while (this.cum[this.cum.length - 1] - this.s < 34 && guard++ < 40) {
      const n = this.e.roads.next(f.from, f.to, turn);
      if (!n) break;
      f.from = f.to;
      f.to = n.to;
      const p = this.e.roads.nodes[n.to].p;
      this.cum.push(this.cum[this.cum.length - 1] + geodesic(this.path[this.path.length - 1], p));
      this.path.push(p);
      this.street = n.seg.n ?? this.street;
    }
    if (this.path.length > 80) {
      const cut = this.path.length - 60,
        d = this.cum[cut];
      if (d < this.s) {
        this.path.splice(0, cut);
        this.cum.splice(0, cut);
        this.cum = this.cum.map((x) => x - d);
        this.s -= d;
      }
    }
  }
  private begin(free: boolean) {
    const e = this.e;
    this.active = true;
    e.ctl = this;
    S().patch("drive", { free, running: true });
    if (!free) {
      this.free = null;
      this.s = 0;
    }
    const p = this.at(this.s);
    this.head = bearing(p, this.at(this.s + 8));
    this.z = this.pz = e.groundAt(...p);
    this.look = 0;
    this.listen();
    this.makeCar();
    this.draw();
    e.render();
  }
  stop() {
    this.active = false;
    this.v = 0;
    this.off.forEach((f) => f());
    this.off = [];
    if (this.car) this.e.viewer.scene.primitives.remove(this.car);
    this.car = undefined;
    if (this.line) this.e.viewer.entities.remove(this.line);
    this.line = undefined;
    if (S().drive.running) S().patch("drive", { running: false });
  }
  clearRoute() {
    this.path = [];
    this.cum = [];
    S().set({ route: { status: "idle" } });
    if (this.line) this.e.viewer.entities.remove(this.line);
    this.line = undefined;
    if (this.active) {
      this.e.halt();
      void this.start();
    }
  }
  private listen() {
    const cv = this.e.viewer.scene.canvas;
    let id = -1,
      x = 0;
    const d = (e: PointerEvent) => {
        id = e.pointerId;
        x = e.clientX;
      },
      m = (e: PointerEvent) => {
        if (e.pointerId !== id) return;
        this.look = Math.max(-170, Math.min(170, this.look - (e.clientX - x) * 0.3));
        x = e.clientX;
        this.e.render();
      },
      u = () => {
        id = -1;
      };
    cv.addEventListener("pointerdown", d);
    addEventListener("pointermove", m);
    addEventListener("pointerup", u);
    this.off.push(() => {
      cv.removeEventListener("pointerdown", d);
      removeEventListener("pointermove", m);
      removeEventListener("pointerup", u);
    });
  }

  /** Requests a road route from OSRM, falling back to the locally built graph. */
  async route(from: LonLat, to: Target): Promise<boolean> {
    const st = S();
    st.set({ route: { status: "loading", to: to.name } });
    const far = geodesic(from, [to.lon, to.lat]);
    if (far > 400000) {
      st.set({ route: { status: "error", message: "Routes are limited to 400 km." } });
      return false;
    }
    let path: LonLat[] | null = null,
      dist = 0,
      dur = 0,
      src = "";
    for (const base of [
      "https://router.project-osrm.org/route/v1/driving",
      "https://routing.openstreetmap.de/routed-car/route/v1/driving",
    ]) {
      try {
        const r = await fetch(
          `${base}/${from.map((v) => v.toFixed(6))};${to.lon.toFixed(6)},${to.lat.toFixed(6)}?overview=full&geometries=geojson`,
          { signal: AbortSignal.timeout(9000) },
        );
        const j = await r.json();
        if (j.code === "Ok") {
          path = j.routes[0].geometry.coordinates;
          dist = j.routes[0].distance;
          dur = j.routes[0].duration;
          src = "OSRM on OpenStreetMap";
          break;
        }
      } catch {
        /* try the next service */
      }
    }
    if (!path && far < 6000) {
      await this.e.roads.ensure(from[0], from[1], 1);
      await this.e.roads.ensure(to.lon, to.lat, 1);
      const r = this.e.roads.route(from, [to.lon, to.lat]);
      if (r) {
        path = r.path;
        dist = r.distance;
        dur = r.duration;
        src = "Shortest path on loaded Overture roads";
      }
    }
    if (!path || path.length < 2) {
      st.set({ route: { status: "error", message: "No drivable route was found between these points." } });
      return false;
    }
    this.path = path;
    this.index();
    this.s = 0;
    st.set({ route: { status: "ready", to: to.name, distance: dist || this.cum[this.cum.length - 1], duration: dur, source: src } });
    this.draw();
    return true;
  }
  go() {
    const e = this.e;
    if (this.path.length < 2) return;
    const run = () => {
      e.halt();
      this.begin(false);
    };
    const p = this.path[0];
    if (S().mode !== "vehicle") {
      this.s = 0;
      void e
        .flyTo({ name: "", lon: p[0], lat: p[1], source: "" }, { range: 120, pitch: -25, duration: 1.5, heading: bearing(p, this.at(20)) })
        .then(() => {
          S().set({ mode: "vehicle" });
        });
    } else run();
  }
  showRoute() {
    const C = this.e.C,
      p = this.path;
    if (p.length < 2) return;
    const r = C.Rectangle.fromCartographicArray(p.map((q) => C.Cartographic.fromDegrees(q[0], q[1]))),
      d = 1.35,
      w = Math.max(r.width, 0.0004) * d,
      h = Math.max(r.height, 0.0004) * d,
      c = C.Rectangle.center(r);
    this.e.halt();
    this.e.viewer.camera.flyTo({
      destination: new C.Rectangle(c.longitude - w / 2, c.latitude - h / 2, c.longitude + w / 2, c.latitude + h / 2),
      duration: 1.8,
    });
  }
  private draw() {
    const C = this.e.C,
      en = this.e.viewer.entities;
    if (this.line) en.remove(this.line);
    this.line = undefined;
    if (this.free || this.path.length < 2) return;
    this.line = en.add({
      polyline: {
        positions: C.Cartesian3.fromDegreesArray(this.path.flat()),
        width: 7,
        clampToGround: true,
        material: new C.PolylineOutlineMaterialProperty({
          color: C.Color.fromCssColorString("#3478F6").withAlpha(0.85),
          outlineColor: C.Color.fromCssColorString("#cfe8ff").withAlpha(0.8),
          outlineWidth: 1.5,
        }),
      },
    });
    this.e.render();
  }
  at(s: number): LonLat {
    const c = this.cum;
    s = Math.max(0, Math.min(c[c.length - 1], s));
    let a = 0,
      b = c.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (c[m] <= s) a = m;
      else b = m;
    }
    const t = (s - c[a]) / (c[b] - c[a] || 1),
      p = this.path[a],
      q = this.path[b];
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  }
  frame(dt: number): boolean {
    const e = this.e,
      d = S().drive,
      k = e.keys,
      end = this.cum[this.cum.length - 1];
    if (this.free) this.extend();
    let want = d.running ? d.speed / 3.6 : 0;
    if (k.has("s") || k.has("arrowdown") || e.stick.y > 0.5) want = 0;
    if (k.has("shift") || k.has("w") || k.has("arrowup") || e.stick.y < -0.5) want *= 1.6;
    const p = this.at(this.s),
      h1 = bearing(p, this.at(this.s + 6)),
      h2 = bearing(this.at(this.s + 8), this.at(this.s + 20)),
      bend = Math.abs(((h2 - h1 + 540) % 360) - 180);
    if (this.s + 21 < end) want = Math.min(want, 19 - Math.min(13, bend * 0.17) + (bend < 8 ? 40 : 0));
    if (!this.free) want = Math.min(want, Math.max(0, (end - this.s) * 0.55));
    this.v += (want - this.v) * (1 - Math.exp(-dt * (want < this.v ? 2.6 : 0.9)));
    if (this.v < 0.05 && want === 0) this.v = 0;
    this.s = Math.min(end, this.s + this.v * dt);
    const ahead = this.at(this.s + Math.max(5, this.v * 0.55)),
      q = this.at(this.s);
    if (geodesic(q, ahead) > 0.5) {
      const t = bearing(q, ahead),
        df = ((t - this.head + 540) % 360) - 180;
      this.head = (this.head + df * (1 - Math.exp(-dt * 4.2)) + 360) % 360;
    }
    const kf = 1 - Math.exp(-dt * 7),
      hd = this.head * DEG,
      f = offset(q, Math.sin(hd) * 2.4, Math.cos(hd) * 2.4);
    this.z += (e.groundAt(...q) - this.z) * kf;
    this.pz += (e.groundAt(...f) - this.pz) * kf;
    const slope = Math.atan2(this.pz - this.z, 2.4) / DEG,
      C = e.C;
    this.cam += (0 - this.cam) * kf;
    if (this.v > 1 && Math.abs(this.look) > 0 && !this.off.length) this.look *= 1 - dt;
    // Position in the lane: vehicles keep left in Indonesia, right elsewhere unless noted
    const left = q[0] > 95 && q[0] < 141.1 && q[1] > -11.1 && q[1] < 6.2,
      side = (left ? -1 : 1) * 1.1,
      lane = offset(q, Math.cos(hd) * side, -Math.sin(hd) * side);
    if (this.car) {
      C.Transforms.headingPitchRollToFixedFrame(
        C.Cartesian3.fromDegrees(lane[0], lane[1], this.z + 0.05),
        new C.HeadingPitchRoll(hd - Math.PI / 2, 0, 0),
        undefined,
        undefined,
        this.car.modelMatrix,
      );
      this.car.show = d.view === "chase";
    }
    if (d.view === "chase") {
      const a = (this.head + this.look) * DEG,
        c = offset(lane, -Math.sin(a) * 9.5, -Math.cos(a) * 9.5),
        g = e.groundAt(...c);
      e.setCam({ lon: c[0], lat: c[1], height: Math.max(g + 1.2, this.z + 3.6), heading: this.head + this.look, pitch: -12 });
    } else {
      const seat = (d.view === "driver" ? 1 : -1) * (left ? 0.38 : -0.38),
        c = offset(lane, Math.cos(hd) * seat + Math.sin(hd) * 0.3, -Math.sin(hd) * seat + Math.cos(hd) * 0.3);
      e.setCam({ lon: c[0], lat: c[1], height: this.z + 1.35, heading: this.head + this.look, pitch: slope - 2 });
    }
    const n = performance.now();
    if (n - this.ensureAt > 2500) {
      this.ensureAt = n;
      if (!e.photoreal) void e.roads.ensure(q[0], q[1], this.free ? 1 : 0);
      if (!this.free) {
        const r = e.roads.nearest(...q);
        this.street = r && r.d < 20 ? (r.seg.n ?? "") : "";
      }
    }
    if (!this.free && this.s >= end - 1 && d.running) {
      S().patch("drive", { running: false });
      S().say("You have arrived.");
    }
    return this.v > 0.02 || want > 0;
  }
  get progress() {
    return this.cum.length ? this.s / this.cum[this.cum.length - 1] : 0;
  }
  private makeCar() {
    const C = this.e.C;
    void C.Model.fromGltfAsync({
      gltf: new Uint8Array(carGlb()),
      basePath: "https://chunk.invalid/car/",
      upAxis: C.Axis.Z,
      forwardAxis: C.Axis.X,
      shadows: C.ShadowMode.ENABLED,
      environmentMapOptions: { enabled: false },
    } as never).then((m) => {
      if (this.active) this.car = this.e.viewer.scene.primitives.add(m);
      else m.destroy();
    });
  }
}

/** Generic hatchback, front towards +X. Not modelled on any real vehicle. */
function carGlb() {
  const p: number[] = [],
    n: number[] = [],
    c: number[] = [],
    ix: number[] = [];
  const quad = (q: number[][], col: number[]) => {
    const u = q[1].map((v, i) => v - q[0][i]),
      w = q[2].map((v, i) => v - q[0][i]),
      m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
      l = Math.hypot(...m) || 1,
      s = p.length / 3;
    for (const a of q) {
      p.push(...a);
      n.push(m[0] / l, m[1] / l, m[2] / l);
      c.push(...col, 255);
    }
    ix.push(s, s + 1, s + 2, s, s + 2, s + 3);
  };
  const loft = (sec: number[][], col: (i: number, side: number) => number[]) => {
    for (let i = 0; i < sec.length - 1; i++) {
      const [x0, w0, a0, b0] = sec[i],
        [x1, w1, a1, b1] = sec[i + 1];
      quad(
        [
          [x0, w0, a0],
          [x0, w0, b0],
          [x1, w1, b1],
          [x1, w1, a1],
        ],
        col(i, 0),
      );
      quad(
        [
          [x0, -w0, b0],
          [x0, -w0, a0],
          [x1, -w1, a1],
          [x1, -w1, b1],
        ],
        col(i, 0),
      );
      quad(
        [
          [x0, w0, b0],
          [x0, -w0, b0],
          [x1, -w1, b1],
          [x1, w1, b1],
        ],
        col(i, 1),
      );
    }
    const a = sec[0],
      z = sec[sec.length - 1];
    quad(
      [
        [a[0], -a[1], a[2]],
        [a[0], -a[1], a[3]],
        [a[0], a[1], a[3]],
        [a[0], a[1], a[2]],
      ],
      col(0, 2),
    );
    quad(
      [
        [z[0], z[1], z[2]],
        [z[0], z[1], z[3]],
        [z[0], -z[1], z[3]],
        [z[0], -z[1], z[2]],
      ],
      col(0, 3),
    );
  };
  const body = [38, 82, 150],
    glass = [7, 10, 14],
    dark = [9, 9, 10];
  loft(
    [
      [-1.98, 0.74, 0.32, 0.78],
      [-1.85, 0.84, 0.26, 0.95],
      [-0.9, 0.87, 0.24, 0.95],
      [0.7, 0.87, 0.24, 0.93],
      [1.6, 0.83, 0.26, 0.78],
      [1.95, 0.68, 0.32, 0.62],
    ],
    () => body,
  );
  for (const y of [-0.62, 0.62]) {
    quad(
      [
        [-1.99, y - 0.12, 0.56],
        [-1.99, y - 0.12, 0.72],
        [-1.99, y + 0.12, 0.72],
        [-1.99, y + 0.12, 0.56],
      ],
      [120, 10, 8],
    );
    quad(
      [
        [1.96, y + 0.12, 0.44],
        [1.96, y + 0.12, 0.57],
        [1.96, y - 0.12, 0.57],
        [1.96, y - 0.12, 0.44],
      ],
      [225, 225, 215],
    );
  }
  quad(
    [
      [-1.99, -0.24, 0.42],
      [-1.99, -0.24, 0.53],
      [-1.99, 0.24, 0.53],
      [-1.99, 0.24, 0.42],
    ],
    [14, 14, 15],
  );
  loft(
    [
      [-1.8, 0.7, 0.93, 1.0],
      [-1.45, 0.66, 0.93, 1.4],
      [0.15, 0.66, 0.93, 1.46],
      [0.95, 0.72, 0.9, 0.96],
    ],
    (i, s) => (s === 1 && i === 1 ? body : glass),
  );
  for (const x of [-1.25, 1.25])
    for (const y of [-0.8, 0.8]) {
      const K = 12;
      for (let i = 0; i < K; i++) {
        const a = (i / K) * 6.2832,
          b = ((i + 1) / K) * 6.2832,
          r = 0.31,
          P = (t: number, w: number) => [x + Math.cos(t) * r, y + w, r + Math.sin(t) * r];
        quad([P(a, -0.1), P(b, -0.1), P(b, 0.1), P(a, 0.1)], dark);
        quad([[x, y + Math.sign(y) * 0.1, r], P(a, Math.sign(y) * 0.1), P(b, Math.sign(y) * 0.1), P(b, Math.sign(y) * 0.1)], [60, 62, 66]);
      }
    }
  const m: Mesh = {
    positions: new Float32Array(p),
    normals: new Float32Array(n),
    colors: new Uint8Array(c),
    indices: new Uint32Array(ix),
    roughness: 0.35,
    doubleSided: true,
  };
  return writeGlb([m]);
}
