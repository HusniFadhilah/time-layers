import features from "@/data/features.json";
import events from "@/data/events.json";
import sources from "@/data/sources.json";
import places from "@/data/places.json";
import type { CityId, HistoricEvent, HistoricFeature, SourceRecord } from "./types";

export const FEATURES = features as unknown as HistoricFeature[];
export const EVENTS = events as unknown as HistoricEvent[];
export const SOURCES = sources as unknown as SourceRecord[];
export interface Place { n: number; region: "id" | "as" | "eu" | "ot"; name: string; lat: number; lon: number; city: CityId | null }
export const PLACES = places as Place[];

export const CITIES: Record<CityId, { name: string; center: [number, number]; zoom: number; core: [number, number, number, number] }> = {
  semarang: { name: "Semarang", center: [110.422, -6.975], zoom: 13.4, core: [110.4185, -6.9735, 110.4335, -6.9615] },
  yogyakarta: { name: "Yogyakarta", center: [110.366, -7.796], zoom: 13.4, core: [110.3585, -7.8105, 110.3715, -7.7955] },
  jakarta: { name: "Jakarta", center: [106.814, -6.138], zoom: 13, core: [106.807, -6.14, 106.82, -6.124] },
};
export const isCity = (c: string): c is CityId => c in CITIES;
export const cityFeatures = (c: CityId) => FEATURES.filter((f) => f.city === c);
export const cityEvents = (c: CityId) => EVENTS.filter((e) => e.city === c).sort((a, b) => a.year - b.year);
export const sourceById = (id: string) => SOURCES.find((s) => s.id === id);
