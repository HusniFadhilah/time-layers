"use client";
import Link from "next/link";
import { Page, useTr } from "@/components/ui";

export default function About() {
  const { tr } = useTr();
  return (
    <Page title={tr("About TIME LAYERS", "Tentang TIME LAYERS")}>
      <div className="card max-w-3xl space-y-3 text-sm leading-relaxed">
        <p className="font-display text-xl">{tr("Every Place Has a Thousand Stories.", "Setiap Tempat Menyimpan Seribu Cerita.")}</p>
        <p>{tr("TIME LAYERS puts documented history, present-day geography and clearly labelled speculation on one map, so that you can see which is which.", "TIME LAYERS menaruh sejarah terdokumentasi, geografi masa kini, dan spekulasi berlabel jelas pada satu peta, supaya Anda bisa membedakannya.")}</p>
        <p>{tr("It is a starting atlas, not a complete one. Three city centres have curated records. Missing information stays missing.", "Ini atlas awal, belum lengkap. Tiga pusat kota punya catatan kurasi. Informasi yang tidak ada dibiarkan kosong.")}</p>
        <p>{tr("No account, no paid service and no AI API is needed. Saved views, contributions and uploaded images stay in your browser. The base map is loaded from OpenFreeMap; place search sends your query to Nominatim only when you press Search; your location is read only after you allow it.", "Tanpa akun, layanan berbayar, atau API AI. Tampilan tersimpan, kontribusi, dan gambar unggahan tetap di peramban Anda. Peta dasar dimuat dari OpenFreeMap; pencarian tempat mengirim kata kunci ke Nominatim hanya saat Anda menekan Cari; lokasi dibaca hanya setelah Anda izinkan.")}</p>
        <p>{tr("Found an error? Historical corrections are welcome with a source.", "Menemukan kesalahan? Koreksi sejarah disambut bila disertai sumber.")}</p>
        <p><Link className="btn" href="/sources/">{tr("Sources and Methodology", "Sumber dan Metodologi")}</Link> <Link className="btn btn-primary" href="/explore/">{tr("Explore a Place", "Jelajahi Tempat")}</Link></p>
      </div>
    </Page>
  );
}
