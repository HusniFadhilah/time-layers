/** @jsxImportSource @/world/i18n */
"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { Engine } from "@/world/engine/Engine";
import { daylight, hydrate, S, useStore } from "@/world/lib/store";
import { SEMARANG } from "@/world/lib/places";
import type { Target } from "@/world/lib/types";
import { aerialImages } from "@/world/lib/photos";
import { nearby, type Article } from "@/world/lib/knowledge";
import { Search } from "./Search";
import { Bottom, ModeSwitch, Rail, TimeChip } from "./Chrome";
import { Panels } from "./Panels";
import { InspectCard } from "./InspectCard";
import { Hands } from "./Hands";
import { Compare } from "./Compare";
import { cx } from "./ui";
import { setUiLang } from "@/world/i18n/translate";
import { useTr } from "@/components/ui";
import { Home, LangSwitch } from "./Host";
import { HistoryChip } from "./Records";
import { parseShare } from "@/world/lib/share";
import { ArrowRight, LoaderCircle, MoveHorizontal } from "lucide-react";

export interface Actions {
  engine: Engine;
  go: (t: Target, o?: { duration?: number }) => Promise<void>;
  articles: Article[];
  articleState: "idle" | "loading" | "ready" | "error";
  articleError: string;
  discover: () => Promise<void>;
}

export default function App() {
  const el = useRef<HTMLDivElement>(null),
    [engine, setEngine] = useState<Engine | null>(null),
    [articles, setArticles] = useState<Article[]>([]),
    [as, setAs] = useState<Actions["articleState"]>("idle"),
    [ae, setAe] = useState("");
  const { lang } = useTr();
  setUiLang(lang);
  const { ready, started, error, toast, busy, touring, compare, mode, provider } = useStore();
  useEffect(() => {
    hydrate();
    daylight(112, -4);
    const e = new Engine(el.current!);
    Object.assign(window, { __engine: e });
    e.init()
      .then(() => setEngine(e))
      .catch((x: Error) =>
        S().set({
          error: /webgl/i.test(String(x?.message))
            ? "This browser could not start WebGL 2. Update the browser or turn on hardware acceleration."
            : (x?.message ?? "The 3D view could not start."),
        }),
      );
    return () => {
      e.destroy();
      setEngine(null);
    };
  }, []);

  const discover = async () => {
    if (!engine) return;
    const p = engine.look();
    setAs("loading");
    try {
      const a = await nearby(p[0], p[1], 2500, 30);
      setArticles(a);
      setAs("ready");
      engine.labels(a.slice(0, 26).map((x, i) => ({ name: x.title.replace(/\s*\(.*\)/, ""), lon: x.lon, lat: x.lat, major: i < 7 })));
    } catch (e) {
      setAs("error");
      setAe((e as Error).message);
    }
  };
  const go = async (t: Target, o?: { duration?: number }) => {
    if (!engine) return;
    const st = S();
    st.set({
      started: true,
      place: { name: t.name, detail: t.detail ?? (t as { blurb?: string }).blurb },
      inspect: null,
      panel: innerWidth < 760 ? null : st.panel === "saved" ? "saved" : "place",
      mode: ["globe", "street", "vehicle", "cinematic"].includes(st.mode) ? "drone" : st.mode,
    });
    daylight(t.lon, t.lat);
    setArticles([]);
    await engine.flyTo(t, o);
    void discover();
    void aerial(t.lon, t.lat);
  };
  const aerial = async (lon: number, lat: number) => {
    try {
      const l = await aerialImages(lon, lat);
      S().set({ aerials: l });
      S().patch("coverage", { aerial: l.length });
      if (S().layers.aerial && !l.some((x) => x.id === S().layers.aerial)) S().patch("layers", { aerial: null });
    } catch {
      S().set({ aerials: [] });
    }
  };
  // A link such as /world/?lat=-6.98&lon=110.41&name=Lawang+Sewu (from the Time Machine) flies straight there.
  const linked = useRef(false);
  useEffect(() => {
    if (!engine || linked.current) return;
    linked.current = true;
    const shared = parseShare(location.search);
    if (shared) {
      const { cam, history } = shared;
      S().set({ started: true, mode: "drone", panel: null, history });
      daylight(cam.lon, cam.lat);
      engine.setCam(cam);
      engine.focus(true);
      void discover();
      void aerial(cam.lon, cam.lat);
      return;
    }
    const q = new URLSearchParams(location.search),
      lat = Number(q.get("lat") ?? NaN),
      lon = Number(q.get("lon") ?? NaN);
    if (Math.abs(lat) <= 85 && Math.abs(lon) <= 180)
      void go({ name: q.get("name")?.slice(0, 120) || `${lat.toFixed(5)}, ${lon.toFixed(5)}`, lat, lon, source: "TIME LAYERS" });
  });
  const a: Actions | null = engine ? { engine, go, articles, articleState: as, articleError: ae, discover } : null,
    split = compare.on && compare.kind === "place";

  return (
    <main className="fixed inset-0 select-none">
      <div className={cx("absolute inset-y-0 left-0", split ? "w-1/2 max-md:h-1/2 max-md:w-full" : "w-full")} ref={el} />
      {compare.on && compare.kind === "imagery" && started && <SplitBar />}
      {split && engine && <Compare engine={engine} />}
      {!started && (
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_70%_50%,transparent_34%,rgba(8,12,20,.7)_85%)] max-md:bg-[linear-gradient(180deg,rgba(8,12,20,.35),rgba(8,12,20,.92)_62%)]" />
      )}
      {!started ? (
        <Intro key={lang} a={a} ready={ready} />
      ) : (
        a && (
          // Keyed by language so that every label is drawn again when it changes; the 3D view itself stays.
          <Fragment key={lang}>
            <header className="pointer-events-none absolute inset-x-0 top-0 z-40 flex items-start gap-3 p-2 pt-[max(8px,env(safe-area-inset-top))] md:p-4 md:pt-4">
              <Home />
              <div className="pointer-events-auto w-full md:w-[336px]">
                <Search a={a} />
              </div>
              <div className="hidden flex-1 justify-center md:flex">
                <ModeSwitch />
              </div>
              <div className="pointer-events-auto hidden md:block">
                <TimeChip />
              </div>
            </header>
            <Rail a={a} />
            <Panels a={a} />
            <InspectCard a={a} />
            <Hands a={a} />
            <Bottom a={a} />
          </Fragment>
        )
      )}
      {mode === "street" && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 size-1.5 -translate-1/2 rounded-full bg-snow/80 shadow-[0_0_0_1.5px_rgba(8,12,20,.5)]" />
      )}
      <div aria-live="polite" className="pointer-events-none absolute inset-x-0 top-[72px] z-50 flex flex-col items-center gap-2 px-3">
        <HistoryChip />
        {busy && (
          <div className="glass rise flex items-center gap-2.5 rounded-full px-4 py-2 text-[13px]">
            <LoaderCircle size={15} className="animate-spin text-ice" />
            {busy}
          </div>
        )}
        {toast && (
          <div role="status" className="glass rise max-w-[460px] rounded-xl px-4 py-2.5 text-center text-[13px] leading-snug">
            {toast}
          </div>
        )}
        {touring && (
          <button
            type="button"
            onClick={() => a?.engine.cinema.stop()}
            className="glass rise pointer-events-auto rounded-full px-4 py-2 text-[13px]"
          >
            {touring}. <span className="text-ice">Stop</span>
          </button>
        )}
      </div>
      {error && (
        <div role="alert" className="absolute inset-0 z-[60] grid place-items-center bg-ink/92 p-6">
          <div className="max-w-md">
            <h2 className="text-xl font-semibold">The 3D view stopped</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-mist">{error}</p>
            <button
              type="button"
              onClick={() => location.reload()}
              className="mt-5 min-h-10 rounded-lg bg-volt px-4 text-[14px] font-medium"
            >
              Reload the page
            </button>
          </div>
        </div>
      )}
      <div
        id="credits"
        className={cx(
          "absolute z-20 max-w-[min(560px,56vw)] max-md:right-2",
          started ? "max-md:bottom-[calc(92px+env(safe-area-inset-bottom))]" : "max-md:top-3",
          " max-md:left-2 max-md:max-w-none md:bottom-[52px] md:left-4",
          provider === "google" && "[&_img]:max-h-6",
        )}
      />
    </main>
  );
}

