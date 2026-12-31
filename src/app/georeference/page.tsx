"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import MapView, { type Overlay } from "@/components/MapView";
import { CityPicker, useCity } from "@/components/common";
import { Page, Toggle, useTr, Badge } from "@/components/ui";
import { CITIES } from "@/lib/data";
import { downloadText } from "@/lib/export";
import { fit, warpPlan, MIN_POINTS, type ControlPoint, type Method, type Fit } from "@/lib/georef";

interface Img { url: string; w: number; h: number; name: string; el: HTMLImageElement }

function warp(img: Img, t: Fit) {
  const plan = warpPlan(t, img.w, img.h, 1200);
  const s = document.createElement("canvas"), k = Math.min(1, 2000 / Math.max(img.w, img.h));
  s.width = Math.round(img.w * k); s.height = Math.round(img.h * k);
  const sx = s.getContext("2d")!; sx.drawImage(img.el, 0, 0, s.width, s.height);
  const src = sx.getImageData(0, 0, s.width, s.height).data;
  const o = document.createElement("canvas"); o.width = plan.width; o.height = plan.height;
  const ox = o.getContext("2d")!, out = ox.createImageData(o.width, o.height);
  for (let j = 0; j < o.height; j++)
    for (let i = 0; i < o.width; i++) {
      const [px, py] = plan.source(i, j), x = Math.floor(px * k), y = Math.floor(py * k);
      if (x < 0 || y < 0 || x >= s.width || y >= s.height) continue;
      const a = (y * s.width + x) * 4; out.data.set(src.subarray(a, a + 4), (j * o.width + i) * 4);
    }
  ox.putImageData(out, 0, 0);
  return { url: o.toDataURL("image/png"), corners: plan.corners };
}

