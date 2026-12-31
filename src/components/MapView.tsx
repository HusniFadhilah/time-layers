"use client";
import { useEffect, useRef, useState } from "react";
import type { Map as MLMap, StyleSpecification, GeoJSONSource, ImageSource } from "maplibre-gl";
import type { HistoricFeature } from "@/lib/types";
import { circlePolygon, centroid } from "@/lib/geo";
import { presenceAt, isShown, nameAt } from "@/lib/temporal";
import { useTr } from "./ui";

export interface Overlay { id: string; url: string; corners: [number, number][]; opacity: number; pixelated?: boolean }
export interface Marker { lon: number; lat: number; label: string }
export interface MapProps {
  center: [number, number]; zoom: number;
  features?: HistoricFeature[]; year?: number; selectedId?: string | null; onSelect?: (id: string) => void;
  overlays?: Overlay[]; markers?: Marker[]; modernUrl?: string | null; showUncertainty?: boolean;
  onPick?: (lon: number, lat: number) => void; onReady?: (m: MLMap) => void; className?: string; label?: string;
  attribution?: string;
}

const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
const BLANK: StyleSpecification = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#141a24" } }] };

async function baseStyle(): Promise<{ style: StyleSpecification; online: boolean }> {
  try {
    const r = await fetch(STYLE_URL, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(String(r.status));
    return { style: await r.json(), online: true };
  } catch { return { style: BLANK, online: false }; }
}

function toData(features: HistoricFeature[], year: number, selected: string | null | undefined, uncertainty: boolean) {
  const out: GeoJSON.Feature[] = [];
  for (const f of features) {
    const p = presenceAt(f, year);
    if (!isShown(p) && !(p === "undocumented" && f.id === selected)) continue;
    const props = { id: f.id, name: nameAt(f, year), presence: p, lost: f.status.includes("demolished"), evidence: f.geometryEvidence, selected: f.id === selected, kind: "shape" };
    if (f.geometry.type !== "Point") out.push({ type: "Feature", geometry: f.geometry, properties: props });
    const c = centroid(f.geometry);
    out.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { ...props, kind: "pin" } });
    if (uncertainty && f.uncertaintyM > 30) out.push({ type: "Feature", geometry: { type: "Polygon", coordinates: circlePolygon(c, f.uncertaintyM) }, properties: { ...props, kind: "uncertainty" } });
  }
  return { type: "FeatureCollection" as const, features: out };
}

