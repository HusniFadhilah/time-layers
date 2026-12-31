"use client";
import { create } from "zustand";
import type {
  AerialImage,
  Bookmark,
  Coverage,
  Hud,
  Inspect,
  Journey,
  MeasureTool,
  Mode,
  Note,
  Provider,
  Quality,
  TwinView,
  Weather,
} from "./types";
import type { RegionMeta } from "./city";
import { solarPosition } from "./geo";

const load = <T>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(`rw3d.${k}`);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const keep = (k: string, v: unknown) => {
  try {
    localStorage.setItem(`rw3d.${k}`, JSON.stringify(v));
  } catch {
    /* private window: keep in memory only */
  }
};

export type Panel = null | "place" | "layers" | "time" | "data" | "saved" | "measure" | "sky" | "cinema" | "settings" | "route" | "compare";
export interface Env {
  simulated: boolean;
  weather: Weather;
  visibility: number;
  follow: boolean;
  live: { temp: number; cloud: number; rain: number; wind: number; vis: number; time: string } | null;
}
export interface MeasureResult {
  tool: MeasureTool;
  lines: { label: string; value: string }[];
  note: string;
  profile?: { d: number; h: number }[];
}
export interface RouteInfo {
  status: "idle" | "loading" | "ready" | "error";
  from?: string;
  to?: string;
  distance?: number;
  duration?: number;
  source?: string;
  message?: string;
}
export interface Layers {
  buildings: boolean;
  trees: boolean;
  ground: boolean;
  labels: boolean;
  notes: boolean;
  satellite: boolean;
  settlement: boolean;
  recon: boolean;
  models: boolean;
  aerial: string | null;
}

export interface State {
  ready: boolean;
  started: boolean;
  error: string | null;
  mode: Mode;
  provider: Provider;
  quality: Quality;
  effective: Exclude<Quality, "auto">;
  view: TwinView;
  panel: Panel;
  place: { name: string; detail?: string } | null;
  hud: Hud;
  date: number;
  timeSet: boolean;
  playing: boolean;
  env: Env;
  layers: Layers;
  year: number;
  /** Historical year shown with dated records; 0 = today. */
  history: number;
  imagery: number;
  compare: { on: boolean; kind: "imagery" | "place"; left: number; right: number; split: number; change: boolean };
  coverage: Coverage;
  region: RegionMeta | null;
  aerials: AerialImage[];
  inspect: Inspect | null;
  tool: MeasureTool | null;
  measure: MeasureResult | null;
  route: RouteInfo;
  bookmarks: Bookmark[];
  notes: Note[];
  journeys: Journey[];
  recording: number;
  toast: string | null;
  busy: string | null;
  walk: { speed: number; eye: number; collide: boolean };
  drive: { speed: number; view: "driver" | "passenger" | "chase"; free: boolean; running: boolean };
  googleKey: string;
  usage: { requests: number; sessions: number; day: string };
  touring: string | null;
  set: (p: Partial<State>) => void;
  patch: <K extends "env" | "layers" | "compare" | "walk" | "drive" | "route" | "coverage" | "usage">(k: K, v: Partial<State[K]>) => void;
  say: (t: string) => void;
}
let timer: ReturnType<typeof setTimeout> | undefined;
const today = () => new Date().toISOString().slice(0, 10);

export const useStore = create<State>((set, get) => ({
  ready: false,
  started: false,
  error: null,
  mode: "globe",
  provider: "open",
  quality: "auto",
  effective: "medium",
  view: "real",
  panel: null,
  place: null,
  hud: { lon: 110, lat: -7, alt: 1.6e7, ground: 0, agl: 1.6e7, heading: 0, pitch: -90, fps: 0, speed: 0, street: "" },
  date: 0,
  timeSet: false,
  playing: false,
  env: { simulated: true, weather: "clear", visibility: 40, follow: true, live: null },
  layers: {
    buildings: true,
    trees: true,
    ground: true,
    labels: true,
    notes: true,
    satellite: true,
    settlement: false,
    recon: false,
    models: true,
    aerial: null,
  },
  year: 0,
  history: 0,
  imagery: 2025,
  compare: { on: false, kind: "imagery", left: 2016, right: 2025, split: 0.5, change: false },
  coverage: {
    status: "idle",
    buildings: 0,
    origin: "none",
    heightKnown: 0,
    heightEstimated: 0,
    trees: "none",
    photoreal: "off",
    aerial: 0,
    note: "",
  },
  region: null,
  aerials: [],
  inspect: null,
  tool: null,
  measure: null,
  route: { status: "idle" },
  bookmarks: [],
  notes: [],
  journeys: [],
  recording: 0,
  toast: null,
  busy: null,
  walk: { speed: 1.6, eye: 1.7, collide: true },
  drive: { speed: 40, view: "chase", free: false, running: false },
  googleKey: "",
  usage: { requests: 0, sessions: 0, day: today() },
  touring: null,
  set: (p) => {
    set(p);
    for (const k of ["bookmarks", "notes", "journeys", "quality"] as const) if (k in p) keep(k, get()[k]);
    if ("googleKey" in p) keep("googleKey", p.googleKey);
  },
  patch: (k, v) => {
    set({ [k]: { ...(get()[k] as object), ...v } } as Partial<State>);
    if (k === "usage") keep("usage", get().usage);
  },
  say: (t) => {
    clearTimeout(timer);
    set({ toast: t });
    timer = setTimeout(() => set({ toast: null }), 5200);
  },
}));

/** Until someone picks a time, arrive in daylight: keep the real time if the sun is up there, otherwise use 09:00 local solar time. */
export function daylight(lon: number, lat: number) {
  const s = S(),
    now = s.date || Date.now();
  if (s.timeSet || !s.env.simulated || solarPosition(new Date(now), lon, lat).elevation > 12) return;
  const off = Math.round(lon / 15) * 3600000,
    d = new Date(Date.now() + off);
  d.setUTCHours(9, 0, 0, 0);
  s.set({ date: d.getTime() - off });
}
export function hydrate() {
  const u = load("usage", { requests: 0, sessions: 0, day: today() });
  useStore.setState({
    bookmarks: load("bookmarks", []),
    notes: load("notes", []),
    journeys: load("journeys", []),
    quality: load<Quality>("quality", "auto"),
    googleKey: load("googleKey", "") || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
    usage: u.day === today() ? u : { requests: 0, sessions: 0, day: today() },
    date: Date.now(),
  });
}
export const S = () => useStore.getState();
if (typeof window !== "undefined") Object.assign(window, { __store: useStore });
