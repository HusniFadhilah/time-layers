/** Interval-based temporal queries over dated records. */
import type { DateValue, HistoricFeature } from "./types";

export const PRESENT = 2026;

/** Half-width, in years, implied by a date's precision. */
export function tolerance(d: DateValue): number {
  return { day: 0, month: 0, year: 0, circa: 5, decade: 5, century: 50, unknown: 25 }[d.precision];
}

export type Presence = "present" | "possible" | "absent" | "undocumented";

/**
 * Was the feature there in `year`?
 * present: inside the documented interval; possible: inside a date's uncertainty margin;
 * undocumented: before the first record or after the last one with no documented end.
 */
export function presenceAt(f: Pick<HistoricFeature, "start" | "end" | "lastDocumented">, year: number): Presence {
  const { start, end } = f;
  if (end) {
    const t = tolerance(end);
    if (year >= end.year + t) return "absent";
    if (year > end.year - t) return "possible";
  }
  if (!start) return year <= f.lastDocumented ? "undocumented" : "absent";
  const t = tolerance(start);
  if (year < start.year - t) return "absent";
  if (year < start.year + t) return "possible";
  if (end) return "present";
  return year <= f.lastDocumented ? "present" : "undocumented";
}

export const isShown = (p: Presence) => p === "present" || p === "possible";

export function featuresAt<T extends Pick<HistoricFeature, "start" | "end" | "lastDocumented">>(features: T[], year: number): T[] {
  return features.filter((f) => isShown(presenceAt(f, year)));
}

/** Name in use in `year`, falling back to the current name when no version covers it. */
export function nameAt(f: Pick<HistoricFeature, "name" | "versions">, year: number): string {
  const v = f.versions.find((x) => year >= x.from && (x.to === null || year < x.to));
  return v ? v.name : f.name;
}

/** Nearest documented observation years on each side of `year` (inclusive). */
export function nearestObservations(years: number[], year: number): { before: number | null; after: number | null; exact: boolean } {
  const s = [...new Set(years)].sort((a, b) => a - b);
  const before = [...s].reverse().find((y) => y <= year) ?? null;
  const after = s.find((y) => y >= year) ?? null;
  return { before, after, exact: s.includes(year) };
}

export function formatDate(d: DateValue | null, lang: "en" | "id"): string {
  if (!d) return lang === "id" ? "tidak diketahui" : "unknown";
  if (d.precision === "circa") return `${lang === "id" ? "sekitar " : "c. "}${d.year}`;
  if (d.precision === "decade") return lang === "id" ? `${d.year}-an` : `${d.year}s`;
  if (d.precision === "century") {
    const c = Math.floor(d.year / 100) + 1;
    return lang === "id" ? `abad ke-${c}` : `${c}th century`;
  }
  if (d.precision === "day" && d.date)
    return new Date(d.date + "T00:00:00Z").toLocaleDateString(lang === "id" ? "id-ID" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return String(d.year);
}

/** Append a new version without mutating or discarding earlier ones. */
export function addVersion<T extends Pick<HistoricFeature, "versions" | "changeHistory">>(
  f: T, v: HistoricFeature["versions"][number], date: string, note: string): T {
  return { ...f, versions: [...f.versions, v].sort((a, b) => a.from - b.from),
    changeHistory: [...f.changeHistory, { version: f.changeHistory.length + 1, date, note }] };
}
