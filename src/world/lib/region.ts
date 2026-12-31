import type { CityConfig, RegionMeta } from "./city";
import type { TerrainOverride } from "./terrain";

/** Finds the processed region that contains a terrain tile and points at its bare-earth raster. */
export function regionTerrain(cfg: CityConfig): TerrainOverride | null {
  const r: RegionMeta | undefined = cfg.regions[0];
  if (!r) return null;
  const set = new Set(r.terrainTiles ?? []);
  return {
    base: `${cfg.origin}/world/data/${r.id}/terrain/{z}/{x}/{y}.png`,
    minZ: r.terrainZ[0],
    maxZ: r.terrainZ[1],
    has: (z, x, y) => set.has(`${z}/${x}/${y}`),
  };
}
