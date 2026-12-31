/** Coordinate maths shared by the main thread, workers and tests. No Cesium dependency. */
export const R = 6378137;
export const WORLD = 2 * Math.PI * R;
export const DEG = Math.PI / 180;
const F = 1 / 298.257223563;
const B = R * (1 - F);
export const E2 = F * (2 - F);

export type LonLat = [number, number];

export const lonToX = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
export const latToY = (lat: number, z: number) => ((1 - Math.asinh(Math.tan(lat * DEG)) / Math.PI) / 2) * 2 ** z;
export const xToLon = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
export const yToLat = (y: number, z: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / DEG;
export const tileBounds = (z: number, x: number, y: number) => ({
  w: xToLon(x, z),
  e: xToLon(x + 1, z),
  n: yToLat(y, z),
  s: yToLat(y + 1, z),
});

/** Geodetic (degrees, metres) to Earth-centred Earth-fixed coordinates on WGS84. */
export function toEcef(lon: number, lat: number, h = 0): [number, number, number] {
  const la = lat * DEG,
    lo = lon * DEG,
    s = Math.sin(la),
    c = Math.cos(la);
  const n = R / Math.sqrt(1 - E2 * s * s);
  return [(n + h) * c * Math.cos(lo), (n + h) * c * Math.sin(lo), (n * (1 - E2) + h) * s];
}

/** Returns a function mapping geodetic coordinates to local East-North-Up metres around an origin. */
export function enuFrame(lon0: number, lat0: number, h0 = 0) {
  const [x0, y0, z0] = toEcef(lon0, lat0, h0);
  const la = lat0 * DEG,
    lo = lon0 * DEG,
    sl = Math.sin(la),
    cl = Math.cos(la),
    so = Math.sin(lo),
    co = Math.cos(lo);
  return (lon: number, lat: number, h: number): [number, number, number] => {
    const [x, y, z] = toEcef(lon, lat, h),
      dx = x - x0,
      dy = y - y0,
      dz = z - z0;
    return [-so * dx + co * dy, -sl * co * dx - sl * so * dy + cl * dz, cl * co * dx + cl * so * dy + sl * dz];
  };
}

/** Geodesic distance on the WGS84 ellipsoid (Vincenty inverse), metres. */
export function geodesic(a: LonLat, b: LonLat): number {
  if (a[0] === b[0] && a[1] === b[1]) return 0;
  const L = (b[0] - a[0]) * DEG,
    U1 = Math.atan((1 - F) * Math.tan(a[1] * DEG)),
    U2 = Math.atan((1 - F) * Math.tan(b[1] * DEG));
  const s1 = Math.sin(U1),
    c1 = Math.cos(U1),
    s2 = Math.sin(U2),
    c2 = Math.cos(U2);
  let l = L,
    lp = 0,
    it = 0,
    sS = 0,
    cS = 0,
    S = 0,
    c2A = 0,
    cM = 0;
  do {
    const sl = Math.sin(l),
      cl = Math.cos(l);
    sS = Math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl);
    if (sS === 0) return 0;
    cS = s1 * s2 + c1 * c2 * cl;
    S = Math.atan2(sS, cS);
    const sA = (c1 * c2 * sl) / sS;
    c2A = 1 - sA * sA;
    cM = c2A ? cS - (2 * s1 * s2) / c2A : 0;
    const C = (F / 16) * c2A * (4 + F * (4 - 3 * c2A));
    lp = l;
    l = L + (1 - C) * F * sA * (S + C * sS * (cM + C * cS * (-1 + 2 * cM * cM)));
  } while (Math.abs(l - lp) > 1e-12 && ++it < 200);
  if (it >= 200) return haversine(a, b); // nearly antipodal: Vincenty does not converge
  const u2 = (c2A * (R * R - B * B)) / (B * B),
    A = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const Bb = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dS = Bb * sS * (cM + (Bb / 4) * (cS * (-1 + 2 * cM * cM) - (Bb / 6) * cM * (-3 + 4 * sS * sS) * (-3 + 4 * cM * cM)));
  return B * A * (S - dS);
}

export function haversine(a: LonLat, b: LonLat): number {
  const dl = (b[1] - a[1]) * DEG,
    dn = (b[0] - a[0]) * DEG;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a[1] * DEG) * Math.cos(b[1] * DEG) * Math.sin(dn / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearing(a: LonLat, b: LonLat): number {
  const d = (b[0] - a[0]) * DEG,
    p = a[1] * DEG,
    q = b[1] * DEG;
  return (Math.atan2(Math.sin(d) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(d)) / DEG + 360) % 360;
}

/** Spherical polygon area on an authalic sphere, square metres. Error against the ellipsoid is below 0.5 %. */
export function polygonArea(ring: LonLat[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i],
      [x2, y2] = ring[(i + 1) % ring.length];
    s += (x2 - x1) * DEG * (2 + Math.sin(y1 * DEG) + Math.sin(y2 * DEG));
  }
  return Math.abs((s * 6371007.2 ** 2) / 2);
}

