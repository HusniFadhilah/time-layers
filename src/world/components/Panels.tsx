/** @jsxImportSource @/world/i18n */
"use client";
import { useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, MapPin, Pause, Play, Plus, Trash2, Upload } from "lucide-react";
import { S, useStore, type Panel } from "@/world/lib/store";
import type { Actions } from "./App";
import type { MeasureTool, Quality, Target, TwinView, Weather } from "@/world/lib/types";
import { TOOL_HELP } from "@/world/engine/measure";
import { S2_YEARS } from "@/world/engine/providers";
import type { Shot } from "@/world/engine/cinema";
import { showLandmark } from "@/world/engine/inspect";
import { fmtDist, solarPosition } from "@/world/lib/geo";
import { Btn, cx, H, Note, Seg, Sheet, Slider, Toggle } from "./ui";
import { localTime, zone } from "./Chrome";
import { useSearch } from "./Search";
import { History, LangSwitch } from "./Host";
import { Records } from "./Records";
import { LANDMARKS } from "@/world/lib/landmarks";

const close = () => S().set({ panel: null });
export function Panels({ a }: { a: Actions }) {
  const panel = useStore((s) => s.panel);
  const M: Partial<Record<NonNullable<Panel>, React.ReactNode>> = {
    place: <Place a={a} />,
    layers: <LayersP a={a} />,
    time: <Time a={a} />,
    data: <Data a={a} />,
    saved: <Saved a={a} />,
    measure: <MeasureP a={a} />,
    sky: <Sky a={a} />,
    cinema: <Cinema a={a} />,
    settings: <SettingsP />,
    route: <Route a={a} />,
    compare: <CompareP a={a} />,
  };
  return panel ? (
    <div key={panel} className="contents">
      {M[panel]}
    </div>
  ) : null;
}

