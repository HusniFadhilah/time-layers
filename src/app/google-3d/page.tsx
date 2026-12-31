"use client";
import { useRef, useState } from "react";
import { Page, useTr } from "@/components/ui";

/**
 * Google photorealistic 3D, on its own page. Google's terms forbid showing its map content with or near
 * a non-Google map, so nothing else is drawn here and nothing is read, stored or exported from it.
 */
export default function Google3D() {
  const { tr } = useTr();
  const [key, setKey] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "shown" | "auth" | "error">("idle");
  const host = useRef<HTMLDivElement>(null);

  const load = (e: React.FormEvent) => {
    e.preventDefault();
    const w = window as unknown as Record<string, unknown>;
    if (!key.trim() || w.google) return;
    setState("loading");
    w.gm_authFailure = () => setState("auth");
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://maps.googleapis.com/maps/api/js?loading=async&libraries=maps3d&callback=__tlMaps&key=${encodeURIComponent(key.trim())}`;
    s.onerror = () => setState("error");
    w.__tlMaps = () => {
      const map = document.createElement("gmp-map-3d");
      // Gereja Blenduk, Kota Lama Semarang
      for (const [k, v] of Object.entries({ center: "-6.96817,110.42749,15", range: "260", tilt: "65", heading: "340", mode: "hybrid" })) map.setAttribute(k, v);
      map.style.cssText = "display:block;width:100%;height:100%";
      host.current?.replaceChildren(map);
      setState((c) => (c === "auth" ? c : "shown"));
    };
    document.head.appendChild(s);
  };

  return (
    <Page title={tr("Google 3D view", "Tampilan 3D Google")}
      intro={tr("Google's own 3D map of Gereja Blenduk, loaded directly from Google with your API key. Photorealistic coverage at this location has not been verified, and the view has not been tested with a key.",
        "Peta 3D milik Google untuk Gereja Blenduk, dimuat langsung dari Google dengan kunci API Anda. Cakupan fotorealistis di lokasi ini belum diverifikasi, dan tampilan ini belum diuji dengan kunci.")}>
      <form onSubmit={load} className="card mb-3 space-y-2">
        <label className="label block" htmlFor="gkey">{tr("Google Maps Platform API key", "Kunci API Google Maps Platform")}</label>
        <div className="flex flex-wrap gap-2">
          <input id="gkey" type="password" autoComplete="off" className="field min-w-0 flex-1" value={key} onChange={(e) => setKey(e.target.value)} />
          <button type="submit" className="btn btn-primary" disabled={!key.trim() || state !== "idle"}>{tr("Load", "Muat")}</button>
        </div>
        <p className="note">{tr("The key stays in this tab and is not saved. Google may bill your project for map loads. Restrict the key to this site's address.",
          "Kunci hanya berada di tab ini dan tidak disimpan. Google dapat menagih proyek Anda untuk pemuatan peta. Batasi kunci ke alamat situs ini.")}</p>
      </form>
      <p role="status" className="note mb-2">
        {state === "loading" && tr("Loading Google Maps…", "Memuat Google Maps…")}
        {state === "auth" && tr("Google rejected the key. Check that it is valid and allowed to use Maps JavaScript API, then reload the page.", "Google menolak kunci. Periksa apakah valid dan diizinkan memakai Maps JavaScript API, lalu muat ulang halaman.")}
        {state === "error" && tr("Google Maps could not be reached.", "Google Maps tidak dapat dihubungi.")}
      </p>
      <div ref={host} className="h-[65vh] min-h-80 overflow-hidden rounded-xl border border-gold/25 bg-char" data-testid="google-host" />
    </Page>
  );
}
