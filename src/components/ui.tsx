"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Evidence, FactKind, L10n, Lang } from "@/lib/types";

export const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "en", setLang: () => {} });
/** tr("English", "Indonesia") or tr({en, id}). */
export function useTr() {
  const { lang } = useContext(Ctx);
  const tr = useCallback((a: string | L10n, b?: string) => (typeof a === "string" ? (lang === "id" ? b ?? a : a) : a[lang]), [lang]);
  return { tr, lang };
}

export const EVIDENCE: Record<Evidence, { color: string; en: string; id: string; enD: string; idD: string }> = {
  A: { color: "#4ade80", en: "Verified record", id: "Catatan terverifikasi", enD: "Stated by an archival, scholarly or official source that was consulted; not cross-checked against primary documents.", idD: "Dinyatakan sumber arsip, ilmiah, atau resmi yang dikonsultasi; tidak diperiksa silang dengan dokumen primer." },
  B: { color: "#38bdf8", en: "Geographic observation", id: "Observasi geografis", enD: "Mapped or measured: satellite, survey data or present-day map.", idD: "Dipetakan atau diukur: satelit, data survei, atau peta masa kini." },
  C: { color: "#c9a66b", en: "Evidence-based reconstruction", id: "Rekonstruksi berbasis bukti", enD: "Rebuilt from documented footprints, plans or dimensions.", idD: "Disusun dari tapak, denah, atau dimensi terdokumentasi." },
  D: { color: "#e59f5a", en: "Approximation", id: "Perkiraan", enD: "Placed or shaped approximately, or taken from a tertiary source.", idD: "Posisi atau bentuk diperkirakan, atau dari sumber tersier." },
  E: { color: "#8b5cf6", en: "Speculative future", id: "Masa depan spekulatif", enD: "Conditional model output. Not a forecast.", idD: "Keluaran model bersyarat. Bukan ramalan." },
};
export const FACT_KIND: Record<FactKind | "dataset", L10n> = {
  archival: { en: "Archival record", id: "Catatan arsip" }, scholarly: { en: "Scholarly", id: "Ilmiah" }, official: { en: "Official institution", id: "Lembaga resmi" },
  reference: { en: "Reference / journalism", id: "Referensi / jurnalisme" }, community: { en: "Community", id: "Komunitas" }, unverified: { en: "Unverified", id: "Belum terverifikasi" }, dataset: { en: "Dataset", id: "Dataset" },
};
export function Badge({ e, what }: { e: Evidence; what?: string }) {
  const { tr } = useTr();
  const m = EVIDENCE[e];
  return (
    <span className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[0.68rem]" style={{ borderColor: m.color }} title={tr(m.enD, m.idD)}>
      <b style={{ color: m.color }}>{e}</b>{what ? `${what}: ` : ""}{tr(m.en, m.id)}
    </span>
  );
}

export function Page({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <main id="main" className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-5">
      <h1 className="text-2xl sm:text-3xl">{title}</h1>
      {intro && <p className="note mt-1 mb-4 max-w-3xl">{intro}</p>}
      {children}
    </main>
  );
}
export function Toggle<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map(([v, t]) => <button key={v} type="button" className="btn" aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}
    </div>
  );
}

/** Query-string state that survives static export. */
export function useQuery(key: string, fallback: string): [string, (v: string) => void] {
  const [v, set] = useState(fallback);
  useEffect(() => { const q = new URLSearchParams(window.location.search).get(key); if (q) set(q); }, [key]);
  const update = useCallback((next: string) => {
    set(next);
    const u = new URL(window.location.href); u.searchParams.set(key, next); window.history.replaceState(null, "", u);
  }, [key]);
  return [v, update];
}

const NAV: [string, string, string][] = [
  ["/explore/", "Explore the World", "Jelajahi Dunia"], ["/world/", "3D World Explorer", "Penjelajah Dunia 3D"], ["/place/", "Location Explorer", "Penjelajah Lokasi"], ["/time-machine/", "Time Machine", "Mesin Waktu"],
  ["/compare/", "Then and Now", "Dulu dan Kini"], ["/lost/", "Lost World", "Dunia yang Hilang"], ["/ghost/", "Ghost Architecture", "Arsitektur Bayangan"],
  ["/reality/", "Reality Engine 3D", "Reality Engine 3D"], ["/google-3d/", "Google 3D view", "Tampilan 3D Google"], ["/evolution/", "Urban Evolution Lab", "Lab Evolusi Kota"], ["/future/", "Future Layers", "Lapisan Masa Depan"], ["/stories/", "Historical Stories", "Cerita Sejarah"],
  ["/georeference/", "Map Alignment", "Penyelarasan Peta"], ["/collections/", "My Collections", "Koleksi Saya"], ["/community/", "Community Contributions", "Kontribusi Komunitas"],
  ["/sources/", "Sources and Methodology", "Sumber dan Metodologi"], ["/about/", "About", "Tentang"],
];

export function Shell({ children }: { children: React.ReactNode }) {
  const [lang, setL] = useState<Lang>("en");
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => {
    let l: string | null = null;
    try { l = localStorage.getItem("tl-lang"); } catch {}
    if (l === "id" || l === "en") setL(l); else if (navigator.language?.startsWith("id")) setL("id");
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => setOpen(false), [path]);
  const setLang = (l: Lang) => { setL(l); try { localStorage.setItem("tl-lang", l); } catch {} };
  const t = (en: string, id: string) => (lang === "id" ? id : en);
  // The 3D explorer fills the window and brings its own controls.
  if (path?.replace(/\/$/, "") === "/world") return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>;
  return (
    <Ctx.Provider value={{ lang, setLang }}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-gold focus:p-2 focus:text-ink">{t("Skip to content", "Lewati ke konten")}</a>
      <header className="sticky top-0 z-30 border-b border-gold/25 bg-ink/95">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-2 sm:px-5">
          <Link href="/" className="font-display mr-auto text-lg tracking-widest text-ivory no-underline">TIME <span className="text-gold">LAYERS</span></Link>
          <div role="group" aria-label={t("Language", "Bahasa")} className="flex gap-1">
            {(["en", "id"] as const).map((l) => <button key={l} className="btn" aria-pressed={lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}
          </div>
          <button className="btn" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>☰ <span>Menu</span></button>
        </div>
        {open && (
          <nav id="nav" aria-label={t("Sections", "Bagian")} className="mx-auto grid max-w-7xl grid-cols-2 gap-1 px-3 pb-3 sm:grid-cols-4 sm:px-5">
            {NAV.map(([h, en, id]) => h === "/world/"
              ? <a key={h} href={h} className="btn">{t(en, id)}</a>
              : <Link key={h} href={h} className="btn" aria-current={path === h ? "page" : undefined}>{t(en, id)}</Link>)}
          </nav>
        )}
      </header>
      {children}
      <footer className="mx-auto max-w-7xl px-3 py-6 sm:px-5">
        <p className="note">{t("Every Place Has a Thousand Stories. Evidence classes A–E mark what is recorded, observed, reconstructed, approximate or speculative.", "Setiap Tempat Menyimpan Seribu Cerita. Kelas bukti A–E menandai yang tercatat, teramati, direkonstruksi, diperkirakan, atau spekulatif.")} <Link href="/sources/" className="underline">{t("Sources and licences", "Sumber dan lisensi")}</Link></p>
      </footer>
    </Ctx.Provider>
  );
}
