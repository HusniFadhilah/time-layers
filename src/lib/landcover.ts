/** Loading and measuring the Landsat-derived land-cover grids. */
import type { LandCover, CityId } from "./types";
import { change } from "./geo";
import type { Grid } from "./scenario";

export function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface GridFile { width: number; height: number; cellM: number; corners: [number, number][]; epochs: Record<string, string>; elevation?: string }

export function toGrid(f: GridFile, epoch: string): Grid {
  const cover = decodeBase64(f.epochs[epoch]);
  if (cover.length !== f.width * f.height) throw new Error("Grid size mismatch");
  let elevation: Float32Array | undefined;
  if (f.elevation) {
    const raw = decodeBase64(f.elevation);
    elevation = Float32Array.from(new Int16Array(raw.buffer), (v) => v / 10);
  }
  return { width: f.width, height: f.height, cellM: f.cellM, cover, elevation };
}

/** Cell coordinates of a lon/lat inside the grid's corner quadrilateral (TL, TR, BR, BL). */
export function lonLatToCell(f: Pick<GridFile, "corners" | "width" | "height">, lon: number, lat: number): [number, number] {
  const [tl, tr, , bl] = f.corners;
  const ux = tr[0] - tl[0], uy = tr[1] - tl[1], vx = bl[0] - tl[0], vy = bl[1] - tl[1];
  const det = ux * vy - vx * uy, dx = lon - tl[0], dy = lat - tl[1];
  return [((dx * vy - vx * dy) / det) * f.width, ((ux * dy - dx * uy) / det) * f.height];
}

export function classChange(lc: LandCover, from: string, to: string) {
  const a = lc.epochs.find((e) => e.epoch === from), b = lc.epochs.find((e) => e.epoch === to);
  if (!a || !b) throw new Error("Unknown period");
  return lc.classes.map((name) => ({ name, a: a.areaKm2[name], b: b.areaKm2[name], ...change(a.areaKm2[name], b.areaKm2[name]) }));
}

export function transitionMatrix(lc: LandCover, from: string, to: string): number[][] | null {
  return lc.transitions[`${from}>${to}`] ?? null;
}

const cache = new Map<string, Promise<unknown>>();
export function loadJson<T>(url: string): Promise<T> {
  if (!cache.has(url))
    cache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); })
      .catch((e) => { cache.delete(url); throw e; }));
  return cache.get(url) as Promise<T>;
}
export const loadLandCover = (c: CityId) => loadJson<LandCover>(`/data/${c}/landcover.json`);
export const loadGrid = (c: CityId) => loadJson<GridFile>(`/data/${c}/grid.json`);

export const CLASS_META: Record<string, { color: string; en: string; id: string; pattern: string }> = {
  water: { color: "#2563eb", en: "Water", id: "Air", pattern: "≈" },
  tree_cover: { color: "#16823c", en: "Tree cover", id: "Tutupan pohon", pattern: "♣" },
  crops_grass_shrub: { color: "#bec864", en: "Crops, grass, shrub", id: "Tanaman, rumput, semak", pattern: "⁝" },
  built_or_bare: { color: "#d66a4e", en: "Built-up or bare", id: "Terbangun atau lahan terbuka", pattern: "▦" },
};
