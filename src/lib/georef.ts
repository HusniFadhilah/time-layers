/** Least-squares georeferencing from image pixel → map coordinates using control points. */
export interface ControlPoint { px: number; py: number; lon: number; lat: number; label?: string }
export type Method = "affine" | "projective";
export interface Fit {
  method: Method;
  /** Forward: image pixel -> local metres. */
  forward: (px: number, py: number) => [number, number];
  inverse: (x: number, y: number) => [number, number];
  toLonLat: (px: number, py: number) => [number, number];
  toLocal: (lon: number, lat: number) => [number, number];
  residualsM: number[];
  /** Root-mean-square error; null when the points only just determine the transform. */
  rmseM: number | null;
}
export const MIN_POINTS: Record<Method, number> = { affine: 3, projective: 4 };

function solve(A: number[][], b: number[]): number[] {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) throw new Error("Control points are collinear or duplicated");
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}
function lstsq(rows: number[][], b: number[]): number[] {
  const n = rows[0].length;
  const N = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => rows.reduce((s, r) => s + r[i] * r[j], 0)));
  return solve(N, Array.from({ length: n }, (_, i) => rows.reduce((s, r, k) => s + r[i] * b[k], 0)));
}
type H = number[]; // 3x3 row-major
const apply = (h: H, x: number, y: number): [number, number] => {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
};
function invert(m: H): H {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
}

export function fit(points: ControlPoint[], method: Method): Fit {
  if (points.length < MIN_POINTS[method]) throw new Error(`${method} needs at least ${MIN_POINTS[method]} control points`);
  const lon0 = points.reduce((s, p) => s + p.lon, 0) / points.length;
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110574;
  const toLocal = (lon: number, lat: number): [number, number] => [(lon - lon0) * kx, (lat - lat0) * ky];
  const target = points.map((p) => toLocal(p.lon, p.lat));
  // normalise pixel coordinates for numerical stability
  const cx = points.reduce((s, p) => s + p.px, 0) / points.length, cy = points.reduce((s, p) => s + p.py, 0) / points.length;
  const sc = Math.max(1, ...points.map((p) => Math.hypot(p.px - cx, p.py - cy)));
  const uv = points.map((p) => [(p.px - cx) / sc, (p.py - cy) / sc]);
  let h: H;
  if (method === "affine") {
    const rows = uv.map(([u, v]) => [u, v, 1]);
    h = [...lstsq(rows, target.map((t) => t[0])), ...lstsq(rows, target.map((t) => t[1])), 0, 0, 1];
  } else {
    const rows: number[][] = [], b: number[] = [];
    uv.forEach(([u, v], i) => {
      const x = target[i][0] / 1000, y = target[i][1] / 1000;
      rows.push([u, v, 1, 0, 0, 0, -u * x, -v * x], [0, 0, 0, u, v, 1, -u * y, -v * y]);
      b.push(x, y);
    });
    const p = lstsq(rows, b);
    h = [p[0] * 1000, p[1] * 1000, p[2] * 1000, p[3] * 1000, p[4] * 1000, p[5] * 1000, p[6], p[7], 1];
  }
  const forward = (px: number, py: number) => apply(h, (px - cx) / sc, (py - cy) / sc);
  const hi = invert(h);
  const inverse = (x: number, y: number): [number, number] => { const [u, v] = apply(hi, x, y); return [u * sc + cx, v * sc + cy]; };
  const residualsM = points.map((p, i) => { const [x, y] = forward(p.px, p.py); return Math.hypot(x - target[i][0], y - target[i][1]); });
  const redundant = points.length > MIN_POINTS[method];
  return { method, forward, inverse, toLocal,
    toLonLat: (px, py) => { const [x, y] = forward(px, py); return [lon0 + x / kx, lat0 + y / ky]; },
    residualsM, rmseM: redundant ? Math.sqrt(residualsM.reduce((s, r) => s + r * r, 0) / points.length) : null };
}

/** North-up bounding box of the warped image and a sampler mapping each output pixel back to the source. */
export function warpPlan(t: Fit, imgW: number, imgH: number, maxSize = 1400) {
  const edge: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = i / 8;
    edge.push([a * imgW, 0], [a * imgW, imgH], [0, a * imgH], [imgW, a * imgH]);
  }
  const ll = edge.map(([x, y]) => t.toLonLat(x, y));
  const w = Math.min(...ll.map((p) => p[0])), e = Math.max(...ll.map((p) => p[0]));
  const s = Math.min(...ll.map((p) => p[1])), n = Math.max(...ll.map((p) => p[1]));
  const [x0, y0] = t.toLocal(w, n), [x1, y1] = t.toLocal(e, s);
  const scale = maxSize / Math.max(x1 - x0, y0 - y1);
  const width = Math.max(1, Math.round((x1 - x0) * scale)), height = Math.max(1, Math.round((y0 - y1) * scale));
  return {
    width, height,
    corners: [[w, n], [e, n], [e, s], [w, s]] as [number, number][],
    source: (i: number, j: number) => t.inverse(x0 + ((i + 0.5) / width) * (x1 - x0), y0 + ((j + 0.5) / height) * (y1 - y0)),
  };
}