export default function MapView(p: MapProps) {
  const { tr } = useTr();
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const cb = useRef(p); cb.current = p;
  const [ready, setReady] = useState(0);
  const [status, setStatus] = useState<"loading" | "online" | "offline" | "failed">("loading");

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const [ml, { style, online }] = await Promise.all([import("maplibre-gl"), baseStyle()]);
        if (dead || !el.current) return;
        ml.setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
        const m = new ml.Map({
          container: el.current, style, center: cb.current.center, zoom: cb.current.zoom, maxPitch: 70,
          attributionControl: { compact: true, customAttribution: cb.current.attribution ?? "© OpenStreetMap contributors" },
          canvasContextAttributes: { preserveDrawingBuffer: true },
        });
        map.current = m;
        m.addControl(new ml.NavigationControl({ visualizePitch: true }), "top-right");
        m.addControl(new ml.ScaleControl(), "bottom-left");
        m.on("load", () => {
          if (dead) return;
          const empty = { type: "FeatureCollection" as const, features: [] };
          m.addSource("modern", { type: "geojson", data: empty });
          m.addLayer({ id: "m-water", type: "fill", source: "modern", filter: ["==", ["get", "kind"], "water"], paint: { "fill-color": "#1d4e79", "fill-opacity": 0.6 } });
          m.addLayer({ id: "m-bld", type: "fill", source: "modern", filter: ["==", ["get", "kind"], "building"], paint: { "fill-color": "#6b7280", "fill-opacity": 0.35 } });
          m.addLayer({ id: "m-road", type: "line", source: "modern", filter: ["in", ["get", "kind"], ["literal", ["road", "rail", "waterway"]]], paint: { "line-color": ["match", ["get", "kind"], "waterway", "#2f6f9f", "rail", "#9ca3af", "#4b5563"], "line-width": 1 } });
          m.addSource("features", { type: "geojson", data: empty });
          m.addLayer({ id: "f-unc", type: "line", source: "features", filter: ["==", ["get", "kind"], "uncertainty"], paint: { "line-color": "#e59f5a", "line-width": 1, "line-dasharray": [2, 3], "line-opacity": 0.7 } });
          m.addLayer({ id: "f-fill", type: "fill", source: "features", filter: ["==", ["get", "kind"], "shape"], paint: { "fill-color": ["case", ["get", "lost"], "#927650", "#c9a66b"], "fill-opacity": ["case", ["get", "selected"], 0.55, 0.28] } });
          m.addLayer({ id: "f-line", type: "line", source: "features", filter: ["==", ["get", "kind"], "shape"], paint: { "line-color": "#f3ebd9", "line-width": 1.5 } });
          m.addLayer({ id: "f-pin", type: "circle", source: "features", filter: ["==", ["get", "kind"], "pin"], paint: {
            "circle-radius": ["case", ["get", "selected"], 10, 6.5],
            // hollow ring = lost, so status does not depend on colour alone
            "circle-color": ["case", ["get", "lost"], "rgba(12,17,27,0.6)", "#c9a66b"],
            "circle-stroke-color": ["case", ["get", "selected"], "#38bdf8", ["get", "lost"], "#e59f5a", "#f3ebd9"], "circle-stroke-width": ["case", ["get", "lost"], 3, 1.5] } });
          if (online) m.addLayer({ id: "f-label", type: "symbol", source: "features", filter: ["==", ["get", "kind"], "pin"], layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1.3], "text-anchor": "top" }, paint: { "text-color": "#f3ebd9", "text-halo-color": "#0c111b", "text-halo-width": 1.5 } });
          m.addSource("marks", { type: "geojson", data: empty });
          m.addLayer({ id: "marks", type: "circle", source: "marks", paint: { "circle-radius": 7, "circle-color": "#38bdf8", "circle-stroke-color": "#0c111b", "circle-stroke-width": 2 } });
          if (online) m.addLayer({ id: "marks-label", type: "symbol", source: "marks", layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, -1.4] }, paint: { "text-color": "#38bdf8", "text-halo-color": "#0c111b", "text-halo-width": 2 } });
          setReady((n) => n + 1); setStatus(online ? "online" : "offline");
          cb.current.onReady?.(m);
        });
        m.on("click", (e) => {
          const hit = m.getLayer("f-pin") ? m.queryRenderedFeatures(e.point, { layers: ["f-pin", "f-fill"] })[0] : undefined;
          if (hit && !cb.current.onPick) cb.current.onSelect?.(String(hit.properties.id));
          cb.current.onPick?.(e.lngLat.lng, e.lngLat.lat);
        });
      } catch (e) { console.error(e); setStatus("failed"); }
    })();
    return () => { dead = true; map.current?.remove(); map.current = null; };
  }, []);

  useEffect(() => { map.current?.easeTo({ center: p.center, zoom: p.zoom, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900 }); }, [p.center[0], p.center[1], p.zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    (m.getSource("features") as GeoJSONSource).setData(toData(p.features ?? [], p.year ?? 2026, p.selectedId, p.showUncertainty ?? true));
  }, [ready, p.features, p.year, p.selectedId, p.showUncertainty]);

  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    (m.getSource("marks") as GeoJSONSource).setData({ type: "FeatureCollection", features: (p.markers ?? []).map((k) => ({ type: "Feature", geometry: { type: "Point", coordinates: [k.lon, k.lat] }, properties: { label: k.label } })) });
  }, [ready, p.markers]);

  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    (m.getSource("modern") as GeoJSONSource).setData(p.modernUrl ? p.modernUrl : { type: "FeatureCollection", features: [] });
  }, [ready, p.modernUrl]);

  // raster overlays sit under the feature layers, in array order
  const overlayIds = useRef<string[]>([]);
  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    const wanted = p.overlays ?? [];
    for (const id of overlayIds.current.filter((i) => !wanted.some((o) => o.id === i))) { m.removeLayer(id); m.removeSource(id); }
    for (const o of wanted) {
      const coordinates = o.corners as [[number, number], [number, number], [number, number], [number, number]];
      const src = m.getSource(o.id) as ImageSource | undefined;
      if (!src) {
        m.addSource(o.id, { type: "image", url: o.url, coordinates });
        m.addLayer({ id: o.id, type: "raster", source: o.id, paint: { "raster-resampling": o.pixelated ? "nearest" : "linear", "raster-fade-duration": 0 } }, "m-water");
      } else if (src.url !== o.url) src.updateImage({ url: o.url, coordinates });
      m.setPaintProperty(o.id, "raster-opacity", o.opacity);
      m.moveLayer(o.id, "m-water");
    }
    overlayIds.current = wanted.map((o) => o.id);
  }, [ready, p.overlays]);

  return (
    <div className="relative">
      <div ref={el} role="region" aria-label={p.label ?? tr("Interactive map", "Peta interaktif")} className={p.className ?? "h-[60vh] min-h-80 w-full overflow-hidden rounded-xl"} data-testid="map" data-status={status} />
      {status === "loading" && <p className="note absolute left-3 top-3 rounded bg-ink/90 px-2 py-1" role="status">{tr("Loading map…", "Memuat peta…")}</p>}
      {status === "offline" && <p className="note absolute left-3 top-3 max-w-[70%] rounded bg-ink/90 px-2 py-1" role="status">{tr("Online basemap unreachable: showing bundled layers only.", "Peta dasar daring tidak terjangkau: hanya lapisan bawaan yang tampil.")}</p>}
      {status === "failed" && <p className="card absolute inset-3 text-sm" role="alert">{tr("The interactive map could not start (WebGL may be unavailable). Feature lists and sources below still work.", "Peta interaktif gagal dimuat (WebGL mungkin tidak tersedia). Daftar objek dan sumber tetap bisa dipakai.")}</p>}
    </div>
  );
}
