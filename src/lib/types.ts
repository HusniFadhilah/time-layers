import type { Geometry } from "geojson";

export type Lang = "en" | "id";
export type L10n = Record<Lang, string>;
/** A verified record, B geographic observation, C evidence-based reconstruction, D approximation, E speculative future. */
export type Evidence = "A" | "B" | "C" | "D" | "E";
export type CityId = "semarang" | "yogyakarta" | "jakarta";
export type FactKind = "archival" | "scholarly" | "official" | "reference" | "community" | "unverified";
export type Precision = "day" | "month" | "year" | "circa" | "decade" | "century" | "unknown";
export type FeatureType =
  | "building" | "monument" | "station" | "fort" | "gate" | "square" | "worship" | "market" | "port" | "district" | "bridge" | "palace";
export type Status = "visible" | "demolished" | "relocated" | "renamed" | "uncertain" | "repurposed";

export interface DateValue { year: number; precision: Precision; date?: string }

export interface FeatureVersion { from: number; to: number | null; name: string; note: L10n; sources: string[] }

export interface HistoricFeature {
  id: string;
  city: CityId;
  name: string;
  historicalNames: string[];
  type: FeatureType;
  geometry: Geometry;
  crs: "EPSG:4326";
  /** Horizontal uncertainty of the location, metres. */
  uncertaintyM: number;
  geometryEvidence: Evidence;
  recordEvidence: Evidence;
  factKind: FactKind;
  /** Earliest documented existence. */
  start: DateValue | null;
  /** Demolition / closure; null means no documented end. */
  end: DateValue | null;
  /** Latest year the feature is documented to exist. */
  lastDocumented: number;
  status: Status[];
  function: L10n;
  description: L10n;
  currentCondition: L10n;
  /** Only filled when a source states a reason; `verified` separates records from interpretation. */
  disappearance?: { reason: L10n; verified: boolean };
  sources: string[];
  assets: string[];
  reconstruction?: { method: L10n; heightM: number | null };
  versions: FeatureVersion[];
  changeHistory: { version: number; date: string; note: string }[];
}

export interface SourceRecord {
  id: string;
  title: string;
  url: string;
  creator: string;
  date: string;
  license: string;
  attribution: string;
  coverage: string;
  accessed: string;
  limitations: string;
  kind: FactKind | "dataset";
}

export interface ArchiveAsset {
  id: string;
  city: CityId;
  kind: "photo" | "map";
  file: string;
  title: string;
  year: number;
  yearPrecision: Precision;
  creator: string;
  license: string;
  licenseUrl: string;
  pageUrl: string;
  width: number;
  height: number;
  evidence: Evidence;
  note: L10n;
}

export interface HistoricEvent {
  id: string;
  city: CityId;
  year: number;
  precision: Precision;
  title: L10n;
  text: L10n;
  kind: FactKind;
  category: "founding" | "transport" | "building" | "demolition" | "disaster" | "political" | "heritage";
  sources: string[];
  featureId?: string;
}

export interface LandEpoch {
  epoch: string; start: string; end: string; reliable: boolean;
  scenes: { id: string; date: string; platform: string }[];
  areaKm2: Record<string, number>;
}
export interface LandCover {
  city: CityId; crs: string; resolutionM: number; width: number; height: number;
  corners: [number, number][]; bbox: [number, number, number, number];
  commonValidKm2: number; totalKm2: number; classes: string[];
  epochs: LandEpoch[]; transitions: Record<string, number[][]>;
  crossCheck: { overallAgreement: number; holdoutPixels: number; reference: string; note: string;
    perClass: Record<string, { usersAccuracy: number | null; producersAccuracy: number | null; referencePixels: number }> };
  method: string; license: string;
}
