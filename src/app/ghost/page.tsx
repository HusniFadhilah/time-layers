"use client";
import { useMemo, useState } from "react";
import Scene3D from "@/components/Scene3D";
import Inspector from "@/components/Inspector";
import { CityPicker, FeatureList, SaveView, useCity } from "@/components/common";
import { Page, useQuery, useTr } from "@/components/ui";
import { cityFeatures } from "@/lib/data";
import { presenceAt, isShown } from "@/lib/temporal";

export default function Ghost() {
  const { tr } = useTr();
  const [city, setCity] = useCity();
  const [sel, setSel] = useQuery("feature", "");
  const [opacity, setOpacity] = useState(0.45);
  const [year, setYear] = useState<number | null>(null);
  const [modern, setModern] = useState(true);
  const all = useMemo(() => cityFeatures(city), [city]);
  const lost = all.filter((f) => f.status.includes("demolished") && f.type !== "district");
  const y = year ?? (city === "semarang" ? 1910 : city === "yogyakarta" ? 1860 : 1800);
  const shown = lost.filter((f) => isShown(presenceAt(f, y)));
  const feature = all.find((f) => f.id === sel) ?? null;
  return (
    <Page title={tr("Ghost Architecture", "Arsitektur Bayangan")} intro={tr("Lost structures as translucent volumes over today's footprints. The volumes mark presence and rough place. They are not measured drawings.", "Bangunan hilang sebagai volume tembus pandang di atas tapak masa kini. Volume menandai keberadaan dan perkiraan tempat, bukan gambar ukur.")}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <CityPicker city={city} onChange={(c) => { setCity(c); setSel(""); setYear(null); }} />
        <label className="note flex items-center gap-2">{tr("Ghost opacity", "Opasitas bayangan")} <input className="!w-32" type="range" min={0.1} max={0.9} step={0.05} value={opacity} onChange={(e) => setOpacity(+e.target.value)} /></label>
        <label className="note flex items-center gap-2">{tr("Year", "Tahun")} <b className="font-mono text-base">{y}</b><input className="!w-40" type="range" min={1650} max={2026} value={y} onChange={(e) => setYear(+e.target.value)} /></label>
        <label className="note flex items-center gap-2"><input type="checkbox" checked={modern} onChange={(e) => setModern(e.target.checked)} />{tr("Today's buildings", "Bangunan masa kini")}</label>
        <SaveView title={`Ghost ${city} ${y}`} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_24rem]">
        <Scene3D city={city} year={y} selectedId={sel || null} onSelect={setSel} ghostOpacity={opacity} showModern={modern} lostOnly />
        <div className="space-y-2">
          <p className="note">{shown.length} / {lost.length} {tr("lost structures existed in this year", "bangunan hilang ada pada tahun ini")}</p>
          <FeatureList items={lost} year={y} selectedId={sel || null} onSelect={(id) => { setSel(id); const f = lost.find((x) => x.id === id); if (f && !isShown(presenceAt(f, y))) setYear(f.end ? f.end.year - 6 : f.lastDocumented); }} />
          <Inspector feature={feature} year={y} />
        </div>
      </div>
    </Page>
  );
}
