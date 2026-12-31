/**
 * Study models of the Reality page, placed on the map. Positions are the OpenStreetMap footprints (ODbL) they were
 * modelled from: the origin of each GLB is the vertex mean of the first way, x east, y up, z south.
 */
export interface Landmark {
  key: "marba" | "tawang" | "lawang";
  name: string;
  /** The dated record in the Time Machine, when there is one. */
  record?: string;
  lon: number;
  lat: number;
  /** Footprint rings as flat lon/lat lists; streamed blocks under them are hidden while the model shows. */
  rings: number[][];
}
export const LANDMARKS: Landmark[] = [
  { key: "marba", name: "Gedung Marba", lon: 110.4279152, lat: -6.9685496, rings: [[110.427764,-6.968484,110.427984,-6.968474,110.428027,-6.96851,110.428032,-6.968634,110.427769,-6.968646]] },
  { key: "tawang", name: "Stasiun Semarang Tawang", record: "sem-tawang", lon: 110.4278185, lat: -6.9645614, rings: [[110.427119,-6.964887,110.427251,-6.965043,110.427446,-6.96488,110.427472,-6.964912,110.427927,-6.964532,110.427964,-6.964575,110.428091,-6.964468,110.428052,-6.964423,110.42851,-6.96404,110.428353,-6.963855]] },
  { key: "lawang", name: "Lawang Sewu", record: "sem-lawang-sewu", lon: 110.4105031, lat: -6.9839156, rings: [[110.410657,-6.983491,110.410807,-6.983652,110.410477,-6.983966,110.410646,-6.984149,110.410482,-6.984278,110.410225,-6.984002,110.410228,-6.983872],[110.410852,-6.983732,110.41081,-6.983689,110.41092,-6.983584,110.411453,-6.984134,110.411301,-6.98428,110.410809,-6.983773],[110.410885,-6.984326,110.410801,-6.984232,110.410977,-6.984077,110.411061,-6.984171],[110.411034,-6.984364,110.411026,-6.984271,110.411185,-6.984258,110.411192,-6.984352],[110.410228,-6.983893,110.410228,-6.98398,110.410303,-6.98398,110.410321,-6.983959,110.410344,-6.983979,110.410453,-6.983982,110.41047,-6.983954,110.41047,-6.98392,110.410453,-6.983894,110.41034,-6.983894,110.410322,-6.983914,110.4103,-6.983893],[110.410308,-6.983877,110.410312,-6.983865,110.41031,-6.983853,110.410302,-6.983844,110.41029,-6.983839,110.410277,-6.983841,110.410267,-6.98385,110.410262,-6.983862,110.410265,-6.983875,110.410274,-6.983885,110.410287,-6.983888,110.410299,-6.983885],[110.410303,-6.984025,110.410307,-6.984013,110.410304,-6.984001,110.410297,-6.983992,110.410285,-6.983987,110.410272,-6.983989,110.410261,-6.983998,110.410257,-6.98401,110.41026,-6.984023,110.410269,-6.984033,110.410282,-6.984037,110.410294,-6.984033]] },
];

const inRing = (lon: number, lat: number, r: number[]) => {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
    if (r[i + 1] > lat !== r[j + 1] > lat && lon < ((r[j] - r[i]) * (lat - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
  return inside;
};
export const landmarkAt = (lon: number, lat: number): Landmark | undefined =>
  LANDMARKS.find((m) => Math.abs(lon - m.lon) < 0.003 && Math.abs(lat - m.lat) < 0.003 && m.rings.some((r) => inRing(lon, lat, r)));
/** 1-based position in LANDMARKS of the model covering a footprint (by the mean of its corners), 0 for none. */
export function landmarkIndex(ring: readonly (readonly [number, number])[]): number {
  let lon = 0,
    lat = 0;
  for (const [a, b] of ring) {
    lon += a;
    lat += b;
  }
  const m = landmarkAt(lon / ring.length, lat / ring.length);
  return m ? LANDMARKS.indexOf(m) + 1 : 0;
}
