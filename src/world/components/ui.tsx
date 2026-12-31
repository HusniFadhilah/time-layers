/** @jsxImportSource @/world/i18n */
"use client";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { X } from "lucide-react";
export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");
export function Btn({
  on,
  kind = "quiet",
  className,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean; kind?: "quiet" | "main" | "line" }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      {...p}
      className={cx(
        "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-medium whitespace-nowrap transition-colors",
        kind === "main"
          ? "bg-volt text-white hover:bg-[#4b8afb]"
          : kind === "line"
            ? "text-snow ring-1 ring-inset ring-ice/25 hover:bg-ice/10"
            : on
              ? "bg-ice/18 text-snow"
              : "text-mist hover:bg-white/6 hover:text-snow",
        className,
      )}
    />
  );
}
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  fmt,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  fmt?: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-[13px] text-mist">
        <span>{label}</span>
        <span className="num text-snow">{fmt ? fmt(value) : value}</span>
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ "--v": `${((value - min) / (max - min || 1)) * 100}%` } as React.CSSProperties}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  );
}
export function Toggle({
  label,
  note,
  on,
  onChange,
  disabled,
}: {
  label: string;
  note?: string;
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex w-full items-start gap-3 rounded-lg py-2 text-left"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] text-snow">{label}</span>
        {note && <span className="block text-[12px] leading-snug text-dim">{note}</span>}
      </span>
      <span className={cx("mt-0.5 h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors", on ? "bg-volt" : "bg-white/15")}>
        <span className={cx("block size-4 rounded-full bg-snow transition-transform", on && "translate-x-4")} />
      </span>
    </button>
  );
}
export function Sheet({
  title,
  onClose,
  children,
  side = "left",
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  side?: "left" | "right";
  wide?: boolean;
}) {
  return (
    <section
      aria-label={title}
      className={cx(
        "glass rise pointer-events-auto absolute z-30 flex flex-col rounded-2xl max-md:inset-x-2 max-md:bottom-[calc(108px+env(safe-area-inset-bottom))] max-md:max-h-[52dvh] md:top-[72px] md:max-h-[calc(100dvh-140px)]",
        side === "left" ? "md:left-4" : "md:right-[72px]",
        wide ? "md:w-[384px]" : "md:w-[336px]",
      )}
    >
      <header className="flex items-center justify-between py-2 pr-2 pl-4">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="grid size-9 place-items-center rounded-lg text-mist hover:bg-white/8 hover:text-snow"
        >
          <X size={17} />
        </button>
      </header>
      <div className="scroll min-h-0 px-4 pb-4">{children}</div>
    </section>
  );
}
export const H = ({ children }: { children: ReactNode }) => (
  <h3 className="mt-5 mb-1.5 text-[13px] font-semibold text-snow first:mt-0">{children}</h3>
);
export const Note = ({ children }: { children: ReactNode }) => <p className="text-[12px] leading-relaxed text-dim">{children}</p>;
export function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col rounded-lg bg-white/6 p-0.5">
      {options.map(([v, t]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={v === value}
          onClick={() => onChange(v)}
          className={cx(
            "min-h-8 rounded-md px-1.5 text-[12.5px] transition-colors",
            v === value ? "bg-ice/20 font-medium text-snow" : "text-mist hover:text-snow",
          )}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
