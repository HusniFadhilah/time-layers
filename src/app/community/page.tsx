"use client";
import { useEffect, useState } from "react";
import { Page, useTr } from "@/components/ui";
import { CITIES } from "@/lib/data";
import { sensitiveContent } from "@/lib/contrib";
import { downloadText } from "@/lib/export";
import { listAll, put, remove, newId } from "@/lib/store";

interface Entry { id: string; city: string; place: string; date: string; description: string; permission: string; image?: string; status: "pending" | "approved" | "rejected" | "reported"; createdAt: string }

/** Re-encoding through a canvas drops EXIF, GPS and other embedded metadata. */
async function stripMetadata(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.88);
}
const EMPTY = { city: "semarang", place: "", date: "", description: "", permission: "" };

export default function Community() {
  const { tr } = useTr();
  const [items, setItems] = useState<Entry[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [own, setOwn] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState("");
  const load = () => listAll<Entry>("contributions").then((v) => setItems(v.sort((a, b) => b.createdAt.localeCompare(a.createdAt)))).catch(() => setMsg("IndexedDB ✕"));
  useEffect(() => { void load(); }, []);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = sensitiveContent(`${form.place}\n${form.description}`);
    if (found.length) return setMsg(tr(`Not saved: remove private details (${found.join(", ")}).`, `Tidak disimpan: hapus data pribadi (${found.join(", ")}).`));
    if (!own) return setMsg(tr("Please confirm the ownership declaration.", "Centang pernyataan kepemilikan."));
    try {
      await put<Entry>("contributions", { id: newId(), ...form, image: file ? await stripMetadata(file) : undefined, status: "pending", createdAt: new Date().toISOString() });
      setForm(EMPTY); setOwn(false); setFile(null); (e.target as HTMLFormElement).reset(); setMsg(tr("Saved on this device, awaiting your review.", "Tersimpan di perangkat ini, menunggu tinjauan.")); await load();
    } catch { setMsg(tr("The image could not be read or saved.", "Gambar tidak bisa dibaca atau disimpan.")); }
  }
  const status = (s: Entry["status"]) => ({ pending: tr("pending", "menunggu"), approved: tr("approved", "disetujui"), rejected: tr("rejected", "ditolak"), reported: tr("reported", "dilaporkan") })[s];

  return (
    <Page title={tr("Community Contributions", "Kontribusi Komunitas")} intro={tr("Add memories or photos as community material, always kept apart from archival records. There is no server: entries stay in this browser until you export them.", "Tambahkan kenangan atau foto sebagai materi komunitas, selalu dipisahkan dari catatan arsip. Tidak ada server: entri tetap di peramban ini sampai Anda ekspor.")}>
      <form onSubmit={submit} className="card grid gap-2 sm:grid-cols-2">
        <label className="note">{tr("City", "Kota")}<select className="field block w-full" value={form.city} onChange={set("city")}>{Object.entries(CITIES).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></label>
        <label className="note">{tr("Place (no private addresses)", "Tempat (tanpa alamat pribadi)")}<input required maxLength={120} className="field block w-full" value={form.place} onChange={set("place")} /></label>
        <label className="note">{tr("Approximate date", "Perkiraan tanggal")}<input required maxLength={60} className="field block w-full" value={form.date} onChange={set("date")} /></label>
        <label className="note">{tr("Permission to share", "Izin berbagi")}<select required className="field block w-full" value={form.permission} onChange={set("permission")}><option value="">—</option><option value="CC BY 4.0">CC BY 4.0</option><option value="CC BY-SA 4.0">CC BY-SA 4.0</option><option value="private">{tr("Private: keep to myself", "Pribadi: hanya untuk saya")}</option></select></label>
        <label className="note sm:col-span-2">{tr("Description", "Deskripsi")}<textarea required maxLength={1500} rows={3} className="field block w-full" value={form.description} onChange={set("description")} /></label>
        <label className="note sm:col-span-2">{tr("Photo (optional; metadata is removed)", "Foto (opsional; metadata dihapus)")}<input type="file" accept="image/*" className="field block w-full" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <label className="note flex items-start gap-2 sm:col-span-2"><input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} />{tr("This is my own work or memory, or I have permission to share it, and it exposes no private information about others.", "Ini karya atau ingatan saya sendiri, atau saya berizin membagikannya, dan tidak membuka informasi pribadi orang lain.")}</label>
        <button className="btn btn-primary" type="submit">{tr("Save contribution", "Simpan kontribusi")}</button>
        <p className="note" role="status">{msg}</p>
      </form>
      <ul className="mt-3 space-y-2" data-testid="contributions">{items.map((x) => (
        <li key={x.id} className="card space-y-1">
          <p className="label">{tr("Community · unverified", "Komunitas · belum terverifikasi")} · {status(x.status)}</p>
          <b>{x.place}</b> <span className="note">{CITIES[x.city as keyof typeof CITIES]?.name} · {x.date} · {x.permission}</span>
          {x.status === "rejected" || x.status === "reported" ? <p className="note">{tr("Hidden by moderation.", "Disembunyikan oleh moderasi.")}</p> : <>
            <p className="text-sm">{x.description}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {x.image && <img src={x.image} alt={x.place} className="max-h-60 rounded" />}
          </>}
          <div className="flex flex-wrap gap-2">
            {([["approved", tr("Approve", "Setujui")], ["rejected", tr("Reject", "Tolak")], ["reported", tr("Report", "Laporkan")]] as const).map(([s, l]) => <button key={s} className="btn" aria-pressed={x.status === s} onClick={() => put("contributions", { ...x, status: s }).then(load)}>{l}</button>)}
            <button className="btn" onClick={() => remove("contributions", x.id).then(load)}>{tr("Remove", "Hapus")}</button>
          </div>
        </li>))}</ul>
      {items.some((x) => x.status === "approved" && x.permission !== "private") && <button className="btn mt-3" onClick={() => downloadText("timelayers-community.json", JSON.stringify(items.filter((x) => x.status === "approved" && x.permission !== "private").map((x) => ({ ...x, factKind: "community", verified: false })), null, 2))}>⤓ {tr("Export approved, shareable entries", "Ekspor entri disetujui yang boleh dibagikan")}</button>}
    </Page>
  );
}
