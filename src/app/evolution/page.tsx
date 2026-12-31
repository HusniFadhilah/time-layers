"use client";
import { useEffect, useRef, useState } from "react";
import { CityPicker, SaveView, useCity } from "@/components/common";
import { Page, useTr, Badge } from "@/components/ui";
import { CITIES } from "@/lib/data";
import { download, downloadText, composeImage, loadImage, saveCanvas, toCSV, SOCIAL, type Social } from "@/lib/export";
import { loadLandCover, loadGrid, classChange, transitionMatrix, toGrid, CLASS_META, type GridFile } from "@/lib/landcover";
import { BUILT, WATER } from "@/lib/scenario";
import type { LandCover } from "@/lib/types";

const fmt = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 1 });

export default function Evolution() {
  const { tr } = useTr();
  const [city, setCity] = useCity();
  const [lc, setLc] = useState<LandCover | null>(null);
  const [gf, setGf] = useState<GridFile | null>(null);
  const [from, setFrom] = useState(0), [to, setTo] = useState(3);
  const [err, setErr] = useState(false);
  useEffect(() => { setLc(null); setGf(null); setErr(false); Promise.all([loadLandCover(city), loadGrid(city)]).then(([l, g]) => { setLc(l); setGf(g); }).catch(() => setErr(true)); }, [city]);
  if (err) return <Page title={tr("Urban Evolution Lab", "Lab Evolusi Kota")}><p className="card" role="alert">{tr("Data could not be loaded.", "Data gagal dimuat.")}</p></Page>;

  const a = lc?.epochs[from], b = lc?.epochs[to];
  const rows = lc && a && b ? classChange(lc, a.epoch, b.epoch) : [];
  const matrix = lc && a && b ? transitionMatrix(lc, a.epoch, b.epoch) : null;
  const unreliable = a?.reliable === false || b?.reliable === false;
  const max = lc ? Math.max(...lc.epochs.flatMap((e) => Object.values(e.areaKm2))) : 1;
  const name = (c: string) => tr(CLASS_META[c].en, CLASS_META[c].id);

  return (
    <Page title={tr("Urban Evolution Lab", "Lab Evolusi Kota")} intro={tr("Measured land-cover change from Landsat composites, with the method and its weaknesses stated next to the numbers.", "Perubahan tutupan lahan terukur dari komposit Landsat, dengan metode dan kelemahannya ditulis di samping angka.")}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <CityPicker city={city} onChange={setCity} />
        {lc && ([[tr("From", "Dari"), from, setFrom], [tr("To", "Ke"), to, setTo]] as const).map(([l, v, set]) => (
          <label key={l} className="note flex items-center gap-1">{l}<select className="field" value={v} onChange={(e) => set(+e.target.value)}>{lc.epochs.map((e, i) => <option key={e.epoch} value={i}>{e.epoch}{e.reliable ? "" : " ⚠"}</option>)}</select></label>
        ))}
        <SaveView title={`Change ${CITIES[city].name}`} />
      </div>
      {!lc && <p className="note" role="status">{tr("Loading…", "Memuat…")}</p>}
      {lc && a && b && <div className="space-y-3">
        {unreliable && <p className="card border-[#e59f5a] text-sm" role="alert">⚠ {tr("One selected period comes from a hazy composite that failed the radiometric check. Its areas may be badly wrong; do not read the difference as real change.", "Salah satu periode berasal dari komposit berkabut yang gagal uji radiometrik. Luasnya bisa sangat keliru; jangan baca selisihnya sebagai perubahan nyata.")}</p>}
        <section className="card overflow-x-auto">
          <h2 className="text-lg">ΔA = A₂ − A₁ · R = ΔA / A₁ × 100%</h2>
          <table data-testid="change-table"><thead><tr><th>{tr("Class", "Kelas")}</th><th>A₁ {a.epoch} (km²)</th><th>A₂ {b.epoch} (km²)</th><th>ΔA (km²)</th><th>R (%)</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.name}><td><span style={{ color: CLASS_META[r.name].color }}>■</span> {CLASS_META[r.name].pattern} {name(r.name)}</td><td>{fmt(r.a)}</td><td>{fmt(r.b)}</td><td>{r.delta > 0 ? "+" : ""}{fmt(r.delta)}</td><td>{r.percent === null ? tr("undefined (A₁ = 0)", "tak terdefinisi (A₁ = 0)") : `${r.percent > 0 ? "+" : ""}${fmt(r.percent)}`}</td></tr>)}</tbody></table>
          <p className="note mt-1">{tr("Extent", "Cakupan")}: {fmt(lc.commonValidKm2)} km² {tr("valid in every period, of", "valid di semua periode, dari")} {fmt(lc.totalKm2)} km² · {lc.crs} ({tr("metre grid", "grid meter")}) · {lc.resolutionM} m · <Badge e="B" /></p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn" onClick={() => downloadText(`timelayers-change-${city}.csv`, toCSV([["class", `km2_${a.epoch}`, `km2_${b.epoch}`, "delta_km2", "percent"], ...rows.map((r) => [r.name, +r.a.toFixed(3), +r.b.toFixed(3), +r.delta.toFixed(3), r.percent === null ? null : +r.percent.toFixed(2)]), [], ["method", lc.method], ["reliable", String(!unreliable)], ["license", lc.license]]), "text/csv")}>⤓ CSV</button>
            <button className="btn" onClick={() => downloadText(`timelayers-change-${city}.json`, JSON.stringify(lc, null, 2))}>⤓ JSON</button>
          </div>
        </section>
        <section className="card">
          <h2 className="text-lg">{tr("Area through time", "Luas dari waktu ke waktu")} (km²)</h2>
          {lc.classes.map((c) => (
            <div key={c} className="mt-2"><p className="note">{name(c)}</p>
              {lc.epochs.map((e) => <div key={e.epoch} className="flex items-center gap-2 font-mono text-xs"><span className="w-20">{e.epoch}{e.reliable ? "" : "⚠"}</span><span className="h-3" style={{ width: `${(e.areaKm2[c] / max) * 60}%`, background: CLASS_META[c].color, opacity: e.reliable ? 1 : 0.4, minWidth: 1 }} /><span>{fmt(e.areaKm2[c])}</span></div>)}
            </div>
          ))}
        </section>
        {gf && <ChangeMap gf={gf} a={a.epoch} b={b.epoch} />}
        <Growth city={city} lc={lc} />
        {matrix && <section className="card overflow-x-auto"><h2 className="text-lg">{tr("From → to (km²)", "Dari → ke (km²)")}</h2>
          <table><thead><tr><th>{a.epoch} ↓ / {b.epoch} →</th>{lc.classes.map((c) => <th key={c}>{name(c)}</th>)}</tr></thead><tbody>{matrix.map((row, i) => <tr key={i}><th>{name(lc.classes[i])}</th>{row.map((v, j) => <td key={j}>{fmt(v)}</td>)}</tr>)}</tbody></table></section>}
        <section className="card space-y-2 overflow-x-auto">
          <h2 className="text-lg">{tr("Method and uncertainty", "Metode dan ketidakpastian")}</h2>
          <p className="note" lang="en">{lc.method}</p>
          <p className="note">{tr("Agreement with ESA WorldCover on held-out blocks", "Kesesuaian dengan ESA WorldCover pada blok uji")}: {(lc.crossCheck.overallAgreement * 100).toFixed(1)}% ({lc.crossCheck.holdoutPixels.toLocaleString()} px). {tr("This compares with another model for 2021, not with ground truth, and says nothing direct about accuracy in other decades. These are not confidence intervals.", "Ini pembandingan dengan model lain untuk 2021, bukan data lapangan, dan tidak langsung menyatakan akurasi dekade lain. Angka ini bukan selang kepercayaan.")}</p>
          <table><thead><tr><th>{tr("Class", "Kelas")}</th><th>{tr("User’s agreement", "Kesesuaian pengguna")}</th><th>{tr("Producer’s agreement", "Kesesuaian produsen")}</th></tr></thead><tbody>
            {Object.entries(lc.crossCheck.perClass).map(([c, v]) => <tr key={c}><td>{CLASS_META[c] ? name(c) : c}</td><td>{v.usersAccuracy === null ? "—" : (v.usersAccuracy * 100).toFixed(0) + "%"}</td><td>{v.producersAccuracy === null ? "—" : (v.producersAccuracy * 100).toFixed(0) + "%"}</td></tr>)}
          </tbody></table>
          <p className="note">{tr("Built-up and bare ground cannot be separated reliably at 30 m, so they share one class. Spectral indices (NDVI, NDWI) are inputs to the classifier.", "Lahan terbangun dan lahan terbuka tidak bisa dipisahkan andal pada 30 m, jadi digabung. Indeks spektral (NDVI, NDWI) menjadi masukan pengklasifikasi.")}</p>
        </section>
      </div>}
    </Page>
  );
}

