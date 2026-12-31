"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import MapView from "@/components/MapView";
import { Page, useTr, useQuery } from "@/components/ui";
import { CITIES, FEATURES, PLACES, type Place } from "@/lib/data";
import { parseCoordinates, distanceM } from "@/lib/geo";

const REGION = { id: ["Indonesia", "Indonesia"], as: ["Asia", "Asia"], eu: ["Europe", "Eropa"], ot: ["Other", "Lainnya"] } as const;

export default function Explore() {
  const { tr } = useTr();
  const [q, setQ] = useQuery("q", "");
  const [region, setRegion] = useState<"all" | Place["region"]>("all");
  const [view, setView] = useState<{ center: [number, number]; zoom: number; label: string; city: Place["city"] }>({ center: [110.42, -6.98], zoom: 4, label: "", city: null });
  const [msg, setMsg] = useState("");
  const [hits, setHits] = useState<{ name: string; lat: number; lon: number }[]>([]);
  const last = useRef(0);
  const coords = parseCoordinates(q);
  const list = useMemo(() => PLACES.filter((p) => (region === "all" || p.region === region) && (coords || p.name.toLowerCase().includes(q.trim().toLowerCase()))), [q, region, coords]);
  const go = (lat: number, lon: number, label: string, city: Place["city"] = null, zoom = 13) => setView({ center: [lon, lat], zoom, label, city });
  useEffect(() => { if (coords) go(coords.lat, coords.lon, q); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const near = (lat: number, lon: number) => FEATURES.filter((f) => f.geometry.type === "Point" && distanceM([lon, lat], f.geometry.coordinates as [number, number]) < 3000).length;

  async function searchOSM() {
    if (!q.trim() || Date.now() - last.current < 1500) return;
    last.current = Date.now(); setMsg(tr("Searching OpenStreetMap…", "Mencari di OpenStreetMap…"));
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`);
      if (!r.ok) throw new Error(String(r.status));
      const j: { display_name: string; lat: string; lon: string }[] = await r.json();
      setHits(j.map((x) => ({ name: x.display_name, lat: +x.lat, lon: +x.lon })));
      setMsg(j.length ? "© OpenStreetMap contributors (Nominatim)" : tr("No match.", "Tidak ditemukan."));
    } catch { setMsg(tr("Online search is unavailable right now.", "Pencarian daring sedang tidak tersedia.")); }
  }
  function locate() {
    if (!navigator.geolocation) return setMsg(tr("Geolocation is not supported.", "Geolokasi tidak didukung."));
    navigator.geolocation.getCurrentPosition((p) => go(p.coords.latitude, p.coords.longitude, tr("Your location (not stored)", "Lokasi Anda (tidak disimpan)")),
      () => setMsg(tr("Location permission was not granted.", "Izin lokasi tidak diberikan.")));
  }
  return (
    <Page title={tr("Explore the World", "Jelajahi Dunia")} intro={tr("50 places. 10 of them, in Semarang, Yogyakarta and Jakarta, have sourced historical records; the others are marked as not yet documented and show only a present-day map.", "50 tempat. 10 di antaranya, di Semarang, Yogyakarta, dan Jakarta, memiliki catatan sejarah bersumber; sisanya ditandai belum terdokumentasi dan hanya menampilkan peta masa kini.")}>
      <form className="mb-3 flex flex-wrap gap-2" role="search" onSubmit={(e) => { e.preventDefault(); if (coords) go(coords.lat, coords.lon, q); else void searchOSM(); }}>
        <input className="field min-w-56 flex-1" value={q} onChange={(e) => { setQ(e.target.value); setHits([]); }} placeholder={tr("Filter the list, or type lat, lon", "Saring daftar, atau ketik lintang, bujur")} aria-label={tr("Search places", "Cari tempat")} />
        <button className="btn" type="submit">{tr("Search OpenStreetMap", "Cari di OpenStreetMap")}</button>
        <button className="btn" type="button" onClick={locate}>◎ {tr("Use my location", "Pakai lokasi saya")}</button>
        <select className="field" value={region} onChange={(e) => setRegion(e.target.value as typeof region)} aria-label={tr("Region", "Wilayah")}>
          <option value="all">{tr("All regions", "Semua wilayah")}</option>
          {Object.entries(REGION).map(([k, [en, id]]) => <option key={k} value={k}>{tr(en, id)}</option>)}
        </select>
      </form>
      <p className="note" role="status">{msg}</p>
      {hits.map((h) => <button key={h.name} className="btn mb-1 mr-1 text-left" onClick={() => go(h.lat, h.lon, h.name)}>{h.name}</button>)}
      <div className="mt-2 grid gap-3 lg:grid-cols-[1fr_22rem]">
        <div>
          <MapView center={view.center} zoom={view.zoom} features={FEATURES} year={2026} showUncertainty={false}
            markers={view.label ? [{ lon: view.center[0], lat: view.center[1], label: view.label.slice(0, 40) }] : []}
            onPick={(lon, lat) => setView({ center: [lon, lat], zoom: Math.max(view.zoom, 11), label: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, city: null })} />
          {view.label && <div className="card mt-2" role="status" data-testid="selected-place">
            <b>{view.label}</b> <span className="font-mono text-xs">{view.center[1].toFixed(5)}, {view.center[0].toFixed(5)}</span>
            {view.city ? <p className="mt-2 flex flex-wrap gap-2"><Link className="btn btn-primary" href={`/time-machine/?city=${view.city}`}>{tr("Open in Time Machine", "Buka di Mesin Waktu")}</Link><Link className="btn" href={`/place/?city=${view.city}`}>{tr("Location memory", "Memori lokasi")}</Link></p>
              : <p className="note mt-1">{near(view.center[1], view.center[0]) ? tr("Documented features lie within 3 km.", "Ada objek terdokumentasi dalam 3 km.") : tr("Not yet documented in TIME LAYERS: no historical records, dates or reconstructions are shown for this spot.", "Belum terdokumentasi di TIME LAYERS: tidak ada catatan, tanggal, atau rekonstruksi sejarah untuk titik ini.")}</p>}
          </div>}
        </div>
        <ul className="max-h-[60vh] space-y-1 overflow-auto" data-testid="place-list">
          {list.map((p) => (
            <li key={p.n}><button className="btn w-full !justify-between text-left" onClick={() => go(p.lat, p.lon, p.name, p.city, p.city ? CITIES[p.city].zoom : 12)}>
              <span>{p.name}</span><span className="font-mono text-[0.65rem]" style={{ color: p.city ? "#4ade80" : "#e59f5a" }}>{p.city ? "● " + tr("documented", "terdokumentasi") : "○ " + tr("not yet", "belum")}</span>
            </button></li>
          ))}
        </ul>
      </div>
    </Page>
  );
}
