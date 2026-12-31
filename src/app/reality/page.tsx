"use client";
import { useEffect, useState } from "react";
import RealityViewer, { type Shot } from "@/components/RealityViewer";
import BuildingStudy, { type Study } from "@/components/BuildingStudy";
import { Page, useTr, Badge } from "@/components/ui";
import { PRESENT, type PilotBuilding, type Fidelity } from "@/lib/reality";
import type { L10n } from "@/lib/types";

interface Pilot {
  generated: string; facts: { dome_radius: number };
  meta: { crs: string; origin_lonlat: [number, number]; vertical_datum: string };
  periods: { year: number; status: "unavailable" | "partial" | "carried" | "observed"; reason: string }[];
  sources: Record<string, { title: string; institution: string; url: string; license: string; attribution?: string; note: string }>;
  buildings: PilotBuilding[];
  renders: Record<string, { file: string; blender: string; width: number; height: number; samples: number; year_shown: number }>;
  downloads: { file: string; bytes: number }[];
}
const CLASSES: Record<Fidelity, L10n> = {
  A: { en: "Survey-validated", id: "Tervalidasi survei" }, B: { en: "Photogrammetric", id: "Fotogrametris" },
  C: { en: "Evidence-based architecture", id: "Arsitektur berbasis bukti" }, D: { en: "Geospatial massing", id: "Massa geospasial" }, E: { en: "Illustrative", id: "Ilustratif" },
};
const PERIOD_NOTE: Record<number, L10n> = {
  1756: { en: "Not reconstructed: a 1756 map reportedly shows another church shape, but no georeferenced copy was obtained.", id: "Tidak direkonstruksi: peta 1756 dilaporkan menunjukkan bentuk gereja lain, tetapi salinan bergeoreferensi tidak diperoleh." },
  1850: { en: "Church only, without the towers, portico and gables added in 1894–95. Sources disagree whether the dome already existed; the plan is assumed to match today's.", id: "Hanya gereja, tanpa menara, portico, dan pelana yang ditambahkan 1894–95. Sumber berbeda pendapat apakah kubah sudah ada; denah diasumsikan sama dengan sekarang." },
  1900: { en: "Church after the 1894–95 works, plus Gedung Marba (its date is disputed).", id: "Gereja setelah renovasi 1894–95, ditambah Gedung Marba (tahunnya masih diperdebatkan)." },
  1920: { en: "Adds the Jiwasraya (ex NILLMIJ) building, dated 1916 by a weak source.", id: "Ditambah gedung Jiwasraya (eks NILLMIJ), bertahun 1916 menurut sumber lemah." },
  1940: { en: "No new evidence: the 1920 documented set, assumed to have stood continuously.", id: "Tidak ada bukti baru: sama dengan 1920, dengan asumsi bangunannya terus berdiri." },
  1960: { en: "No new evidence: the 1920 documented set, assumed to have stood continuously.", id: "Tidak ada bukti baru: sama dengan 1920, dengan asumsi bangunannya terus berdiri." },
  1980: { en: "Adds a hotel with a recorded start date of 1977.", id: "Ditambah hotel dengan tahun mulai tercatat 1977." },
  2000: { en: "Adds the Johar shopping centre (recorded start 1994).", id: "Ditambah pusat perbelanjaan Johar (tercatat mulai 1994)." },
  2026: { en: "Present-day footprints from OpenStreetMap and Overture. Most heights are estimates.", id: "Tapak masa kini dari OpenStreetMap dan Overture. Sebagian besar tinggi adalah perkiraan." },
};
const RENDER_NAMES: Record<string, L10n> = {
  aerial_4k: { en: "Aerial view, 4K", id: "Tampak udara, 4K" }, aerial: { en: "Aerial view, present", id: "Tampak udara, kini" }, landmark: { en: "Gereja Blenduk, present", id: "Gereja Blenduk, kini" },
  street: { en: "Street level", id: "Setinggi mata" }, then_1850: { en: "Then: c. 1850 (partial)", id: "Dulu: sekitar 1850 (parsial)" }, now: { en: "Now", id: "Kini" },
};

