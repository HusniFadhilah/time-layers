import type { Job } from "@/world/workers/tile.worker";
import type { CityConfig } from "@/world/lib/city";
type Pending = { ok: (v: unknown) => void; no: (e: Error) => void; w: Worker };
export class Cancelled extends Error {}

/** Small worker pool. Jobs for the same z14 tile go to the same worker so that its decoded tile is reused. */
export class Pool {
  private ws: Worker[] = [];
  private id = 0;
  private wait = new Map<number, Pending>();
  jobs = 0;
  errors = 0;
  constructor(n: number, cfg: CityConfig) {
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL("../workers/tile.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<{ id: number; r?: unknown; err?: string }>) => {
        const p = this.wait.get(e.data.id);
        if (!p) return;
        this.wait.delete(e.data.id);
        this.jobs++;
        if (e.data.err) {
          this.errors++;
          p.no(new Error(e.data.err));
        } else p.ok(e.data.r);
      };
      w.postMessage({ id: -1, job: { k: "config", cfg } });
      this.ws.push(w);
    }
  }
  get pending() {
    return this.wait.size;
  }
  run<T>(key: number, job: Job, signal?: AbortSignal): Promise<T> {
    const id = this.id++,
      w = this.ws[Math.abs(key) % this.ws.length];
    return new Promise<T>((ok, no) => {
      if (signal?.aborted) return no(new Cancelled());
      this.wait.set(id, { ok: ok as (v: unknown) => void, no, w });
      w.postMessage({ id, job });
      signal?.addEventListener(
        "abort",
        () => {
          if (this.wait.delete(id)) {
            w.postMessage({ id, cancel: true });
            no(new Cancelled());
          }
        },
        { once: true },
      );
    });
  }
  destroy() {
    this.ws.forEach((w) => w.terminate());
    this.wait.clear();
  }
}
export const tileKey = (x: number, y: number) => x * 31 + y * 17;
