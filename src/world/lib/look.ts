/** Deterministic appearance of a building. Colours, facade patterns and roof forms are VISUAL ENHANCEMENTS unless tagged. */
import type { Feat } from "./city";
export type RGB = [number, number, number];
export const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const hex = (s: string): RGB => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const NAMED: Record<string, string> = {
  white: "#eceae4",
  black: "#2b2b2d",
  grey: "#8b8b8b",
  gray: "#8b8b8b",
  lightgrey: "#c0c0c0",
  darkgrey: "#5a5a5a",
  brown: "#7d5a44",
  red: "#9c4a3c",
  yellow: "#d8c27a",
  beige: "#d8cdb4",
  cream: "#e6dcc4",
  blue: "#5f7fa3",
  green: "#6d8c6b",
  orange: "#c07f4b",
  silver: "#b6bbc0",
  maroon: "#6b3131",
  tan: "#c4ab84",
};
export const tagColor = (v: unknown): RGB | null => {
  const s = String(v ?? "")
    .trim()
    .toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return hex(s);
  if (/^#[0-9a-f]{3}$/.test(s)) return hex("#" + [...s.slice(1)].map((c) => c + c).join(""));
  return NAMED[s] ? hex(NAMED[s]) : null;
};

const WALL_WARM = [
  "#dcd3c2",
  "#cfc4ae",
  "#e4ded2",
  "#c9c3b8",
  "#d9cdb8",
  "#bfb5a4",
  "#d6d6d0",
  "#c8b79c",
  "#cdd0cc",
  "#e2d6bd",
  "#b9b3a8",
  "#d4c1a4",
].map(hex);
const WALL_COOL = ["#a59c90", "#b7aea0", "#8f7d6d", "#94614c", "#a6715a", "#c0b8aa", "#7f7a74", "#d0c8ba", "#87604d", "#9b948b"].map(hex);
const TILE = [
  "#7c5144",
  "#6d4a40",
  "#83604f",
  "#5f463e",
  "#74564a",
  "#8c6853",
  "#5c4d46",
  "#6a554b",
  "#7b6154",
  "#544742",
  "#8a5a48",
  "#666059",
].map(hex);
const SLATE = ["#5a5856", "#6b6661", "#4e4d4f", "#7a5a4b", "#69615a", "#84604e"].map(hex);
const FLAT = ["#9d9a94", "#a9a59d", "#8b8984", "#b4b0a8", "#96918a", "#7f7d79"].map(hex);
const METAL = ["#a9b0b4", "#8f999e", "#9aa7ae", "#b7bbbb", "#7f8b93", "#a4a39c", "#8a8177", "#93775f"].map(hex);
const pick = <T>(a: T[], s: number) => a[Math.floor(s * a.length) % a.length];
const jit = (c: RGB, s: number, k: number): RGB => {
  const f = 1 + (s - 0.5) * k;
  return c.map((v) => Math.max(0, Math.min(255, v * f))) as RGB;
};

export type Style = 0 | 1 | 2 | 3 | 4 | 5; // house, shop, mid-rise, tower, industrial, civic
export interface Look {
  wall: RGB;
  roof: RGB;
  style: Style;
  pitched: boolean;
  metal: boolean;
  seed: number;
  wallTagged: boolean;
  roofTagged: boolean;
}

export function look(p: Feat["p"], area: number, lat: number): Look {
  const seed = hash(String(p.i)),
    s2 = (seed * 97.13) % 1,
    s3 = (seed * 733.7) % 1,
    h = Number(p.h),
    c = String(p.c ?? ""),
    s = String(p.s ?? ""),
    warm = Math.abs(lat) < 24;
  const ind = s === "industrial" || ["industrial", "warehouse", "hangar", "factory", "manufacture"].includes(c) || (area > 1400 && h < 13);
  const civic =
    ["civic", "religious", "education", "medical", "service"].includes(s) ||
    [
      "public",
      "government",
      "school",
      "university",
      "hospital",
      "mosque",
      "church",
      "temple",
      "cathedral",
      "museum",
      "train_station",
    ].includes(c);
  const shop = s === "commercial" || ["retail", "commercial", "kiosk", "supermarket", "office", "hotel"].includes(c);
  const style: Style = h > 38 ? 3 : h > 13 ? 2 : ind ? 4 : civic ? 5 : shop ? 1 : 0;
  const rs = String(p.rs ?? ""),
    flatTag = rs === "flat";
  const pitched =
    !flatTag &&
    (["gabled", "hipped", "half_hipped", "gambrel"].includes(rs) ||
      (h <= 11.5 && style !== 4 && area < 700 && s2 < (warm ? (shop ? 0.45 : 0.86) : 0.6)));
  const metal = ind || (warm && !pitched && h < 9 && s3 < 0.35);
  const wt = tagColor(p.fc),
    rt = tagColor(p.rc);
  const roof = rt ?? jit(pitched ? pick(warm ? TILE : SLATE, s3) : metal ? pick(METAL, s3) : pick(FLAT, s3), s2, 0.28);
  const wall =
    wt ??
    jit(style === 3 ? pick(["#aeb6bb", "#8f9aa3", "#c3c0b8", "#7f8a92"].map(hex), s3) : pick(warm ? WALL_WARM : WALL_COOL, s2), s3, 0.14);
  return { wall, roof, style, pitched, metal, seed, wallTagged: !!wt, roofTagged: !!rt };
}
export const lin = (v: number) => {
  const x = v / 255;
  return Math.round((x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4) * 255);
};
