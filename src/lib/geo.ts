/** Projections, areas and change metrics. */
import proj4 from "proj4";
import area from "@turf/area";
import type { Feature, Polygon, MultiPolygon, Position } from "geojson";

export function utmZone(lon: number, lat: number): { zone: number; south: boolean; proj: string } {
  const zone = Math.floor((lon + 180) / 6) + 1;
  const south = lat < 0;
  return { zone, south, proj: `+proj=utm +zone=${zone}${south ? " +south" : ""} +datum=WGS84 +units=m +no_defs` };
}
export const toUTM = (lon: number, lat: number): [number, number] => proj4("WGS84", utmZone(lon, lat).proj, [lon, lat]) as [number, number];
export const fromUTM = (x: number, y: number, zone: number, south: boolean): [number, number] =>
  proj4(`+proj=utm +zone=${zone}${south ? " +south" : ""} +datum=WGS84 +units=m +no_defs`, "WGS84", [x, y]) as [number, number];

/** Geodesic polygon area in m². Throws on geometry that cannot enclose an area. */
export function polygonAreaM2(f: Feature<Polygon | MultiPolygon>): number {
  const problems = validatePolygon(f.geometry);
  if (problems.length) throw new Error(`Invalid geometry: ${problems.join("; ")}`);
  return area(f);
}

export function validatePolygon(g: Polygon | MultiPolygon): string[] {
  const polys: Position[][][] = g?.type === "Polygon" ? [g.coordinates] : g?.type === "MultiPolygon" ? g.coordinates : [];
  if (!polys.length) return ["not a polygon"];
  const out: string[] = [];
  for (const rings of polys)
    for (const r of rings) {
      if (r.length < 4) out.push("ring has fewer than four positions");
      else if (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1]) out.push("ring is not closed");
      if (r.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 180 || Math.abs(y) > 90))
        out.push("coordinate outside WGS84 range");
    }
  return out;
}

/** ΔA = A2 − A1 and R = ΔA / A1 × 100; R is null when A1 is zero. */
export function change(a1: number, a2: number): { delta: number; percent: number | null } {
  const delta = a2 - a1;
  return { delta, percent: a1 === 0 ? null : (delta / a1) * 100 };
}

export function inBounds([lon, lat]: [number, number], [w, s, e, n]: [number, number, number, number]): boolean {
  return lon >= w && lon <= e && lat >= s && lat <= n;
}

/** Accepts "-6.98, 110.41" (lat, lon). */
export function parseCoordinates(q: string): { lat: number; lon: number } | null {
  const m = q.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = +m[1], lon = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

export function distanceM(a: [number, number], b: [number, number]): number {
  const R = 6371008.8, rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function circlePolygon([lon, lat]: [number, number], radiusM: number, steps = 40): Position[][] {
  const ring: Position[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = ((i % steps) / steps) * 2 * Math.PI;
    ring.push([lon + (radiusM * Math.cos(t)) / (111320 * Math.cos((lat * Math.PI) / 180)), lat + (radiusM * Math.sin(t)) / 110540]);
  }
  return [ring];
}

export function centroid(g: import("geojson").Geometry): [number, number] {
  if (g.type === "Point") return g.coordinates as [number, number];
  const pts: Position[] = [];
  const walk = (c: unknown) => { if (Array.isArray(c)) typeof c[0] === "number" ? pts.push(c as Position) : c.forEach(walk); };
  if ("coordinates" in g) walk(g.coordinates);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}
