/** @jsxImportSource @/world/i18n */
"use client";
// Historical year on the 3D map: dated records as markers, today's blocks kept in grey for orientation.
import { useMemo } from "react";
import { MapPin } from "lucide-react";
import { Badge, useTr } from "@/components/ui";
import { formatDate } from "@/lib/temporal";
import { geodesic } from "@/world/lib/geo";
import { HISTORY_MAX, HISTORY_MIN, recordsAt } from "@/world/lib/history";
import { S, useStore } from "@/world/lib/store";
import type { Actions } from "./App";
import { Btn, H, Note, Slider } from "./ui";

const PRESETS = [1700, 1870, 1910, 1950, 1975];
const choose = (year: number) => {
  if (year >= HISTORY_MAX) S().set({ history: 0 });
  else S().set({ history: year, year: 0, view: "real", inspect: null, compare: { ...S().compare, on: false } });
};

export function Records({ a }: { a: Actions }) {
  const { tr, lang } = useTr();
  const history = useStore((s) => s.history),
    provider = useStore((s) => s.provider);
  const list = useMemo(() => {
    if (!history) return [];
    const here = a.engine.look();
    return recordsAt(history)
      .map((r) => ({ ...r, d: geodesic(here, [r.lon, r.lat]) }))
      .filter((r) => r.d < 6000)
      .sort((p, q) => p.d - q.d);
  }, [history, a.engine]);
  return (
    <>
      <H>{tr("Historical records", "Catatan sejarah")}</H>
      <Slider
        label={tr("Year", "Tahun")}
        value={history || HISTORY_MAX}
        min={HISTORY_MIN}
        max={HISTORY_MAX}
        fmt={(v) => (v >= HISTORY_MAX ? tr("Today", "Hari ini") : String(v))}
        onChange={choose}
      />
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {PRESETS.map((y) => (
          <Btn key={y} on={history === y} onClick={() => choose(y)}>
            {String(y)}
          </Btn>
        ))}
        <Btn on={!history} onClick={() => choose(HISTORY_MAX)}>
          {tr("Today", "Hari ini")}
        </Btn>
      </div>
      {history > 0 && (
        <div data-testid="records" className="mt-2 grid gap-2">
          <Note>
            {tr(
              "Grey blocks and the ground show today, for orientation only. Markers show what dated records say; “?” means the date is uncertain or not documented. Places without a record are not marked.",
              "Blok abu-abu dan permukaan tanah menunjukkan kondisi sekarang, hanya untuk orientasi. Penanda mengikuti catatan bertanggal; “?” berarti tanggalnya belum pasti atau tidak terdokumentasi. Tempat tanpa catatan tidak diberi tanda.",
            )}
          </Note>
          {provider !== "open" && <Note>{tr("Markers are drawn on the open-data map only.", "Penanda hanya digambar pada peta data terbuka.")}</Note>}
          {!list.length && <Note>{tr("No dated records near this view for that year.", "Tidak ada catatan bertanggal di sekitar tampilan ini untuk tahun tersebut.")}</Note>}
          <ul className="grid gap-1.5">
            {list.map((r) => (
              <li key={r.feature.id} className="rounded-lg bg-white/5 p-2.5">
                <button
                  type="button"
                  className="flex w-full items-start gap-2 text-left text-[13px] font-medium hover:text-ice"
                  onClick={() => void a.engine.flyTo({ name: r.name, lon: r.lon, lat: r.lat, source: "" }, { range: 420 })}
                >
                  <MapPin size={14} className="mt-0.5 shrink-0" style={{ color: r.lost ? "#ff7a59" : "#ffd27a" }} aria-hidden />
                  <span>{r.name}</span>
                </button>
                <p className="mt-1 text-[12px] text-mist">
                  {r.presence === "present"
                    ? tr("Documented in this year", "Tercatat ada pada tahun ini")
                    : r.presence === "possible"
                      ? tr("Possibly there (date uncertain)", "Mungkin sudah atau masih ada (tanggal belum pasti)")
                      : tr("Not documented for this year", "Tidak terdokumentasi untuk tahun ini")}
                  {" · "}
                  {tr("from", "sejak")} {formatDate(r.feature.start, lang)}
                  {r.feature.end ? ` · ${tr("gone", "hilang")} ${formatDate(r.feature.end, lang)}` : ""}
                </p>
                <p className="mt-1">
                  <Badge e={r.feature.recordEvidence} />
                </p>
              </li>
            ))}
          </ul>
          <a className="text-[12.5px] text-ice hover:underline" href={`/time-machine/?city=${list[0]?.feature.city ?? "semarang"}&year=${history}`}>
            {tr("Open this year in the Time Machine", "Buka tahun ini di Mesin Waktu")}
          </a>
        </div>
      )}
    </>
  );
}

/** Always says when the map is in a historical year, with the way back. */
export function HistoryChip() {
  const { tr } = useTr();
  const history = useStore((s) => s.history),
    panel = useStore((s) => s.panel),
    started = useStore((s) => s.started);
  if (!history || !started || panel) return null;
  return (
    <button type="button" onClick={() => S().set({ history: 0 })} className="glass rise pointer-events-auto rounded-full px-4 py-2 text-[13px]">
      {tr("Records of", "Catatan tahun")} <span className="num">{history}</span> · <span className="text-ice">{tr("Back to today", "Kembali ke hari ini")}</span>
    </button>
  );
}
