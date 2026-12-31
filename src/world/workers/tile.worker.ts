/// <reference lib="webworker" />
import { cityTile, setCityConfig, DRIVABLE, type CityConfig } from "@/world/lib/city";
import { setTerrainOverride } from "@/world/lib/terrain";
import { regionTerrain } from "@/world/lib/region";
import { buildChunk, buildTrees } from "./build";
import { paintGround, type GroundStyle } from "./ground";
import { xToLon, yToLat } from "@/world/lib/geo";

declare const self: DedicatedWorkerGlobalScope;
export interface RoadSeg {
  i: string;
  n?: string;
  c: string;
  ow: number;
  pts: Float64Array;
}
export type Job =
  | { k: "config"; cfg: CityConfig }
  | { k: "chunk"; cx: number; cy: number }
  | { k: "trees"; cx: number; cy: number; detail: boolean; density: number }
  | { k: "ground"; z: number; x: number; y: number; style: GroundStyle }
  | { k: "roads"; x: number; y: number }
  | { k: "places"; x: number; y: number };

const cancelled = new Set<number>();
async function run(j: Job): Promise<[unknown, Transferable[]]> {
  switch (j.k) {
    case "config":
      setCityConfig(j.cfg);
      setTerrainOverride(regionTerrain(j.cfg));
      return [true, []];
    case "chunk": {
      const r = await buildChunk(j.cx, j.cy);
      return [
        r,
        [...(r.glb ? [r.glb] : []), r.meta.h.buffer, r.meta.base.buffer, r.meta.off.buffer, r.meta.rings.buffer] as Transferable[],
      ];
    }
    case "trees": {
      const r = await buildTrees(j.cx, j.cy, j.detail, j.density);
      return [r, r.glb ? [r.glb] : []];
    }
    case "ground": {
      const b = await paintGround(j.z, j.x, j.y, j.style);
      return [b, b ? [b] : []];
    }
    case "roads": {
      const t = await cityTile(j.x, j.y),
        out: RoadSeg[] = [];
      for (const f of t.layers.segment ?? [])
        if (f.p.st === "road" && DRIVABLE.has(String(f.p.c)))
          for (const g of f.g)
            if (g.length > 1)
              out.push({
                i: String(f.p.i),
                n: f.p.n as string | undefined,
                c: String(f.p.c),
                ow: Number(f.p.ow ?? 0),
                pts: Float64Array.from(g.flatMap(([u, v]) => [xToLon(j.x + u, 14), yToLat(j.y + v, 14)])),
              });
      return [out, out.map((o) => o.pts.buffer as ArrayBuffer)];
    }
    case "places": {
      const t = await cityTile(j.x, j.y);
      return [
        (t.layers.place ?? []).map((f) => ({
          id: f.p.i,
          name: f.p.n,
          cat: f.p.c,
          lon: xToLon(j.x + f.g[0][0][0], 14),
          lat: yToLat(j.y + f.g[0][0][1], 14),
        })),
        [],
      ];
    }
  }
}
self.onmessage = async (e: MessageEvent<{ id: number; job?: Job; cancel?: true }>) => {
  const { id, job, cancel } = e.data;
  if (cancel) {
    cancelled.add(id);
    return;
  }
  await Promise.resolve(); // lets queued cancellations arrive before heavy work starts
  if (cancelled.delete(id)) return;
  try {
    const [r, t] = await run(job!);
    if (!cancelled.delete(id)) self.postMessage({ id, r }, t);
  } catch (err) {
    self.postMessage({ id, err: String((err as Error)?.message ?? err) });
  }
};