function Place({ a }: { a: Actions }) {
  const { place, region, coverage: c } = useStore();
  return (
    <Sheet title={place?.name || "This place"} onClose={close}>
      {place?.detail && <Note>{place.detail}</Note>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Btn kind="main" onClick={() => S().set({ mode: "street", panel: null })}>
          Walk here
        </Btn>
        <Btn kind="line" onClick={() => S().set({ mode: "vehicle", panel: "route" })}>
          Drive here
        </Btn>
      </div>
      <History a={a} />
      <H>Discover this place</H>
      {a.articleState === "loading" && <Note>Looking for articles about places nearby…</Note>}
      {a.articleState === "error" && (
        <>
          <Note>{a.articleError}</Note>
          <Btn kind="line" className="mt-2" onClick={() => void a.discover()}>
            Try again
          </Btn>
        </>
      )}
      {a.articleState === "ready" && !a.articles.length && (
        <Note>Wikipedia has no geotagged article within 2.5 km of the centre of the view.</Note>
      )}
      <ul className="-mx-2">
        {a.articles.map((x) => (
          <li key={x.id + x.lang}>
            <button
              type="button"
              onClick={() => {
                if (innerWidth < 760) close();
                void a.engine
                  .flyTo({ name: x.title, lon: x.lon, lat: x.lat, source: "Wikipedia" }, { range: 260, pitch: -26 })
                  .then(() => showLandmark(a.engine, x));
              }}
              className="flex w-full gap-3 rounded-lg p-2 text-left hover:bg-white/6"
            >
              {x.thumb ? (
                <img src={x.thumb} alt="" loading="lazy" className="size-12 shrink-0 rounded-md object-cover" />
              ) : (
                <span className="grid size-12 shrink-0 place-items-center rounded-md bg-white/6 text-dim">
                  <MapPin size={16} />
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate text-[13.5px]">{x.title}</span>
                <span className="line-clamp-2 text-[12px] leading-snug text-dim">
                  {fmtDist(x.dist).replace(/\.\d+ m/, " m")} away. {x.extract}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Btn kind="line" className="mt-3 w-full" onClick={() => void a.discover()}>
        Search around the current view
      </Btn>
      {c.origin === "snapshot" && region && (
        <div className="mt-4">
          <Note>
            {region.name} is a processed region: estimated building heights, detected trees and yearly building history are available here.
          </Note>
        </div>
      )}
    </Sheet>
  );
}

const VIEWS: [TwinView, string, string][] = [
  ["real", "Realistic", "Data-derived shapes with drawn materials"],
  ["geometry", "Building geometry", "Shapes only, no drawn facades"],
  ["roads", "Road network", "Mapped roads and railways"],
  ["terrain", "Terrain", "Relief with contour lines"],
  ["elevation", "Elevation", "Colour by height above sea level"],
  ["confidence", "Data confidence", "How each height is known"],
  ["age", "First detected", "Year a building first shows up in satellite data"],
];
export const CONF: [string, string, string][] = [
  ["#31a0ff", "Verified source geometry", "Footprint and height tag"],
  ["#2a4fd8", "Measured reconstruction", "Height from a floor count"],
  ["#e8a13c", "Estimated reconstruction", "Height from a satellite model"],
  ["#7a5cc4", "Visual enhancement", "Tree crowns, facades, roofs"],
  ["#7d8187", "Unknown", "Height assumed"],
];
function LayersP({ a }: { a: Actions }) {
  const { view, layers: l, aerials, region, provider } = useStore(),
    set = (p: Partial<typeof l>) => S().patch("layers", p);
  return (
    <Sheet title="Layers and views" onClose={close}>
      <H>View</H>
      <div className="grid gap-1">
        {VIEWS.filter(([v]) => v !== "age" || region).map(([v, t, n]) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            disabled={provider === "google"}
            onClick={() => S().set({ view: v })}
            className={cx("rounded-lg px-3 py-2 text-left", view === v ? "bg-ice/18" : "hover:bg-white/6")}
          >
            <span className="block text-[13.5px]">{t}</span>
            <span className="block text-[12px] text-dim">{n}</span>
          </button>
        ))}
      </div>
      {view === "confidence" && (
        <ul className="mt-3 grid gap-1.5">
          {CONF.map(([c, t, n]) => (
            <li key={t} className="flex gap-2.5 text-[12.5px]">
              <span className="mt-1 size-3 shrink-0 rounded-sm" style={{ background: c }} />
              <span>
                {t}
                <span className="block text-dim">{n}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {view === "age" && region && (
        <div className="mt-3">
          <div className="h-2.5 rounded-full bg-[linear-gradient(90deg,#3d63a8,#ffc26b)]" />
          <div className="num mt-1 flex justify-between text-[11px] text-dim">
            <span>{region.years[0]} or earlier</span>
            <span>{region.years.at(-1)}</span>
          </div>
          <Note>Dark grey buildings were never detected clearly enough.</Note>
        </div>
      )}
      <H>Shown on the map</H>
      <Toggle label="Buildings" on={l.buildings} onChange={(v) => set({ buildings: v })} />
      <Toggle label="Trees" on={l.trees} onChange={(v) => set({ trees: v })} />
      <Toggle
        label="Study models"
        note="Three Semarang buildings modelled in Blender. They appear in the realistic view when you are near."
        on={l.models}
        onChange={(v) => set({ models: v })}
      />
      {l.models && (
        <div className="flex flex-wrap gap-2">
          {LANDMARKS.map((m) => (
            <Btn
              key={m.key}
              kind="line"
              onClick={() => {
                S().set({ view: "real", history: 0 });
                void a.engine.flyTo({ name: m.name, lon: m.lon, lat: m.lat, source: "" }, { range: m.key === "marba" ? 90 : 220, pitch: -28 });
              }}
            >
              {m.name}
            </Btn>
          ))}
        </div>
      )}
      <Toggle
        label="Detailed ground"
        note="Roads, water and land cover drawn from vectors"
        on={l.ground}
        onChange={(v) => set({ ground: v })}
      />
      <Toggle label="Satellite imagery" on={l.satellite} onChange={(v) => set({ satellite: v })} />
      <Toggle
        label="Place names"
        on={l.labels}
        onChange={(v) => {
          set({ labels: v });
          a.engine.showLabels(v);
        }}
      />
      <Toggle label="My notes" on={l.notes} onChange={(v) => set({ notes: v })} />
      <Toggle
        label="Settlement growth 1985–2015"
        note="World Settlement Footprint Evolution, DLR. Hide the detailed ground to see it clearly."
        on={l.settlement}
        onChange={(v) =>
          set({
            settlement: v,
            ...(v ? { ground: false, buildings: false, trees: false } : { ground: true, buildings: true, trees: true }),
          })
        }
      />
      {region && (
        <Toggle
          label="Blender reconstruction of Kota Lama"
          note="Offline model as 3D Tiles. Replaces the streamed buildings while it is on."
          on={l.recon}
          onChange={(v) => {
            set({ recon: v });
            if (v) void a.engine.flyTo({ name: "Kota Lama", lon: 110.428, lat: -6.9685, source: "" }, { range: 620 });
          }}
        />
      )}
      <H>Aerial and drone photos</H>
      {aerials.length ? (
        <ul className="grid gap-1">
          {aerials.map((x) => (
            <li key={x.id}>
              <button
                type="button"
                aria-pressed={l.aerial === x.id}
                onClick={() => {
                  const on = l.aerial !== x.id;
                  set({ aerial: on ? x.id : null, ...(on ? { buildings: false, trees: false } : { buildings: true, trees: true }) });
                  if (on)
                    void a.engine.flyTo(
                      {
                        name: x.title,
                        lon: (x.bbox[0] + x.bbox[2]) / 2,
                        lat: (x.bbox[1] + x.bbox[3]) / 2,
                        bbox: x.bbox,
                        source: "OpenAerialMap",
                      },
                      { pitch: -70 },
                    );
                }}
                className={cx("w-full rounded-lg px-3 py-2 text-left", l.aerial === x.id ? "bg-ice/18" : "hover:bg-white/6")}
              >
                <span className="block truncate text-[13.5px]">{x.title}</span>
                <span className="block text-[12px] text-dim">
                  {x.date}, {(x.gsd * 100).toFixed(0)} cm per pixel, {x.provider}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Note>OpenAerialMap has no open image near here.</Note>
      )}
    </Sheet>
  );
}

const Year = ({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) => (
  <Slider
    label={label}
    min={0}
    max={S2_YEARS.length - 1}
    value={Math.max(0, S2_YEARS.indexOf(value))}
    fmt={(i) => String(S2_YEARS[i])}
    onChange={(i) => onChange(S2_YEARS[i])}
  />
);
function Time({ a }: { a: Actions }) {
  const { year, imagery, region, compare: c, coverage, measure } = useStore(),
    [play, setPlay] = useState(false),
    here = region && coverage.origin === "snapshot",
    ys = useMemo(() => region?.years ?? [], [region]),
    st = region?.stats;
  useEffect(() => {
    if (!play || !ys.length) return;
    const t = setInterval(() => {
      const y = S().year || ys[0] - 1;
      S().set({ year: y >= ys[ys.length - 1] ? ys[0] : y + 1, view: "age", history: 0 });
    }, 1300);
    return () => clearInterval(t);
  }, [play, ys]);
  const max = Math.max(...(st?.footprints_detected_by_year ?? [1])),
    cmp = (p: Partial<typeof c>) => S().patch("compare", p);
  return (
    <Sheet
      title="Time travel"
      onClose={() => {
        setPlay(false);
        close();
      }}
    >
      <Records a={a} />
      <H>Satellite year</H>
      <Year label="Sentinel-2 yearly mosaic" value={imagery} onChange={(v) => S().set({ imagery: v })} />
      <Note>10 m per pixel. Visible once you are above the detailed ground, or with that layer off.</Note>
      <H>Compare two years</H>
      <Toggle
        label="Split screen with one camera"
        on={c.on && c.kind === "imagery"}
        onChange={(v) => {
          cmp({ on: v, kind: "imagery" });
          if (v) S().set({ history: 0 });
          if (!v) S().set({ measure: null });
        }}
      />
      {c.on && c.kind === "imagery" && (
        <div className="grid gap-1">
          <Year label="Left" value={c.left} onChange={(v) => cmp({ left: v })} />
          <Year label="Right" value={c.right} onChange={(v) => cmp({ right: v })} />
          <Toggle
            label="Highlight changes"
            note="Pixel comparison of vegetation and brightness"
            on={c.change}
            onChange={(v) => cmp({ change: v })}
          />
          {c.change && (
            <ul className="grid gap-1 text-[12.5px]">
              {(
                [
                  ["#48d682", "Greener"],
                  ["#ff5c54", "Less green"],
                  ["#ffb84d", "Other strong change"],
                ] as const
              ).map(([k, t], i) => (
                <li key={t} className="flex items-center gap-2">
                  <span className="size-3 rounded-sm" style={{ background: k }} />
                  {t}
                  <span className="num ml-auto text-mist">{measure?.lines[i]?.value ?? ""}</span>
                </li>
              ))}
            </ul>
          )}
          {c.change && measure && <Note>{measure.note}</Note>}
        </div>
      )}
      <H>Buildings through time</H>
      {here ? (
        <>
          <div className="flex h-24 items-end gap-1.5" role="img" aria-label="Mapped footprints detected by year">
            {ys.map((y, i) => (
              <button
                key={y}
                type="button"
                title={`${st!.footprints_detected_by_year[i].toLocaleString("en")} footprints by ${y}`}
                onClick={() => S().set({ year: y, history: 0 })}
                className="group flex h-full flex-1 flex-col justify-end gap-1"
              >
                <span
                  className={cx("rounded-t-sm transition-colors", year === y ? "bg-ice" : "bg-ice/35 group-hover:bg-ice/60")}
                  style={{ height: `${(st!.footprints_detected_by_year[i] / max) * 78}%` }}
                />
                <span className="num text-[10px] text-dim">{String(y).slice(2)}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <Btn kind="line" onClick={() => setPlay(!play)}>
              {play ? <Pause size={14} /> : <Play size={14} />}
              {play ? "Pause" : "Play"}
            </Btn>
            <Btn
              on={!year}
              onClick={() => {
                setPlay(false);
                S().set({ year: 0, view: "real" });
              }}
            >
              Today
            </Btn>
            {year > 0 && <span className="num ml-auto self-center text-[15px]">{year}</span>}
          </div>
          <div className="mt-2 grid gap-2">
            {year > 0 && (
              <Note>
                Showing today’s footprints that were already detected by {year}. Shapes and heights are present-day data, so this is an
                estimate, not a historical reconstruction. Buildings demolished before mapping are missing.
              </Note>
            )}
            <Note>
              Source: Google Open Buildings 2.5D Temporal, 2016–2023. Detection improves over the years, so part of the growth is better
              detection.
            </Note>
          </div>
        </>
      ) : (
        <Note>
          Yearly building history has been processed for Semarang only. Elsewhere, compare satellite years above or turn on settlement
          growth in Layers.
        </Note>
      )}
      <H>Road history</H>
      <Note>Not available. The open services that publish past road networks now need an account key, and none is configured.</Note>
    </Sheet>
  );
}

interface Q {
  building_height: Record<string, { n: number; mae_m: number; rmse_m: number; bias_m: number }>;
  height_source_share: Record<string, number>;
  horizontal_alignment: { median_offset_m: number; rmse_m: number; mean_iou: number; blocks: number };
  terrain: Record<string, { rmse_m: number; mae_m: number }>;
  footprint_completeness: { built_pixels_within_4m_of_a_footprint: number };
  vegetation: { detected_tree_crowns: number };
}
function Data({ a }: { a: Actions }) {
  const { coverage: c, region, provider, usage } = useStore(),
    [q, setQ] = useState<Q | null>(null),
    here = c.origin === "snapshot" && region;
  useEffect(() => {
    if (here)
      fetch(`/world/data/${region!.id}/quality.json`)
        .then((r) => r.json())
        .then(setQ)
        .catch(() => {});
  }, [here, region]);
  const pct = (n: number) => (c.buildings ? `${((n / c.buildings) * 100).toFixed(n && n < c.buildings * 0.01 ? 2 : 0)} %` : "0 %"),
    rows: [string, string][] = [
      [
        "Photorealistic mesh",
        provider === "google"
          ? { loading: "Loading", detailed: "Available", coarse: "Not detailed here", failed: "Refused", off: "" }[c.photoreal]
          : "Off. Needs a Google key",
      ],
      [
        "Building footprints",
        c.buildings ? `${c.buildings.toLocaleString("en")} loaded` : c.status === "checking" ? "Loading" : "None loaded",
      ],
      ["Height known from tags or floors", pct(c.heightKnown)],
      ["Height estimated by a model", pct(c.heightEstimated)],
      ["Height assumed", pct(c.buildings - c.heightKnown - c.heightEstimated)],
      [
        "Trees",
        { detected: "Detected from canopy height", mapped: "Mapped trees", scattered: "Scattered in mapped woodland", none: "None" }[
          c.trees
        ],
      ],
      ["Terrain", here ? "Bare-earth estimate, from 30 m" : "Copernicus GLO-30, 30 m"],
      ["Aerial photos", c.aerial ? `${c.aerial} nearby` : "None nearby"],
      ["Vector release", c.release ? `Overture ${c.release}` : "Not loaded"],
    ];
  return (
    <Sheet title="What you are looking at" onClose={close} wide>
      {c.status === "failed" && <p className="mb-3 text-[13px] text-amber">{c.note}</p>}
      <dl className="grid gap-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 text-[13px]">
            <dt className="text-mist">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3">
        <Btn kind="line" onClick={() => S().set({ view: "confidence", panel: "layers" })}>
          Show confidence on the map
        </Btn>
      </div>
      <H>How to read this scene</H>
      <Note>
        Building outlines, roads, water and terrain come from the sources below. Windows, wall colours, roof shapes, lane markings and tree
        crowns are drawn for appearance and do not record what is really there. Click any object to see its own sources.
      </Note>
      {here && q && (
        <>
          <H>Quality check for {region!.name.split(",")[0]}</H>
          <dl className="grid gap-1.5">
            {(
              [
                ["Footprints vs. satellite detection", `${q.horizontal_alignment.median_offset_m} m median offset`],
                ["Overlap of the two", `IoU ${q.horizontal_alignment.mean_iou}`],
                [
                  "Detected built-up area with a footprint",
                  `${(q.footprint_completeness.built_pixels_within_4m_of_a_footprint * 100).toFixed(0)} %`,
                ],
                [
                  "Model heights vs. floor counts",
                  `MAE ${q.building_height.open_buildings_vs_floor_count.mae_m} m (n = ${q.building_height.open_buildings_vs_floor_count.n.toLocaleString("en")})`,
                ],
                [
                  "Same, four storeys and up",
                  `MAE ${q.building_height.open_buildings_vs_floor_count_4plus.mae_m} m (n = ${q.building_height.open_buildings_vs_floor_count_4plus.n})`,
                ],
                ["GLO-30 vs. SRTM terrain", `RMSE ${q.terrain.glo30_vs_srtm_all.rmse_m} m`],
              ] as [string, string][]
            ).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 text-[13px]">
                <dt className="text-mist">{k}</dt>
                <dd className="num text-right text-[12px]">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-2">
            <Note>
              These figures compare independent datasets with each other. No ground survey was available, so absolute accuracy is not known.
            </Note>
          </div>
        </>
      )}
      <H>Sources in this view</H>
      <ul className="grid gap-1.5 text-[12px] leading-snug text-mist">
        {[...new Set(a.engine.credits())].map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      {provider === "google" && (
        <div className="mt-2">
          <Note>
            {usage.sessions} photorealistic sessions and about {usage.requests} tile requests in this browser today.
          </Note>
        </div>
      )}
    </Sheet>
  );
}

const dl = (n: string, o: unknown, t = "application/json") => {
  const u = URL.createObjectURL(new Blob([JSON.stringify(o, null, 1)], { type: t })),
    l = document.createElement("a");
  l.href = u;
  l.download = n;
  l.click();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
};
function Saved({ a }: { a: Actions }) {
  const { bookmarks: b, notes: n, place } = useStore(),
    [name, setName] = useState("");
  const imp = async (f: File | undefined) => {
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!Array.isArray(j.bookmarks) || !Array.isArray(j.notes)) throw 0;
      const ok = (x: { id?: unknown }) => typeof x?.id === "string";
      S().set({
        bookmarks: [
          ...j.bookmarks.filter(
            (x: { id: string; cam?: { lon: number } }) => ok(x) && Number.isFinite(x.cam?.lon) && !b.some((y) => y.id === x.id),
          ),
          ...b,
        ],
        notes: [
          ...j.notes.filter((x: { id: string; lon: number }) => ok(x) && Number.isFinite(x.lon) && !n.some((y) => y.id === x.id)),
          ...n,
        ],
      });
      S().say("Imported.");
    } catch {
      S().say("That file is not a 3D World Explorer export.");
    }
  };
  return (
    <Sheet title="Saved places" onClose={close}>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          S().set({
            bookmarks: [
              {
                id: crypto.randomUUID(),
                name: name.trim() || place?.name || "Saved view",
                cam: a.engine.cam(),
                created: new Date().toISOString(),
              },
              ...b,
            ],
          });
          setName("");
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={place?.name ? `${place.name} view` : "Name this view"}
          aria-label="Name for this view"
          maxLength={80}
          className="min-h-10 min-w-0 flex-1 rounded-lg bg-white/7 px-3 text-[16px] outline-none placeholder:text-dim md:text-[13.5px]"
        />
        <Btn kind="main" type="submit">
          <Plus size={15} />
          Save view
        </Btn>
      </form>
      <ul className="-mx-2 mt-3">
        {b.map((x) => (
          <li key={x.id} className="flex items-center rounded-lg hover:bg-white/6">
            <button
              type="button"
              onClick={() => {
                S().set({ mode: "drone", place: { name: x.name }, started: true });
                void a.engine.flyCam(x.cam);
              }}
              className="min-w-0 flex-1 px-2 py-2 text-left"
            >
              <span className="block truncate text-[13.5px]">{x.name}</span>
              <span className="num block text-[11px] text-dim">
                {x.cam.lat.toFixed(4)}, {x.cam.lon.toFixed(4)}
              </span>
            </button>
            <button
              type="button"
              aria-label={`Delete ${x.name}`}
              onClick={() => S().set({ bookmarks: b.filter((y) => y.id !== x.id) })}
              className="grid size-10 place-items-center text-dim hover:text-snow"
            >
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ul>
      {!b.length && (
        <div className="mt-3">
          <Note>Saved views keep the exact camera position. They stay in this browser.</Note>
        </div>
      )}
      <H>Notes on the map</H>
      {n.length ? (
        <ul className="-mx-2">
          {n.map((x) => (
            <li key={x.id} className="flex items-center rounded-lg hover:bg-white/6">
              <button
                type="button"
                onClick={() => {
                  S().set({ mode: "drone" });
                  void a.engine.flyTo({ name: x.text, lon: x.lon, lat: x.lat, source: "" }, { range: 220 });
                }}
                className="min-w-0 flex-1 px-2 py-2 text-left text-[13.5px]"
              >
                <span className="line-clamp-2">{x.text}</span>
              </button>
              <button
                type="button"
                aria-label="Delete note"
                onClick={() => S().set({ notes: n.filter((y) => y.id !== x.id) })}
                className="grid size-10 place-items-center text-dim hover:text-snow"
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Note>Click a spot on the map and choose Add note.</Note>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Btn kind="line" disabled={!b.length && !n.length} onClick={() => dl("realworld3d-saved.json", { bookmarks: b, notes: n })}>
          <Download size={14} />
          Export
        </Btn>
        <Btn
          kind="line"
          disabled={!n.length}
          onClick={() =>
            dl(
              "realworld3d-notes.geojson",
              {
                type: "FeatureCollection",
                features: n.map((x) => ({
                  type: "Feature",
                  geometry: { type: "Point", coordinates: [x.lon, x.lat, x.height] },
                  properties: { text: x.text, created: x.created },
                })),
              },
              "application/geo+json",
            )
          }
        >
          Notes as GeoJSON
        </Btn>
        <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3 text-[13px] ring-1 ring-ice/25 ring-inset hover:bg-ice/10">
          <Upload size={14} />
          Import
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              void imp(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
    </Sheet>
  );
}

const TOOLS: [MeasureTool, string][] = [
  ["distance", "Distance"],
  ["ground", "Over terrain"],
  ["height", "Height"],
  ["area", "Area"],
  ["profile", "Profile"],
  ["point", "Coordinates"],
];
function MeasureP({ a }: { a: Actions }) {
  const { tool, measure: m } = useStore();
  return (
    <Sheet
      title="Measure"
      onClose={() => {
        S().set({ tool: null, measure: null, panel: null });
      }}
    >
      <div className="grid grid-cols-3 gap-1">
        {TOOLS.map(([t, n]) => (
          <Btn key={t} on={tool === t} className="px-1.5" onClick={() => S().set({ tool: tool === t ? null : t })}>
            {n}
          </Btn>
        ))}
      </div>
      {tool && (
        <div className="mt-3">
          <Note>{TOOL_HELP[tool]}</Note>
        </div>
      )}
      {m && (
        <>
          <dl className="mt-3 grid gap-1.5">
            {m.lines.map((l) => (
              <div key={l.label} className="flex items-baseline justify-between gap-3">
                <dt className="text-[13px] text-mist">{l.label}</dt>
                <dd className="num text-right text-[14px]">{l.value}</dd>
              </div>
            ))}
          </dl>
          {m.profile && <Profile p={m.profile} />}
          <div className="mt-3">
            <Note>{m.note}</Note>
          </div>
        </>
      )}
      {tool && (
        <div className="mt-3 flex gap-2">
          {["distance", "ground", "area", "profile"].includes(tool) && (
            <Btn kind="main" onClick={() => a.engine.measure.finish()}>
              Finish
            </Btn>
          )}
          <Btn kind="line" onClick={() => a.engine.measure.restart()}>
            Start over
          </Btn>
        </div>
      )}
    </Sheet>
  );
}
function Profile({ p }: { p: { d: number; h: number }[] }) {
  const lo = Math.min(...p.map((x) => x.h)),
    hi = Math.max(...p.map((x) => x.h), lo + 2),
    L = p[p.length - 1].d,
    X = (d: number) => (d / L) * 300,
    Y = (h: number) => 84 - ((h - lo) / (hi - lo)) * 74,
    [i, setI] = useState<number | null>(null),
    q = i === null ? null : p[i],
    line = p.map((x, k) => `${k ? "L" : "M"}${X(x.d).toFixed(1)} ${Y(x.h).toFixed(1)}`).join("");
  return (
    <figure className="mt-3">
      <svg
        viewBox="0 0 300 90"
        className="w-full touch-none"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setI(Math.max(0, Math.min(p.length - 1, Math.round(((e.clientX - r.left) / r.width) * (p.length - 1)))));
        }}
        onPointerLeave={() => setI(null)}
        role="img"
        aria-label="Elevation profile"
      >
        <path d={`${line}L300 90L0 90Z`} fill="rgba(121,207,255,.16)" />
        <path d={line} fill="none" stroke="#79cfff" strokeWidth="1.8" />
        {q && (
          <>
            <line x1={X(q.d)} x2={X(q.d)} y1="4" y2="90" stroke="#f5f8ff" strokeOpacity=".5" />
            <circle cx={X(q.d)} cy={Y(q.h)} r="3.4" fill="#f5f8ff" />
          </>
        )}
      </svg>
      <figcaption className="num flex justify-between text-[11px] text-dim">
        <span>{q ? fmtDist(q.d) : "0"}</span>
        <span className={q ? "text-snow" : ""}>{q ? `${q.h.toFixed(1)} m` : `${lo.toFixed(0)}–${hi.toFixed(0)} m`}</span>
        <span>{fmtDist(L)}</span>
      </figcaption>
    </figure>
  );
}

const WX: [Weather, string][] = [
  ["clear", "Clear"],
  ["cloudy", "Cloudy"],
  ["haze", "Haze"],
  ["fog", "Fog"],
  ["rain", "Rain"],
];
function Sky({ a }: { a: Actions }) {
  const { date, hud, env, playing } = useStore(),
    loc = localTime(date, hud.lon),
    off = loc.getTime() - date,
    min = loc.getUTCHours() * 60 + loc.getUTCMinutes(),
    sun = solarPosition(new Date(date), hud.lon, hud.lat),
    [st, setSt] = useState("");
  const at = (m: number) => {
      const d = new Date(loc);
      d.setUTCHours(0, m, 0, 0);
      return d.getTime() - off;
    },
    find = (t: number, up: boolean) => {
      let best = 0,
        b = 1e9;
      for (let m = up ? 0 : 720; m < (up ? 720 : 1440); m += 2) {
        const e = Math.abs(solarPosition(new Date(at(m)), hud.lon, hud.lat).elevation - t);
        if (e < b) {
          b = e;
          best = m;
        }
      }
      return at(best);
    },
    P: [string, () => number][] = [
      ["Sunrise", () => find(2, true)],
      ["Midday", () => at(725)],
      ["Sunset", () => find(3, false)],
      ["Night", () => at(1290)],
    ];
  const live = async () => {
    setSt("Loading…");
    const p = a.engine.look();
    try {
      const j = await (
          await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${p[1].toFixed(3)}&longitude=${p[0].toFixed(3)}&current=temperature_2m,cloud_cover,precipitation,wind_speed_10m,visibility&timezone=UTC`,
            { signal: AbortSignal.timeout(9000) },
          )
        ).json(),
        c = j.current;
      S().patch("env", {
        simulated: false,
        live: {
          temp: c.temperature_2m,
          cloud: c.cloud_cover,
          rain: c.precipitation,
          wind: c.wind_speed_10m,
          vis: c.visibility ?? 24000,
          time: c.time,
        },
      });
      S().set({ timeSet: true, date: Date.now(), playing: false });
      setSt("");
    } catch {
      setSt("Open-Meteo did not answer. Try again.");
    }
  };
  return (
    <Sheet title="Light and weather" onClose={close}>
      <Slider
        label={`Time of day (${zone(hud.lon)}, solar zone)`}
        min={0}
        max={1439}
        step={5}
        value={min}
        fmt={() => loc.toISOString().slice(11, 16)}
        onChange={(m) => S().set({ timeSet: true, date: at(m), playing: false })}
      />
      <div className="mt-1 grid grid-cols-4 gap-1">
        {P.map(([t, f]) => (
          <Btn key={t} className="px-1" onClick={() => S().set({ timeSet: true, date: f(), playing: false })}>
            {t}
          </Btn>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input
          type="date"
          aria-label="Date"
          value={loc.toISOString().slice(0, 10)}
          onChange={(e) => {
            if (!e.target.value) return;
            const d = new Date(`${e.target.value}T00:00:00Z`);
            S().set({ timeSet: true, date: d.getTime() + min * 60000 - off });
          }}
          className="min-h-9 flex-1 rounded-lg bg-white/7 px-3 text-[16px] md:text-[13px]"
        />
        <Btn kind="line" onClick={() => S().set({ playing: !playing })}>
          {playing ? <Pause size={14} /> : <Play size={14} />}
          {playing ? "Pause" : "Run day"}
        </Btn>
        <Btn onClick={() => S().set({ timeSet: true, date: Date.now(), playing: false })}>Now</Btn>
      </div>
      <div className="mt-2">
        <Note>
          Sun at {sun.elevation.toFixed(1)}° above the horizon, azimuth {sun.azimuth.toFixed(0)}°. Calculated from place, date and time.
        </Note>
      </div>
      <H>Simulated weather</H>
      <div className="grid grid-cols-5 gap-1">
        {WX.map(([w, t]) => (
          <Btn
            key={w}
            className="px-1"
            on={env.simulated && env.weather === w}
            onClick={() => S().patch("env", { simulated: true, weather: w })}
          >
            {t}
          </Btn>
        ))}
      </div>
      <div className="mt-2">
        <Slider
          label="Visibility"
          min={0.2}
          max={60}
          step={0.2}
          value={env.visibility}
          fmt={(v) => `${v.toFixed(v < 10 ? 1 : 0)} km`}
          onChange={(v) => S().patch("env", { visibility: v, simulated: true })}
        />
      </div>
      <H>Actual conditions</H>
      {env.live && !env.simulated && (
        <dl className="mb-2 grid gap-1 text-[13px]">
          {(
            [
              ["Temperature", `${env.live.temp} °C`],
              ["Cloud cover", `${env.live.cloud} %`],
              ["Rain", `${env.live.rain} mm`],
              ["Wind", `${env.live.wind} km/h`],
              ["Model time", `${env.live.time.replace("T", " ")} UTC`],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="flex justify-between">
              <dt className="text-mist">{k}</dt>
              <dd className="num">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <Btn kind="line" onClick={() => void live()}>
        Use current weather
      </Btn>
      <div className="mt-2">
        <Note>
          {st ||
            "From Open-Meteo weather models (CC BY 4.0), not from a station at this spot. The clouds you see are drawn to match the cloud cover."}
        </Note>
      </div>
    </Sheet>
  );
}

const SHOTS: [Shot, string, string][] = [
  ["orbit", "Landmark orbit", "Circles what is at the centre of the view"],
  ["flyover", "City flyover", "Follows the ground at about 150 m"],
  ["street", "Street walkthrough", "Along the nearest mapped road"],
  ["descent", "Mountain descent", "From the highest point within 5 km"],
  ["coast", "Coastal flight", "Along the sea-level edge of the terrain"],
];
function Cinema({ a }: { a: Actions }) {
  const { recording, journeys, touring } = useStore(),
    c = a.engine.cinema,
    [name, setName] = useState(""),
    play = (k: Shot) => {
      S().set({ mode: "cinematic", panel: innerWidth < 760 ? null : "cinema" });
      void c.play(k);
    };
  return (
    <Sheet title="Cinematic camera" onClose={close}>
      <div className="grid gap-1">
        {SHOTS.map(([k, t, n]) => (
          <button
            key={k}
            type="button"
            onClick={() => play(k)}
            className="flex items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-white/6"
          >
            <Play size={15} className="shrink-0 text-ice" />
            <span>
              <span className="block text-[13.5px]">{t}</span>
              <span className="block text-[12px] text-dim">{n}</span>
            </span>
          </button>
        ))}
      </div>
      {touring && (
        <Btn kind="line" className="mt-2" onClick={() => c.stop()}>
          Stop {touring.toLowerCase()}
        </Btn>
      )}
      <H>Your own journey</H>
      <Note>Move the camera, add a position, and repeat. The path is smoothed between positions.</Note>
      <div className="mt-2 flex flex-wrap gap-2">
        <Btn kind="main" onClick={() => c.addKey()}>
          Add position{recording ? ` (${recording})` : ""}
        </Btn>
        {recording > 1 && (
          <Btn kind="line" onClick={() => c.path(c.keys, 5 * (c.keys.length - 1) + 2, "Preview")}>
            Preview
          </Btn>
        )}
        {recording > 0 && <Btn onClick={() => c.clearKeys()}>Clear</Btn>}
      </div>
      {recording > 1 && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            c.save(name.trim() || "My journey");
            setName("");
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name this journey"
            aria-label="Journey name"
            maxLength={60}
            className="min-h-9 min-w-0 flex-1 rounded-lg bg-white/7 px-3 text-[16px] outline-none placeholder:text-dim md:text-[13px]"
          />
          <Btn kind="line" type="submit">
            Save
          </Btn>
        </form>
      )}
      {journeys.length > 0 && (
        <ul className="-mx-2 mt-3">
          {journeys.map((j) => (
            <li key={j.id} className="flex items-center rounded-lg hover:bg-white/6">
              <button type="button" onClick={() => c.replay(j)} className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left">
                <Play size={14} className="text-ice" />
                <span className="truncate text-[13.5px]">{j.name}</span>
                <span className="num ml-auto text-[11px] text-dim">{j.keys.length}</span>
              </button>
              <button
                type="button"
                aria-label={`Delete ${j.name}`}
                onClick={() => S().set({ journeys: journeys.filter((x) => x.id !== j.id) })}
                className="grid size-10 place-items-center text-dim hover:text-snow"
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

function Route({ a }: { a: Actions }) {
  const { route: r, drive: d, mode } = useStore(),
    { q, setQ, r: res, st, err, ask } = useSearch(),
    dr = a.engine.drive,
    pick = async (t: Target) => {
      if (ask(t)) return;
      setQ("");
      const p = a.engine.look();
      if (await dr.route(p, t)) {
        if (S().mode === "vehicle") dr.go();
        else dr.showRoute();
      }
    };
  return (
    <Sheet title="Drive" onClose={close}>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Destination"
        onKeyDown={(e) => {
          if (e.key === "Enter" && res?.[0]) void pick(res[0]);
        }}
        aria-label="Destination"
        className="min-h-10 w-full rounded-lg bg-white/7 px-3 text-[16px] outline-none placeholder:text-dim md:text-[13.5px]"
      />
      {st === "busy" && <Note>Searching…</Note>}
      {st === "err" && <Note>{err}</Note>}
      {res && (
        <ul className="-mx-2 mt-1 max-h-52 overflow-y-auto">
          {res.map((t, i) => (
            <li key={i}>
              <button type="button" onClick={() => void pick(t)} className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-white/6">
                <span className="block truncate text-[13px]">{t.name}</span>
                <span className="block truncate text-[11.5px] text-dim">{t.detail}</span>
              </button>
            </li>
          ))}
          {!res.length && <li className="px-2 text-[12.5px] text-mist">Nothing found.</li>}
        </ul>
      )}
      {r.status === "loading" && (
        <div className="mt-2">
          <Note>Finding a route…</Note>
        </div>
      )}
      {r.status === "error" && <p className="mt-2 text-[13px] text-amber">{r.message}</p>}
      {r.status === "ready" && (
        <div className="mt-3 rounded-lg bg-white/5 p-3">
          <p className="truncate text-[13.5px]">To {r.to}</p>
          <p className="num mt-0.5 text-[13px] text-mist">
            {fmtDist(r.distance ?? 0)}, about {Math.max(1, Math.round((r.duration ?? 0) / 60))} min without traffic
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn kind="main" onClick={() => dr.go()}>
              Start driving
            </Btn>
            <Btn
              kind="line"
              onClick={() => {
                S().set({ mode: "drone" });
                dr.showRoute();
              }}
            >
              See the whole route
            </Btn>
            <Btn onClick={() => dr.clearRoute()}>Clear</Btn>
          </div>
          <div className="mt-2">
            <Note>{r.source}</Note>
          </div>
        </div>
      )}
      {mode === "vehicle" && (
        <>
          <H>{d.free ? "Free driving" : "Following the route"}</H>
          <Slider
            label="Speed"
            min={10}
            max={100}
            step={5}
            value={d.speed}
            fmt={(v) => `${v} km/h`}
            onChange={(v) => S().patch("drive", { speed: v })}
          />
          <div className="mt-2">
            <Seg
              label="Camera"
              value={d.view}
              options={[
                ["chase", "Behind"],
                ["driver", "Driver"],
                ["passenger", "Passenger"],
              ]}
              onChange={(v) => S().patch("drive", { view: v })}
            />
          </div>
          <div className="mt-2">
            <Btn kind="line" onClick={() => S().patch("drive", { running: !d.running })}>
              {d.running ? <Pause size={14} /> : <Play size={14} />}
              {d.running ? "Pause" : "Go"}
            </Btn>
          </div>
          <div className="mt-2">
            <Note>
              {d.free ? "The car stays on mapped roads. Hold A or D before a junction to turn, S to brake. " : "S brakes, W speeds up. "}
              Drag to look around. There is no simulated traffic.
            </Note>
          </div>
        </>
      )}
      {mode !== "vehicle" && r.status !== "ready" && (
        <>
          <div className="mt-3">
            <Btn kind="main" onClick={() => S().set({ mode: "vehicle" })}>
              Drive without a destination
            </Btn>
          </div>
        </>
      )}
    </Sheet>
  );
}

function CompareP({ a }: { a: Actions }) {
  const { compare: c, place } = useStore(),
    { q, setQ, r, st, err, ask } = useSearch();
  const pick = (t: Target) => {
    if (ask(t)) return;
    setQ("");
    if (["globe", "street", "vehicle"].includes(S().mode)) S().set({ mode: "drone" });
    a.engine.compareWith(t);
    S().patch("compare", { on: true, kind: "place" });
  };
  return (
    <Sheet title="Compare two places" onClose={close}>
      <Note>
        {place?.name || "The current place"} stays on the left. Choose a place for the right side. Both views share scale, direction and
        light.
      </Note>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Second place"
        onKeyDown={(e) => {
          if (e.key === "Enter" && r?.[0]) void pick(r[0]);
        }}
        aria-label="Second place"
        className="mt-3 min-h-10 w-full rounded-lg bg-white/7 px-3 text-[16px] outline-none placeholder:text-dim md:text-[13.5px]"
      />
      {st === "busy" && <Note>Searching…</Note>}
      {st === "err" && <Note>{err}</Note>}
      <ul className="-mx-2 mt-1">
        {(r ?? []).map((t, i) => (
          <li key={i}>
            <button type="button" onClick={() => pick(t)} className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-white/6">
              <span className="block truncate text-[13px]">{t.name}</span>
              <span className="block truncate text-[11.5px] text-dim">{t.detail}</span>
            </button>
          </li>
        ))}
      </ul>
      {c.on && c.kind === "place" && (
        <Btn kind="line" className="mt-3" onClick={() => S().patch("compare", { on: false })}>
          End comparison
        </Btn>
      )}
      <div className="mt-3">
        <Note>Two 3D views need about twice the graphics power.</Note>
      </div>
    </Sheet>
  );
}

function SettingsP() {
  const { quality, effective, hud, provider, googleKey, walk } = useStore(),
    [k, setK] = useState(googleKey);
  return (
    <Sheet title="Settings" onClose={close}>
      <H>Rendering quality</H>
      <Seg<Quality>
        label="Rendering quality"
        value={quality}
        options={[
          ["auto", "Auto"],
          ["low", "Low"],
          ["medium", "Medium"],
          ["high", "High"],
          ["ultra", "Ultra"],
        ]}
        onChange={(v) => S().set({ quality: v })}
      />
      <div className="mt-2">
        <Note>
          {quality === "auto" ? `Auto is using ${effective} on this device. ` : ""}
          {hud.fps ? `${hud.fps} frames per second while moving.` : "The frame rate shows while the camera moves."}
        </Note>
      </div>
      <H>3D source</H>
      <Seg
        label="3D source"
        value={provider}
        options={[
          ["open", "Open data"],
          ["google", "Photorealistic"],
        ]}
        onChange={(v) => S().set({ provider: v })}
      />
      <div className="mt-2 grid gap-2">
        <Note>
          Photorealistic mode streams Google’s 3D Tiles. It needs your own Map Tiles API key, may be billed by Google, and covers only some
          cities. Search switches to Google’s geocoder, as its terms require.
        </Note>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            S().set({ googleKey: k.trim() });
            S().say(k.trim() ? "Key saved in this browser only." : "Key removed.");
          }}
        >
          <input
            type="password"
            value={k}
            onChange={(e) => setK(e.target.value)}
            placeholder="Google Maps API key"
            aria-label="Google Maps API key"
            autoComplete="off"
            className="min-h-9 min-w-0 flex-1 rounded-lg bg-white/7 px-3 text-[16px] outline-none placeholder:text-dim md:text-[13px]"
          />
          <Btn kind="line" type="submit">
            Save
          </Btn>
        </form>
      </div>
      <H>Walking</H>
      <Slider
        label="Eye height"
        min={1}
        max={2.2}
        step={0.05}
        value={walk.eye}
        fmt={(v) => `${v.toFixed(2)} m`}
        onChange={(v) => S().patch("walk", { eye: v })}
      />
      <Slider
        label="Speed"
        min={0.8}
        max={8}
        step={0.2}
        value={walk.speed}
        fmt={(v) => `${v.toFixed(1)} m/s`}
        onChange={(v) => S().patch("walk", { speed: v })}
      />
      <Toggle label="Stop at buildings" on={walk.collide} onChange={(v) => S().patch("walk", { collide: v })} />
      <H>Language</H>
      <LangSwitch />
      <H>About</H>
      <Note>The 3D World Explorer is built with CesiumJS on open geospatial data.</Note>
      <a href="/world/sources/" className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-ice underline-offset-4 hover:underline">
        Data sources and licences <ExternalLink size={13} />
      </a>
    </Sheet>
  );
}
