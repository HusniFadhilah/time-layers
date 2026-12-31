/** @jsxImportSource @/world/i18n */
"use client";
import { useEffect, useState } from "react";
import {
  Bookmark,
  Camera,
  Car,
  Clapperboard,
  Compass,
  Footprints,
  Globe,
  History,
  Landmark,
  Layers,
  Maximize,
  Minus,
  Plane,
  Plus,
  Ruler,
  Settings,
  SplitSquareHorizontal,
  Sun,
  Share2,
} from "lucide-react";
import { S, useStore, type Panel } from "@/world/lib/store";
import type { Mode } from "@/world/lib/types";
import { fmtDist, fmtLL, solarPosition } from "@/world/lib/geo";
import type { Actions } from "./App";
import { shareUrl } from "@/world/lib/share";
import { cx } from "./ui";

export const MODES: [Mode, string, typeof Globe][] = [
  ["globe", "Globe", Globe],
  ["drone", "Drone", Plane],
  ["street", "Street", Footprints],
  ["vehicle", "Drive", Car],
  ["cinematic", "Cinema", Clapperboard],
  ["landmark", "Landmarks", Landmark],
];
export function ModeSwitch({ compact }: { compact?: boolean }) {
  const mode = useStore((s) => s.mode);
  return (
    <nav
      aria-label="Exploration mode"
      className={cx("glass pointer-events-auto flex h-12 items-center rounded-xl p-1", compact && "w-full justify-between")}
    >
      {MODES.map(([m, t, I]) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => S().set({ mode: m, ...(m === "landmark" ? { panel: "place" as Panel } : {}) })}
          className={cx(
            "flex h-10 items-center justify-center rounded-lg text-[13px] transition-colors",
            compact ? "min-w-0 flex-1 flex-col gap-0.5 text-[10.5px]" : "gap-2 px-3 max-xl:px-2.5",
            mode === m ? "bg-ice/18 font-medium text-snow" : "text-mist hover:text-snow",
          )}
        >
          <I size={compact ? 17 : 16} aria-hidden />
          <span className={cx(!compact && "max-lg:hidden")}>{t}</span>
        </button>
      ))}
    </nav>
  );
}
export const localTime = (ms: number, lon: number) => new Date(ms + Math.round(lon / 15) * 3600000);
export const zone = (lon: number) => {
  const z = Math.round(lon / 15);
  return `UTC${z < 0 ? "−" : "+"}${Math.abs(z)}`;
};
export function TimeChip() {
  const { date, hud, env, panel } = useStore(),
    d = localTime(date, hud.lon),
    sun = solarPosition(new Date(date), hud.lon, hud.lat);
  if (!date) return null;
  return (
    <button
      type="button"
      onClick={() => S().set({ panel: panel === "sky" ? null : "sky" })}
      className="glass flex h-12 items-center gap-3 rounded-xl px-4 text-left whitespace-nowrap hover:bg-navy/80"
    >
      <Sun size={17} className={sun.elevation > 0 ? "text-amber" : "text-dim"} aria-hidden />
      <span>
        <span className="num block text-[13.5px] leading-tight">{d.toISOString().slice(11, 16)}</span>
        <span className="block text-[11px] leading-tight text-dim">
          {d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })},{" "}
          {env.simulated ? "simulated sky" : "model weather"}
        </span>
      </span>
    </button>
  );
}

