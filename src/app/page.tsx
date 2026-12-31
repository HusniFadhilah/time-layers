"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTr } from "@/components/ui";
import { PLACES, FEATURES, CITIES } from "@/lib/data";
import { parseCoordinates } from "@/lib/geo";
import type { CityId } from "@/lib/types";
import { EPOCHS } from "@/components/TimeControl";

export default function Home() {
  const { tr } = useTr();
  const router = useRouter();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (paused || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % EPOCHS.length), 2200);
    return () => clearInterval(t);
  }, [paused]);
  const search = (e: React.FormEvent) => {
    e.preventDefault();
    const hit = PLACES.find((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
    router.push(!q.trim() ? "/explore/" : parseCoordinates(q) || !hit ? `/explore/?q=${encodeURIComponent(q)}` : hit.city ? `/time-machine/?city=${hit.city}` : `/explore/?q=${encodeURIComponent(hit.name)}`);
  };
  return (
    <main id="main">
      <section className="relative isolate flex min-h-[78vh] items-end overflow-hidden">
        <div className="absolute inset-0 -z-10" aria-hidden>
          {EPOCHS.map(([k], n) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={k} src={`/data/semarang/rgb_${k}.png`} alt="" className="absolute inset-0 h-full w-full object-cover transition-opacity duration-1000" style={{ opacity: n === i ? 1 : 0 }} />
          ))}
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/70 to-ink/20" />
        </div>
        <div className="mx-auto w-full max-w-7xl px-4 pb-8 sm:px-5">
          <p className="label">Semarang · Landsat <span className="text-lg" data-testid="hero-epoch">{EPOCHS[i][0]}</span></p>
          <h1 className="mt-2 max-w-4xl text-4xl leading-tight sm:text-6xl">{tr("THE WORLD YOU KNOW IS ONLY ONE LAYER.", "DUNIA YANG ANDA KENAL HANYALAH SATU LAPISAN.")}</h1>
          <p className="mt-3 max-w-2xl text-base sm:text-lg">{tr("Explore the past, discover the present, and imagine the future of any place with available historical evidence.", "Jelajahi masa lalu, temukan masa kini, dan bayangkan masa depan tempat mana pun yang punya bukti sejarah.")}</p>
          <form onSubmit={search} className="mt-4 flex max-w-xl gap-2" role="search">
            <input className="field flex-1" value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr("Search a place or coordinates", "Cari tempat atau koordinat")} placeholder={tr("Place name or “-6.98, 110.41”", "Nama tempat atau “-6.98, 110.41”")} />
            <button className="btn btn-primary" type="submit">{tr("Search", "Cari")}</button>
          </form>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link className="btn btn-primary" href="/explore/">{tr("Explore a Place", "Jelajahi Tempat")}</Link>
            <Link className="btn" href="/time-machine/?city=semarang">{tr("Travel Through Time", "Jelajahi Waktu")}</Link>
            <a className="btn" href="/world/">{tr("Explore in 3D", "Jelajahi dalam 3D")}</a>
            <Link className="btn" href="/lost/">{tr("Discover Lost History", "Temukan Sejarah yang Hilang")}</Link>
            <button className="btn" onClick={() => setPaused(!paused)} aria-pressed={paused}>{paused ? "▶" : "❚❚"} <span className="sr-only">{tr("Pause hero animation", "Jeda animasi")}</span></button>
          </div>
          <p className="note mt-3">{tr("Real satellite composites, not reconstructions. Landsat courtesy of the U.S. Geological Survey.", "Komposit satelit asli, bukan rekonstruksi. Landsat dari U.S. Geological Survey.")}</p>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 py-6 sm:px-5">
        <h2 className="mb-3 text-2xl">{tr("Start with a documented place", "Mulai dari tempat yang terdokumentasi")}</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(CITIES) as CityId[]).map((c) => {
            const f = FEATURES.filter((x) => x.city === c);
            return (
              <Link key={c} href={`/time-machine/?city=${c}`} className="card no-underline hover:border-gold">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/data/${c}/rgb_2024-2026.png`} alt={tr(`Landsat view of ${CITIES[c].name}, 2024–2026`, `Citra Landsat ${CITIES[c].name}, 2024–2026`)} loading="lazy" className="mb-2 h-36 w-full rounded-lg object-cover" />
                <h3 className="text-xl">{CITIES[c].name}</h3>
                <p className="note">{f.length} {tr("sourced features", "objek bersumber")} · {f.filter((x) => x.status.includes("demolished")).length} {tr("lost", "hilang")}</p>
              </Link>
            );
          })}
        </div>
        <p className="mt-4 flex flex-wrap gap-2"><Link className="btn" href="/stories/">Semarang Through Time →</Link><Link className="btn" href="/future/">{tr("Imagine futures", "Bayangkan masa depan")} →</Link></p>
      </section>
    </main>
  );
}
