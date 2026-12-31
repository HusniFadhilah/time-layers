"use client";
import { useState } from "react";
import type { CityId, HistoricFeature } from "@/lib/types";
import { CITIES, isCity } from "@/lib/data";
import { nameAt, presenceAt } from "@/lib/temporal";
import { newId, put, type SavedView } from "@/lib/store";
import { Toggle, useQuery, useTr } from "./ui";
import { PRESENCE } from "./Inspector";

export function useCity(): [CityId, (c: CityId) => void] {
  const [c, set] = useQuery("city", "semarang");
  return [isCity(c) ? c : "semarang", set];
}
export function CityPicker({ city, onChange }: { city: CityId; onChange: (c: CityId) => void }) {
  const { tr } = useTr();
  return <Toggle label={tr("City", "Kota")} value={city} onChange={onChange} options={(Object.keys(CITIES) as CityId[]).map((c) => [c, CITIES[c].name])} />;
}
export function SaveView({ title }: { title: string }) {
  const { tr } = useTr();
  const [msg, setMsg] = useState("");
  return (
    <span className="inline-flex items-center gap-2">
      <button className="btn" onClick={async () => {
        const v: SavedView = { id: newId(), title, url: window.location.pathname + window.location.search, note: "", createdAt: new Date().toISOString() };
        try { await put("collections", v); setMsg(tr("Saved to My Collections", "Tersimpan di Koleksi Saya")); }
        catch { setMsg(tr("This browser blocked local storage", "Peramban memblokir penyimpanan lokal")); }
        setTimeout(() => setMsg(""), 3000);
      }}>☆ {tr("Save view", "Simpan tampilan")}</button>
      <span className="note" role="status">{msg}</span>
    </span>
  );
}
export function FeatureList({ items, year, selectedId, onSelect }: { items: HistoricFeature[]; year: number; selectedId: string | null; onSelect: (id: string) => void }) {
  const { tr } = useTr();
  if (!items.length) return <p className="note">{tr("Nothing matches. Absence here means no record, not proof that nothing existed.", "Tidak ada yang cocok. Kosong berarti tidak ada catatan, bukan bukti bahwa dulu tidak ada apa-apa.")}</p>;
  return (
    <ul className="max-h-80 space-y-1 overflow-auto" data-testid="feature-list">
      {items.map((f) => (
        <li key={f.id}><button className="btn w-full !justify-between text-left" aria-pressed={f.id === selectedId} onClick={() => onSelect(f.id)}>
          <span>{f.status.includes("demolished") ? "◌" : "●"} {nameAt(f, year)}</span>
          <span className="font-mono text-[0.65rem] opacity-80">{tr(PRESENCE[presenceAt(f, year)])}</span>
        </button></li>
      ))}
    </ul>
  );
}
