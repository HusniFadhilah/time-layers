"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import MapView, { type Overlay } from "@/components/MapView";
import { SourceList } from "@/components/Inspector";
import { Page, useTr, useQuery, Badge } from "@/components/ui";
import { cityFeatures, CITIES } from "@/lib/data";
import { useEffect } from "react";
import { loadLandCover } from "@/lib/landcover";
import type { Evidence, L10n, LandCover } from "@/lib/types";

const L = (en: string, id: string): L10n => ({ en, id });
interface Chapter { title: L10n; year: number; center: [number, number]; zoom: number; text: L10n; evidence: Evidence; sources: string[]; features: string[]; sat?: string; link?: [string, L10n] }
const CHAPTERS: Chapter[] = [
  { title: L("Early settlement", "Permukiman awal"), year: 1678, center: [110.4245, -6.969], zoom: 14, evidence: "D", sources: ["wp-kotalama"], features: ["sem-kota-lama"],
    text: L("This atlas holds no sourced record of Semarang before the seventeenth century. Its story starts with the agreement of 1678 between Mataram and the VOC. That is a limit of this database, not the start of the city.", "Atlas ini tidak punya catatan bersumber tentang Semarang sebelum abad ke-17. Cerita dimulai dari perjanjian 1678 antara Mataram dan VOC. Itu batas basis data ini, bukan awal mula kotanya.") },
  { title: L("A fortified trading town", "Kota dagang berbenteng"), year: 1760, center: [110.4265, -6.9681], zoom: 15.3, evidence: "D", sources: ["wp-kotalama", "wp-blenduk", "jp-fortress"], features: ["sem-vijfhoek", "sem-blenduk", "sem-kota-lama"],
    text: L("A five-sided VOC fort stood by the river, and later fortifications enclosed the European quarter. The Blenduk church was founded in 1753. Where exactly the walls ran is uncertain.", "Benteng VOC segi lima berdiri di tepi sungai, kemudian fortifikasi melingkupi kawasan Eropa. Gereja Blenduk berdiri 1753. Garis persis temboknya belum pasti.") },
  { title: L("Walls come down", "Tembok dibongkar"), year: 1830, center: [110.4265, -6.968], zoom: 15, evidence: "D", sources: ["wp-kotalama"], features: ["sem-kota-lama", "sem-blenduk"],
    text: L("In 1824 the fortifications were removed as the town outgrew them.", "Pada 1824 fortifikasi dibongkar karena kota sudah tumbuh melampauinya.") },
  { title: L("The railway age", "Zaman kereta api"), year: 1900, center: [110.421, -6.968], zoom: 13.8, evidence: "D", sources: ["wp-nis", "wp-jurnatan", "scs-pendrikan"], features: ["sem-samarang-nis", "sem-jurnatan", "sem-pendrikan"],
    text: L("The first line in Indonesia left from Kemijen in 1867. By 1900 the city also had the SJS tram station at Jurnatan and the SCS station at Pendrikan. All three are gone, and their markers are approximate.", "Jalur pertama di Indonesia berangkat dari Kemijen pada 1867. Sekitar 1900 kota juga punya stasiun trem SJS di Jurnatan dan stasiun SCS di Pendrikan. Ketiganya sudah hilang, dan penandanya hanya perkiraan.") },
  { title: L("Architecture of a new century", "Arsitektur abad baru"), year: 1920, center: [110.418, -6.975], zoom: 13.8, evidence: "D", sources: ["wp-lawang", "wp-tawang", "unnes-rail"], features: ["sem-lawang-sewu", "sem-tawang", "sem-poncol"],
    text: L("Lawang Sewu rose from 1904 to 1919. Tawang opened in 1914 and Poncol was completed the same year, replacing the older stations.", "Lawang Sewu dibangun 1904 hingga 1919. Tawang diresmikan 1914 dan Poncol selesai pada tahun yang sama, menggantikan stasiun lama."), link: ["/ghost/?city=semarang", L("See the lost stations in 3D", "Lihat stasiun hilang dalam 3D")] },
  { title: L("Battle and memory", "Pertempuran dan ingatan"), year: 1955, center: [110.412, -6.983], zoom: 15, evidence: "D", sources: ["wp-tugumuda", "wp-lawang"], features: ["sem-tugu-muda", "sem-lawang-sewu"],
    text: L("In October 1945 five days of fighting took place around this junction. President Sukarno inaugurated the Tugu Muda monument here in 1953.", "Oktober 1945 pertempuran lima hari berlangsung di sekitar persimpangan ini. Presiden Soekarno meresmikan Tugu Muda di sini pada 1953.") },
  { title: L("Modern expansion", "Perluasan modern"), year: 2025, center: [110.425, -6.995], zoom: 11.8, evidence: "B", sources: ["landsat", "worldcover", "wp-simpanglima"], features: ["sem-simpang-lima"], sat: "2024-2026",
    text: L("Simpang Lima became the new city square in 1969. Within the study window, satellite classification shows built-up and bare land growing from the 1990s to today, with known classification error.", "Simpang Lima menjadi alun-alun baru pada 1969. Di jendela kajian, klasifikasi satelit menunjukkan lahan terbangun dan terbuka bertambah sejak 1990-an, dengan galat klasifikasi."), link: ["/evolution/?city=semarang", L("Measure the change", "Ukur perubahannya")] },
  { title: L("Possible futures", "Kemungkinan masa depan"), year: 2026, center: [110.42, -6.97], zoom: 12, evidence: "E", sources: ["landsat", "terrain"], features: [], sat: "2024-2026",
    text: L("Nobody knows what Semarang will look like in 2050. You can set assumptions and compare four conditional scenarios.", "Tidak ada yang tahu rupa Semarang pada 2050. Anda bisa menetapkan asumsi dan membandingkan empat skenario bersyarat."), link: ["/future/?city=semarang", L("Open Future Layers", "Buka Lapisan Masa Depan")] },
];

