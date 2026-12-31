"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import PanZoom, { HOME, type View } from "@/components/PanZoom";
import { CityPicker, SaveView, useCity } from "@/components/common";
import { Page, useTr, Badge } from "@/components/ui";
import { CITIES, cityFeatures } from "@/lib/data";
import { centroid } from "@/lib/geo";
import { downloadText, composeImage, saveCanvas, toCSV } from "@/lib/export";
import { loadGrid, loadLandCover, toGrid, lonLatToCell, type GridFile } from "@/lib/landcover";
import { BUILT, WATER, TREE, type Grid, type Points, type ScenarioParams, type ScenarioResult } from "@/lib/scenario";
import type { WorkerRequest, WorkerResponse } from "@/lib/scenario.worker";

type Id = "baseline" | "green" | "heritage" | "transit";
const NAMES: Record<Id, [string, string]> = { baseline: ["A · Baseline", "A · Dasar"], green: ["B · Green City", "B · Kota Hijau"], heritage: ["C · Heritage Preservation", "C · Pelestarian Cagar"], transit: ["D · Transit-Oriented", "D · Berorientasi Transit"] };
const PRESET: Record<Id, Pick<ScenarioParams, "greenProtection" | "transitWeight" | "heritageRadiusM" | "avoidFlood">> = {
  baseline: { greenProtection: 0, transitWeight: 0.3, heritageRadiusM: 0, avoidFlood: false },
  green: { greenProtection: 0.9, transitWeight: 0.5, heritageRadiusM: 0, avoidFlood: true },
  heritage: { greenProtection: 0.3, transitWeight: 0.3, heritageRadiusM: 600, avoidFlood: false },
  transit: { greenProtection: 0.3, transitWeight: 2.5, heritageRadiusM: 0, avoidFlood: false },
};

function paint(c: HTMLCanvasElement, g: Grid, r: ScenarioResult) {
  c.width = g.width; c.height = g.height;
  const x = c.getContext("2d")!, img = x.createImageData(g.width, g.height);
  for (let i = 0; i < r.cover.length; i++) {
    const v = r.cover[i];
    let rgb = v === WATER ? [37, 99, 235] : v === TREE ? [22, 130, 60] : v === BUILT ? [128, 118, 104] : v ? [190, 200, 100] : [0, 0, 0];
    if (r.added[i]) rgb = [139, 92, 246];
    if (r.flooded[i] && (i + ((i / g.width) | 0)) % 2) rgb = [56, 189, 248];
    img.data.set([...rgb, 255], i * 4);
  }
  x.putImageData(img, 0, 0);
}
function Canvas({ g, r, onRef, label }: { g: Grid; r: ScenarioResult; onRef: (c: HTMLCanvasElement | null) => void; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (ref.current) { paint(ref.current, g, r); onRef(ref.current); } }, [g, r, onRef]);
  return <canvas ref={ref} role="img" aria-label={label} className="pixel h-full w-full" />;
}

