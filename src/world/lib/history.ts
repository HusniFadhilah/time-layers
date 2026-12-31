/** Dated records of the Time Machine, placed on the 3D map for a chosen year. */
import { FEATURES } from "@/lib/data";
import { centroid } from "@/lib/geo";
import { nameAt, presenceAt, type Presence } from "@/lib/temporal";
import type { HistoricFeature } from "@/lib/types";

export const HISTORY_MIN = 1650,
  HISTORY_MAX = 2026;

export interface MapRecord {
  feature: HistoricFeature;
  name: string;
  lon: number;
  lat: number;
  /** Outline as a flat lon/lat list, for records mapped as areas or lines. */
  ring?: number[];
  presence: Exclude<Presence, "absent">;
  /** The record has a documented end: it is no longer there today. */
  lost: boolean;
}

const outline = (g: HistoricFeature["geometry"]): number[] | undefined =>
  g.type === "Polygon" ? g.coordinates[0].flat() : g.type === "LineString" ? g.coordinates.flat() : undefined;

export function recordsAt(year: number): MapRecord[] {
  return FEATURES.flatMap((f) => {
    const presence = presenceAt(f, year);
    if (presence === "absent") return [];
    const [lon, lat] = centroid(f.geometry);
    return [{ feature: f, name: nameAt(f, year), lon, lat, ring: outline(f.geometry), presence, lost: !!f.end }];
  });
}
