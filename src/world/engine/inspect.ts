import type { Cartesian3 } from "cesium";
import type { Engine } from "./Engine";
import type { Hit } from "./city";
import { S } from "@/world/lib/store";
import type { Confidence, Fact, Inspect } from "@/world/lib/types";
import { documented, nearby, type Article } from "@/world/lib/knowledge";
import { geodesic, polygonArea, type LonLat } from "@/world/lib/geo";
import { heightNow } from "@/world/lib/terrain";
import { regionForTile } from "@/world/lib/city";
import { City } from "./city";
import { LANDMARKS } from "@/world/lib/landmarks";
import { currentLang } from "@/world/i18n/translate";

export const HEIGHT_BASIS: Record<number, { c: Confidence; label: string; note: string }> = {
  1: {
    c: "verified",
    label: "Height tag in the source map",
    note: "Footprint and height are both published by the source. The survey method is not recorded.",
  },
  2: { c: "measured", label: "Floor count × 3.2 m + 1 m roof", note: "Height is reconstructed from a mapped floor count." },
  3: {
    c: "estimated",
    label: "Google Open Buildings 2.5D (2023), 80th percentile inside the footprint",
    note: "Height is a model estimate from 10 m Sentinel-2 imagery.",
  },
  4: {
    c: "unknown",
    label: "None. 4 m is assumed for display",
    note: "The footprint is mapped, but no height is published. The drawn height is an assumption.",
  },
};
const FOOT: Record<string, string> = {
  o: "OpenStreetMap contributors (ODbL)",
  m: "Microsoft ML Buildings (ODbL)",
  g: "Google Open Buildings (CC BY 4.0)",
  x: "Overture Maps",
};
const cap = (s: unknown) => {
  const t = String(s ?? "").replace(/_/g, " ");
  return t ? t[0].toUpperCase() + t.slice(1) : "";
};
let run = 0;
interface Study {
  key: string;
  documented: Record<"en" | "id", string>;
  estimated: Record<"en" | "id", string>;
  sources: { title: string; url: string }[];
}

