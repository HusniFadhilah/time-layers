import type { Controller, Engine } from "./Engine";
import { S } from "@/world/lib/store";
import { DEG, offset } from "@/world/lib/geo";

/** First-person walking: WASD, pointer lock or drag to look, footprint collision, ground following. */
export class Walk implements Controller {
  active = false;
  v = 0;
  street = "";
  private lon = 0;
  private lat = 0;
  private z = 0;
  private yaw = 0;
  private pitch = -2;
  private vx = 0;
  private vy = 0;
  private bob = 0;
  private off: (() => void)[] = [];
  private streetAt = 0;
  private nearRoad = 0;
  constructor(private e: Engine) {}
  async start() {
    const e = this.e,
      p = e.look(),
      c = e.cam();
    e.halt();
    S().set({ busy: "Stepping down to street level" });
    let q = p;
    if (!e.photoreal) {
      await e.roads.ensure(p[0], p[1], 0);
      const r = e.roads.nearest(p[0], p[1]);
      if (r && r.d < 250) {
        q = r.p;
        const a = e.roads.nodes[r.from].p,
          b = e.roads.nodes[r.to].p,
          h = Math.atan2((b[0] - a[0]) * Math.cos(a[1] * DEG), b[1] - a[1]) / DEG;
        this.yaw = Math.abs(((h - c.heading + 540) % 360) - 180) < 90 ? h : h + 180;
      } else {
        this.yaw = c.heading;
        if (e.city.insideAny(...p)) q = e.city.collide(p[0], p[1], 1.5);
      }
    }
    const g = e.groundAt(q[0], q[1]);
    await e.flyCam({ lon: q[0], lat: q[1], height: g + S().walk.eye, heading: this.yaw, pitch: -2 }, 2);
    S().set({ busy: null });
    if (S().mode !== "street") return;
    [this.lon, this.lat] = q;
    this.z = e.groundAt(q[0], q[1]);
    this.pitch = -2;
    this.vx = this.vy = 0;
    this.active = true;
    e.ctl = this;
    this.listen();
    if (!S().coverage.buildings && !e.photoreal)
      S().say("No building geometry is loaded here. Street view shows terrain and mapped ground only.");
  }
  stop() {
    this.active = false;
    this.off.forEach((f) => f());
    this.off = [];
    if (document.pointerLockElement) document.exitPointerLock();
    this.v = 0;
  }
  /** First click captures the mouse; later clicks act as normal picks from the centre of the screen. */
  click(): boolean {
    if (matchMedia("(pointer: coarse)").matches) return false;
    if (!document.pointerLockElement) {
      void this.e.viewer.scene.canvas.requestPointerLock?.()?.catch?.(() => {});
      return true;
    }
    void import("./inspect").then((m) => {
      const c = this.e.viewer.scene.canvas,
        q = new this.e.C.Cartesian2(c.clientWidth / 2, c.clientHeight / 2),
        p = this.e.pick(q);
      if (p) void m.inspect(this.e, p, this.e.viewer.scene.pick(q)?.id);
    });
    return true;
  }
  private listen() {
    const cv = this.e.viewer.scene.canvas;
    let id = -1,
      x = 0,
      y = 0;
    const turn = (dx: number, dy: number, k: number) => {
      this.yaw = (this.yaw + dx * k + 360) % 360;
      this.pitch = Math.max(-85, Math.min(85, this.pitch - dy * k));
      this.e.render();
    };
    const on = <K extends keyof HTMLElementEventMap>(t: HTMLElement | Document, n: K, f: (e: HTMLElementEventMap[K]) => void) => {
      t.addEventListener(n, f as EventListener);
      this.off.push(() => t.removeEventListener(n, f as EventListener));
    };
    on(document, "mousemove", (e) => {
      if (document.pointerLockElement === cv) turn(e.movementX, e.movementY, 0.11);
    });
    on(cv, "pointerdown", (e) => {
      if (id < 0) {
        id = e.pointerId;
        x = e.clientX;
        y = e.clientY;
      }
    });
    on(document, "pointermove", (e) => {
      if (e.pointerId !== id || document.pointerLockElement) return;
      turn(-(e.clientX - x), -(e.clientY - y), 0.2);
      x = e.clientX;
      y = e.clientY;
    });
    for (const n of ["pointerup", "pointercancel"] as const)
      on(document, n, (e) => {
        if (e.pointerId === id) id = -1;
      });
  }
  frame(dt: number): boolean {
    const e = this.e,
      k = e.keys,
      w = S().walk;
    let f = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0) - e.stick.y,
      r = (k.has("d") ? 1 : 0) - (k.has("a") ? 1 : 0) + e.stick.x;
    const t = (k.has("arrowright") ? 1 : 0) - (k.has("arrowleft") ? 1 : 0),
      l = Math.hypot(f, r);
    if (l > 1) {
      f /= l;
      r /= l;
    }
    this.yaw += t * 70 * dt;
    const sp = w.speed * (k.has("shift") ? 3.2 : 1),
      a = this.yaw * DEG,
      tx = (Math.sin(a) * f + Math.cos(a) * r) * sp,
      ty = (Math.cos(a) * f - Math.sin(a) * r) * sp,
      ease = 1 - Math.exp(-dt * 9);
    this.vx += (tx - this.vx) * ease;
    this.vy += (ty - this.vy) * ease;
    let q = offset([this.lon, this.lat], this.vx * dt, this.vy * dt);
    if (w.collide && !e.photoreal) q = e.city.collide(q[0], q[1], 0.45);
    const moved = Math.hypot((q[0] - this.lon) * 111320 * Math.cos(this.lat * DEG), (q[1] - this.lat) * 110574);
    [this.lon, this.lat] = q;
    this.v = moved / Math.max(dt, 1e-3);
    this.z += (e.groundAt(q[0], q[1]) - this.z) * (1 - Math.exp(-dt * 10));
    this.bob += moved * 4.2;
    const still = this.v < 0.03;
    e.setCam({
      lon: q[0],
      lat: q[1],
      height: this.z + w.eye + (still ? 0 : Math.sin(this.bob) * 0.018),
      heading: this.yaw,
      pitch: this.pitch,
    });
    const n = performance.now();
    if (n - this.streetAt > 1200) {
      this.streetAt = n;
      if (n - this.nearRoad > 6000) {
        this.nearRoad = n;
        if (!e.photoreal) void e.roads.ensure(q[0], q[1], 0);
      }
      const s = e.roads.nearest(q[0], q[1]);
      this.street = s && s.d < 25 ? (s.seg.n ?? "") : "";
    }
    return !still || l > 0 || t !== 0;
  }
}