const T = ({
  label,
  on,
  act,
  children,
  hide,
}: {
  label: string;
  on?: boolean;
  act: () => void;
  children: React.ReactNode;
  hide?: boolean;
}) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    aria-pressed={on}
    onClick={act}
    className={cx(
      "grid size-10 place-items-center rounded-lg transition-colors",
      hide && "max-md:hidden",
      on ? "bg-ice/20 text-snow" : "text-mist hover:bg-white/8 hover:text-snow",
    )}
  >
    {children}
  </button>
);
export function Rail({ a }: { a: Actions }) {
  const { panel, hud, compare, tool, mode } = useStore(),
    e = a.engine,
    open = (p: Panel) => S().set({ panel: S().panel === p ? null : p, ...(innerWidth < 760 ? { inspect: null } : {}) }),
    first = mode === "street" || mode === "vehicle";
  const shot = async () => {
    try {
      const b = await e.screenshot(),
        u = URL.createObjectURL(b),
        l = document.createElement("a"),
        h = e.hud();
      l.href = u;
      l.download = `realworld3d_${h.lat.toFixed(4)}_${h.lon.toFixed(4)}.png`;
      l.click();
      setTimeout(() => URL.revokeObjectURL(u), 5000);
      S().say("Screenshot saved with its data credits.");
    } catch {
      S().say("The screenshot could not be created.");
    }
  };
  const share = async () => {
    const url = shareUrl(location.origin, e.cam(), S().history);
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "TIME LAYERS 3D", url });
      else {
        await navigator.clipboard.writeText(url);
        S().say("Link to this view copied.");
      }
    } catch (x) {
      // Closing the share sheet is not a failure.
      if ((x as Error).name !== "AbortError") S().say(url);
    }
  };
  const full = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => S().say("Fullscreen is not available in this browser."));
  };
  return (
    <div className="scroll pointer-events-none absolute top-[64px] right-2 z-30 flex max-h-[calc(100dvh-190px)] flex-col gap-2 [scrollbar-width:none] md:top-[76px] md:right-4 md:max-h-[calc(100dvh-132px)] [&>div]:shrink-0">
      <div className="glass pointer-events-auto flex flex-col rounded-xl p-1">
        <T label="Face north" act={() => e.north()}>
          <Compass size={18} style={{ transform: `rotate(${-hud.heading - 45}deg)` }} />
        </T>
        {!first && (
          <>
            <T label="Zoom in" act={() => e.zoom(1)}>
              <Plus size={18} />
            </T>
            <T label="Zoom out" act={() => e.zoom(-1)}>
              <Minus size={18} />
            </T>
            <T hide label="Tilt towards the horizon" act={() => e.tilt(12)}>
              <span className="text-[11px] font-semibold">3D</span>
            </T>
            <T hide label="Look straight down" act={() => e.tilt(-90)}>
              <span className="text-[11px] font-semibold">2D</span>
            </T>
          </>
        )}
      </div>
      <div className="glass pointer-events-auto flex flex-col rounded-xl p-1">
        <T label="Layers and views" on={panel === "layers"} act={() => open("layers")}>
          <Layers size={18} />
        </T>
        <T label="Light and weather" on={panel === "sky"} act={() => open("sky")}>
          <Sun size={18} />
        </T>
        <T label="Time travel" on={panel === "time"} act={() => open("time")}>
          <History size={18} />
        </T>
        <T hide label="Compare two places" on={compare.on && compare.kind === "place"} act={() => open("compare")}>
          <SplitSquareHorizontal size={18} />
        </T>
        <T label="Measure" on={panel === "measure" || !!tool} act={() => open("measure")}>
          <Ruler size={18} />
        </T>
        <T hide label="Cinematic camera" on={panel === "cinema"} act={() => open("cinema")}>
          <Clapperboard size={18} />
        </T>
      </div>
      <div className="glass pointer-events-auto flex flex-col rounded-xl p-1">
        <T label="Saved places and notes" on={panel === "saved"} act={() => open("saved")}>
          <Bookmark size={18} />
        </T>
        <T label="Share this view" act={() => void share()}>
          <Share2 size={18} />
        </T>
        <T label="Save a screenshot" act={() => void shot()}>
          <Camera size={18} />
        </T>
        <T hide label="Fullscreen" act={full}>
          <Maximize size={18} />
        </T>
        <T label="Settings" on={panel === "settings"} act={() => open("settings")}>
          <Settings size={18} />
        </T>
      </div>
    </div>
  );
}

export function Bottom({ a }: { a: Actions }) {
  const { hud, coverage: c, mode, imagery, provider, layers, aerials, panel, view } = useStore(),
    agl = Math.max(0, hud.agl),
    im = aerials.find((x) => x.id === layers.aerial);
  void a;
  const cov =
    provider === "google"
      ? {
          loading: "Loading photorealistic tiles",
          detailed: "Photorealistic 3D here",
          coarse: "No detailed photorealistic mesh here",
          failed: "Photorealistic tiles unavailable",
          off: "",
        }[c.photoreal]
      : c.status === "checking"
        ? "Loading 3D geometry"
        : c.status === "failed"
          ? "Building data unavailable"
          : c.status === "ready"
            ? c.buildings
              ? `${c.buildings.toLocaleString("en")} buildings from open data`
              : "Terrain only: no buildings mapped here"
            : hud.alt > 60000
              ? "Satellite and terrain"
              : "Fly lower for 3D buildings";
  const speed = mode === "vehicle" ? `${Math.round(hud.speed * 3.6)} km/h` : mode === "street" ? `${hud.speed.toFixed(1)} m/s` : null;
  return (
    <>
      <footer className="glass absolute inset-x-4 bottom-3 z-20 hidden h-9 items-center gap-6 rounded-xl px-4 text-[12px] text-mist md:flex">
        <span>
          <span className="text-dim">Height </span>
          <span className="num text-snow">{fmtDist(agl).replace(".0 m", " m")}</span>
        </span>
        <span className="num text-snow">{fmtLL(hud.lon, hud.lat)}</span>
        {speed && <span className="num text-snow">{speed}</span>}
        {hud.street && <span className="truncate text-snow">{hud.street}</span>}
        <button
          type="button"
          onClick={() => S().set({ panel: panel === "data" ? null : "data" })}
          className="ml-auto truncate underline decoration-ice/40 underline-offset-4 hover:text-snow"
        >
          {cov}
          {provider === "open" && c.buildings > 0 && c.status === "ready" ? ", facades are approximate" : ""}
        </button>
        <span className="whitespace-nowrap">
          {view === "roads" ? "Road network" : im ? `Aerial photo ${im.date}` : `Sentinel-2, ${imagery}`}
        </span>
      </footer>
      <div className="absolute inset-x-2 bottom-[max(8px,env(safe-area-inset-bottom))] z-30 md:hidden">
        <button
          type="button"
          onClick={() => S().set({ panel: panel === "data" ? null : "data" })}
          className="mb-1.5 flex w-full items-center justify-between gap-3 px-1.5 text-[11px] text-snow/85 [text-shadow:0_1px_3px_#000]"
        >
          <span className="num whitespace-nowrap">
            {speed ?? fmtDist(agl)}
            {hud.street ? `, ${hud.street}` : ""}
          </span>
          <span className="truncate">{cov}</span>
        </button>
        <ModeSwitch compact />
      </div>
    </>
  );
}
export function useNow(ms: number) {
  const [, f] = useState(0);
  useEffect(() => {
    const t = setInterval(() => f((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}