export default function Georeference() {
  const { tr } = useTr();
  const [city, setCity] = useCity();
  const [img, setImg] = useState<Img | null>(null);
  const [points, setPoints] = useState<ControlPoint[]>([]);
  const [pending, setPending] = useState<{ px: number; py: number } | null>(null);
  const [method, setMethod] = useState<Method>("affine");
  const [opacity, setOpacity] = useState(0.7);
  const [layer, setLayer] = useState<{ url: string; corners: [number, number][] } | null>(null);
  const [meta, setMeta] = useState({ source: "", date: "", license: "" });
  const url = useRef("");
  useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);
  const result = useMemo(() => {
    if (points.length < MIN_POINTS[method]) return { fit: null, error: "" };
    try { return { fit: fit(points, method), error: "" }; } catch (e) { return { fit: null, error: (e as Error).message }; }
  }, [points, method]);
  useEffect(() => setLayer(null), [points, method, img]);

  const load = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f || !f.type.startsWith("image/")) return;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = URL.createObjectURL(f);
    const el = new Image(); el.onload = () => { setImg({ url: el.src, w: el.naturalWidth, h: el.naturalHeight, name: f.name, el }); setPoints([]); setPending(null); }; el.src = url.current;
  };
  const overlays = useMemo<Overlay[]>(() => (layer ? [{ id: "georef", ...layer, opacity }] : []), [layer, opacity]);
  const markers = useMemo(() => points.map((p, i) => ({ lon: p.lon, lat: p.lat, label: String(i + 1) })), [points]);

  return (
    <Page title={tr("Map Alignment (georeferencing)", "Penyelarasan Peta (georeferensi)")} intro={tr("Load a scanned map you are allowed to use, then pair points on the scan with points on today’s map. The file stays on your device.", "Muat pindaian peta yang boleh Anda pakai, lalu pasangkan titik pada pindaian dengan titik pada peta masa kini. Berkas tetap di perangkat Anda.")}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <CityPicker city={city} onChange={setCity} />
        <label className="note">{tr("Scanned map", "Pindaian peta")} <input type="file" accept="image/*" onChange={load} className="field" data-testid="georef-file" /></label>
        <Toggle label={tr("Transformation", "Transformasi")} value={method} onChange={setMethod} options={[["affine", "Affine (≥3)"], ["projective", "Projective (≥4)"]]} />
      </div>
      <p className="note mb-2" role="status">{!img ? tr("No bundled historical map: none with a confirmed licence could be obtained for this build.", "Tidak ada peta sejarah bawaan: tidak ada yang lisensinya terkonfirmasi untuk rilis ini.") : pending ? tr("Now click the matching place on the map.", "Sekarang klik tempat yang sama di peta.") : tr("Click a recognisable point on the scan.", "Klik titik yang dikenali pada pindaian.")}</p>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="card min-h-60 overflow-auto">
          {img ? <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img.url} alt={img.name} className="w-full cursor-crosshair" data-testid="georef-image" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPending({ px: ((e.clientX - r.left) / r.width) * img.w, py: ((e.clientY - r.top) / r.height) * img.h }); }} />
            {[...points, ...(pending ? [pending] : [])].map((p, i) => <span key={i} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan px-1.5 text-xs font-bold text-ink" style={{ left: `${(p.px / img.w) * 100}%`, top: `${(p.py / img.h) * 100}%` }}>{i + 1}</span>)}
          </div> : <p className="note">{tr("Choose an image file to begin.", "Pilih berkas gambar untuk mulai.")}</p>}
        </div>
        <MapView center={CITIES[city].center} zoom={14} overlays={overlays} markers={markers} modernUrl={`/data/${city}/modern.geojson`} className="h-[50vh] min-h-72 w-full overflow-hidden rounded-xl"
          onPick={(lon, lat) => { if (!pending) return; setPoints((p) => [...p, { ...pending, lon, lat }]); setPending(null); }} />
      </div>
      <div className="card mt-3 space-y-2">
        <table><thead><tr><th>#</th><th>pixel x, y</th><th>lon, lat</th><th>{tr("Residual (m)", "Residu (m)")}</th><th /></tr></thead>
          <tbody>{points.map((p, i) => <tr key={i}><td>{i + 1}</td><td className="font-mono">{p.px.toFixed(0)}, {p.py.toFixed(0)}</td><td className="font-mono">{p.lon.toFixed(5)}, {p.lat.toFixed(5)}</td><td className="font-mono">{result.fit ? result.fit.residualsM[i].toFixed(1) : "—"}</td><td><button className="btn" onClick={() => setPoints(points.filter((_, j) => j !== i))} aria-label={`Remove point ${i + 1}`}>✕</button></td></tr>)}</tbody></table>
        {result.error && <p role="alert" className="text-sm">{result.error}</p>}
        <p data-testid="rmse" role="status">RMSE: <b className="font-mono">{result.fit ? (result.fit.rmseM === null ? tr("not measurable — add one more point than the minimum", "belum terukur — tambah satu titik di atas minimum") : result.fit.rmseM.toFixed(1) + " m") : "—"}</b></p>
        <p className="note">{tr("A low RMSE means the points agree with each other, not that the whole map is accurate. Away from the points, error can be much larger.", "RMSE kecil berarti titik-titiknya saling cocok, bukan seluruh peta akurat. Jauh dari titik, galat bisa jauh lebih besar.")}</p>
        <div className="grid gap-2 sm:grid-cols-3">{([["source", tr("Source", "Sumber")], ["date", tr("Map date", "Tanggal peta")], ["license", tr("Licence", "Lisensi")]] as const).map(([k, l]) => <input key={k} className="field" placeholder={l} aria-label={l} value={meta[k]} onChange={(e) => setMeta({ ...meta, [k]: e.target.value })} />)}</div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" disabled={!result.fit || !img} onClick={() => setLayer(warp(img!, result.fit!))}>{tr("Overlay on map", "Tumpuk di peta")}</button>
          <button className="btn" disabled={!result.fit} onClick={() => downloadText("timelayers-control-points.json", JSON.stringify({ image: img?.name, ...meta, crs: "EPSG:4326", method, points, rmseM: result.fit!.rmseM, residualsM: result.fit!.residualsM, evidenceClass: "D", alignment: "manual control points" }, null, 2))}>⤓ JSON</button>
          {layer && <label className="note flex items-center gap-2">{tr("Opacity", "Opasitas")}<input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(+e.target.value)} /></label>}
          {layer && <Badge e="D" />}
        </div>
      </div>
    </Page>
  );
}
