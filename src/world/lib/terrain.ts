/**
 * Elevation tiles: Terrarium-encoded rasters decoded to Float32 grids.
 * Works on the main thread and in workers. Heights are metres above mean sea level as published by the
 * source (EGM2008 geoid for Copernicus GLO-30); the globe uses them as if they were ellipsoidal heights.
 */
import { latToY, lonToX } from "./geo";

export interface TerrainOverride {
  base: string;
  minZ: number;
  maxZ: number;
  has(z: number, x: number, y: number): boolean;
}
export interface HeightTile {
  z: number;
  x: number;
  y: number;
  size: number;
  data: Float32Array;
}

const GLOBAL = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
const FALLBACK = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
export const GLOBAL_MAX_Z = 12;

const cache = new Map<string, Promise<HeightTile | null>>();
const ready = new Map<string, HeightTile>();
let override: TerrainOverride | null = null;
export const setTerrainOverride = (o: TerrainOverride | null) => {
  override = o;
};

async function decode(url: string): Promise<{ size: number; data: Float32Array }> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status}`);
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const c = new OffscreenCanvas(bmp.width, bmp.height),
    g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  const p = g.getImageData(0, 0, bmp.width, bmp.height).data,
    data = new Float32Array(bmp.width * bmp.height);
  for (let i = 0, j = 0; i < data.length; i++, j += 4) data[i] = p[j] * 256 + p[j + 1] + p[j + 2] / 256 - 32768;
  bmp.close();
  return { size: bmp.width || Math.sqrt(data.length), data };
}

function load(z: number, x: number, y: number): Promise<HeightTile | null> {
  const k = `${z}/${x}/${y}`,
    hit = cache.get(k);
  if (hit) return hit;
  const fill = (s: string) => s.replace("{z}", `${z}`).replace("{x}", `${x}`).replace("{y}", `${y}`);
  const urls = override?.has(z, x, y) ? [fill(override.base)] : [fill(GLOBAL), fill(FALLBACK)];
  const p = (async () => {
    for (const u of urls) {
      try {
        const d = await decode(u),
          t = { z, x, y, size: Math.round(Math.sqrt(d.data.length)), data: d.data };
        ready.set(k, t);
        if (ready.size > 160) {
          const o = ready.keys().next().value!;
          ready.delete(o);
          cache.delete(o);
        }
        return t;
      } catch {
        /* next source */
      }
    }
    cache.delete(k); // allow a retry later
    return null;
  })();
  cache.set(k, p);
  return p;
}

/** Deepest source zoom that covers a tile address. */
function sourceZ(z: number, x: number, y: number) {
  if (override) for (let s = Math.min(z, override.maxZ); s >= override.minZ; s--) if (override.has(s, x >> (z - s), y >> (z - s))) return s;
  return Math.min(z, GLOBAL_MAX_Z);
}

/** Raster tile that should be read for a terrain tile. */
export function sourceTile(z: number, x: number, y: number) {
  const s = sourceZ(z, x, y);
  return load(s, x >> (z - s), y >> (z - s));
}

export function sampleTile(t: HeightTile, fx: number, fy: number): number {
  const n = t.size,
    x = Math.min(Math.max(fx * n - 0.5, 0), n - 1),
    y = Math.min(Math.max(fy * n - 0.5, 0), n - 1);
  const x0 = Math.min(x | 0, n - 2),
    y0 = Math.min(y | 0, n - 2),
    u = x - x0,
    v = y - y0,
    d = t.data,
    i = y0 * n + x0;
  return (d[i] * (1 - u) + d[i + 1] * u) * (1 - v) + (d[i + n] * (1 - u) + d[i + n + 1] * u) * v;
}

/** Synchronous height from tiles already loaded; undefined when nothing covers the point. */
export function heightNow(lon: number, lat: number): number | undefined {
  for (let z = 14; z >= 6; z--) {
    const x = lonToX(lon, z),
      y = latToY(lat, z),
      t = ready.get(`${z}/${Math.floor(x)}/${Math.floor(y)}`);
    if (t) return sampleTile(t, x - Math.floor(x), y - Math.floor(y));
  }
}

export async function heightAt(lon: number, lat: number): Promise<number> {
  const z = 18,
    x = lonToX(lon, z),
    y = latToY(lat, z),
    t = await sourceTile(z, Math.floor(x), Math.floor(y));
  if (!t) return 0;
  const X = lonToX(lon, t.z),
    Y = latToY(lat, t.z);
  return sampleTile(t, X - Math.floor(X), Y - Math.floor(Y));
}