export const pathLength = (p: LonLat[]) => p.slice(1).reduce((s, q, i) => s + geodesic(p[i], q), 0);

/** Moves a point by metres east and north. Good for distances below a few kilometres. */
export function offset(p: LonLat, east: number, north: number): LonLat {
  const s = Math.sin(p[1] * DEG),
    w = Math.sqrt(1 - E2 * s * s),
    n = R / w,
    m = (R * (1 - E2)) / w ** 3;
  return [p[0] + east / (n * Math.cos(p[1] * DEG)) / DEG, p[1] + north / m / DEG];
}

/** Solar position (NOAA/Meeus low-precision). Accurate to roughly 0.02° for 1950–2050, before refraction. */
export function solarPosition(date: Date, lon: number, lat: number) {
  const T = (date.getTime() / 86400000 + 2440587.5 - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360,
    M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * DEG;
  const C =
    Math.sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M) * (0.019993 - 0.000101 * T) + Math.sin(3 * M) * 0.000289;
  const om = (125.04 - 1934.136 * T) * DEG,
    lam = (L0 + C - 0.00569 - 0.00478 * Math.sin(om)) * DEG;
  const eps = (23.439291 - 0.0130042 * T + 0.00256 * Math.cos(om)) * DEG;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam)),
    ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  const D = T * 36525,
    gmst = (280.46061837 + 360.98564736629 * D) % 360,
    H = (gmst + lon) * DEG - ra,
    p = lat * DEG;
  const el = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(H));
  return { elevation: el / DEG, azimuth: (az / DEG + 360) % 360 };
}

export function pointInRing(x: number, y: number, r: ArrayLike<number>, from = 0, to = r.length): boolean {
  let c = false;
  for (let i = from, j = to - 2; i < to; j = i, i += 2)
    if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
}

/** Accepts "-6.99, 110.42", "6.99 S 110.42 E", "6°59'24\"S 110°25'12\"E". Latitude first unless hemispheres say otherwise. */
export function parseCoordinates(q: string): LonLat | null {
  const re = /(-?\d+(?:\.\d+)?)\s*°?\s*(?:(\d+(?:\.\d+)?)\s*['′]\s*)?(?:(\d+(?:\.\d+)?)\s*["″]\s*)?([NSEWnsew])?/g;
  if (!/^[\s\d.,;°'"′″NSEWnsew+-]+$/.test(q)) return null;
  const v = [...q.matchAll(re)]
    .filter((m) => m[1])
    .map((m) => {
      const a = Math.abs(+m[1]) + +(m[2] ?? 0) / 60 + +(m[3] ?? 0) / 3600,
        h = m[4]?.toUpperCase();
      return { v: (m[1].startsWith("-") ? -a : a) * (h === "S" || h === "W" ? -1 : 1), h };
    });
  if (v.length !== 2) return null;
  const swap = v[0].h === "E" || v[0].h === "W";
  const lat = swap ? v[1].v : v[0].v,
    lon = swap ? v[0].v : v[1].v;
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null;
}

/** "w,s,e,n" with four numbers. */
export function parseBbox(q: string): [number, number, number, number] | null {
  const p = q
    .split(/[,\s]+/)
    .filter(Boolean)
    .map(Number);
  if (p.length !== 4 || p.some((v) => !Number.isFinite(v))) return null;
  const [w, s, e, n] = p;
  return w < e && s < n && Math.abs(s) <= 90 && Math.abs(n) <= 90 && Math.abs(w) <= 180 && Math.abs(e) <= 180 ? [w, s, e, n] : null;
}

export const fmtDist = (m: number) => (m < 1000 ? `${m.toFixed(m < 10 ? 2 : 1)} m` : `${(m / 1000).toFixed(m < 1e5 ? 2 : 0)} km`);
export const fmtArea = (a: number) =>
  a < 1e4 ? `${a.toFixed(0)} m²` : a < 1e6 ? `${(a / 1e4).toFixed(2)} ha` : `${(a / 1e6).toFixed(2)} km²`;
export const fmtLL = (lon: number, lat: number, d = 5) =>
  `${Math.abs(lat).toFixed(d)}° ${lat < 0 ? "S" : "N"}  ${Math.abs(lon).toFixed(d)}° ${lon < 0 ? "W" : "E"}`;
