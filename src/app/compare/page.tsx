"use client";
import { useEffect, useRef, useState } from "react";
import PanZoom, { HOME, type View } from "@/components/PanZoom";
import { CityPicker, SaveView, useCity } from "@/components/common";
import { Page, Toggle, useQuery, useTr, Badge } from "@/components/ui";
import { CITIES } from "@/lib/data";
import { composeImage, loadImage, saveCanvas, SOCIAL, type Social } from "@/lib/export";
import { loadLandCover } from "@/lib/landcover";
import type { LandCover } from "@/lib/types";

type Mode = "swipe" | "side" | "overlay";
interface Align { x: number; y: number; s: number; r: number }
const NOALIGN: Align = { x: 0, y: 0, s: 1, r: 0 };

export default function Compare() {
  const { tr } = useTr();
  const [city, setCity] = useCity();
  const [a, setA] = useQuery("a", "1990-1996");
  const [b, setB] = useQuery("b", "2024-2026");
  const [mode, setMode] = useState<Mode>("swipe");
  const [split, setSplit] = useState(50);
  const [view, setView] = useState<View>(HOME);
  const [lc, setLc] = useState<LandCover | null>(null);
  const [err, setErr] = useState("");
  const [source, setSource] = useState<"sat" | "photos">("sat");
  const [photos, setPhotos] = useState<{ then?: { url: string; name: string }; now?: { url: string; name: string } }>({});
  const [dates, setDates] = useState({ then: "", now: "" });
  const [al, setAl] = useState<Align>(NOALIGN);
  const [format, setFormat] = useState<Social>("wide");
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach(URL.revokeObjectURL), []);
  useEffect(() => { setLc(null); setErr(""); loadLandCover(city).then(setLc).catch(() => setErr("load")); }, [city]);

  const ea = lc?.epochs.find((e) => e.epoch === a), eb = lc?.epochs.find((e) => e.epoch === b);
  const urlA = source === "sat" ? `/data/${city}/rgb_${a}.png` : photos.then?.url;
  const urlB = source === "sat" ? `/data/${city}/rgb_${b}.png` : photos.now?.url;
  const labelA = source === "sat" ? `THEN · ${a}` : `THEN · ${dates.then || tr("date not given", "tanggal tidak diisi")}`;
  const labelB = source === "sat" ? `NOW · ${b}` : `NOW · ${dates.now || tr("date not given", "tanggal tidak diisi")}`;
  const aspect = lc && source === "sat" ? lc.width / lc.height : 4 / 3;
  const alignStyle = source === "photos" ? { transform: `translate(${al.x}%, ${al.y}%) scale(${al.s}) rotate(${al.r}deg)` } : undefined;
  const Img = ({ url, then }: { url?: string; then?: boolean }) => url
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={url} alt={then ? labelA : labelB} draggable={false} className="absolute inset-0 h-full w-full object-contain" style={then ? alignStyle : undefined} />
    : <p className="note p-4">{tr("Choose a photo for this side.", "Pilih foto untuk sisi ini.")}</p>;

  async function exportImage() {
    if (!urlA || !urlB) return;
    const [ia, ib] = await Promise.all([loadImage(urlA), loadImage(urlB)]);
    const foot = source === "sat"
      ? `Landsat Collection 2 composites, courtesy USGS. Evidence class B (observation), 30 m pixels. THEN ${ea?.start}–${ea?.end}; NOW ${eb?.start}–${eb?.end}.`
      : "User-supplied photographs, not verified by TIME LAYERS. Viewpoint, lens, date and alignment may differ. The exporter must hold the rights.";
    saveCanvas(composeImage(format, source === "sat" ? `${CITIES[city].name} — Then and Now` : "Then and Now", [{ image: ia, w: ia.width, h: ia.height, label: labelA }, { image: ib, w: ib.width, h: ib.height, label: labelB }], foot), `timelayers-compare-${source === "sat" ? city : "photos"}-${format}.png`);
  }
  const pick = (side: "then" | "now") => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f || !f.type.startsWith("image/")) return;
    const url = URL.createObjectURL(f); urls.current.push(url); setPhotos((p) => ({ ...p, [side]: { url, name: f.name } }));
  };

  return (
    <Page title={tr("Then and Now", "Dulu dan Kini")} intro={tr("Compare two satellite periods on an identical grid, or align two photographs of your own. Nothing is uploaded.", "Bandingkan dua periode satelit pada grid yang sama, atau selaraskan dua foto milik Anda. Tidak ada yang diunggah.")}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Toggle label={tr("Material", "Bahan")} value={source} onChange={setSource} options={[["sat", tr("Satellite", "Satelit")], ["photos", tr("My photos", "Foto saya")]]} />
        {source === "sat" && <>
          <CityPicker city={city} onChange={setCity} />
          {([["THEN", a, setA], ["NOW", b, setB]] as const).map(([l, v, set]) => (
            <label key={l} className="note flex items-center gap-1">{l}<select className="field" value={v} onChange={(e) => set(e.target.value)} data-testid={`epoch-${l}`}>
              {lc?.epochs.map((e) => <option key={e.epoch} value={e.epoch}>{e.epoch}{e.reliable ? "" : " ⚠"}</option>) ?? <option value={v}>{v}</option>}
            </select></label>
          ))}
        </>}
        <Toggle label={tr("Comparison mode", "Mode perbandingan")} value={mode} onChange={setMode} options={[["swipe", tr("Swipe", "Geser")], ["side", tr("Side by side", "Berdampingan")], ["overlay", tr("Overlay", "Tumpuk")]]} />
        <SaveView title={`${CITIES[city].name} ${a} ↔ ${b}`} />
      </div>
      {err && <p className="card" role="alert">{tr("The imagery could not be loaded.", "Citra gagal dimuat.")}</p>}
      {source === "photos" && (
        <div className="card mb-3 grid gap-3 sm:grid-cols-2">
          {(["then", "now"] as const).map((s) => (
            <div key={s} className="space-y-1">
              <label className="note block">{s.toUpperCase()} <input type="file" accept="image/*" onChange={pick(s)} className="field" /></label>
              <input className="field" placeholder={tr("Date of the photo (as known)", "Tanggal foto (sepengetahuan Anda)")} value={dates[s]} onChange={(e) => setDates({ ...dates, [s]: e.target.value })} aria-label={`${s} date`} />
            </div>
          ))}
          <p className="note sm:col-span-2">{tr("Manual alignment of the THEN photo. Alignment is by eye and does not correct perspective.", "Penyelarasan manual foto THEN. Dilakukan dengan mata dan tidak mengoreksi perspektif.")}</p>
          {([["x", -50, 50, 0.5], ["y", -50, 50, 0.5], ["s", 0.3, 3, 0.01], ["r", -30, 30, 0.5]] as const).map(([k, min, max, step]) => (
            <label key={k} className="note flex items-center gap-2">{{ x: "↔", y: "↕", s: tr("Scale", "Skala"), r: tr("Rotate", "Putar") }[k]}<input type="range" min={min} max={max} step={step} value={al[k]} onChange={(e) => setAl({ ...al, [k]: +e.target.value })} /></label>
          ))}
          <button className="btn" onClick={() => setAl(NOALIGN)}>{tr("Reset alignment", "Atur ulang")}</button>
        </div>
      )}
      {mode === "side" ? (
        <div className="grid gap-2 md:grid-cols-2">
          {[[urlA, labelA, true], [urlB, labelB, false]].map(([u, l, t]) => (
            <div key={String(l)}><p className="label">{l as string}</p><PanZoom view={view} onChange={setView} label={l as string} aspect={aspect}><Img url={u as string | undefined} then={t as boolean} /></PanZoom></div>
          ))}
        </div>
      ) : (
        <div className="mx-auto max-w-3xl">
          <p className="label flex justify-between"><span>{labelA}</span><span>{labelB}</span></p>
          <PanZoom view={view} onChange={setView} label={tr("Comparison view", "Tampilan perbandingan")} aspect={aspect}>
            <Img url={urlB} />
            <div className="absolute inset-0" style={mode === "swipe" ? { clipPath: `inset(0 ${100 - split}% 0 0)` } : { opacity: split / 100 }}>
              <div className="absolute inset-0 bg-char" style={mode === "overlay" ? { background: "transparent" } : undefined}><Img url={urlA} then /></div>
            </div>
            {mode === "swipe" && <div className="absolute inset-y-0 w-0.5 bg-cyan" style={{ left: `${split}%` }} />}
          </PanZoom>
          <label className="note mt-1 flex items-center gap-2">{mode === "swipe" ? tr("Swipe position", "Posisi geser") : tr("THEN opacity", "Opasitas THEN")}<input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(+e.target.value)} data-testid="split" /></label>
        </div>
      )}
      <div className="card mt-3 space-y-1">
        <h2 className="text-lg">{tr("Differences to keep in mind", "Perbedaan yang perlu diingat")}</h2>
        {source === "sat" ? <>
          <Badge e="B" />
          {[["THEN", ea], ["NOW", eb]].map(([l, e]) => { const ep = e as LandCover["epochs"][number] | undefined; return ep ? <p key={l as string} className="note">{l as string}: {ep.scenes.length} {tr("scenes", "adegan")}, {ep.start} – {ep.end}, {[...new Set(ep.scenes.map((s) => s.platform))].join(", ")}{ep.reliable ? "" : " · ⚠ " + tr("hazy composite, treat differences with caution", "komposit berkabut, hati-hati menafsirkan perbedaan")}</p> : null; })}
          <p className="note">{tr("Both are dry-season median composites resampled to the same 30 m grid. Sensors, atmosphere and the number of clear scenes differ. A composite is not a single-day photograph.", "Keduanya komposit median musim kemarau pada grid 30 m yang sama. Sensor, atmosfer, dan jumlah adegan cerah berbeda. Komposit bukan foto satu hari.")}</p>
        </> : <p className="note">{tr("Perspective, camera position, lens, resolution, date, season and coverage may all differ. These files are not verified, and any watermark or credit on them must be kept.", "Perspektif, posisi kamera, lensa, resolusi, tanggal, musim, dan cakupan bisa berbeda. Berkas tidak diverifikasi, dan tanda air atau kredit harus dipertahankan.")}</p>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select className="field" value={format} onChange={(e) => setFormat(e.target.value as Social)} aria-label={tr("Export format", "Format ekspor")}>{Object.entries(SOCIAL).map(([k, [w, h]]) => <option key={k} value={k}>{w}×{h}</option>)}</select>
        <button className="btn btn-primary" onClick={exportImage} disabled={!urlA || !urlB}>⤓ {tr("Export comparison image", "Ekspor gambar perbandingan")}</button>
      </div>
    </Page>
  );
}
