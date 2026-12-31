/** @jsxImportSource @/world/i18n */
"use client";
import { useRef, useState } from "react";
import { useStore } from "@/world/lib/store";
import type { Actions } from "./App";
import { ArrowDown, ArrowUp } from "lucide-react";

/** Touch joystick, plus keyboard hints on devices with a mouse. */
export function Hands({ a }: { a: Actions }) {
  const { mode, panel, inspect } = useStore(),
    [k, setK] = useState({ x: 0, y: 0 }),
    id = useRef(-1),
    c = useRef({ x: 0, y: 0 }),
    e = a.engine;
  if (!["street", "vehicle", "drone"].includes(mode)) return null;
  const mv = (x: number, y: number) => {
      const R = 42;
      let dx = x - c.current.x,
        dy = y - c.current.y;
      const l = Math.hypot(dx, dy);
      if (l > R) {
        dx *= R / l;
        dy *= R / l;
      }
      setK({ x: dx, y: dy });
      e.setStick(dx / R, dy / R);
    },
    up = () => {
      id.current = -1;
      setK({ x: 0, y: 0 });
      e.setStick(0, 0);
    },
    hold = (key: string) => ({
      onPointerDown: (ev: React.PointerEvent) => {
        ev.currentTarget.setPointerCapture(ev.pointerId);
        e.keys.add(key);
        e.render();
      },
      onPointerUp: () => e.keys.delete(key),
      onPointerCancel: () => e.keys.delete(key),
    });
  const hint = {
    street: "Click to look with the mouse. WASD to walk, Shift to hurry, Esc to release.",
    vehicle: "Hold A or D to turn at the next junction, S to brake, W to speed up.",
    drone: "WASD to fly, Q and E for height, Shift for speed. Drag to pan, Ctrl-drag to tilt.",
  }[mode as "street"];
  return (
    <>
      {!panel && !inspect && (
        <div className="absolute bottom-[calc(116px+env(safe-area-inset-bottom))] left-4 z-20 flex items-end gap-3 pointer-fine:hidden">
          <div
            aria-label="Movement joystick"
            role="application"
            className="glass relative size-[108px] touch-none rounded-full"
            onPointerDown={(ev) => {
              ev.currentTarget.setPointerCapture(ev.pointerId);
              id.current = ev.pointerId;
              const r = ev.currentTarget.getBoundingClientRect();
              c.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
              mv(ev.clientX, ev.clientY);
            }}
            onPointerMove={(ev) => {
              if (ev.pointerId === id.current) mv(ev.clientX, ev.clientY);
            }}
            onPointerUp={up}
            onPointerCancel={up}
          >
            <span
              className="absolute top-1/2 left-1/2 size-11 rounded-full bg-ice/70"
              style={{ transform: `translate(calc(-50% + ${k.x}px), calc(-50% + ${k.y}px))` }}
            />
          </div>
          {mode === "drone" && (
            <div className="glass flex flex-col rounded-xl p-1">
              <button type="button" aria-label="Climb" {...hold("e")} className="grid size-11 touch-none place-items-center text-mist">
                <ArrowUp size={18} />
              </button>
              <button type="button" aria-label="Descend" {...hold("q")} className="grid size-11 touch-none place-items-center text-mist">
                <ArrowDown size={18} />
              </button>
            </div>
          )}
        </div>
      )}
      {!panel && (
        <p className="pointer-events-none absolute right-[76px] bottom-[56px] z-20 hidden max-w-[440px] text-right text-[12px] text-snow/80 [text-shadow:0_1px_3px_#000] md:pointer-fine:block">
          {hint}
        </p>
      )}
    </>
  );
}
