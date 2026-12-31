"use client";
import { useRef } from "react";

export interface View { x: number; y: number; k: number }
export const HOME: View = { x: 0, y: 0, k: 1 };

/** Shared pan/zoom so that several frames stay synchronised. Offsets are fractions of the frame size. */
export default function PanZoom({ view, onChange, children, label, className, aspect }: {
  view: View; onChange: (v: View) => void; children: React.ReactNode; label: string; className?: string; aspect: number;
}) {
  const drag = useRef<{ x: number; y: number } | null>(null);
  const el = useRef<HTMLDivElement>(null);
  const clamp = (v: View): View => { const k = Math.min(8, Math.max(1, v.k)); const m = (k - 1) / 2; return { k, x: Math.min(m, Math.max(-m, v.x)), y: Math.min(m, Math.max(-m, v.y)) }; };
  const step = 0.08;
  return (
    <div>
      <div ref={el} role="group" aria-label={label} tabIndex={0} className={`relative w-full touch-none select-none overflow-hidden rounded-xl bg-char ${className ?? ""}`} style={{ aspectRatio: aspect }}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!drag.current) return; const r = el.current!.getBoundingClientRect(); onChange(clamp({ ...view, x: view.x + (e.clientX - drag.current.x) / r.width, y: view.y + (e.clientY - drag.current.y) / r.height })); drag.current = { x: e.clientX, y: e.clientY }; }}
        onPointerUp={() => (drag.current = null)}
        onKeyDown={(e) => {
          const d: Record<string, Partial<View>> = { ArrowLeft: { x: view.x + step }, ArrowRight: { x: view.x - step }, ArrowUp: { y: view.y + step }, ArrowDown: { y: view.y - step }, "+": { k: view.k * 1.25 }, "=": { k: view.k * 1.25 }, "-": { k: view.k / 1.25 }, "0": HOME };
          if (d[e.key]) { e.preventDefault(); onChange(clamp({ ...view, ...d[e.key] })); }
        }}>
        <div className="absolute inset-0" style={{ transform: `translate(${view.x * 100}%, ${view.y * 100}%) scale(${view.k})` }}>{children}</div>
      </div>
      <div className="mt-1 flex gap-1">
        <button className="btn" onClick={() => onChange(clamp({ ...view, k: view.k * 1.4 }))} aria-label="Zoom in">＋</button>
        <button className="btn" onClick={() => onChange(clamp({ ...view, k: view.k / 1.4 }))} aria-label="Zoom out">－</button>
        <button className="btn" onClick={() => onChange(HOME)}>⟲</button>
      </div>
    </div>
  );
}