export default function Stories() {
  const { tr } = useTr();
  const [q, setQ] = useQuery("chapter", "1");
  const i = Math.min(CHAPTERS.length - 1, Math.max(0, (+q || 1) - 1)), c = CHAPTERS[i];
  const features = useMemo(() => cityFeatures("semarang").filter((f) => c.features.includes(f.id)), [c]);
  const [lc, setLc] = useState<LandCover | null>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => setNarrow(window.innerWidth < 640), []);
  useEffect(() => { loadLandCover("semarang").then(setLc).catch(() => {}); }, []);
  const overlays = useMemo<Overlay[]>(() => (c.sat && lc ? [{ id: "story-sat", url: `/data/semarang/rgb_${c.sat}.png`, corners: lc.corners, opacity: 0.85 }] : []), [c, lc]);
  return (
    <Page title="Semarang Through Time" intro={tr("A guided walk through eight chapters. The map stays free to explore at every step.", "Penelusuran terpandu dalam delapan bab. Peta tetap bisa dijelajahi bebas di tiap langkah.")}>
      <ol className="mb-3 flex flex-wrap gap-1">{CHAPTERS.map((ch, n) => <li key={n}><button className="btn" aria-pressed={n === i} aria-label={`${n + 1}. ${tr(ch.title)}`} onClick={() => setQ(String(n + 1))}>{n + 1}</button></li>)}</ol>
      <div className="grid gap-3 lg:grid-cols-[1fr_22rem]">
        <MapView center={c.center} zoom={c.zoom - (narrow ? 1 : 0)} features={features} year={c.year} overlays={overlays} modernUrl={c.sat ? null : `/data/semarang/modern.geojson`} attribution="© OpenStreetMap contributors · Landsat: USGS" />
        <article className="card space-y-2" data-testid="chapter">
          <p className="label">{i + 1}/{CHAPTERS.length} · {c.year}</p>
          <h2 className="text-2xl">{tr(c.title)}</h2>
          <Badge e={c.evidence} />
          <p className="text-sm leading-relaxed">{tr(c.text)}</p>
          <p className="note">{tr("No licensed historical photograph is bundled for this chapter.", "Tidak ada foto sejarah berlisensi untuk bab ini.")}</p>
          <SourceList ids={c.sources} />
          <div className="flex flex-wrap gap-2">
            <button className="btn" disabled={i === 0} onClick={() => setQ(String(i))}>← {tr("Back", "Kembali")}</button>
            <button className="btn btn-primary" disabled={i === CHAPTERS.length - 1} onClick={() => setQ(String(i + 2))}>{tr("Next", "Lanjut")} →</button>
            {c.link && <Link className="btn" href={c.link[0]}>{tr(c.link[1])}</Link>}
            <Link className="btn" href={`/time-machine/?city=semarang&year=${c.year}`}>{tr("Free exploration", "Jelajah bebas")} ({CITIES.semarang.name})</Link>
          </div>
        </article>
      </div>
    </Page>
  );
}
