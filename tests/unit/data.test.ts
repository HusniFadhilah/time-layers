import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { FEATURES, EVENTS, SOURCES, PLACES, CITIES } from "@/lib/data";
import { validatePolygon, inBounds, centroid } from "@/lib/geo";

const ids = new Set(SOURCES.map((s) => s.id));
const read = (p: string) => JSON.parse(fs.readFileSync(`public/data/${p}`, "utf8"));
const cities = Object.keys(CITIES) as (keyof typeof CITIES)[];

describe("curated records", () => {
  it("have unique ids", () => {
    for (const list of [FEATURES, EVENTS, SOURCES]) expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
  });
  it("cite sources that exist", () => {
    for (const f of [...FEATURES, ...EVENTS]) {
      expect(f.sources.length, f.id).toBeGreaterThan(0);
      for (const s of f.sources) expect(ids.has(s), `${f.id} -> ${s}`).toBe(true);
    }
  });
  it("carry complete source metadata", () => {
    for (const s of SOURCES)
      for (const k of ["title", "url", "creator", "date", "license", "attribution", "coverage", "accessed", "limitations"] as const)
        expect(s[k], `${s.id}.${k}`).toBeTruthy();
  });
  it("have consistent dates and valid geometry inside their city", () => {
    for (const f of FEATURES) {
      if (f.start && f.end) expect(f.end.year, f.id).toBeGreaterThanOrEqual(f.start.year);
      expect(f.uncertaintyM, f.id).toBeGreaterThanOrEqual(0);
      if (f.geometry.type === "Polygon") expect(validatePolygon(f.geometry), f.id).toEqual([]);
      const [w, s, e, n] = read(`${f.city}/landcover.json`).bbox;
      expect(inBounds(centroid(f.geometry), [w, s, e, n]), f.id).toBe(true);
    }
  });
  it("events point at existing features", () => {
    const f = new Set(FEATURES.map((x) => x.id));
    for (const e of EVENTS) if (e.featureId) expect(f.has(e.featureId), e.id).toBe(true);
  });
  it("list 50 places with plausible coordinates", () => {
    expect(PLACES).toHaveLength(50);
    for (const p of PLACES) expect(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180, p.name).toBe(true);
  });
});

describe("generated geodata", () => {
  for (const c of cities)
    it(`${c}: files exist and areas add up`, () => {
      const lc = read(`${c}/landcover.json`);
      for (const e of lc.epochs) {
        for (const k of ["rgb", "class"]) expect(fs.existsSync(`public/data/${c}/${k}_${e.epoch}.png`)).toBe(true);
        const sum = Object.values(e.areaKm2 as Record<string, number>).reduce((a, b) => a + b, 0);
        expect(sum).toBeCloseTo(lc.commonValidKm2, 0);
        expect(e.scenes.length).toBeGreaterThan(0);
      }
      const g = read(`${c}/grid.json`);
      for (const e of lc.epochs) expect(Buffer.from(g.epochs[e.epoch], "base64")).toHaveLength(g.width * g.height);
      expect(Buffer.from(g.elevation, "base64")).toHaveLength(g.width * g.height * 2);
      expect(read(`${c}/modern.geojson`).features.length).toBeGreaterThan(0);
    });
});
