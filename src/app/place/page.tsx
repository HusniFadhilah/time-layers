"use client";
import { useMemo, useState } from "react";
import MapView from "@/components/MapView";
import Inspector, { SourceList } from "@/components/Inspector";
import { CityPicker, FeatureList, SaveView, useCity } from "@/components/common";
import { Page, Toggle, useQuery, useTr, FACT_KIND, Badge } from "@/components/ui";
import { CITIES, cityEvents, cityFeatures } from "@/lib/data";
import { centroid } from "@/lib/geo";

const CATS = { founding: ["Founding", "Pendirian"], transport: ["Transport", "Transportasi"], building: ["Building", "Pembangunan"], demolition: ["Demolition", "Pembongkaran"], disaster: ["Disaster", "Bencana"], political: ["Political", "Politik"], heritage: ["Heritage", "Cagar budaya"] } as const;

export default function Place() {
  const { tr } = useTr();
  const [city, setCity] = useCity();
  const [sel, setSel] = useQuery("feature", "");
  const [order, setOrder] = useState<"time" | "space">("time");
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const features = useMemo(() => cityFeatures(city), [city]);
  const feature = features.find((f) => f.id === sel) ?? null;
  const events = cityEvents(city).filter((e) => cat === "all" || e.category === cat);
  const found = features.filter((f) => [f.name, ...f.historicalNames, tr(f.function)].join(" ").toLowerCase().includes(q.toLowerCase()));
  return (
    <Page title={tr("Location Explorer · Location Memory", "Penjelajah Lokasi · Memori Lokasi")} intro={tr("Historical names, uses, changes and events, each with its sources. No community or oral-history entries are bundled.", "Nama lama, fungsi, perubahan, dan peristiwa, masing-masing dengan sumber. Tidak ada entri komunitas atau sejarah lisan bawaan.")}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <CityPicker city={city} onChange={(c) => { setCity(c); setSel(""); }} />
        <Toggle label={tr("Arrange by", "Susun menurut")} value={order} onChange={setOrder} options={[["time", tr("Chronology", "Kronologi")], ["space", tr("Place", "Tempat")]]} />
        <SaveView title={`${CITIES[city].name} · ${feature?.name ?? tr("memory", "memori")}`} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-3">
          <MapView center={feature ? centroid(feature.geometry) : CITIES[city].center} zoom={feature ? 15.5 : CITIES[city].zoom} features={features}
            year={feature?.end ? feature.end.year - 6 : 2026} selectedId={sel || null} onSelect={setSel} modernUrl={`/data/${city}/modern.geojson`} className="h-[42vh] min-h-72 w-full overflow-hidden rounded-xl" />
          {order === "time" ? (
            <section aria-label={tr("Chronology", "Kronologi")}>
              <select className="field mb-2" value={cat} onChange={(e) => setCat(e.target.value)} aria-label={tr("Category", "Kategori")}>
                <option value="all">{tr("All categories", "Semua kategori")}</option>
                {Object.entries(CATS).map(([k, [en, id]]) => <option key={k} value={k}>{tr(en, id)}</option>)}
              </select>
              <ol className="space-y-2 border-l border-gold/40 pl-4">
                {events.map((e) => (
                  <li key={e.id} className="card">
                    <p className="label">{e.year}{e.precision === "decade" ? "s" : ""} · {tr(CATS[e.category][0], CATS[e.category][1])} · {tr(FACT_KIND[e.kind])}</p>
                    <h3 className="text-lg">{tr(e.title)}</h3><p className="note">{tr(e.text)}</p>
                    <Badge e={e.kind === "official" || e.kind === "scholarly" ? "A" : "D"} />
                    <div className="mt-1"><SourceList ids={e.sources} /></div>
                    {e.featureId && <button className="btn mt-1" onClick={() => setSel(e.featureId!)}>{tr("Show place", "Tampilkan tempat")}</button>}
                  </li>
                ))}
              </ol>
            </section>
          ) : (
            <section>
              <input className="field mb-2 w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search names, old names or uses", "Cari nama, nama lama, atau fungsi")} aria-label={tr("Search features", "Cari objek")} />
              <FeatureList items={found} year={2026} selectedId={sel || null} onSelect={setSel} />
            </section>
          )}
        </div>
        <Inspector feature={feature} year={2026} />
      </div>
    </Page>
  );
}