/** Draggable divider between the two satellite years. */
function SplitBar() {
  const { split, left, right } = useStore((s) => s.compare),
    set = (x: number) => S().patch("compare", { split: Math.max(0.05, Math.min(0.95, x)) });
  return (
    <div className="pointer-events-none absolute inset-y-0 z-20" style={{ left: `${split * 100}%` }}>
      <span className="absolute inset-y-0 -left-px w-0.5 bg-snow/80" />
      <span className="num glass absolute top-[104px] right-3 rounded-md px-2 py-1 text-[13px]">{left}</span>
      <span className="num glass absolute top-[104px] left-3 rounded-md px-2 py-1 text-[13px]">{right}</span>
      <button
        type="button"
        role="slider"
        aria-label="Divider between years"
        aria-valuemin={5}
        aria-valuemax={95}
        aria-valuenow={Math.round(split * 100)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") set(split - 0.02);
          if (e.key === "ArrowRight") set(split + 0.02);
        }}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.buttons) set(e.clientX / innerWidth);
        }}
        className="pointer-events-auto absolute top-1/2 -left-5 grid size-10 -translate-y-1/2 cursor-ew-resize touch-none place-items-center rounded-full bg-snow text-ink shadow-lg"
      >
        <MoveHorizontal size={18} />
      </button>
    </div>
  );
}

function Intro({ a, ready }: { a: Actions | null; ready: boolean }) {
  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-end p-5 pb-[max(28px,env(safe-area-inset-bottom))] md:justify-center md:p-[6vw]">
      <div className="absolute top-[max(12px,env(safe-area-inset-top))] right-3 flex items-center gap-2">
        <LangSwitch />
        <Home />
      </div>
      <h1 className="wordmark text-[clamp(36px,5vw,72px)] leading-[0.95]">TIME LAYERS 3D</h1>
      <p className="mt-3 max-w-[34ch] text-[clamp(15px,1.5vw,19px)] leading-snug text-mist">Explore Reality. Beyond the Screen.</p>
      <div className="mt-7 w-full max-w-[460px]">
        {a ? (
          <Search a={a} big />
        ) : (
          <div className="glass flex h-14 items-center gap-3 rounded-2xl px-4 text-[14px] text-mist">
            <LoaderCircle size={17} className="animate-spin text-ice" />
            {ready ? "Almost ready" : "Starting the globe"}
          </div>
        )}
      </div>
      <div className="mt-5 flex max-w-[560px] flex-wrap gap-x-1 gap-y-0.5">
        {SEMARANG.map((t) => (
          <button
            key={t.name}
            type="button"
            disabled={!a}
            onClick={() => a?.go(t)}
            className="group inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13.5px] text-mist transition-colors hover:bg-white/8 hover:text-snow"
          >
            {t.name.replace("Universitas Diponegoro, Tembalang", "Undip Tembalang").replace(" Semarang", "")}
            <ArrowRight size={13} className="opacity-0 transition-opacity group-hover:opacity-100" />
          </button>
        ))}
      </div>
    </div>
  );
}
