/** A link that opens the 3D explorer with the same camera (and historical year). */
import type { CamState } from "./types";
import { HISTORY_MAX, HISTORY_MIN } from "./history";

export function shareUrl(origin: string, c: CamState, history = 0): string {
  const heading = ((c.heading % 360) + 360) % 360,
    v = [c.lat.toFixed(6), c.lon.toFixed(6), c.height.toFixed(1), heading.toFixed(1), c.pitch.toFixed(1)].join(",");
  return `${origin}/world/?v=${v}${history ? `&year=${history}` : ""}`;
}

/** Returns null for anything that is not a complete, plausible camera. */
export function parseShare(search: string): { cam: CamState; history: number } | null {
  const q = new URLSearchParams(search),
    parts = q.get("v")?.split(",") ?? [];
  if (parts.length !== 5 || parts.some((p) => !p.trim())) return null;
  const [lat, lon, height, heading, pitch] = parts.map(Number);
  const ok =
    Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && height >= -500 && height <= 4e7 && Math.abs(heading) <= 360 && Math.abs(pitch) <= 90;
  if (!ok) return null;
  const y = Math.round(Number(q.get("year")));
  return { cam: { lat, lon, height, heading, pitch }, history: y >= HISTORY_MIN && y < HISTORY_MAX ? y : 0 };
}
