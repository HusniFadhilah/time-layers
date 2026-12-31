"use client";
import type { HistoricFeature } from "@/lib/types";
import { sourceById, EVENTS } from "@/lib/data";
import { formatDate, presenceAt, nameAt } from "@/lib/temporal";
import { centroid } from "@/lib/geo";
import { Badge, FACT_KIND, useTr } from "./ui";

export const PRESENCE = {
  present: { en: "Documented as present", id: "Tercatat ada" }, possible: { en: "Within date uncertainty", id: "Dalam rentang ketidakpastian" },
  absent: { en: "Not there", id: "Tidak ada" }, undocumented: { en: "Not documented either way", id: "Tidak ada catatan" },
};

export function SourceList({ ids }: { ids: string[] }) {
  const { tr } = useTr();
  return (
    <ul className="space-y-1">
      {ids.map((id) => { const s = sourceById(id); return s ? (
        <li key={id} className="note"><a className="underline" href={s.url} target="_blank" rel="noreferrer">{s.title}</a> — {tr(FACT_KIND[s.kind])}; {s.license}; {tr("accessed", "diakses")} {s.accessed}</li>) : null; })}
    </ul>
  );
}

export default function Inspector({ feature: f, year }: { feature: HistoricFeature | null; year: number }) {
  const { tr, lang } = useTr();
  if (!f) return <aside className="card note">{tr("Select a feature on the map or in the list to inspect its records.", "Pilih objek di peta atau daftar untuk melihat catatannya.")}</aside>;
  const c = centroid(f.geometry);
  const related = EVENTS.filter((e) => e.featureId === f.id).sort((a, b) => a.year - b.year);
  const row = (k: string, v: React.ReactNode) => <tr><th scope="row" className="w-32 font-normal text-gold">{k}</th><td>{v}</td></tr>;
  return (
    <aside className="card space-y-2" aria-label={tr("Feature inspector", "Inspektur objek")} data-testid="inspector">
      <h2 className="text-xl">{nameAt(f, year)}</h2>
      {f.historicalNames.length > 0 && <p className="note">{tr("Also recorded as", "Juga tercatat sebagai")}: {f.historicalNames.join(", ")}</p>}
      <div className="flex flex-wrap gap-1"><Badge e={f.recordEvidence} what={tr("Record", "Catatan")} /><Badge e={f.geometryEvidence} what={tr("Location", "Lokasi")} /></div>
      <p className="text-sm leading-relaxed">{tr(f.description)}</p>
      <table><tbody>
        {row(tr("In", "Pada") + " " + year, tr(PRESENCE[presenceAt(f, year)]))}
        {row(tr("Function", "Fungsi"), tr(f.function))}
        {row(tr("From", "Sejak"), formatDate(f.start, lang))}
        {row(tr("Until", "Hingga"), f.end ? formatDate(f.end, lang) : f.status.includes("demolished") ? tr("end date not documented", "tahun akhir tidak terdokumentasi") : `${tr("no documented end; last record", "tanpa akhir tercatat; catatan terakhir")} ${f.lastDocumented}`)}
        {row(tr("Now", "Kini"), tr(f.currentCondition))}
        {row(tr("Status", "Status"), f.status.map((s) => ({ visible: tr("visible today", "terlihat saat ini"), demolished: tr("demolished", "dibongkar"), relocated: tr("relocated", "dipindahkan"), renamed: tr("renamed", "berganti nama"), uncertain: tr("location uncertain", "lokasi belum pasti"), repurposed: tr("repurposed", "alih fungsi") })[s]).join(", "))}
        {row(tr("Coordinates", "Koordinat"), <span className="font-mono">{c[1].toFixed(5)}, {c[0].toFixed(5)} ± {f.uncertaintyM} m</span>)}
        {row("3D", <a className="underline" href={`/world/?lat=${c[1].toFixed(6)}&lon=${c[0].toFixed(6)}&name=${encodeURIComponent(f.name)}`}>{tr("See this spot in the 3D World Explorer (present day)", "Lihat titik ini di Penjelajah Dunia 3D (kondisi kini)")}</a>)}
        {f.disappearance && row(tr("Why it went", "Sebab hilang"), <>{tr(f.disappearance.reason)} <em className="note">({f.disappearance.verified ? tr("stated by an official source", "dinyatakan sumber resmi") : tr("as reported; not independently verified", "sebagaimana dilaporkan; belum diverifikasi mandiri")})</em></>)}
        {f.reconstruction && row(tr("3D shape", "Bentuk 3D"), <>{tr(f.reconstruction.method)} {f.reconstruction.heightM ? `(${f.reconstruction.heightM} m)` : tr("Dimensions not documented.", "Dimensi tidak terdokumentasi.")}</>)}
        {row(tr("Images", "Gambar"), tr("No licensed historical image is bundled for this record.", "Tidak ada gambar sejarah berlisensi yang disertakan untuk catatan ini."))}
      </tbody></table>
      {related.length > 0 && <><h3 className="label">{tr("Chronology", "Kronologi")}</h3><ol className="space-y-1">{related.map((e) => <li key={e.id} className="note"><b className="font-mono text-ivory">{e.year}</b> — {tr(e.title)}. {tr(e.text)}</li>)}</ol></>}
      <h3 className="label">{tr("Sources", "Sumber")} · {tr(FACT_KIND[f.factKind])}</h3>
      <SourceList ids={f.sources} />
      <h3 className="label">{tr("Record history", "Riwayat catatan")}</h3>
      {f.changeHistory.map((h) => <p key={h.version} className="note">v{h.version} · {h.date} — {h.note}</p>)}
    </aside>
  );
}
