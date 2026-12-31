"use client";
import { useState } from "react";
import StudyViewer from "./StudyViewer";
import { useTr } from "./ui";
import type { L10n } from "@/lib/types";

export interface Study {
  key: string; label: string; glb: string; bytes: number; context: string; contextBytes: number;
  cameras: Record<string, { pos: number[]; target: number[] }>;
  renders: Record<string, { file: string; blender: string; width: number; height: number; samples: number }>;
  documented: L10n; estimated: L10n;
  sources: { title: string; institution: string; url: string; license: string }[];
}
const VIEWS: Record<string, L10n> = { front: { en: "Front view", id: "Tampak depan" }, aerial: { en: "Aerial view", id: "Tampak udara" }, area: { en: "Surroundings", id: "Kawasan sekitar" } };

export default function BuildingStudy({ study }: { study: Study }) {
  const { tr } = useTr();
  const [view, setView] = useState<"aerial" | "area">("aerial");
  const [around, setAround] = useState(true);
  const cam = study.cameras[view];
  return (
    <div className="space-y-4" data-testid="building-study">
      <h2 className="text-xl">{study.label}</h2>
      <p className="note">{tr("A study model on flat ground. Surroundings follow OpenStreetMap footprints, streets, water and trees; neighbouring facades are illustrative. It is not survey-accurate or photorealistic.",
        "Model studi di atas bidang datar. Sekelilingnya mengikuti tapak, jalan, air, dan pohon dari OpenStreetMap; fasad tetangga hanya ilustrasi. Bukan akurasi survei dan bukan fotorealistis.")}</p>
      <div className="flex flex-wrap gap-1" role="group" aria-label={tr("3D view", "Tampilan 3D")}>
        <button type="button" className="btn" aria-pressed={view === "aerial"} onClick={() => setView("aerial")}>{tr("Building", "Gedung")}</button>
        <button type="button" className="btn" aria-pressed={view === "area"} onClick={() => { setView("area"); setAround(true); }}>{tr("Area", "Kawasan")}</button>
        <button type="button" className="btn" aria-pressed={around} onClick={() => { setAround(!around); if (around) setView("aerial"); }}>{tr("Surroundings", "Sekeliling")}</button>
      </div>
      <StudyViewer key={study.key} src={`/reality/${study.glb}`} context={around ? `/reality/${study.context}` : undefined} pos={cam.pos} target={cam.target} />
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(study.renders).map(([view, r]) => (
          <figure key={view} className="card">
            <a href={`/reality/${r.file}`} target="_blank" rel="noreferrer">
              <img src={`/reality/${r.file}`} width={r.width} height={r.height} loading="lazy" className="h-auto w-full rounded" alt={`${study.label}, ${tr(VIEWS[view])}`} />
            </a>
            <figcaption className="note mt-1">{tr(VIEWS[view])} · Blender {r.blender} Cycles, {r.width}×{r.height}, {r.samples} spp</figcaption>
          </figure>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card"><h3 className="text-lg">{tr("Documented", "Berdasarkan sumber")}</h3><p className="mt-1 text-sm">{tr(study.documented)}</p></section>
        <section className="card"><h3 className="text-lg">{tr("Estimated", "Perkiraan")}</h3><p className="mt-1 text-sm">{tr(study.estimated)}</p></section>
      </div>
      <section className="card">
        <h3 className="text-lg">{tr("Sources and download", "Sumber dan unduhan")}</h3>
        <ul className="mt-1 space-y-1 text-sm">{study.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a><div className="note">{s.institution} · {s.license}</div></li>)}</ul>
        <ul className="mt-2 text-sm">{[[study.glb, study.bytes], [study.context, study.contextBytes]].map(([f, n]) => <li key={f}><a href={`/reality/${f}`} download>{f}</a> <span className="note">{(Number(n) / 1e6).toFixed(2)} MB</span></li>)}</ul>
        <p className="note">© OpenStreetMap contributors (ODbL) · EXT_meshopt_compression, {tr("which some 3D editors cannot open", "yang tidak bisa dibuka sebagian editor 3D")}</p>
      </section>
    </div>
  );
}