export default function Reality() {
  const { tr, lang } = useTr();
  const [data, setData] = useState<Pilot | null>(null);
  const [failed, setFailed] = useState(false);
  const [year, setYear] = useState(PRESENT);
  const [ghost, setGhost] = useState(false);
  const [hidden, setHidden] = useState<Set<Fidelity>>(new Set());
  const [lod, setLod] = useState<0 | 1 | null>(null);
  const [shot, setShot] = useState<{ name: Shot; n: number }>({ name: "landmark", n: 0 });
  const [picked, setPicked] = useState<PilotBuilding | null>(null);
  const [studies, setStudies] = useState<Study[]>([]);
  const [place, setPlace] = useState("kotalama");

  useEffect(() => {
    setLod(window.matchMedia("(max-width: 640px)").matches ? 1 : 0);
    const wanted = new URLSearchParams(window.location.search).get("place");
    if (wanted) setPlace(wanted);
    fetch("/reality/pilot.json").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then(setData).catch(() => setFailed(true));
    fetch("/reality/studies.json").then((r) => (r.ok ? r.json() : [])).then(setStudies).catch(() => setStudies([]));
  }, []);

  const count = (f: Fidelity) => data?.buildings.filter((b) => b.f === f).length ?? 0;
  const toggle = (f: Fidelity) => setHidden((h) => { const n = new Set(h); if (!n.delete(f)) n.add(f); return n; });
  const renders = Object.entries(data?.renders ?? {});
  const study = studies.find((s) => s.key === place);

  return (
    <Page title={tr("Reality Engine · Kota Lama Semarang", "Reality Engine · Kota Lama Semarang")}
      intro={tr("A digital twin built in Blender from open data, around Gereja Blenduk. It is not photorealistic and not survey-accurate: geographic accuracy has not been evaluated.",
        "Kembaran digital yang dibuat di Blender dari data terbuka, di sekitar Gereja Blenduk. Ini bukan model fotorealistis dan bukan akurasi survei: akurasi geografis belum dievaluasi.")}>
      {failed && <p role="alert" className="card">{tr("The pilot data could not be loaded.", "Data pilot tidak dapat dimuat.")}</p>}
      {studies.length > 0 && (
        <div role="group" aria-label={tr("Place", "Tempat")} className="mb-4 flex flex-wrap gap-1" data-testid="places">
          {[{ key: "kotalama", label: tr("Kota Lama (Blenduk)", "Kota Lama (Blenduk)") }, ...studies].map((p) => (
            <button key={p.key} type="button" className="btn" aria-pressed={place === p.key} onClick={() => setPlace(p.key)}>{p.label}</button>
          ))}
        </div>
      )}
      {study && <BuildingStudy study={study} />}
      {!study && data && lod !== null && (
        <div className="space-y-4">
          <section aria-label={tr("Period", "Periode")} className="space-y-2">
            <div role="group" className="flex flex-wrap gap-1" data-testid="periods">
              {data.periods.map((p) => (
                <button key={p.year} type="button" className="btn" aria-pressed={year === p.year} disabled={p.status === "unavailable"}
                  onClick={() => { setYear(p.year); setPicked(null); }}>{p.year === PRESENT ? tr("Now", "Kini") : p.year}</button>
              ))}
            </div>
            <p className="note" data-testid="period-note">{tr(PERIOD_NOTE[year])}</p>
            <p className="note">{tr(PERIOD_NOTE[1756])}</p>
          </section>

          <RealityViewer year={year} ghost={ghost} hidden={hidden} lod={lod} shot={shot} buildings={data.buildings} onPick={setPicked} />

          <div className="flex flex-wrap gap-1" role="group" aria-label={tr("Camera", "Kamera")}>
            {([["landmark", "Church", "Gereja"], ["street", "Street", "Jalan"], ["aerial", "Aerial", "Udara"], ["top", "Plan", "Denah"]] as const).map(([n, en, id]) => (
              <button key={n} type="button" className="btn" onClick={() => setShot({ name: n, n: shot.n + 1 })}>{tr(en, id)}</button>
            ))}
            <button type="button" className="btn" aria-pressed={lod === 0} onClick={() => setLod(lod === 0 ? 1 : 0)}>{tr("Full detail", "Detail penuh")}</button>
            <button type="button" className="btn" aria-pressed={ghost} onClick={() => setGhost(!ghost)} disabled={year === PRESENT}>{tr("Ghost of today's undated city", "Bayangan kota kini (tanpa tanggal)")}</button>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card" data-testid="asset-info">
              <h2 className="text-lg">{tr("Selected object", "Objek terpilih")}</h2>
              {!picked && <p className="note mt-1">{tr("Tap a building in the model to see its evidence.", "Ketuk bangunan di model untuk melihat buktinya.")}</p>}
              {picked && (
                <div className="mt-1 space-y-1 text-sm">
                  <p><b>{picked.n ?? tr("Unnamed building", "Bangunan tanpa nama")}</b> <span className="note">{picked.id}</span></p>
                  <p>{tr("Class", "Kelas")} <b>{picked.f}</b> · {tr(CLASSES[picked.f])}</p>
                  {picked.id !== "way/1418750680" && <p>{tr("Height", "Tinggi")} {picked.h} m <span className="note">({picked.m})</span></p>}
                  {picked.id === "way/1418750680" && <p className="note">{tr("Eaves 9.19 m and tower shaft 10.65 m from a total-station survey whose end points are not stated. Dome, portico, lantern and openings are estimates.", "Tinggi dinding 9,19 m dan badan menara 10,65 m dari survei total station yang titik ujungnya tidak disebutkan. Kubah, portico, lentera, dan bukaan adalah perkiraan.")}</p>}
                  <p>{picked.from ? `${tr("Dated from", "Bertahun")} ${picked.from}: ${picked.note}` : tr("Construction date not documented.", "Tahun pembangunan tidak terdokumentasi.")}{picked.c ? ` (${tr("confidence", "keyakinan")}: ${picked.c})` : ""}</p>
                  <ul className="note list-disc pl-4">{picked.s.map((k) => data.sources[k] && <li key={k}><a href={data.sources[k].url} target="_blank" rel="noreferrer">{data.sources[k].title}</a></li>)}</ul>
                </div>
              )}
            </section>
            <section className="card">
              <h2 className="text-lg">{tr("Fidelity filter", "Saringan fidelitas")}</h2>
              <p className="note mb-2">{tr("Counts are buildings. On the church and Gedung Marba, classes apply per part.", "Angka adalah jumlah bangunan. Pada gereja dan Gedung Marba, kelas berlaku per bagian.")}</p>
              <ul className="space-y-1 text-sm">
                {(Object.keys(CLASSES) as Fidelity[]).map((f) => {
                  const empty = f === "A" || f === "B";
                  return (<li key={f}><label className="flex items-center gap-2"><input type="checkbox" checked={!empty && !hidden.has(f)} disabled={empty} onChange={() => toggle(f)} />
                    <b>{f}</b> {tr(CLASSES[f])} <span className="note">({empty ? tr("none yet", "belum ada") : count(f)})</span></label></li>);
                })}
              </ul>
            </section>
          </div>

          <section>
            <h2 className="text-xl">{tr("Blender renders", "Hasil render Blender")}</h2>
            <p className="note mb-2">{tr("Rendered from the same .blend file. Windows, wall colours, unrecorded roof forms and textures are illustrative, not photographs; trees stand only where OpenStreetMap maps one.", "Dirender dari berkas .blend yang sama. Jendela, warna dinding, bentuk atap yang tidak tercatat, dan teksturnya hanya ilustrasi, bukan foto; pohon hanya ada di titik yang terpetakan di OpenStreetMap.")}</p>
            <div className="grid gap-3 sm:grid-cols-2" data-testid="renders">
              {renders.map(([k, r]) => (
                <figure key={k} className="card">
                  <a href={`/reality/${r.file}`} target="_blank" rel="noreferrer">
                    <img src={`/reality/${r.file}`} width={r.width} height={r.height} loading="lazy" className="h-auto w-full rounded" alt={tr(RENDER_NAMES[k] ?? { en: k, id: k })} />
                  </a>
                  <figcaption className="note mt-1">{tr(RENDER_NAMES[k] ?? { en: k, id: k })} · Blender {r.blender} Cycles, {r.width}×{r.height}, {r.samples} spp</figcaption>
                </figure>
              ))}
            </div>
          </section>

          <section className="card">
            <h2 className="text-lg">{tr("Downloads", "Unduhan")}</h2>
            <ul className="mt-1 text-sm">{data.downloads.map((d) => <li key={d.file}><a href={`/reality/${d.file}`} download>{d.file}</a> <span className="note">{(d.bytes / 1e6).toFixed(2)} MB</span></li>)}</ul>
            <p className="mt-2 text-sm">{tr("Reports", "Laporan")}: {([["accuracy", "Accuracy", "Akurasi"], ["fidelity", "Fidelity", "Fidelitas"], ["historical_uncertainty", "Historical uncertainty", "Ketidakpastian sejarah"], ["gereja_blenduk", "Architecture", "Arsitektur"], ["sources_and_licenses", "Licences", "Lisensi"]] as const).map(([f, en, id]) => <a key={f} className="mr-3" href={`/reality/reports/${f}.md`} download>{tr(en, id)}</a>)}</p>
            <p className="note mt-2">{tr("Coordinates", "Koordinat")}: {data.meta.crs}, {tr("origin", "titik asal")} {data.meta.origin_lonlat.join(", ")}; 1 {tr("unit", "satuan")} = 1 m; {data.meta.vertical_datum}.</p>
          </section>

          <section className="card overflow-x-auto">
            <h2 className="text-lg">{tr("Sources and licences", "Sumber dan lisensi")}</h2>
            <p className="note">{tr("Model data derived from OpenStreetMap and Overture is under ODbL. No Google imagery or geometry is used.", "Data model turunan OpenStreetMap dan Overture berlisensi ODbL. Tidak ada citra atau geometri Google yang dipakai.")}</p>
            <ul className="mt-2 space-y-2 text-sm">
              {Object.values(data.sources).map((s) => (
                <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a><div className="note">{s.institution} · {s.license}{lang === "en" ? ` · ${s.note}` : ""}{s.attribution ? <><br />{s.attribution}</> : null}</div></li>
              ))}
            </ul>
          </section>
          <p><Badge e="C" what={tr("Church", "Gereja")} /> <Badge e="D" what={tr("Surroundings", "Sekitar")} /></p>
        </div>
      )}
    </Page>
  );
}
