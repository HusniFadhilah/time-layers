/**
 * Deterministic constrained cellular automaton for conditional built-up expansion.
 * Outputs are scenarios (evidence class E), never forecasts.
 */
export const WATER = 1, TREE = 2, OPEN = 3, BUILT = 4;

export interface Grid {
  width: number; height: number; cellM: number;
  cover: Uint8Array;
  /** Metres above sea level (SRTM-derived surface model); optional. */
  elevation?: Float32Array;
}
export interface ScenarioParams {
  id: string;
  /** New built land per year, km². */
  rateKm2PerYear: number;
  /** 0..1 share of tree cover that is protected from conversion. */
  greenProtection: number;
  /** Suitability boost near transit stops, 0..3. */
  transitWeight: number;
  /** Radius around heritage points where no new development is allowed, metres. */
  heritageRadiusM: number;
  /** Water level above the elevation datum, metres; 0 disables inundation. */
  waterLevelM: number;
  /** Cells below the water level may not be developed. */
  avoidFlood: boolean;
  years: number;
  seed: number;
}
export interface Points { transit: [number, number][]; heritage: [number, number][] } // cell coordinates

export interface ScenarioResult {
  cover: Uint8Array;
  /** 1 where the model converted a cell. */
  added: Uint8Array;
  flooded: Uint8Array;
  indicators: {
    builtKm2: number; newBuiltKm2: number; openKm2: number; treeKm2: number;
    treeLostKm2: number; meanTransitDistanceM: number | null; newNearTransitPct: number | null;
    heritageBufferBuiltKm2: number; floodedBuiltKm2: number; unmetKm2: number;
  };
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Low-lying cells connected to existing water ("bathtub with connectivity"). */
export function inundation(g: Grid, level: number): Uint8Array {
  const out = new Uint8Array(g.cover.length);
  if (!g.elevation || level <= 0) return out;
  const { width: W, height: H, cover, elevation } = g;
  const stack: number[] = [];
  const seen = new Uint8Array(cover.length);
  cover.forEach((c, i) => { if (c === WATER) { seen[i] = 1; stack.push(i); } });
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % W, y = (i / W) | 0;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
      if (j < 0 || seen[j] || cover[j] === 0 || elevation[j] > level) continue;
      seen[j] = 1; out[j] = 1; stack.push(j);
    }
  }
  return out;
}

function nearest(points: [number, number][], W: number, H: number): Float32Array {
  const d = new Float32Array(W * H).fill(Infinity);
  for (const [px, py] of points)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = Math.hypot(x - px, y - py);
        if (v < d[y * W + x]) d[y * W + x] = v;
      }
  return d;
}

export function runScenario(g: Grid, pts: Points, p: ScenarioParams): ScenarioResult {
  const { width: W, height: H, cellM } = g;
  const cellKm2 = (cellM * cellM) / 1e6;
  const random = rng(p.seed);
  const cover = g.cover.slice();
  const added = new Uint8Array(cover.length);
  const flooded = inundation(g, p.waterLevelM);
  const transit = nearest(pts.transit, W, H);
  const heritage = nearest(pts.heritage, W, H);
  const heritageCells = p.heritageRadiusM / cellM;
  // one protection draw per cell, fixed for the run
  const protectedTree = new Uint8Array(cover.length);
  for (let i = 0; i < cover.length; i++) protectedTree[i] = random() < p.greenProtection ? 1 : 0;

  const steps = Math.max(1, Math.round(p.years / 5));
  const perStep = Math.round((p.rateKm2PerYear * p.years) / cellKm2 / steps);
  let unmet = 0;
  for (let s = 0; s < steps; s++) {
    const candidates: { i: number; score: number }[] = [];
    for (let i = 0; i < cover.length; i++) {
      const c = cover[i];
      if (c !== TREE && c !== OPEN) continue;
      if (c === TREE && protectedTree[i]) continue;
      if (heritageCells > 0 && heritage[i] <= heritageCells) continue;
      if (p.avoidFlood && flooded[i]) continue;
      const x = i % W, y = (i / W) | 0;
      let built = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx, yy = y + dy;
          if ((!dx && !dy) || xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          n++; if (cover[yy * W + xx] === BUILT) built++;
        }
      if (!built) continue;
      const access = Number.isFinite(transit[i]) ? Math.exp(-(transit[i] * cellM) / 800) : 0;
      candidates.push({ i, score: (built / n) * (1 + p.transitWeight * access * 3) * (0.6 + 0.8 * random()) });
    }
    candidates.sort((a, b) => b.score - a.score || a.i - b.i);
    const take = Math.min(perStep, candidates.length);
    unmet += perStep - take;
    for (let k = 0; k < take; k++) { cover[candidates[k].i] = BUILT; added[candidates[k].i] = 1; }
  }

  let built = 0, newBuilt = 0, open = 0, tree = 0, treeLost = 0, dist = 0, distN = 0, near = 0, her = 0, fb = 0;
  const herRef = 300 / cellM;
  for (let i = 0; i < cover.length; i++) {
    const c = cover[i];
    if (c === OPEN) open++;
    if (c === TREE) tree++;
    if (c !== BUILT) continue;
    built++;
    if (flooded[i]) fb++;
    if (heritage[i] <= herRef) her++;
    if (Number.isFinite(transit[i])) { dist += transit[i] * cellM; distN++; }
    if (added[i]) { newBuilt++; if (transit[i] * cellM <= 800) near++; if (g.cover[i] === TREE) treeLost++; }
  }
  return {
    cover, added, flooded,
    indicators: {
      builtKm2: built * cellKm2, newBuiltKm2: newBuilt * cellKm2, openKm2: open * cellKm2, treeKm2: tree * cellKm2,
      treeLostKm2: treeLost * cellKm2, meanTransitDistanceM: distN ? dist / distN : null,
      newNearTransitPct: newBuilt ? (near / newBuilt) * 100 : null,
      heritageBufferBuiltKm2: her * cellKm2, floodedBuiltKm2: fb * cellKm2, unmetKm2: unmet * cellKm2,
    },
  };
}