function ChangeMap({ gf, a, b }: { gf: GridFile; a: string; b: string }) {
  const { tr } = useTr();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const x = c.getContext("2d")!, img = x.createImageData(gf.width, gf.height);
    const A = toGrid(gf, a).cover, B = toGrid(gf, b).cover;
    for (let i = 0; i < A.length; i++) {
      const rgb = !A[i] || !B[i] ? [0, 0, 0] : A[i] !== BUILT && B[i] === BUILT ? [214, 106, 78] : A[i] === BUILT && B[i] !== BUILT ? [56, 189, 248] : B[i] === BUILT ? [120, 112, 100] : B[i] === WATER ? [29, 60, 100] : [34, 44, 40];
      img.data.set([...rgb, 255], i * 4);
    }
    x.putImageData(img, 0, 0);
  }, [gf, a, b]);
  return (
    <section className="card"><h2 className="text-lg">{tr("Where built-up changed", "Lokasi perubahan lahan terbangun")} {a} → {b}</h2>
      <canvas ref={ref} width={gf.width} height={gf.height} className="pixel mx-auto mt-2 w-full max-w-xl rounded" role="img" aria-label={tr("Change map", "Peta perubahan")} />
      <p className="note mt-1"><span style={{ color: "#d66a4e" }}>■</span> {tr("became built/bare", "menjadi terbangun/terbuka")} · <span style={{ color: "#38bdf8" }}>■</span> {tr("no longer classed built/bare", "tidak lagi terbangun/terbuka")} · <span style={{ color: "#787064" }}>■</span> {tr("built in both", "terbangun di keduanya")}. {tr("Single-pixel changes are often classification noise.", "Perubahan satu piksel sering kali derau klasifikasi.")}</p>
    </section>
  );
}

