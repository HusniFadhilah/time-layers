"use client";
import { useEffect, useState } from "react";
import type { HistoricEvent, HistoricFeature } from "@/lib/types";
import { featuresAt, nearestObservations, PRESENT } from "@/lib/temporal";
import { useTr } from "./ui";

export const EPOCHS = [["1990-1996", 1990, 1996], ["2004-2009", 2004, 2009], ["2014-2016", 2014, 2016], ["2024-2026", 2024, 2026]] as const;
export function nearestEpoch(year: number) {
  return [...EPOCHS].sort((a, b) => dist(year, a) - dist(year, b))[0];
}
const dist = (y: number, e: readonly [string, number, number]) => (y < e[1] ? e[1] - y : y > e[2] ? y - e[2] : 0);

export default function TimeControl({ year, onChange, events, features, min = 1650 }: {
  year: number; onChange: (y: number) => void; events: HistoricEvent[]; features: HistoricFeature[]; min?: number;
}) {
  const { tr } = useTr();
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => onChange(year >= PRESENT ? min : Math.min(PRESENT, year + 5)), 450);
    return () => clearInterval(t);
  }, [playing, year, min, onChange]);
  const pos = (y: number) => `${((y - min) / (PRESENT - min)) * 100}%`;
  const decades: number[] = []; for (let y = min; y <= PRESENT; y += 10) decades.push(y);
  const top = Math.max(1, ...decades.map((y) => featuresAt(features, y).length));
  const obs = nearestObservations(events.map((e) => e.year), year);
  const here = events.filter((e) => e.year === year);
  return (
    <section aria-label={tr("Time control", "Kendali waktu")} className="card">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" onClick={() => setPlaying(!playing)} aria-pressed={playing}>{playing ? "❚❚ " + tr("Pause", "Jeda") : "▶ " + tr("Play", "Putar")}</button>
        <label className="flex items-center gap-2"><span className="label">{tr("Year", "Tahun")}</span>
          <input className="field w-24 font-mono text-lg" type="number" min={min} max={PRESENT} value={year} onChange={(e) => { const v = +e.target.value; if (v >= min && v <= PRESENT) onChange(v); }} />
        </label>
        <span className="note">{featuresAt(features, year).length} {tr("documented features shown", "objek terdokumentasi ditampilkan")}</span>
      </div>
      <div className="relative mt-3 h-8" aria-hidden title={tr("Evidence coverage: documented features per decade", "Cakupan bukti: objek terdokumentasi per dekade")}>
        {decades.map((y) => <span key={y} className="absolute bottom-0 bg-gold/35" style={{ left: pos(y), width: `${(9 / (PRESENT - min)) * 100}%`, height: `${(featuresAt(features, y).length / top) * 100}%` }} />)}
        {EPOCHS.map(([k, a, b]) => <span key={k} className="absolute top-0 h-1 bg-cyan" style={{ left: pos(a), width: `${((b - a + 1) / (PRESENT - min)) * 100}%` }} />)}
      </div>
      <input type="range" min={min} max={PRESENT} value={year} onChange={(e) => onChange(+e.target.value)} aria-label={tr("Year", "Tahun")} aria-valuetext={String(year)} />
      <div className="relative h-5" aria-label={tr("Event markers", "Penanda peristiwa")}>
        {events.map((e) => <button key={e.id} onClick={() => onChange(e.year)} className="absolute -translate-x-1/2 cursor-pointer px-0.5 text-xs text-gold" style={{ left: pos(e.year) }} title={`${e.year} · ${tr(e.title)}`} aria-label={`${e.year}: ${tr(e.title)}`}>◆</button>)}
      </div>
      <p className="note"><span className="text-gold">▮</span> {tr("documented features per decade", "objek terdokumentasi per dekade")} · <span className="text-cyan">▬</span> {tr("satellite observations", "observasi satelit")} · ◆ {tr("recorded events", "peristiwa tercatat")}</p>
      <p className="note mt-1" role="status">
        {here.length ? here.map((e) => `${e.year}: ${tr(e.title)}`).join(" · ")
          : `${tr("No recorded event for", "Tidak ada peristiwa tercatat untuk")} ${year}. ${tr("Nearest", "Terdekat")}: ${obs.before ?? "—"} ${tr("(before)", "(sebelum)")}, ${obs.after ?? "—"} ${tr("(after)", "(sesudah)")}.`}
        {" "}{year < 1990 && tr("No satellite imagery exists in this app before 1990, and no historical photographs are invented to fill the gap.", "Aplikasi ini tidak punya citra satelit sebelum 1990, dan tidak ada foto sejarah rekaan untuk mengisi celah.")}
      </p>
    </section>
  );
}
