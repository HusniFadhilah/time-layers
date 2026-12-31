/** Pure rules for the Reality Engine viewer: what is shown for a year, and picking by footprint. */
export type Fidelity = "A" | "B" | "C" | "D" | "E";
export interface AssetNode { group?: string; layer?: string; fidelity?: string; valid_from?: number; valid_to?: number }
export interface PilotBuilding {
  id: string; n: string | null; r: [number, number][]; h: number; m: string; f: Fidelity; s: string[];
  from: number | null; note: string | null; c: string | null;
}
export const PRESENT = 2026;
export const CHURCH_ID = "way/1418750680";

/**
 * A dated asset shows only inside its documented validity. An asset without a date is current
 * geography: it shows for the present, and for other years only as an optional ghost.
 */
export function visibility(node: AssetNode, year: number, ghost: boolean, hidden: ReadonlySet<string>): "solid" | "ghost" | "hidden" {
  if (node.layer === "terrain") return "solid";
  if (node.fidelity && hidden.has(node.fidelity)) return "hidden";
  const undated = node.valid_from === undefined;
  if (year === PRESENT) return node.valid_to !== undefined && node.valid_to < year ? "hidden" : "solid";
  if (undated) return ghost ? "ghost" : "hidden";
  return node.valid_from! <= year && (node.valid_to === undefined || year <= node.valid_to) ? "solid" : "hidden";
}

export function pointInRing(x: number, y: number, ring: readonly [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Smallest footprint containing the point, so a structure inside a larger block wins. */
export function buildingAt(x: number, y: number, list: readonly PilotBuilding[]): PilotBuilding | null {
  let best: PilotBuilding | null = null, size = Infinity;
  for (const b of list) {
    if (!pointInRing(x, y, b.r)) continue;
    const xs = b.r.map((p) => p[0]), ys = b.r.map((p) => p[1]);
    const a = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    if (a < size) { best = b; size = a; }
  }
  return best;
}
