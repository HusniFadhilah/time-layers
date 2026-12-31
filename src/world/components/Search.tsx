/** @jsxImportSource @/world/i18n */
"use client";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, MapPin, Search as Icon, X } from "lucide-react";
import { SEMARANG, search } from "@/world/lib/places";
import { parseBbox, parseCoordinates } from "@/world/lib/geo";
import type { Target } from "@/world/lib/types";
import { S, useStore } from "@/world/lib/store";
import type { Actions } from "./App";
import { cx } from "./ui";

export function useSearch() {
  const [q, setQ] = useState(""),
    [r, setR] = useState<Target[] | null>(null),
    [st, setSt] = useState<"idle" | "busy" | "err">("idle"),
    [err, setErr] = useState(""),
    [asked, setAsked] = useState(""),
    n = useRef(0);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 3) {
      const x = setTimeout(() => {
        setR(null);
        setSt("idle");
      }, 0);
      return () => clearTimeout(x);
    }
    const s0 = S();
    // Names go to OpenStreetMap only when the visitor asks (its usage policy forbids search-as-you-type).
    if (asked !== t && !parseBbox(t) && !parseCoordinates(t) && !(s0.provider === "google" && s0.googleKey)) {
      const x = setTimeout(() => {
        setR([{ name: "Search OpenStreetMap", detail: t, lon: 0, lat: 0, source: "", ask: true }]);
        setSt("idle");
      }, 0);
      return () => clearTimeout(x);
    }
    const id = ++n.current,
      h = setTimeout(async () => {
        setSt("busy");
        try {
          const s = S(),
            l = await search(t, s.provider === "google" ? s.googleKey : undefined);
          if (id === n.current) {
            setR(l);
            setSt("idle");
          }
        } catch (e) {
          if (id === n.current) {
            setSt("err");
            setErr((e as Error).message);
            setR(null);
          }
        }
      }, asked === t ? 0 : 550);
    return () => clearTimeout(h);
  }, [q, asked]);
  /** Handles the "search for this name" row; returns false for a real result. */
  const ask = (t: Target) => {
    if (!t.ask) return false;
    setAsked(q.trim());
    return true;
  };
  return { q, setQ, r, setR, st, err, ask };
}

export function Search({ a, big }: { a: Actions; big?: boolean }) {
  const { q, setQ, r, st, err, ask } = useSearch(),
    [open, setOpen] = useState(false),
    [i, setI] = useState(0),
    place = useStore((s) => s.place),
    box = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null);
  const local = SEMARANG.filter((t) => q && t.name.toLowerCase().includes(q.toLowerCase())),
    list: Target[] = q.trim().length < 3 ? (q ? local : big ? [] : SEMARANG) : [...local, ...(r ?? [])];
  useEffect(() => {
    const f = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", f);
    return () => document.removeEventListener("pointerdown", f);
  }, []);
  const pick = (t: Target) => {
    if (ask(t)) return;
    setOpen(false);
    setQ("");
    input.current?.blur();
    void a.go(t);
  };
  return (
    <div ref={box} className="relative" role="search">
      <div className={cx("glass flex items-center gap-2.5 pr-1.5 pl-4", big ? "h-14 rounded-2xl" : "h-12 rounded-xl")}>
        <Icon size={17} className="shrink-0 text-ice" aria-hidden />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setI(0);
          }}
          onFocus={() => setOpen(true)}
          placeholder={place && !big ? place.name : "City, street, landmark or coordinates"}
          aria-label="Search for a place"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={open}
          aria-controls="results"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setI((x) => Math.min(list.length - 1, x + 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setI((x) => Math.max(0, x - 1));
            }
            if (e.key === "Enter" && list[i]) pick(list[i]);
            if (e.key === "Escape") {
              setOpen(false);
              input.current?.blur();
            }
          }}
          className={cx(
            "min-w-0 flex-1 bg-transparent outline-none placeholder:text-mist/80",
            big ? "text-[16px]" : "text-[16px] md:text-[14px]",
          )}
        />
        {st === "busy" ? (
          <LoaderCircle size={16} className="mr-2.5 animate-spin text-ice" />
        ) : (
          q && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQ("");
                input.current?.focus();
              }}
              className="grid size-9 place-items-center rounded-lg text-mist hover:text-snow"
            >
              <X size={16} />
            </button>
          )
        )}
      </div>
      {open && (list.length > 0 || st === "err" || (q.trim().length > 2 && r)) && (
        <div
          id="results"
          role="listbox"
          className={cx(
            "glass rise scroll absolute inset-x-0 z-50 max-h-[min(420px,52dvh)] rounded-xl p-1.5",
            big ? "max-md:bottom-[calc(100%+8px)] md:top-[calc(100%+8px)]" : "top-[calc(100%+8px)]",
          )}
        >
          {!q && <p className="px-2.5 pt-1.5 pb-1 text-[12px] text-dim">Start in Semarang, or type any place on Earth</p>}
          {st === "err" && <p className="px-2.5 py-2 text-[13px] text-amber">{err}</p>}
          {st !== "err" && !list.length && st !== "busy" && (
            <p className="px-2.5 py-2 text-[13px] text-mist">Nothing found. Try a wider name, or latitude and longitude.</p>
          )}
          {list.map((t, k) => (
            <button
              key={t.name + t.lon + k}
              type="button"
              role="option"
              aria-selected={k === i}
              onPointerEnter={() => setI(k)}
              onClick={() => pick(t)}
              className={cx("flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left", k === i && "bg-ice/12")}
            >
              <MapPin size={15} className="mt-0.5 shrink-0 text-ice" />
              <span className="min-w-0">
                <span className="block truncate text-[13.5px]">{t.name}</span>
                <span className="block truncate text-[12px] text-dim">{(t as { blurb?: string }).blurb ?? t.detail}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
