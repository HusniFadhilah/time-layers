"use client";
import { EVIDENCE, FACT_KIND, Badge, Page, useTr } from "@/components/ui";
import { SOURCES, FEATURES, EVENTS, PLACES } from "@/lib/data";
import { downloadText, toCSV } from "@/lib/export";
import type { Evidence } from "@/lib/types";

export default function Sources() {
  const { tr } = useTr();
  const methods: [string, string, string, string][] = [
    ["Historical features and events", "Objek dan peristiwa sejarah", "Hand-curated from the pages listed below. Each record carries its source ids. Most sources are tertiary (Wikipedia, journalism, institutional web pages); no primary archive was consulted, so few claims can be called verified. Coordinates come from OpenStreetMap where an object exists, otherwise they are approximations with a stated radius.", "Disusun manual dari halaman di bawah. Tiap catatan menyimpan id sumbernya. Sebagian besar sumber tersier (Wikipedia, jurnalisme, laman lembaga); arsip primer tidak diperiksa, jadi sedikit klaim yang bisa disebut terverifikasi. Koordinat dari OpenStreetMap bila objeknya ada, selain itu perkiraan dengan radius."],
    ["Time logic", "Logika waktu", "A feature is shown for a year only as far as its documented dates allow, with tolerance according to date precision. Outside that range it is marked unknown or not yet existing, never silently filled in.", "Objek ditampilkan untuk suatu tahun hanya sejauh tanggal terdokumentasi, dengan toleransi sesuai presisinya. Di luar rentang itu ditandai belum diketahui atau belum ada, tidak diisi diam-diam."],
    ["Satellite composites and land cover", "Komposit satelit dan tutupan lahan", "Landsat Collection 2 Level-2, dry-season medians for four periods, 30 m UTM grid. Random forest trained on ESA WorldCover 2021 with spatial block hold-out. Periods that fail a radiometric check are flagged as unreliable.", "Landsat Collection 2 Level-2, median musim kemarau untuk empat periode, grid UTM 30 m. Random forest dilatih pada ESA WorldCover 2021 dengan pemisahan blok spasial. Periode yang gagal uji radiometrik ditandai tidak andal."],
    ["3D", "3D", "Terrain from a c. 2000 surface model (roofs and canopy included). Footprints from OpenStreetMap where available. Heights are documented only where a source gives one; otherwise volumes are procedural and labelled so.", "Medan dari model permukaan sekitar 2000 (termasuk atap dan tajuk). Tapak dari OpenStreetMap bila ada. Tinggi hanya terdokumentasi jika sumber menyebutnya; selain itu volume prosedural dan diberi label."],
    ["Change statistics", "Statistik perubahan", "ΔA = A₂ − A₁ and R = ΔA / A₁ × 100%, computed on pixels valid in every period. R is undefined when A₁ is zero.", "ΔA = A₂ − A₁ dan R = ΔA / A₁ × 100%, dihitung pada piksel yang valid di semua periode. R tak terdefinisi bila A₁ nol."],
    ["Scenarios", "Skenario", "A deterministic cellular model with a fixed seed. Not calibrated, not validated, evidence class E.", "Model sel deterministik dengan benih tetap. Tidak dikalibrasi, tidak divalidasi, kelas bukti E."],
    ["Georeferencing", "Georeferensi", "Least-squares affine or projective fit in local metres from user control points; residuals and RMSE are reported.", "Penyesuaian kuadrat terkecil afin atau projektif dalam meter lokal dari titik kontrol pengguna; residu dan RMSE dilaporkan."],
  ];
  return (
    <Page title={tr("Sources and Methodology", "Sumber dan Metodologi")} intro={tr("What this atlas rests on, and where it is weak.", "Apa dasar atlas ini, dan di mana kelemahannya.")}>
      <p className="mb-3"><a className="btn" href="/world/sources/">{tr("Data and licences of the 3D World Explorer", "Data dan lisensi Penjelajah Dunia 3D")} →</a></p>
      <section className="card mb-3">
        <h2 className="text-lg">{tr("Coverage", "Cakupan")}</h2>
        <p className="note">{FEATURES.length} {tr("historical features", "objek sejarah")} · {EVENTS.length} {tr("events", "peristiwa")} · {SOURCES.length} {tr("sources", "sumber")} · {PLACES.filter((p) => p.city).length} {tr("of", "dari")} {PLACES.length} {tr("listed places have detailed data (Semarang, Yogyakarta, Jakarta). The rest are map locations only. No licensed historical photographs or maps are bundled.", "tempat punya data rinci (Semarang, Yogyakarta, Jakarta). Sisanya hanya lokasi peta. Tidak ada foto atau peta sejarah berlisensi yang disertakan.")}</p>
      </section>
      <section className="card mb-3 space-y-1">
        <h2 className="text-lg">{tr("Evidence classes", "Kelas bukti")}</h2>
        {(Object.keys(EVIDENCE) as Evidence[]).map((e) => <p key={e} className="note"><Badge e={e} /> {tr(EVIDENCE[e].enD, EVIDENCE[e].idD)}</p>)}
      </section>
      <section className="card mb-3 space-y-2">
        <h2 className="text-lg">{tr("Methods", "Metode")}</h2>
        {methods.map(([en, id, d, di]) => <div key={en}><h3 className="label">{tr(en, id)}</h3><p className="note">{tr(d, di)}</p></div>)}
      </section>
      <section className="card">
        <h2 className="text-lg">{tr("Data source manifest", "Manifes sumber data")}</h2>
        <div className="my-2 flex flex-wrap gap-2">
          <button className="btn" onClick={() => downloadText("timelayers-sources.json", JSON.stringify(SOURCES, null, 2))}>⤓ JSON</button>
          <button className="btn" onClick={() => downloadText("timelayers-sources.csv", toCSV([["id", "title", "url", "creator", "date", "license", "attribution", "coverage", "accessed", "limitations"], ...SOURCES.map((s) => [s.id, s.title, s.url, s.creator, s.date, s.license, s.attribution, s.coverage, s.accessed, s.limitations])]), "text/csv")}>⤓ CSV</button>
        </div>
        <ul className="space-y-2" data-testid="sources">{SOURCES.map((s) => (
          <li key={s.id} id={s.id} className="border-t border-gold/20 pt-2">
            <a className="break-words text-sm underline" href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a>
            <p className="note">{tr(FACT_KIND[s.kind])} · {s.creator} · {tr("date", "tanggal")}: {s.date} · {tr("licence", "lisensi")}: {s.license} · {tr("accessed", "diakses")}: {s.accessed}</p>
            <p className="note">{tr("Coverage", "Cakupan")}: {s.coverage}. {tr("Limitations", "Keterbatasan")}: {s.limitations}</p>
            <p className="note">{tr("Attribution", "Atribusi")}: {s.attribution}</p>
          </li>))}</ul>
      </section>
    </Page>
  );
}
