/** @jsxImportSource @/world/i18n */
"use client";
import { useEffect, useState } from "react";
import { ExternalLink, LoaderCircle, X } from "lucide-react";
import { S, useStore } from "@/world/lib/store";
import type { Confidence } from "@/world/lib/types";
import { fmtLL } from "@/world/lib/geo";
import type { Actions } from "./App";
import { streetPhotos, type Photo } from "@/world/lib/photos";
import { Btn, H, Note } from "./ui";

const LABEL: Record<Confidence, [string, string]> = {
  verified: ["Verified source geometry", "#31a0ff"],
  measured: ["Measured reconstruction", "#5b7cff"],
  estimated: ["Estimated reconstruction", "#e8a13c"],
  enhancement: ["Visual enhancement", "#a487e8"],
  unknown: ["Unknown", "#9aa0a8"],
};
const Rows = ({ f }: { f: { label: string; value: string; source?: string }[] }) => (
  <dl className="grid gap-1.5">
    {f.map((x) => (
      <div key={x.label} className="flex justify-between gap-4 text-[13px]">
        <dt className="shrink-0 text-mist">{x.label}</dt>
        <dd className="text-right">
          {x.value}
          {x.source && <span className="block text-[11px] text-dim">{x.source}</span>}
        </dd>
      </div>
    ))}
  </dl>
);
export function InspectCard({ a }: { a: Actions }) {
  const i = useStore((s) => s.inspect),
    [note, setNote] = useState<string | null>(null),
    [ph, setPh] = useState<Photo[] | null | "busy" | "err">(null),
    key = i ? `${i.lon.toFixed(6)}${i.lat.toFixed(6)}${i.kind}` : "";
  useEffect(() => {
    const t = setTimeout(() => {
      setNote(null);
      setPh(null);
    }, 0);
    return () => clearTimeout(t);
  }, [key]);
  if (!i) return null;
  const [cl, cc] = LABEL[i.confidence];
  const photos = async () => {
    setPh("busy");
    try {
      setPh(await streetPhotos(i.lon, i.lat));
    } catch {
      setPh("err");
    }
  };
  return (
    <section
      aria-label="Selected object"
      className="glass rise absolute z-30 flex flex-col rounded-2xl max-md:inset-x-2 max-md:bottom-[calc(108px+env(safe-area-inset-bottom))] max-md:max-h-[50dvh] md:top-[76px] md:right-[72px] md:max-h-[calc(100dvh-140px)] md:w-[340px]"
    >
      <header className="flex items-start gap-2 py-3 pr-2 pl-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] leading-snug font-semibold text-balance">{i.title}</h2>
          {i.subtitle && <p className="text-[12.5px] text-mist">{i.subtitle}</p>}
        </div>
        {i.loading && <LoaderCircle size={15} className="mt-2.5 animate-spin text-ice" />}
        <button
          type="button"
          aria-label="Close"
          onClick={() => S().set({ inspect: null })}
          className="grid size-9 place-items-center rounded-lg text-mist hover:bg-white/8 hover:text-snow"
        >
          <X size={17} />
        </button>
      </header>
      <div className="scroll min-h-0 px-4 pb-4">
        {i.image && (
          <a href={i.image.link} target="_blank" rel="noreferrer" className="mb-3 block">
            <img src={i.image.url} alt={`Photo of ${i.title}`} className="max-h-44 w-full rounded-lg object-cover" />
            <span className="mt-1 block text-[11px] text-dim">{i.image.credit}</span>
          </a>
        )}
        <div className="rounded-lg bg-white/5 p-3">
          <p className="flex items-center gap-2 text-[13px] font-medium">
            <span className="size-2.5 rounded-full" style={{ background: cc }} />
            {cl}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-mist">{i.confidenceNote}</p>
        </div>
        {i.facts.length > 0 && (
          <div className="mt-3">
            <Rows f={i.facts} />
          </div>
        )}
        {i.about && (
          <>
            <H>About</H>
            <p className="text-[13px] leading-relaxed text-mist select-text">{i.about.text}</p>
            <a
              href={i.about.url}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex items-center gap-1.5 text-[12.5px] text-ice hover:underline"
            >
              {i.about.source} <ExternalLink size={12} />
            </a>
          </>
        )}
        {i.links && (
          <ul className="mt-3 grid gap-1">
            {i.links.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  {...(l.external ? { target: "_blank", rel: "noreferrer" } : {})}
                  className="inline-flex items-center gap-1.5 text-[12.5px] text-ice hover:underline"
                >
                  {l.label} <ExternalLink size={12} className="shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        )}
        <H>Position</H>
        <p className="num text-[12.5px] select-text">{fmtLL(i.lon, i.lat, 6)}</p>
        <p className="num text-[12.5px] text-mist">
          {i.elevation.toFixed(1)} m {i.kind === "photoreal" ? "above the ellipsoid" : "above sea level"}
        </p>
        <H>Where this comes from</H>
        <Rows f={i.provenance} />
        <div className="mt-4 flex flex-wrap gap-2">
          <Btn kind="line" onClick={() => void a.engine.flyTo({ name: i.title, lon: i.lon, lat: i.lat, source: "" }, { range: 230 })}>
            Fly here
          </Btn>
          <Btn
            kind="line"
            onClick={() => {
              S().set({ mode: "cinematic", panel: null });
              void a.engine.cinema.play("orbit", [i.lon, i.lat]);
            }}
          >
            Orbit
          </Btn>
          {i.kind !== "photoreal" && (
            <Btn
              kind="line"
              onClick={() => {
                S().set({ panel: "route" });
                void a.engine.drive.route(a.engine.look(), { name: i.title, lon: i.lon, lat: i.lat, source: "" }).then((ok) => {
                  if (ok) a.engine.drive.showRoute();
                });
              }}
            >
              Route here
            </Btn>
          )}
          <Btn kind="line" onClick={() => setNote("")}>
            Add note
          </Btn>
          <Btn kind="line" onClick={() => void photos()}>
            Street photos
          </Btn>
        </div>
        {note !== null && (
          <form
            className="mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!note.trim()) return;
              S().set({
                notes: [
                  {
                    id: crypto.randomUUID(),
                    text: note.trim(),
                    lon: i.lon,
                    lat: i.lat,
                    height: i.elevation + (i.kind === "building" ? Number.parseFloat(i.facts[0]?.value) || 0 : 0),
                    created: new Date().toISOString(),
                  },
                  ...S().notes,
                ],
              });
              setNote(null);
              S().say("Note placed on the map.");
            }}
          >
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={400}
              autoFocus
              aria-label="Note"
              placeholder="Write a note"
              className="w-full resize-none rounded-lg bg-white/7 p-3 text-[16px] outline-none placeholder:text-dim md:text-[13.5px]"
            />
            <div className="mt-1.5 flex gap-2">
              <Btn kind="main" type="submit">
                Place note
              </Btn>
              <Btn onClick={() => setNote(null)}>Cancel</Btn>
            </div>
          </form>
        )}
        {ph === "busy" && (
          <div className="mt-3">
            <Note>Looking for open street photos within 100 m…</Note>
          </div>
        )}
        {ph === "err" && (
          <div className="mt-3">
            <Note>The photo services did not answer.</Note>
          </div>
        )}
        {Array.isArray(ph) &&
          (ph.length ? (
            <ul className="mt-3 grid grid-cols-2 gap-2">
              {ph.map((p) => (
                <li key={p.id}>
                  <a href={p.full ?? p.page} target="_blank" rel="noreferrer">
                    <img
                      src={p.thumb}
                      alt={`Street photo from ${p.date}`}
                      loading="lazy"
                      className="aspect-video w-full rounded-md object-cover"
                    />
                    <span className="block text-[11px] leading-snug text-dim">
                      {p.date}, {p.source}, {p.license}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-3">
              <Note>No open street photo within 100 m. Panoramax was searched; Mapillary is added when the site is built with a token.</Note>
            </div>
          ))}
      </div>
    </section>
  );
}
