import type { Target } from "./types";
import { parseBbox, parseCoordinates } from "./geo";
/** Starting points in Semarang. Coordinates are the centres of the mapped features in Overture Maps. */
export const SEMARANG: (Target & { blurb: string })[] = [
  {
    name: "Simpang Lima",
    lon: 110.42295,
    lat: -6.99038,
    source: "Overture",
    blurb: "The city's central square",
    view: { lon: 110.42122, lat: -6.99745, height: 440, heading: 13, pitch: -29 },
  },
  {
    name: "Lawang Sewu",
    lon: 110.41049,
    lat: -6.98389,
    source: "Overture",
    blurb: "Former railway headquarters",
    view: { lon: 110.40765, lat: -6.98662, height: 265, heading: 44, pitch: -29 },
  },
  {
    name: "Tugu Muda",
    lon: 110.40925,
    lat: -6.98435,
    source: "Overture",
    blurb: "Monument and roundabout",
    view: { lon: 110.40845, lat: -6.98705, height: 230, heading: 16, pitch: -35 },
  },
  {
    name: "Kota Lama Semarang",
    lon: 110.42775,
    lat: -6.96815,
    source: "Overture",
    blurb: "The old town",
    view: { lon: 110.42545, lat: -6.97215, height: 330, heading: 30, pitch: -33 },
  },
  {
    name: "Jalan Pandanaran",
    lon: 110.4163,
    lat: -6.98752,
    source: "Overture",
    blurb: "Avenue from Tugu Muda to Simpang Lima",
    view: { lon: 110.41105, lat: -6.98625, height: 175, heading: 111, pitch: -17 },
  },
  {
    name: "Jalan Pahlawan",
    lon: 110.4203,
    lat: -6.99665,
    source: "Overture",
    blurb: "Government avenue",
    view: { lon: 110.4185, lat: -7.0019, height: 215, heading: 19, pitch: -19 },
  },
  {
    name: "Kawasan Pleburan",
    lon: 110.4246,
    lat: -6.99595,
    source: "Overture",
    blurb: "Older Undip campus",
    view: { lon: 110.4228, lat: -7.0017, height: 390, heading: 18, pitch: -32 },
  },
  {
    name: "Universitas Diponegoro, Tembalang",
    lon: 110.4398,
    lat: -7.0506,
    source: "Overture",
    blurb: "Main campus on the southern hills",
    view: { lon: 110.4376, lat: -7.0606, height: 780, heading: 12, pitch: -28 },
  },
  {
    name: "Banyumanik",
    lon: 110.4192,
    lat: -7.0655,
    source: "Overture",
    blurb: "Upland district in the south",
    view: { lon: 110.4172, lat: -7.0745, height: 780, heading: 12, pitch: -27 },
  },
];
type Nom = {
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
  boundingbox?: [string, string, string, string];
  type?: string;
  category?: string;
};

/**
 * Nominatim straight from the browser (it allows cross-origin requests and identifies the site by its Referer).
 * Its usage policy forbids autocomplete and more than one request per second, so callers only ask on Enter.
 */
const seen = new Map<string, Nom[]>();
let last = 0;
async function nominatim(q: string): Promise<Nom[]> {
  const hit = seen.get(q);
  if (hit) return hit;
  const wait = Math.max(0, last + 1100 - Date.now());
  last = Date.now() + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=en,id&q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error(r.status === 429 ? "Too many searches. Wait a minute." : "The search service is not answering.");
  const j = (await r.json()) as Nom[];
  seen.set(q, j);
  return j;
}

/** Understands coordinates and bounding boxes, then asks the geocoder for names, streets and addresses. */
export async function search(q: string, googleKey?: string): Promise<Target[]> {
  const b = parseBbox(q);
  if (b)
    return [{ name: "Bounding box", detail: b.join(", "), lon: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2, bbox: b, source: "Coordinates" }];
  const c = parseCoordinates(q);
  if (c) return [{ name: `${c[1]}, ${c[0]}`, detail: "Coordinates", lon: c[0], lat: c[1], source: "Coordinates" }];
  if (googleKey) {
    const j = await (
      await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q)}&key=${encodeURIComponent(googleKey)}`)
    ).json();
    if (j.status !== "OK" && j.status !== "ZERO_RESULTS") throw new Error(`Google geocoder: ${j.status}`);
    return (
      j.results as {
        formatted_address: string;
        geometry: {
          location: { lat: number; lng: number };
          viewport: { northeast: { lat: number; lng: number }; southwest: { lat: number; lng: number } };
        };
      }[]
    ).map((r) => ({
      name: r.formatted_address.split(",")[0],
      detail: r.formatted_address,
      lon: r.geometry.location.lng,
      lat: r.geometry.location.lat,
      bbox: [
        r.geometry.viewport.southwest.lng,
        r.geometry.viewport.southwest.lat,
        r.geometry.viewport.northeast.lng,
        r.geometry.viewport.northeast.lat,
      ],
      source: "Google",
    }));
  }
  return (await nominatim(q)).map((n) => {
    const [s, nn, w, e] = (n.boundingbox ?? []).map(Number);
    return {
      name: n.name || n.display_name.split(",")[0],
      detail: n.display_name,
      lon: +n.lon,
      lat: +n.lat,
      bbox: n.boundingbox ? [w, s, e, nn] : undefined,
      kind: n.type?.replace(/_/g, " "),
      source: "OpenStreetMap",
    } as Target;
  });
}
