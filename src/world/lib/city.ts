/** Vector tile access: region snapshot when one covers the tile, otherwise live Overture Maps PMTiles. */
import { PMTiles, FetchSource } from "pmtiles";
import { VectorTile, classifyRings } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

export type Pt = [number, number]; // tile-local, 0..1, y down
export interface Feat {
  t: 1 | 2 | 3;
  g: Pt[][];
  polys?: Pt[][][];
  p: Record<string, string | number | boolean>;
}
export interface CityTile {
  x: number;
  y: number;
  origin: "snapshot" | "overture";
  release: string;
  layers: Record<string, Feat[]>;
}
export interface RegionMeta {
  id: string;
  name: string;
  z: number;
  bbox: [number, number, number, number];
  tiles: string[];
  terrainZ: [number, number];
  terrainTiles?: string[];
  years: number[];
  overture_release: string;
  fetched: string;
  stats: { footprints_detected_by_year: number[]; raster_built_km2: number[]; threshold: number };
}
export interface CityConfig {
  regions: RegionMeta[];
  release: string | null;
  origin: string;
}

let cfg: CityConfig = { regions: [], release: null, origin: "" };
const archives = new Map<string, PMTiles>();
export const setCityConfig = (c: CityConfig) => {
  cfg = c;
  archives.clear();
};
export const regionForTile = (x: number, y: number) => cfg.regions.find((r) => r.tiles.includes(`${x}/${y}`));

export async function gunzip(b: ArrayBuffer): Promise<ArrayBuffer> {
  const h = new Uint8Array(b, 0, 2);
  if (h[0] !== 0x1f || h[1] !== 0x8b) return b; // a host may already have decoded it
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

const archive = (theme: string) => {
  let a = archives.get(theme);
  if (!a) archives.set(theme, (a = new PMTiles(new FetchSource(`https://tiles.overturemaps.org/${cfg.release}/${theme}.pmtiles`))));
  return a;
};

function decode(buf: ArrayBuffer, only?: Set<string>, sub?: { n: number; ox: number; oy: number }): Record<string, Feat[]> {
  const vt = new VectorTile(new PbfReader(new Uint8Array(buf))),
    out: Record<string, Feat[]> = {};
  for (const [name, l] of Object.entries(vt.layers)) {
    if (only && !only.has(name)) continue;
    const list: Feat[] = [];
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i),
        raw = f.loadGeometry(),
        s = (sub?.n ?? 1) / l.extent,
        ox = sub?.ox ?? 0,
        oy = sub?.oy ?? 0;
      const map = (r: { x: number; y: number }[]): Pt[] => r.map((q) => [q.x * s - ox, q.y * s - oy]);
      if (sub) {
        // keep only features that touch this quarter of the parent tile
        let a = 9,
          b = 9,
          c = -9,
          d = -9;
        for (const r of raw)
          for (const q of r) {
            const X = q.x * s - ox,
              Y = q.y * s - oy;
            if (X < a) a = X;
            if (X > c) c = X;
            if (Y < b) b = Y;
            if (Y > d) d = Y;
          }
        if (c < -0.02 || a > 1.02 || d < -0.02 || b > 1.02) continue;
      }
      const e: Feat = { t: f.type as 1 | 2 | 3, g: raw.map(map), p: f.properties };
      if (f.type === 3) e.polys = classifyRings(raw).map((p) => p.map(map));
      list.push(e);
    }
    out[name] = list;
  }
  return out;
}

const first = (j: unknown, key = "value") => {
  try {
    const a = JSON.parse(String(j));
    return Array.isArray(a) && a.length ? a[0][key] : undefined;
  } catch {
    return undefined;
  }
};

/** Reduces verbose Overture properties to the compact names used by the snapshot tiles. */
function compact(layer: string, p: Feat["p"]): Feat["p"] {
  const o: Feat["p"] = { i: p.id, c: p.class ?? p.basic_category ?? "", s: p.subtype ?? "" };
  if (p["@name"]) o.n = p["@name"];
  if (p.wikidata) o.wd = p.wikidata;
  if (layer === "building" || layer === "building_part") {
    const tag = Number(p.height),
      fl = Number(p.num_floors),
      mf = Number(p.min_floor),
      mh = Number(p.min_height);
    if (tag > 1.5) {
      o.h = tag;
      o.hs = 1;
    } else if (fl > 0) {
      o.h = fl * 3.2 + 1;
      o.hs = 2;
    } else {
      o.h = 4;
      o.hs = 4;
    }
    if (fl > 0) o.nf = fl;
    if (mh > 0) o.mh = mh;
    else if (mf > 0) o.mh = mf * 3.2;
    const g = String(p["@geometry_source"] ?? "");
    o.g = g.startsWith("OpenStreetMap") ? "o" : g.startsWith("Microsoft") ? "m" : g.startsWith("Google") ? "g" : g || "x";
    for (const [a, b] of [
      ["facade_color", "fc"],
      ["facade_material", "fm"],
      ["roof_color", "rc"],
      ["roof_shape", "rs"],
    ])
      if (p[a]) o[b] = p[a];
    if (p.is_underground) o.ug = true;
    if (p.has_parts) o.hp = true;
    if (p.building_id) o.bid = p.building_id;
    const rid = first(p.sources, "record_id");
    if (rid && o.g === "o") o.rid = rid;
    const ut = first(p.sources, "update_time");
    if (ut) o.ut = String(ut).slice(0, 10);
  } else if (layer === "segment") {
    o.st = p.subtype;
    if (p.subclass) o.sc = p.subclass;
    const w = Number(first(p.width_rules));
    if (w > 0) o.w = w;
    const sf = first(p.road_surface);
    if (sf) o.sf = sf;
    if (p.road_flags) {
      const s = String(p.road_flags);
      if (s.includes("is_bridge")) o.br = "[[0,1]]";
      if (s.includes("is_tunnel")) o.tn = true;
    }
    if (p.access_restrictions)
      try {
        for (const a of JSON.parse(String(p.access_restrictions)))
          if (a.access_type === "denied" && a.when?.heading && !a.when.mode) o.ow = a.when.heading === "backward" ? 1 : -1;
      } catch {
        /* malformed rule: treat as two-way */
      }
  } else if (p.height) o.h = p.height;
  return o;
}