export default function Future() {
  const { tr } = useTr();
  const [city, setCity] = useCity();
  const [gf, setGf] = useState<GridFile | null>(null);
  const [baseEpoch, setBaseEpoch] = useState("");
  const [err, setErr] = useState(false);
  const [view, setView] = useState<View>(HOME);
  const [population, setPop] = useState(0.8), [landPer, setLandPer] = useState(120), [base, setBase] = useState(1.8);
  const [years, setYears] = useState(25), [water, setWater] = useState(0), [infra, setInfra] = useState(1), [seed, setSeed] = useState(7);
  const [presets, setPresets] = useState(PRESET);
  const canvases = useRef<Record<string, HTMLCanvasElement | null>>({});
  const refs = useMemo(() => Object.fromEntries((Object.keys(NAMES) as Id[]).map((id) => [id, (c: HTMLCanvasElement | null) => { canvases.current[id] = c; }])) as Record<Id, (c: HTMLCanvasElement | null) => void>, []);
  useEffect(() => {
    setGf(null); setErr(false);
    Promise.all([loadGrid(city), loadLandCover(city)]).then(([g, l]) => { setBaseEpoch(l.epochs[l.epochs.length - 1].epoch); setGf(g); }).catch(() => setErr(true));
  }, [city]);

  const grid = useMemo(() => (gf && baseEpoch ? toGrid(gf, baseEpoch) : null), [gf, baseEpoch]);
  const points = useMemo<Points | null>(() => {
    if (!gf) return null;
    const present = cityFeatures(city).filter((f) => !f.status.includes("demolished"));
    const cell = (f: (typeof present)[number]) => lonLatToCell(gf, ...centroid(f.geometry));
    return { transit: present.filter((f) => f.type === "station").map(cell), heritage: present.filter((f) => f.type !== "station" && f.type !== "district").map(cell) };
  }, [gf, city]);
  // the population helper only suggests a rate; the user decides whether to apply it
  const popRate = (population * 1e6 * 0.01 * landPer) / 1e6; // 1 % of the slider population per year × m² per person
  const rate = Math.round(base * infra * 100) / 100;
  const [results, setResults] = useState<Record<Id, ScenarioResult> | null>(null);
  const [busy, setBusy] = useState(false);
  const worker = useRef<Worker | null>(null);
  const request = useRef(0);
  useEffect(() => {
    const w = new Worker(new URL("../../lib/scenario.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<WorkerResponse>) => { if (e.data.n === request.current) { setResults(e.data.results as Record<Id, ScenarioResult>); setBusy(false); } };
    w.onerror = () => { setErr(true); setBusy(false); };
    worker.current = w;
    return () => { w.terminate(); worker.current = null; };
  }, []);
  useEffect(() => { request.current++; setResults(null); }, [city]);
  useEffect(() => {
    if (!grid || !points || !worker.current) return;
    const n = ++request.current; setBusy(true);
    // short delay so that dragging a slider does not queue a run for every step
    const t = setTimeout(() => worker.current?.postMessage({ n, grid, points, params: (Object.keys(NAMES) as Id[]).map((id) => ({ id, rateKm2PerYear: rate, years, waterLevelM: water, seed, ...presets[id] })) } satisfies WorkerRequest), 150);
    return () => clearTimeout(t);
  }, [grid, points, rate, years, water, seed, presets]);

  const ind: [keyof ScenarioResult["indicators"], string, string, number][] = [
    ["builtKm2", "Built/bare area (km²)", "Luas terbangun/terbuka (km²)", 1], ["newBuiltKm2", "New built (km²)", "Terbangun baru (km²)", 1], ["treeKm2", "Tree cover left (km²)", "Sisa tutupan pohon (km²)", 1],
    ["treeLostKm2", "Tree cover lost (km²)", "Pohon hilang (km²)", 1], ["meanTransitDistanceM", "Mean distance of built cells to a station (m)", "Rata-rata jarak sel terbangun ke stasiun (m)", 0],
    ["newNearTransitPct", "New built within 800 m of a station (%)", "Terbangun baru dalam 800 m dari stasiun (%)", 0], ["heritageBufferBuiltKm2", "Built within 300 m of heritage (km²)", "Terbangun dalam 300 m dari cagar (km²)", 2],
    ["floodedBuiltKm2", "Built below water level (km²)", "Terbangun di bawah muka air (km²)", 2], ["unmetKm2", "Demand not placed (km²)", "Permintaan tak tertampung (km²)", 1],
  ];
  const slider = (label: string, v: number, set: (n: number) => void, min: number, max: number, step: number, unit = "") => (
    <label className="note block">{label}: <b className="font-mono text-ivory">{v}{unit}</b><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} /></label>
  );
  const params = { city, baseEpoch, rateKm2PerYear: rate, years, waterLevelM: water, seed, scenarios: presets, evidenceClass: "E", note: "Conditional scenario output, not a forecast." };

  return (
    <Page title={tr("Future Layers", "Lapisan Masa Depan")} intro={tr("Four conditional futures from one simple cellular model. They show what follows from the assumptions you set, not what will happen.", "Empat masa depan bersyarat dari satu model sel sederhana. Yang ditampilkan adalah akibat asumsi Anda, bukan apa yang akan terjadi.")}>
      <p className="card mb-3 border-violet text-sm"><Badge e="E" /> {tr("Speculative. Do not use for planning, investment or safety decisions.", "Spekulatif. Jangan dipakai untuk perencanaan, investasi, atau keputusan keselamatan.")}</p>
      <div className="mb-3 flex flex-wrap items-center gap-3"><CityPicker city={city} onChange={setCity} /><SaveView title={`Futures ${CITIES[city].name}`} /></div>
      <div className="card mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {slider(tr("Development rate", "Laju pembangunan"), base, setBase, 0, 5, 0.1, " km²/yr")}
        {slider(tr("Infrastructure multiplier on that rate", "Pengali infrastruktur"), infra, setInfra, 0.5, 2, 0.1, "×")}
        {slider(tr("Years ahead", "Tahun ke depan"), years, setYears, 5, 50, 5)}
        {slider(tr("Flood test: water level above elevation datum", "Uji banjir: muka air di atas datum"), water, setWater, 0, 5, 0.5, " m")}
        {slider(tr("Random seed", "Benih acak"), seed, setSeed, 1, 50, 1)}
        <div className="note">{tr("Population helper: at", "Bantuan penduduk: dengan")}
          <input className="field mx-1 !w-20" type="number" min={0} max={20} step={0.1} value={population} onChange={(e) => setPop(+e.target.value)} aria-label={tr("Population in millions", "Penduduk (juta)")} />{tr("million residents, 1% growth and", "juta jiwa, pertumbuhan 1% dan")}
          <input className="field mx-1 !w-20" type="number" min={20} max={500} value={landPer} onChange={(e) => setLandPer(+e.target.value)} aria-label="m² per person" />m²/{tr("person", "orang")} ≈ {popRate.toFixed(2)} km²/yr. <button className="btn" onClick={() => setBase(Math.min(5, Math.round(popRate * 10) / 10))}>{tr("Use as rate", "Pakai sebagai laju")}</button></div>
      </div>
      <details className="card mb-3"><summary className="label cursor-pointer">{tr("Policy settings per scenario", "Pengaturan kebijakan per skenario")}</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{(Object.keys(NAMES) as Id[]).map((id) => {
          const p = presets[id], set = (patch: Partial<typeof p>) => setPresets({ ...presets, [id]: { ...p, ...patch } });
          return <fieldset key={id}><legend className="text-sm">{tr(...NAMES[id])}</legend>
            {slider(tr("Protected tree cover", "Pohon dilindungi"), p.greenProtection, (v) => set({ greenProtection: v }), 0, 1, 0.1)}
            {slider(tr("Pull toward stations", "Tarikan ke stasiun"), p.transitWeight, (v) => set({ transitWeight: v }), 0, 3, 0.1)}
            {slider(tr("No-build radius around heritage", "Radius bebas bangun cagar"), p.heritageRadiusM, (v) => set({ heritageRadiusM: v }), 0, 1500, 100, " m")}
            <label className="note flex items-center gap-1"><input type="checkbox" checked={p.avoidFlood} onChange={(e) => set({ avoidFlood: e.target.checked })} />{tr("No building below water level", "Larang bangun di bawah muka air")}</label>
          </fieldset>;
        })}</div>
      </details>
      {err && <p className="card" role="alert">{tr("Data could not be loaded.", "Data gagal dimuat.")}</p>}
      {(busy || !results) && !err && <p className="note" role="status">{tr("Running scenarios…", "Menjalankan skenario…")}</p>}
      {results && grid && <>
        <div className="grid gap-3 sm:grid-cols-2" data-testid="futures">{(Object.keys(NAMES) as Id[]).map((id) => (
          <figure key={id}><figcaption className="label">{tr(...NAMES[id])}</figcaption>
            <PanZoom view={view} onChange={setView} label={tr(...NAMES[id])} aspect={grid.width / grid.height}><Canvas g={grid} r={results[id]} onRef={refs[id]} label={tr(...NAMES[id])} /></PanZoom></figure>
        ))}</div>
        <p className="note mt-2"><span style={{ color: "#8b5cf6" }}>■</span> {tr("new in scenario", "baru dalam skenario")} · <span style={{ color: "#807668" }}>■</span> {tr("built/bare now", "terbangun kini")} · <span style={{ color: "#38bdf8" }}>▚</span> {tr("below chosen water level and connected to water", "di bawah muka air terpilih dan terhubung ke air")}. {tr("Base map", "Peta dasar")}: {baseEpoch}.</p>
        {(results.transit.indicators.newNearTransitPct ?? 0) < 5 && <p className="card mt-3 text-sm" role="note">{tr("C and D differ little from A here: land near the listed stations and heritage sites is already largely built, so those policies have almost nothing to act on. Read that as a limit of this model and its few reference points, not as proof that such policies do not matter.", "Di sini C dan D hampir tidak berbeda dari A: lahan dekat stasiun dan situs cagar yang tercatat sudah sebagian besar terbangun, jadi kebijakan itu nyaris tidak punya ruang bekerja. Anggap ini keterbatasan model dan titik acuannya yang sedikit, bukan bukti bahwa kebijakan tersebut tidak berarti.")}</p>}
        <div className="card mt-3 overflow-x-auto"><table data-testid="indicators"><thead><tr><th>{tr("Indicator", "Indikator")}</th>{(Object.keys(NAMES) as Id[]).map((id) => <th key={id}>{tr(...NAMES[id])}</th>)}</tr></thead>
          <tbody>{ind.map(([k, en, id_, d]) => <tr key={k}><th className="font-normal">{tr(en, id_)}</th>{(Object.keys(NAMES) as Id[]).map((s) => { const v = results[s].indicators[k]; return <td key={s} className="font-mono">{v === null ? "—" : v.toFixed(d)}</td>; })}</tr>)}</tbody></table></div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button className="btn" onClick={() => saveCanvas(composeImage("wide", `${CITIES[city].name} — ${tr("conditional futures", "masa depan bersyarat")} +${years}`, (Object.keys(NAMES) as Id[]).map((id) => ({ image: canvases.current[id]!, w: grid.width, h: grid.height, label: NAMES[id][0].slice(0, 18) })), `Evidence class E — speculative scenario, not a forecast. ${rate} km²/yr, ${years} years, water ${water} m, seed ${seed}. Base: Landsat ${baseEpoch} (USGS), elevation: AWS Terrain Tiles.`, true), `timelayers-${city}-scenarios.png`)}>⤓ PNG</button>
          <button className="btn" onClick={() => downloadText(`timelayers-${city}-scenarios.csv`, toCSV([["indicator", ...Object.keys(NAMES)], ...ind.map(([k]) => [k, ...(Object.keys(NAMES) as Id[]).map((s) => results[s].indicators[k])]), [], ["parameters", JSON.stringify(params)]]), "text/csv")}>⤓ CSV</button>
          <button className="btn" onClick={() => downloadText(`timelayers-${city}-scenario-params.json`, JSON.stringify(params, null, 2))}>⤓ {tr("Parameters", "Parameter")}</button>
        </div>
        <div className="card mt-3"><h2 className="text-lg">{tr("Limitations", "Keterbatasan")}</h2><ul className="note list-disc pl-5">
          <li>{tr("Growth only spreads from existing built cells; no redevelopment, demolition, zoning, land prices or ownership.", "Pertumbuhan hanya menjalar dari sel terbangun; tanpa pembangunan ulang, pembongkaran, zonasi, harga atau kepemilikan lahan.")}</li>
          <li>{tr("“Transit” means only the few railway stations in this database, not the real network.", "“Transit” hanya beberapa stasiun di basis data ini, bukan jaringan sebenarnya.")}</li>
          <li>{tr("The flood test uses a c. 2000 surface model that includes roofs and trees, ignores subsidence, drainage and tides. It is not a flood map.", "Uji banjir memakai model permukaan sekitar 2000 yang mencakup atap dan pohon, mengabaikan penurunan tanah, drainase, dan pasang. Ini bukan peta banjir.")}</li>
          <li>{tr("The model is not calibrated or validated against past growth.", "Model belum dikalibrasi atau divalidasi terhadap pertumbuhan masa lalu.")}</li>
        </ul></div>
      </>}
    </Page>
  );
}