function Growth({ city, lc }: { city: keyof typeof CITIES; lc: LandCover }) {
  const { tr } = useTr();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [blend, setBlend] = useState(false);
  const [cats, setCats] = useState<string[]>(lc.classes);
  const [first, setFirst] = useState(0), [last, setLast] = useState(lc.epochs.length - 1);
  const [frames, setFrames] = useState<HTMLCanvasElement[]>([]);
  const [rec, setRec] = useState("");
  const [format, setFormat] = useState<Social>("square");

  useEffect(() => {
    let dead = false;
    Promise.all(lc.epochs.map((e) => loadImage(`/data/${city}/class_${e.epoch}.png`))).then((imgs) => {
      if (dead) return;
      setFrames(imgs.map((im) => {
        const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
        const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(im, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height);
        const colors = lc.classes.map((k) => CLASS_META[k].color.match(/\w\w/g)!.map((h) => parseInt(h, 16)));
        for (let i = 0; i < d.data.length; i += 4) {
          if (!d.data[i + 3]) continue;
          // nearest palette entry identifies the class
          let best = 0, bd = Infinity;
          colors.forEach((c2, k) => { const q = (d.data[i] - c2[0]) ** 2 + (d.data[i + 1] - c2[1]) ** 2 + (d.data[i + 2] - c2[2]) ** 2; if (q < bd) { bd = q; best = k; } });
          if (!cats.includes(lc.classes[best])) { d.data[i] = 30; d.data[i + 1] = 36; d.data[i + 2] = 48; }
        }
        x.putImageData(d, 0, 0); return c;
      }));
    });
    return () => { dead = true; };
  }, [city, lc, cats]);

  const lo = Math.min(first, last), hi = Math.max(first, last);
  const pos = Math.min(hi, Math.max(lo, t));
  const label = (p: number) => { const i = Math.floor(p), f = p - i; return f < 0.02 ? lc.epochs[i].epoch : `${lc.epochs[i].epoch} → ${lc.epochs[i + 1].epoch} (${tr("illustrative blend, not data", "campuran ilustratif, bukan data")})`; };
  function draw(p: number) {
    const c = canvas.current; if (!c || !frames.length) return;
    const x = c.getContext("2d")!, i = Math.floor(p), f = p - i;
    c.width = frames[0].width; c.height = frames[0].height + 34;
    x.fillStyle = "#0c111b"; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(frames[i], 0, 0);
    if (f > 0.001 && frames[i + 1]) { x.globalAlpha = f; x.drawImage(frames[i + 1], 0, 0); x.globalAlpha = 1; }
    x.fillStyle = "#f3ebd9"; x.font = "12px monospace";
    x.fillText(label(p), 6, frames[0].height + 14); x.fillText("Landsat/USGS · classified, class B · TIME LAYERS", 6, frames[0].height + 29);
  }
  useEffect(() => { draw(pos); }); // redraw after every render
  useEffect(() => {
    if (!playing) return;
    const step = blend ? 0.1 : 1;
    const id = setInterval(() => setT((v) => { const n = Math.round((Math.max(lo, v) + step) * 10) / 10; return n > hi ? lo : n; }), (blend ? 130 : 1300) / speed);
    return () => clearInterval(id);
  }, [playing, blend, speed, lo, hi]);

  async function record() {
    const c = canvas.current!;
    if (!c.captureStream || typeof MediaRecorder === "undefined") return setRec(tr("Video export is not supported by this browser.", "Ekspor video tidak didukung peramban ini."));
    setPlaying(false); setRec(tr("Recording…", "Merekam…"));
    draw(lo);
    const chunks: Blob[] = [], mr = new MediaRecorder(c.captureStream(20), { mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm" });
    mr.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((r) => (mr.onstop = r));
    mr.start();
    const step = blend ? 0.1 : 1;
    for (let p = lo; p <= hi + 1e-6; p = Math.round((p + step) * 10) / 10) { draw(p); await new Promise((r) => setTimeout(r, (blend ? 130 : 1100) / speed)); }
    mr.stop(); await done;
    download(`timelayers-${city}-growth.webm`, new Blob(chunks, { type: "video/webm" })); setRec(tr("Video saved.", "Video tersimpan."));
  }

  return (
    <section className="card space-y-2"><h2 className="text-lg">{tr("City growth animation", "Animasi pertumbuhan kota")}</h2>
      <canvas ref={canvas} className="pixel mx-auto w-full max-w-xl rounded" role="img" aria-label={label(pos)} />
      <p className="note text-center" role="status">{label(pos)}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" aria-pressed={playing} onClick={() => setPlaying(!playing)}>{playing ? "❚❚ " + tr("Pause", "Jeda") : "▶ " + tr("Play", "Putar")}</button>
        <button className="btn" onClick={() => { setT(lo); setPlaying(true); }}>⟲ {tr("Replay", "Ulang")}</button>
        <label className="note">{tr("Speed", "Kecepatan")} <select className="field" value={speed} onChange={(e) => setSpeed(+e.target.value)}>{[0.5, 1, 2, 4].map((s) => <option key={s} value={s}>{s}×</option>)}</select></label>
        {([[tr("Start", "Awal"), first, setFirst], [tr("End", "Akhir"), last, setLast]] as const).map(([l, v, set]) => <label key={l} className="note">{l} <select className="field" value={v} onChange={(e) => set(+e.target.value)}>{lc.epochs.map((e, i) => <option key={e.epoch} value={i}>{e.epoch}</option>)}</select></label>)}
        <label className="note flex items-center gap-1"><input type="checkbox" checked={blend} onChange={(e) => setBlend(e.target.checked)} />{tr("Smooth blend (illustrative)", "Transisi halus (ilustratif)")}</label>
      </div>
      <div className="flex flex-wrap gap-2">{lc.classes.map((c) => <label key={c} className="note flex items-center gap-1"><input type="checkbox" checked={cats.includes(c)} onChange={() => setCats(cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c])} /><span style={{ color: CLASS_META[c].color }}>■</span>{tr(CLASS_META[c].en, CLASS_META[c].id)}</label>)}</div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" onClick={record} disabled={!frames.length}>⤓ {tr("Time-lapse video (WebM)", "Video time-lapse (WebM)")}</button>
        <select className="field" value={format} onChange={(e) => setFormat(e.target.value as Social)} aria-label="Format">{Object.entries(SOCIAL).map(([k, [w, h]]) => <option key={k} value={k}>{w}×{h}</option>)}</select>
        <button className="btn" disabled={!frames.length} onClick={() => saveCanvas(composeImage(format, `${CITIES[city].name} — ${tr("land cover", "tutupan lahan")}`, [lo, hi].map((i) => ({ image: frames[i], w: frames[i].width, h: frames[i].height, label: lc.epochs[i].epoch + (lc.epochs[i].reliable ? "" : " (hazy)") })), "Classified from Landsat (courtesy USGS), training labels ESA WorldCover 2021 (CC BY 4.0). Class B. 30 m. Red built/bare, dark green trees, olive crops/grass, blue water.", true), `timelayers-${city}-landcover-${format}.png`)}>⤓ PNG</button>
        <span className="note" role="status">{rec}</span>
      </div>
    </section>
  );
}
