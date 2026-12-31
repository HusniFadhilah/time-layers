export type Mode = "globe" | "drone" | "street" | "vehicle" | "cinematic" | "landmark";
export type Provider = "open" | "google";
export type Quality = "auto" | "low" | "medium" | "high" | "ultra";
export type TwinView = "real" | "geometry" | "terrain" | "roads" | "elevation" | "confidence" | "age";
export type Weather = "clear" | "cloudy" | "fog" | "rain" | "haze";
export type MeasureTool = "distance" | "ground" | "height" | "area" | "profile" | "point";
export type Confidence = "verified" | "measured" | "estimated" | "enhancement" | "unknown";

export interface CamState {
  lon: number;
  lat: number;
  height: number;
  heading: number;
  pitch: number;
}
export interface Target {
  /** A row that starts a name search instead of being a place. */
  ask?: boolean;
  name: string;
  detail?: string;
  lon: number;
  lat: number;
  bbox?: [number, number, number, number];
  kind?: string;
  view?: CamState;
  source: string;
}
export interface Bookmark {
  id: string;
  name: string;
  cam: CamState;
  created: string;
}
export interface Note {
  id: string;
  text: string;
  lon: number;
  lat: number;
  height: number;
  created: string;
}
export interface Journey {
  id: string;
  name: string;
  keys: CamState[];
  created: string;
}
export interface Fact {
  label: string;
  value: string;
  source?: string;
}
export interface Inspect {
  kind: "building" | "ground" | "photoreal";
  title: string;
  subtitle?: string;
  lon: number;
  lat: number;
  elevation: number;
  confidence: Confidence;
  confidenceNote: string;
  facts: Fact[];
  provenance: Fact[];
  image?: { url: string; credit: string; link: string };
  about?: { text: string; url: string; source: string };
  links?: { label: string; href: string; external?: boolean }[];
  loading?: boolean;
}
export interface Coverage {
  status: "idle" | "checking" | "ready" | "failed";
  buildings: number;
  origin: "snapshot" | "overture" | "none";
  release?: string;
  heightKnown: number;
  heightEstimated: number;
  trees: "detected" | "mapped" | "scattered" | "none";
  photoreal: "off" | "loading" | "detailed" | "coarse" | "failed";
  aerial: number;
  note: string;
}
export interface AerialImage {
  id: string;
  title: string;
  provider: string;
  date: string;
  gsd: number;
  bbox: [number, number, number, number];
  tiles: string;
  license: string;
}
export interface Hud {
  lon: number;
  lat: number;
  alt: number;
  ground: number;
  agl: number;
  heading: number;
  pitch: number;
  fps: number;
  speed: number;
  street: string;
}
