"use client";
import { useEffect, useMemo, useState } from "react";
import MapView, { type Overlay } from "@/components/MapView";
import Scene3D from "@/components/Scene3D";
import TimeControl, { EPOCHS, nearestEpoch } from "@/components/TimeControl";
import Inspector from "@/components/Inspector";
import { CityPicker, FeatureList, SaveView, useCity } from "@/components/common";
import { Page, Toggle, useQuery, useTr } from "@/components/ui";
import { CITIES, cityEvents, cityFeatures } from "@/lib/data";
import { download, downloadText, toCSV, toGeoJSON } from "@/lib/export";
import { presenceAt, isShown } from "@/lib/temporal";
import { loadLandCover, CLASS_META } from "@/lib/landcover";
import type { LandCover } from "@/lib/types";
import type { Map as MLMap } from "maplibre-gl";

export default function TimeMachine() {
  const { tr } = useTr();
  const [city, setCity] = useCity();
  const [yearQ, setYearQ] = useQuery("year", "1910");
  const year = Math.min(2026, Math.max(1650, Math.round(+yearQ) || 1910));
  const [sel, setSel] = useQuery("feature", "");
  const [view, setView] = useQuery("view", "map");
  const [sat, setSat] = useState<"off" | "rgb" | "class">("off");
  const [opacity, setOpacity] = useState(0.8);
  const [modern, setModern] = useState(true);
  const [uncertainty, setUncertainty] = useState(true);
  const [onTop, setOnTop] = useState<"sat" | "class">("sat");
  const [lc, setLc] = useState<LandCover | null>(null);
  const [map, setMap] = useState<MLMap | null>(null);
  const features = useMemo(() => cityFeatures(city), [city]);
  const events = useMemo(() => cityEvents(city), [city]);
  const feature = features.find((f) => f.id === sel) ?? null;
  const epoch = nearestEpoch(year);
  const exact = year >= epoch[1] && year <= epoch[2];
  useEffect(() => { setLc(null); loadLandCover(city).then(setLc).catch(() => setLc(null)); }, [city]);

  const overlays = useMemo<Overlay[]>(() => {
    if (!lc || sat === "off") return [];
    const rgb: Overlay = { id: "sat-rgb", url: `/data/${city}/rgb_${epoch[0]}.png`, corners: lc.corners, opacity };
    const cls: Overlay = { id: "sat-class", url: `/data/${city}/class_${epoch[0]}.png`, corners: lc.corners, opacity: sat === "class" ? opacity : 0, pixelated: true };
    if (sat === "rgb") return [rgb];
    return onTop === "class" ? [rgb, cls] : [cls, rgb];
  }, [lc, sat, city, epoch, opacity, onTop]);
  const listed = features.filter((f) => isShown(presenceAt(f, year)));

  return (
    <Page title={tr("Time Machine", "Mesin Waktu")} intro={tr("The viewpoint stays put while the year changes. Only features with a record covering that year are drawn.", "Sudut pandang tetap saat tahun berganti. Hanya objek yang punya catatan untuk tahun itu yang digambar.")}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <CityPicker city={city} onChange={(c) => { setCity(c); setSel(""); }} />
        <Toggle label={tr("View", "Tampilan")} value={view === "3d" ? "3d" : "map"} onChange={setView} options={[["map", tr("Map", "Peta")], ["3d", "3D"]]} />
        <SaveView title={`${CITIES[city].name} ${year}`} />
      </div>
      <TimeControl year={year} onChange={(y) => setYearQ(String(y))} events={events} features={features} />
      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-2">
          {view === "3d" ? <Scene3D city={city} year={year} selectedId={sel || null} onSelect={setSel} showModern={modern} /> : (
            <MapView center={CITIES[city].center} zoom={CITIES[city].zoom} features={features} year={year} selectedId={sel || null} onSelect={setSel}
              overlays={overlays} showUncertainty={uncertainty} modernUrl={modern ? `/data/${city}/modern.geojson` : null} onReady={setMap}
              attribution={"© OpenStreetMap contributors · Landsat: USGS"} />
          )}
          <details className="card" open>
            <summary className="label cursor-pointer">{tr("Layers", "Lapisan")}</summary>
            <div className="mt-2 space-y-2">
              <label className="note flex items-center gap-2"><input type="checkbox" checked={modern} onChange={(e) => setModern(e.target.checked)} />{tr("Present-day buildings, roads, water (historic core only; not historical)", "Bangunan, jalan, air masa kini (hanya inti kota lama; bukan data sejarah)")}</label>
              <label className="note flex items-center gap-2"><input type="checkbox" checked={uncertainty} onChange={(e) => setUncertainty(e.target.checked)} />{tr("Location uncertainty circles", "Lingkaran ketidakpastian lokasi")}</label>
              <div className="flex flex-wrap items-center gap-2">
                <span className="note">{tr("Satellite", "Satelit")}</span>
                <Toggle label={tr("Satellite layer", "Lapisan satelit")} value={sat} onChange={setSat} options={[["off", tr("Off", "Mati")], ["rgb", tr("Imagery", "Citra")], ["class", tr("Land cover", "Tutupan lahan")]]} />
              </div>
              {sat !== "off" && <>
                <label className="note flex items-center gap-2">{tr("Opacity", "Opasitas")} <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(+e.target.value)} /></label>
                {sat === "class" && <button className="btn" onClick={() => setOnTop(onTop === "class" ? "sat" : "class")}>⇅ {tr("Layer order", "Urutan lapisan")}: {onTop === "class" ? tr("land cover on top", "tutupan di atas") : tr("imagery on top", "citra di atas")}</button>}
                <p className="note" role="status">{exact ? tr(`Showing the ${epoch[0]} composite.`, `Menampilkan komposit ${epoch[0]}.`) : tr(`No imagery for ${year}. Showing the nearest observation, ${epoch[0]} — it does not depict ${year}.`, `Tidak ada citra untuk ${year}. Ditampilkan observasi terdekat, ${epoch[0]} — bukan gambaran ${year}.`)}
                  {lc && lc.epochs.find((e) => e.epoch === epoch[0])?.reliable === false && " ⚠ " + tr("This period's composite is hazy and less reliable.", "Komposit periode ini berkabut dan kurang andal.")}</p>
                {sat === "class" && <p className="note">{Object.values(CLASS_META).map((m) => <span key={m.en} className="mr-3"><span style={{ color: m.color }}>■</span> {m.pattern} {tr(m.en, m.id)}</span>)}</p>}
              </>}
              <div className="flex flex-wrap gap-2">
                {view !== "3d" && <button className="btn" disabled={!map} onClick={() => {
                  const src = map!.getCanvas(), c = document.createElement("canvas"); c.width = src.width; c.height = src.height + 56;
                  const x = c.getContext("2d")!; x.fillStyle = "#0c111b"; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0);
                  x.fillStyle = "#f3ebd9"; x.font = "16px sans-serif"; x.fillText(`TIME LAYERS · ${CITIES[city].name} · ${year} · classes A–D mixed, see feature records`, 10, src.height + 22);
                  x.fillText(`© OpenStreetMap contributors (ODbL)${sat !== "off" ? ` · Landsat ${epoch[0]} courtesy USGS` : ""} · OpenFreeMap © OpenMapTiles`, 10, src.height + 44);
                  c.toBlob((b) => b && download(`timelayers-${city}-${year}.png`, b));
                }}>⤓ {tr("Map screenshot", "Tangkapan peta")}</button>}
                <button className="btn" onClick={() => downloadText(`timelayers-${city}-${year}.geojson`, JSON.stringify(toGeoJSON(listed), null, 2), "application/geo+json")}>⤓ GeoJSON</button>
                <button className="btn" onClick={() => downloadText(`timelayers-${city}-timeline.csv`, toCSV([["year", "precision", "title", "description", "sources"], ...events.map((e) => [e.year, e.precision, tr(e.title), tr(e.text), e.sources.join(" ")])]), "text/csv")}>⤓ {tr("Timeline CSV", "Linimasa CSV")}</button>
              </div>
            </div>
          </details>
        </div>
        <div className="space-y-2">
          <FeatureList items={listed} year={year} selectedId={sel || null} onSelect={setSel} />
          <Inspector feature={feature} year={year} />
        </div>
      </div>
    </Page>
  );
}
