/** @jsxImportSource @/world/i18n */
"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Engine } from "@/world/engine/Engine";
import { S, useStore } from "@/world/lib/store";
/** Second 3D view locked to the first one's height, heading and tilt. */
export function Compare({ engine }: { engine: Engine }) {
  const el = useRef<HTMLDivElement>(null),
    [name, setName] = useState(engine.anchor?.name ?? ""),
    place = useStore((s) => s.place),
    [fail, setFail] = useState(false);
  useEffect(() => {
    const e = new Engine(el.current!, true);
    let alive = true;
    e.anchor = engine.anchor;
    e.init()
      .then(() => {
        if (!alive) return;
        Object.assign(window, { __peer: e });
        engine.peer = e;
        engine.render();
      })
      .catch(() => setFail(true));
    const t = setInterval(() => {
      if (engine.anchor && e.anchor !== engine.anchor) {
        e.anchor = engine.anchor;
        setName(engine.anchor.name);
        engine.render();
      }
    }, 400);
    return () => {
      alive = false;
      clearInterval(t);
      engine.peer = null;
      engine.home = null;
      e.destroy();
    };
  }, [engine]);
  return (
    <div className="absolute z-10 overflow-hidden border-ice/40 max-md:inset-x-0 max-md:bottom-0 max-md:h-1/2 max-md:border-t md:inset-y-0 md:right-0 md:w-1/2 md:border-l">
      <div ref={el} className="absolute inset-0" />
      <div
        id="credits-2"
        className="absolute right-2 bottom-[52px] z-10 max-w-[70%] text-right text-[10px] text-snow/80 [text-shadow:0_1px_2px_#000] [&_a]:underline max-md:bottom-[92px]"
      />
      <p className="glass absolute top-[76px] left-3 rounded-lg px-3 py-1.5 text-[13px] max-md:top-2">{name}</p>
      <p className="glass absolute top-[76px] right-[calc(100%+12px)] rounded-lg px-3 py-1.5 text-[13px] whitespace-nowrap max-md:hidden">
        {place?.name}
      </p>
      {fail && <p className="absolute inset-0 grid place-items-center text-[14px] text-mist">The second view could not start.</p>}
      <button
        type="button"
        aria-label="End comparison"
        onClick={() => S().patch("compare", { on: false })}
        className="glass absolute bottom-16 left-3 flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] max-md:bottom-28"
      >
        <X size={14} />
        End comparison
      </button>
    </div>
  );
}