export async function inspect(e: Engine, p: Cartesian3, tag?: unknown) {
  const id = ++run,
    C = e.C,
    q = e.carto(p),
    g = tag as { kind?: string; basis?: string; key?: string } | undefined;
  S().set({ panel: innerWidth < 760 ? null : S().panel });
  if (e.photoreal) {
    e.select(null);
    S().set({
      inspect: {
        kind: "photoreal",
        title: "Photorealistic mesh",
        lon: q.lon,
        lat: q.lat,
        elevation: q.height,
        confidence: "verified",
        confidenceNote:
          "Photogrammetric surface streamed by Google. The provider does not publish an accuracy or capture date per location.",
        facts: [],
        provenance: [
          { label: "Provider", value: "Google Maps Platform, Photorealistic 3D Tiles" },
          { label: "Capture date", value: "Not published" },
          { label: "Elevation reference", value: "WGS84 ellipsoid" },
        ],
      },
    });
    return;
  }
  if (g?.kind === "landmark") {
    const m = LANDMARKS.find((x) => x.key === g.key);
    if (m) {
      e.select(null);
      const study = await fetch("/reality/studies.json")
        .then((r) => (r.ok ? (r.json() as Promise<Study[]>) : []))
        .then((l) => l.find((x) => x.key === m.key))
        .catch(() => undefined);
      if (id !== run) return;
      const lang = currentLang();
      S().set({
        inspect: {
          kind: "building",
          title: m.name,
          subtitle: "Study model (Blender)",
          lon: m.lon,
          lat: m.lat,
          elevation: heightNow(m.lon, m.lat) ?? q.height,
          confidence: "estimated",
          confidenceNote: "Built from the footprint and published sources. It is not a survey and not a photograph.",
          facts: study
            ? [
                { label: "Documented", value: study.documented[lang] },
                { label: "Estimated", value: study.estimated[lang] },
              ]
            : [],
          provenance: [{ label: "Footprint", value: "OpenStreetMap contributors (ODbL)" }],
          links: [
            { label: "Study page and renders", href: `/reality/?place=${m.key}` },
            ...(study?.sources ?? []).slice(1, 5).map((s) => ({ label: s.title, href: s.url, external: true })),
          ],
        },
      });
      return;
    }
  }
  if (g?.kind === "tree") {
    e.select(null);
    const d = g.basis === "detected";
    S().set({
      inspect: {
        kind: "ground",
        title: d ? "Detected tree crown" : g.basis === "mapped" ? "Mapped tree" : "Vegetation, position not mapped",
        lon: q.lon,
        lat: q.lat,
        elevation: q.height,
        confidence: d || g.basis === "mapped" ? "estimated" : "enhancement",
        confidenceNote: d
          ? "Position and height come from a modelled 1 m canopy raster. Crown shape and species are visual enhancements."
          : g.basis === "mapped"
            ? "The position is mapped. Size and shape are visual enhancements."
            : "The source maps woodland or a park here. Individual trees are scattered for appearance only.",
        facts: [],
        provenance: [
          { label: "Provider", value: d ? "Meta and WRI Global Canopy Height v1 (CC BY 4.0)" : "Overture Maps / OpenStreetMap" },
          ...(d
            ? [
                { label: "Spatial resolution", value: "1 m raster" },
                { label: "Imagery", value: "Maxar, mostly 2018–2020" },
              ]
            : []),
        ],
      },
    });
    return;
  }
  // Step slightly along the view ray so that a hit on a facade falls inside its footprint.
  const dir = C.Cartesian3.normalize(C.Cartesian3.subtract(p, e.viewer.camera.positionWC, new C.Cartesian3()), new C.Cartesian3()),
    n = e.carto(C.Cartesian3.add(p, C.Cartesian3.multiplyByScalar(dir, 0.5, new C.Cartesian3()), new C.Cartesian3())),
    ground = heightNow(q.lon, q.lat) ?? 0;
  let h: Hit | null = q.height - ground > 0.8 || S().view !== "real" ? e.city.find(n.lon, n.lat, 1.4) : e.city.find(n.lon, n.lat, 0.25);
  if (!S().layers.buildings) h = null;
  if (h) return showBuilding(e, h, id);
  e.select(null);
  const t = City.cell(q.lon, q.lat),
    reg = regionForTile(t.x, t.y),
    im = S().imagery;
  await e.roads.ensure(q.lon, q.lat, 0);
  if (id !== run) return;
  const r = e.roads.nearest(q.lon, q.lat),
    on = r && r.d < 6;
  S().set({
    inspect: {
      kind: "ground",
      title: on ? (r.seg.n ?? `Unnamed ${cap(r.seg.c).toLowerCase()} road`) : "Terrain",
      subtitle: on ? `${cap(r.seg.c)} road` : undefined,
      lon: q.lon,
      lat: q.lat,
      elevation: ground,
      confidence: reg ? "estimated" : "measured",
      confidenceNote: reg
        ? "Bare-earth estimate: buildings and trees were filtered out of a 30 m surface model. No ground control was available."
        : "Copernicus GLO-30 is a surface model, so dense buildings and forest raise it above bare ground.",
      facts: on
        ? [
            { label: "Road class", value: cap(r.seg.c) },
            { label: "Direction", value: r.seg.ow ? "One way" : "Two way" },
          ]
        : [],
      provenance: [
        { label: "Elevation", value: reg ? "Derived from Copernicus DEM GLO-30" : "Copernicus DEM GLO-30 via Mapterhorn" },
        { label: "Spatial resolution", value: "30 m" },
        { label: "Elevation reference", value: "EGM2008 geoid (mean sea level)" },
        { label: "Imagery", value: `Sentinel-2 cloudless ${im}, 10 m` },
        ...(on
          ? [
              { label: "Road geometry", value: "OpenStreetMap via Overture Maps" },
              { label: "Road width", value: "Typical width per road class unless mapped" },
            ]
          : [{ label: "Surface texture", value: "Painted from mapped land cover (visual enhancement)" }]),
      ],
    },
  });
}

const centre = (h: Hit): LonLat => {
  let x = 0,
    y = 0;
  for (let i = 0; i < h.ring.length; i += 2) {
    x += h.ring[i];
    y += h.ring[i + 1];
  }
  const n = h.ring.length / 2;
  return [x / n, y / n];
};

