"use client";
import { useEffect, useState } from "react";
import { Page, useTr } from "@/components/ui";
import { listAll, put, remove, type SavedView } from "@/lib/store";
import { downloadText } from "@/lib/export";

export default function Collections() {
  const { tr, lang } = useTr();
  const [items, setItems] = useState<SavedView[] | null>(null);
  const [err, setErr] = useState(false);
  const load = () => listAll<SavedView>("collections").then((v) => setItems(v.sort((a, b) => b.createdAt.localeCompare(a.createdAt)))).catch(() => setErr(true));
  useEffect(() => { void load(); }, []);
  return (
    <Page title={tr("My Collections", "Koleksi Saya")} intro={tr("Views saved in this browser only. No account needed.", "Tampilan yang disimpan di peramban ini saja. Tanpa akun.")}>
      {err && <p className="card" role="alert">{tr("Local storage is unavailable in this browser.", "Penyimpanan lokal tidak tersedia di peramban ini.")}</p>}
      {items?.length === 0 && <p className="card note">{tr("Nothing saved yet. Use “Save view” on any exploration page.", "Belum ada. Pakai “Simpan tampilan” di halaman eksplorasi.")}</p>}
      <ul className="space-y-2" data-testid="collections">{items?.map((v) => (
        <li key={v.id} className="card flex flex-wrap items-center gap-2">
          <a className="btn btn-primary" href={v.url}>{v.title}</a>
          <span className="note">{new Date(v.createdAt).toLocaleString(lang === "id" ? "id-ID" : "en-GB")}</span>
          <input className="field flex-1" defaultValue={v.note} placeholder={tr("Your note", "Catatan Anda")} aria-label={tr("Your note", "Catatan Anda")} onBlur={(e) => void put("collections", { ...v, note: e.target.value })} />
          <button className="btn" onClick={() => remove("collections", v.id).then(load)}>{tr("Delete", "Hapus")}</button>
        </li>))}</ul>
      {!!items?.length && <button className="btn mt-3" onClick={() => downloadText("timelayers-collections.json", JSON.stringify(items, null, 2))}>⤓ JSON</button>}
    </Page>
  );
}