const cache = new Map<string, Promise<CityTile>>();
const BASE = ["land_use", "land_cover", "water", "land", "infrastructure"];

export function cityTile(x: number, y: number): Promise<CityTile> {
  const k = `${x}/${y}`,
    hit = cache.get(k);
  if (hit) {
    cache.delete(k);
    cache.set(k, hit);
    return hit;
  }
  const p = loadTile(x, y).catch((e) => {
    cache.delete(k);
    throw e;
  });
  cache.set(k, p);
  if (cache.size > 14) cache.delete(cache.keys().next().value!);
  return p;
}

async function loadTile(x: number, y: number): Promise<CityTile> {
  const reg = regionForTile(x, y);
  if (reg) {
    const r = await fetch(`${cfg.origin}/world/data/${reg.id}/vector/14/${x}/${y}.mvtz`);
    if (r.ok) return { x, y, origin: "snapshot", release: reg.overture_release, layers: decode(await gunzip(await r.arrayBuffer())) };
  }
  if (!cfg.release) throw new Error("Overture Maps catalogue unavailable");
  const get = async (theme: string, z: number, tx: number, ty: number, only: string[], sub?: { n: number; ox: number; oy: number }) => {
    const t = await archive(theme).getZxy(z, tx, ty);
    return t ? decode(t.data as ArrayBuffer, new Set(only), sub) : {};
  };
  const parts = await Promise.all([
    get("buildings", 14, x, y, ["building", "building_part"]),
    get("transportation", 14, x, y, ["segment"]),
    get("base", 13, x >> 1, y >> 1, BASE, { n: 2, ox: x & 1, oy: y & 1 }),
    get("places", 14, x, y, ["place"]),
  ]);
  const layers: Record<string, Feat[]> = {};
  for (const q of parts)
    for (const [n, fs] of Object.entries(q))
      layers[n] = fs.map((f) => ({
        ...f,
        p: n === "place" ? { i: f.p.id, n: f.p["@name"], c: f.p.basic_category ?? "", cf: f.p.confidence } : compact(n, f.p),
      }));
  // Building tiles carry a buffer: keep a footprint only in the tile that holds its centre.
  const own = (f: Feat) => {
    let a = 9,
      b = 9,
      c = -9,
      d = -9;
    for (const r of f.g)
      for (const [X, Y] of r) {
        a = Math.min(a, X);
        c = Math.max(c, X);
        b = Math.min(b, Y);
        d = Math.max(d, Y);
      }
    const X = (a + c) / 2,
      Y = (b + d) / 2;
    return X >= 0 && X < 1 && Y >= 0 && Y < 1;
  };
  layers.building = (layers.building ?? []).filter((f) => own(f) && !f.p.ug);
  layers.building_part = (layers.building_part ?? []).filter((f) => own(f) && !f.p.ug);
  if (layers.place) layers.place = layers.place.filter((f) => Number(f.p.cf) > 0.5);
  return { x, y, origin: "overture", release: cfg.release, layers };
}

const treeCache = new Map<string, Promise<Uint16Array | null>>();
/** Detected tree crowns (x, y, height dm, crown radius cm), only inside processed regions. */
export function treeTile(x: number, y: number): Promise<Uint16Array | null> {
  const reg = regionForTile(x, y),
    k = `${x}/${y}`;
  if (!reg) return Promise.resolve(null);
  let p = treeCache.get(k);
  if (!p) {
    p = fetch(`${cfg.origin}/world/data/${reg.id}/trees/14/${k}.bin.gz`)
      .then(async (r) => (r.ok ? new Uint16Array(await gunzip(await r.arrayBuffer())) : null))
      .catch(() => null);
    treeCache.set(k, p);
    if (treeCache.size > 14) treeCache.delete(treeCache.keys().next().value!);
  }
  return p;
}

/** Road widths in metres used where no width is mapped. */
export const ROAD_W: Record<string, number> = {
  motorway: 11,
  trunk: 11,
  primary: 10,
  secondary: 8,
  tertiary: 6.5,
  unclassified: 5,
  residential: 4.6,
  living_street: 3.2,
  service: 3.6,
  pedestrian: 4,
  track: 2.6,
  footway: 1.8,
  cycleway: 2,
  path: 1.3,
  steps: 2,
  bridleway: 1.5,
  unknown: 3.5,
  standard_gauge: 2.4,
  narrow_gauge: 2,
  light_rail: 2.4,
  tram: 2.2,
  subway: 0,
  monorail: 2,
};
export const roadWidth = (p: Feat["p"]) => {
  const b = ROAD_W[String(p.c)] ?? 3.5;
  return p.w ? Math.max(b * 0.75, Math.min(Number(p.w), 30)) : b;
};
export const DRIVABLE = new Set([
  "motorway",
  "trunk",
  "primary",
  "secondary",
  "tertiary",
  "unclassified",
  "residential",
  "living_street",
  "service",
  "unknown",
]);