export async function showBuilding(e: Engine, h: Hit, id = ++run, known?: Article) {
  const p = h.props,
    b = HEIGHT_BASIS[Number(p.hs)] ?? HEIGHT_BASIS[4],
    c = centre(h),
    ring: LonLat[] = [];
  for (let i = 0; i < h.ring.length; i += 2) ring.push([h.ring[i], h.ring[i + 1]]);
  const name = p.n ? String(p.n) : "",
    cls = cap(p.c || p.s),
    ml = p.g !== "o";
  e.select(h);
  const yr = S().region?.years;
  const facts: Fact[] = [
    { label: Number(p.hs) === 4 ? "Drawn height" : "Height", value: `${h.h.toFixed(1)} m${Number(p.hs) === 4 ? " (assumed)" : ""}` },
    ...(p.nf ? [{ label: "Floors", value: String(p.nf) }] : []),
    ...(p.e && Number(p.hs) < 3 ? [{ label: "Model height for comparison", value: `${Number(p.e).toFixed(1)} m` }] : []),
    { label: "Footprint area", value: `${polygonArea(ring).toFixed(0)} m²` },
    ...(p.y && yr
      ? [
          {
            label: "First detected from space",
            value: !p.fy ? `Not detected ${yr[0]}–${yr[yr.length - 1]}` : Number(p.fy) === yr[0] ? `${yr[0]} or earlier` : String(p.fy),
          },
        ]
      : []),
    ...(p.x ? [{ label: "Status", value: "Possibly removed: no longer detected after 2022" }] : []),
  ];
  const prov: Fact[] = [
    { label: "Footprint", value: FOOT[String(p.g)] ?? String(p.g) },
    ...(p.ut ? [{ label: "Footprint edited", value: String(p.ut) }] : []),
    { label: "Height basis", value: b.label },
    { label: "Release", value: `Overture ${h.meta.release}${h.meta.tileOrigin === "snapshot" ? " (region snapshot)" : ""}` },
    { label: "Spatial resolution", value: ml ? "Sub-metre imagery, machine-traced" : "Traced from imagery by volunteers" },
    { label: "Roof, colours, windows", value: p.rs || p.fc || p.rc ? "Partly tagged, otherwise visual enhancement" : "Visual enhancement" },
  ];
  const base: Inspect = {
    kind: "building",
    title: name || (cls ? `Unnamed ${cls.toLowerCase()} building` : "Unnamed building"),
    subtitle: name && cls ? cls : undefined,
    lon: c[0],
    lat: c[1],
    elevation: h.base,
    confidence: b.c,
    confidenceNote: ml && b.c !== "unknown" ? `${b.note} The footprint was traced by machine learning.` : b.note,
    facts,
    provenance: prov,
    loading: !!(name || known),
  };
  S().set({ inspect: base });
  if (!name && !known) return;
  try {
    const r = Math.max(60, Math.sqrt(polygonArea(ring))),
      list = known ? [known] : await nearby(c[0], c[1], 300, 12),
      key = name.toLowerCase(),
      a =
        known ??
        list.find((x) => {
          const t = x.title.toLowerCase().replace(/\s*\(.*\)/, "");
          return geodesic(c, [x.lon, x.lat]) < r * 2.2 && (t.includes(key) || key.includes(t));
        });
    if (id !== run) return;
    if (!a) {
      S().set({ inspect: { ...base, loading: false } });
      return;
    }
    const doc = a.qid ? await documented(a.qid).catch(() => []) : [];
    if (id !== run) return;
    S().set({
      inspect: {
        ...base,
        title: name || a.title,
        loading: false,
        facts: [...facts, ...doc],
        about: a.extract ? { text: a.extract, url: a.url, source: `Wikipedia (${a.lang})` } : undefined,
        image: a.thumb ? { url: a.thumb, credit: "Wikimedia Commons", link: a.url } : undefined,
      },
    });
  } catch {
    if (id === run) S().set({ inspect: { ...base, loading: false } });
  }
}

/** Opens a landmark from an encyclopaedia entry, matching it to a mapped building when one is close enough. */
export async function showLandmark(e: Engine, a: Article) {
  const id = ++run,
    h = e.photoreal ? null : (e.city.named(a.title.replace(/\s*\(.*\)/, ""), a.lon, a.lat) ?? e.city.find(a.lon, a.lat, 12));
  if (h) return showBuilding(e, h, id, a);
  const g = heightNow(a.lon, a.lat) ?? 0,
    base: Inspect = {
      kind: "ground",
      title: a.title,
      lon: a.lon,
      lat: a.lat,
      elevation: g,
      confidence: "unknown",
      confidenceNote: "No mapped building was matched to this entry. The coordinates come from Wikipedia.",
      facts: [],
      provenance: [{ label: "Coordinates", value: `Wikipedia (${a.lang})` }],
      about: a.extract ? { text: a.extract, url: a.url, source: `Wikipedia (${a.lang})` } : undefined,
      image: a.thumb ? { url: a.thumb, credit: "Wikimedia Commons", link: a.url } : undefined,
      loading: !!a.qid,
    };
  S().set({ inspect: base });
  if (a.qid) {
    const d = await documented(a.qid).catch(() => []);
    if (id === run) S().set({ inspect: { ...base, facts: d, loading: false } });
  }
}
