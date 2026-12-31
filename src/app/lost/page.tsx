"use client";
import { useMemo, useState } from "react";
import MapView from "@/components/MapView";
import Inspector from "@/components/Inspector";
import { CityPicker, FeatureList, useCity } from "@/components/common";
import { Page, useQuery, useTr } from "@/components/ui";
import { CITIES, cityFeatures } from "@/lib/data";
import { centroid } from "@/lib/geo";
import type { HistoricFeature, Status } from "@/lib/types";

const FILTERS: [Status | "documented", string, string][] = [
  ["visible", "Visible today", "Terlihat saat ini"], ["documented", "Historically documented", "Terdokumentasi sejarah"], ["demolished", "Demolished", "Dibongkar"],
  ["relocated", "Relocated", "Dipindahkan"], ["renamed", "Renamed", "Berganti nama"], ["uncertain", "Location uncertain", "Lokasi belum pasti"],
];
/** A year shortly before the loss, so the lost feature is inside its documented interval. */
const yearOf = (f: HistoricFeature | null) => (!f ? 2026 : f.end ? Math.max(f.start?.year ?? 0, f.end.year - 6) : f.status.includes("demolished") ? f.lastDocumented : 2026);

export default function Lost() {
  const { tr } = useTr();
  const [city, setCity] = useCity();
  const [sel, setSel] = useQuery("feature", "");
  const [on, setOn] = useState<string[]>(["demolished"]);
  const all = useMemo(() => cityFeatures(city), [city]);
  const items = useMemo(() => all.filter((f) => on.some((k) => k === "documented" || f.status.includes(k as Status))), [all, on]);
  const feature = all.find((f) => f.id === sel) ?? null;
  // draw lost features regardless of year on this page
  const drawn = useMemo(() => items.map((f) => ({ ...f, start: { year: 0, precision: "year" as const }, end: null, lastDocumented: 9999 })), [items]);
  return (
    <Page title={tr("Lost World", "Dunia yang Hilang")} intro={tr("Places that were demolished, replaced or renamed. A reason is shown only when a source states one.", "Tempat yang dibongkar, diganti, atau berganti nama. Sebab hanya ditampilkan bila disebut sumber.")}>
      <div className="mb-3 flex flex-wrap gap-3"><CityPicker city={city} onChange={(c) => { setCity(c); setSel(""); }} /></div>
      <fieldset className="mb-3 flex flex-wrap gap-2"><legend className="sr-only">{tr("Filters", "Saringan")}</legend>
        {FILTERS.map(([k, en, id]) => <button key={k} className="btn" aria-pressed={on.includes(k)} onClick={() => setOn(on.includes(k) ? on.filter((x) => x !== k) : [...on, k])}>{tr(en, id)} ({all.filter((f) => k === "documented" || f.status.includes(k as Status)).length})</button>)}
      </fieldset>
      <div className="grid gap-3 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-2">
          <MapView center={feature ? centroid(feature.geometry) : CITIES[city].center} zoom={feature ? 15 : 12.8} features={drawn} year={2026} selectedId={sel || null} onSelect={setSel} modernUrl={`/data/${city}/modern.geojson`} />
          <p className="note">{tr("Hollow orange ring = lost. Dashed circle = location uncertainty; the true position may be anywhere inside it.", "Cincin oranye kosong = hilang. Lingkaran putus-putus = ketidakpastian; posisi sebenarnya bisa di mana saja di dalamnya.")}</p>
        </div>
        <div className="space-y-2">
          <FeatureList items={items} year={yearOf(feature)} selectedId={sel || null} onSelect={setSel} />
          <Inspector feature={feature} year={yearOf(feature)} />
        </div>
      </div>
    </Page>
  );
}
