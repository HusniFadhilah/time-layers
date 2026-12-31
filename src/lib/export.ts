/** Client-side exports. Every export carries attribution, date and evidence class. */
import type { HistoricFeature } from "./types";
import { sourceById } from "./data";

export function download(name: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const downloadText = (name: string, text: string, type = "application/json") => download(name, new Blob([text], { type }));

export function toGeoJSON(features: HistoricFeature[], exportedAt = new Date().toISOString()) {
  return {
    type: "FeatureCollection" as const,
    exportedAt,
    license: "Geometry from OpenStreetMap: ODbL 1.0. Facts compiled from the listed sources; see each feature's attribution.",
    features: features.map(({ geometry, ...p }) => ({
      type: "Feature" as const, id: p.id, geometry,
      properties: { ...p, attribution: p.sources.map((id) => sourceById(id)).filter(Boolean).map((s) => ({ title: s!.title, url: s!.url, license: s!.license })) },
    })),
  };
}

export function toCSV(rows: (string | number | null)[][]): string {
  return rows.map((r) => r.map((v) => {
    let s = v === null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = "'" + s; // spreadsheet formula injection
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",")).join("\n");
}

export const SOCIAL = { story: [1080, 1920], wide: [1920, 1080], square: [1080, 1080] } as const;
export type Social = keyof typeof SOCIAL;

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  let line = "";
  for (const w of text.split(" ")) {
    if (ctx.measureText(line + w).width > max && line) { ctx.fillText(line.trim(), x, y); y += lh; line = ""; }
    line += w + " ";
  }
  ctx.fillText(line.trim(), x, y);
  return y + lh;
}

/** Lays out one or two images in a social format with title, labels and attribution. */
export function composeImage(format: Social, title: string, panels: { image: CanvasImageSource; w: number; h: number; label: string }[], footer: string, pixelated = false) {
  const [W, H] = SOCIAL[format];
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d")!;
  x.fillStyle = "#0c111b"; x.fillRect(0, 0, W, H);
  x.fillStyle = "#f3ebd9"; x.font = "600 48px 'Playfair Display', Georgia, serif";
  const top = wrap(x, title, 40, 80, W - 80, 56);
  const bottom = H - 190;
  const horizontal = W >= H && panels.length > 1;
  const cw = horizontal ? (W - 80 - 20 * (panels.length - 1)) / panels.length : W - 80;
  const ch = horizontal ? bottom - top : (bottom - top - 20 * (panels.length - 1)) / panels.length;
  x.imageSmoothingEnabled = !pixelated;
  panels.forEach((p, i) => {
    const px = 40 + (horizontal ? i * (cw + 20) : 0), py = top + (horizontal ? 0 : i * (ch + 20));
    const k = Math.min(cw / p.w, (ch - 40) / p.h);
    x.drawImage(p.image, px + (cw - p.w * k) / 2, py + 40, p.w * k, p.h * k);
    x.fillStyle = "#c9a66b"; x.font = "28px 'JetBrains Mono', monospace"; x.fillText(p.label, px, py + 28);
  });
  x.fillStyle = "#c9c2b2"; x.font = "22px Inter, sans-serif";
  wrap(x, footer, 40, H - 150, W - 80, 30);
  x.fillStyle = "#c9a66b"; x.fillText("TIME LAYERS", 40, H - 30);
  return c;
}
export const saveCanvas = (c: HTMLCanvasElement, name: string) => c.toBlob((b) => b && download(name, b), "image/png");

export const loadImage = (src: string) => new Promise<HTMLImageElement>((res, rej) => {
  const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Image failed to load: " + src)); i.src = src;
});
