// Catalogues of openly licensed imagery, queried from the browser.
import type { AerialImage } from "./types";

interface Oam {
  _id: string;
  title: string;
  provider: string;
  acquisition_end: string;
  gsd: number;
  bbox: [number, number, number, number];
  properties: { tms?: string; license?: string };
}
/** OpenAerialMap only allows its own web app to call it cross-origin, so it goes through the host's rewrite (vercel.json). */
export async function aerialImages(lon: number, lat: number): Promise<AerialImage[]> {
  const d = 0.06,
    b = [lon - d, lat - d, lon + d, lat + d].map((v) => v.toFixed(2)).join(",");
  const r = await fetch(`/api/oam/meta?bbox=${b}&limit=40&order_by=acquisition_end&sort=desc`);
  if (!r.ok) return [];
  return (((await r.json()).results ?? []) as Oam[])
    .filter((x) => x.properties?.tms && x.gsd < 5)
    .map((x) => ({
      id: x._id,
      title: x.title?.trim() || "Untitled image",
      provider: x.provider,
      date: x.acquisition_end?.slice(0, 10),
      gsd: x.gsd,
      bbox: x.bbox,
      tiles: x.properties.tms!,
      license: x.properties.license || "CC BY 4.0",
    }));
}

export interface Photo {
  id: string;
  lon: number;
  lat: number;
  date: string;
  thumb: string;
  full: string;
  page: string;
  source: string;
  license: string;
  heading: number | null;
}
type Px = {
  id: string;
  geometry: { coordinates: [number, number] };
  properties: { datetime?: string; "view:azimuth"?: number; license?: string; "geovisio:producer"?: string };
  assets: Record<string, { href: string }>;
};
type Ml = {
  id: string;
  captured_at: number;
  computed_geometry?: { coordinates: [number, number] };
  compass_angle?: number;
  thumb_256_url: string;
  thumb_1024_url: string;
  creator?: { username: string };
};
/** Street-level photos: Panoramax without a key; Mapillary too when the site was built with a client token. */
export async function streetPhotos(lon: number, lat: number): Promise<Photo[]> {
  const dy = 0.0009,
    dx = dy / Math.cos((lat * Math.PI) / 180),
    box = [lon - dx, lat - dy, lon + dx, lat + dy].map((v) => v.toFixed(5)).join(","),
    token = process.env.NEXT_PUBLIC_MAPILLARY_TOKEN;
  const px = async (): Promise<Photo[]> => {
    const r = await fetch(`https://api.panoramax.xyz/api/search?bbox=${box}&limit=12`);
    if (!r.ok) throw new Error("Panoramax");
    return ((await r.json()).features as Px[]).map((f) => ({
      id: f.id,
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
      date: f.properties.datetime?.slice(0, 10) ?? "",
      thumb: f.assets.thumb?.href,
      full: (f.assets.sd ?? f.assets.hd)?.href,
      page: `https://api.panoramax.xyz/#focus=pic&pic=${f.id}`,
      source: `Panoramax${f.properties["geovisio:producer"] ? `, ${f.properties["geovisio:producer"]}` : ""}`,
      license: f.properties.license ?? "open licence",
      heading: f.properties["view:azimuth"] ?? null,
    }));
  };
  const ml = async (): Promise<Photo[]> => {
    if (!token) return [];
    const r = await fetch(
      `https://graph.mapillary.com/images?fields=id,captured_at,computed_geometry,compass_angle,thumb_256_url,thumb_1024_url,creator&bbox=${box}&limit=12`,
      { headers: { Authorization: `OAuth ${token}` } },
    );
    if (!r.ok) throw new Error("Mapillary");
    return ((await r.json()).data as Ml[])
      .filter((d) => d.computed_geometry)
      .map((d) => ({
        id: d.id,
        lon: d.computed_geometry!.coordinates[0],
        lat: d.computed_geometry!.coordinates[1],
        date: new Date(d.captured_at).toISOString().slice(0, 10),
        thumb: d.thumb_256_url,
        full: d.thumb_1024_url,
        page: `https://www.mapillary.com/app/?pKey=${d.id}`,
        source: `Mapillary${d.creator ? `, ${d.creator.username}` : ""}`,
        license: "CC BY-SA 4.0",
        heading: d.compass_angle ?? null,
      }));
  };
  const [a, b] = await Promise.allSettled([px(), ml()]);
  if (a.status === "rejected" && (b.status === "rejected" || !token)) throw new Error("No photo service answered");
  return [...(b.status === "fulfilled" ? b.value : []), ...(a.status === "fulfilled" ? a.value : [])];
}
