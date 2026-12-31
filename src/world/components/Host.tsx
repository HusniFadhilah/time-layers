/** @jsxImportSource @/world/i18n */
"use client";
// The pieces that tie the 3D explorer to the rest of TIME LAYERS.
import { Clock3, MapPin } from "lucide-react";
import { useContext } from "react";
import { Ctx, useTr } from "@/components/ui";
import { CITIES, FEATURES } from "@/lib/data";
import { centroid } from "@/lib/geo";
import { nameAt } from "@/lib/temporal";
import type { CityId } from "@/lib/types";
import { geodesic } from "@/world/lib/geo";
import type { Actions } from "./App";
import { H, Note } from "./ui";

/** Full page loads in and out of the explorer: they free the WebGL context and keep the two style sheets apart. */
export function Home() {
  return (
    <a
      href="/"
      aria-label="TIME LAYERS home"
      title="TIME LAYERS home"
      className="glass pointer-events-auto grid size-12 shrink-0 place-items-center rounded-xl text-mist hover:text-snow"
    >
      <Clock3 size={18} aria-hidden />
    </a>
  );
}
export function LangSwitch() {
  const { lang } = useTr();
  const { setLang } = useContext(Ctx);
  return (
    <div role="group" aria-label="Language" className="glass pointer-events-auto flex h-12 items-center rounded-xl p-1">
      {(["en", "id"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          className={`h-10 rounded-lg px-3 text-[13px] ${lang === l ? "bg-ice/18 text-snow" : "text-mist hover:text-snow"}`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

/** Sourced historical records of TIME LAYERS around the place in view, with a way into the Time Machine. */
export function History({ a }: { a: Actions }) {
  const { tr, lang } = useTr();
  const here = a.engine.look();
  const near = FEATURES.map((f) => ({ f, c: centroid(f.geometry) }))
    .map((x) => ({ ...x, d: geodesic(here, [x.c[0], x.c[1]]) }))
    .filter((x) => x.d < 900)
    .sort((p, q) => p.d - q.d)
    .slice(0, 6);
  const city = (Object.keys(CITIES) as CityId[]).find((k) => geodesic(here, CITIES[k].center) < 12000);
  if (!near.length && !city) return null;
  return (
    <>
      <H>{tr("Documented history", "Sejarah terdokumentasi")}</H>
      <ul className="-mx-2">
        {near.map(({ f, c, d }) => (
          <li key={f.id}>
            <button
              type="button"
              onClick={() => void a.engine.flyTo({ name: f.name, lon: c[0], lat: c[1], source: "TIME LAYERS" }, { range: 280, pitch: -30 })}
              className="flex w-full items-start gap-2.5 rounded-lg p-2 text-left hover:bg-white/6"
            >
              <MapPin size={15} className="mt-0.5 shrink-0 text-ice" />
              <span className="min-w-0">
                <span className="block truncate text-[13.5px]">{nameAt(f, new Date().getFullYear())}</span>
                <span className="block text-[12px] leading-snug text-dim">
                  {Math.round(d)} m · {f.description[lang].slice(0, 110)}…
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {city && (
        <a href={`/time-machine/?city=${city}`} className="mt-1 inline-block text-[13px] text-ice underline-offset-4 hover:underline">
          {tr(`Open the ${CITIES[city].name} Time Machine`, `Buka Mesin Waktu ${CITIES[city].name}`)}
        </a>
      )}
      {!near.length && <Note>{tr("No dated record within 900 m of this view.", "Tidak ada catatan bertanggal dalam 900 m dari tampilan ini.")}</Note>}
    </>
  );
}
