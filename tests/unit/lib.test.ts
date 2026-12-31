import { describe, it, expect } from "vitest";
import { presenceAt, featuresAt, nameAt, nearestObservations, formatDate, addVersion } from "@/lib/temporal";
import { change, utmZone, toUTM, fromUTM, validatePolygon, polygonAreaM2, parseCoordinates, circlePolygon, distanceM, centroid, inBounds } from "@/lib/geo";
import { fit, warpPlan, type ControlPoint } from "@/lib/georef";
import { runScenario, inundation, WATER, TREE, OPEN, BUILT, type Grid, type ScenarioParams } from "@/lib/scenario";
import { toCSV, toGeoJSON } from "@/lib/export";
import { sensitiveContent } from "@/lib/contrib";
import { FEATURES } from "@/lib/data";

const Y = (year: number, precision: "year" | "circa" = "year") => ({ year, precision });

describe("temporal queries", () => {
  const f = { start: Y(1900), end: Y(1950), lastDocumented: 1950 };
  it("respects the documented interval", () => {
    expect(presenceAt(f, 1899)).toBe("absent");
    expect(presenceAt(f, 1920)).toBe("present");
    expect(presenceAt(f, 1950)).toBe("absent");
  });
  it("widens approximate dates into a 'possible' margin", () => {
    const c = { start: Y(1900, "circa"), end: null, lastDocumented: 2000 };
    expect(presenceAt(c, 1897)).toBe("possible");
    expect(presenceAt(c, 1890)).toBe("absent");
    expect(presenceAt(c, 1950)).toBe("present");
  });
  it("never assumes survival past the last record", () => {
    expect(presenceAt({ start: Y(1800), end: null, lastDocumented: 1900 }, 1950)).toBe("undocumented");
    expect(presenceAt({ start: null, end: null, lastDocumented: 1900 }, 1850)).toBe("undocumented");
  });
  it("filters features and resolves historical names", () => {
    expect(featuresAt([f], 1920)).toHaveLength(1);
    expect(featuresAt([f], 1800)).toHaveLength(0);
    expect(nameAt({ name: "New", versions: [{ from: 1900, to: 1950, name: "Old", note: { en: "", id: "" }, sources: [] }] }, 1920)).toBe("Old");
  });
  it("reports the nearest observations around a gap", () => {
    expect(nearestObservations([1900, 1950], 1920)).toEqual({ before: 1900, after: 1950, exact: false });
  });
  it("formats uncertain dates", () => {
    expect(formatDate(Y(1900, "circa"), "en")).toBe("c. 1900");
    expect(formatDate(null, "id")).toBe("tidak diketahui");
  });
  it("adds versions without overwriting older ones", () => {
    const base = { versions: [], changeHistory: [] };
    const next = addVersion(base, { from: 1900, to: null, name: "x", note: { en: "", id: "" }, sources: [] }, "2026-12-31", "added");
    expect(next.versions).toHaveLength(1);
    expect(base.versions).toHaveLength(0);
  });
});

describe("geography", () => {
  it("picks the UTM zone and round-trips", () => {
    expect(utmZone(110.42, -6.97)).toMatchObject({ zone: 49, south: true });
    const [x, y] = toUTM(110.42, -6.97);
    const [lon, lat] = fromUTM(x, y, 49, true);
    expect(lon).toBeCloseTo(110.42, 6);
    expect(lat).toBeCloseTo(-6.97, 6);
  });
  it("computes change and leaves R undefined for a zero baseline", () => {
    expect(change(100, 150)).toEqual({ delta: 50, percent: 50 });
    expect(change(0, 5).percent).toBeNull();
  });
  it("rejects invalid polygons", () => {
    expect(validatePolygon({ type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1]]] })).not.toHaveLength(0);
    expect(() => polygonAreaM2({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] } })).toThrow();
  });
  it("measures a circle's area to within 2%", () => {
    const a = polygonAreaM2({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: circlePolygon([110.42, -6.97], 500, 90) } });
    expect(Math.abs(a / (Math.PI * 500 ** 2) - 1)).toBeLessThan(0.02);
  });
  it("parses coordinates and measures distance", () => {
    expect(parseCoordinates("-6.98, 110.41")).toEqual({ lat: -6.98, lon: 110.41 });
    expect(parseCoordinates("Semarang")).toBeNull();
    expect(parseCoordinates("95, 10")).toBeNull();
    expect(distanceM([0, 0], [0, 1])).toBeGreaterThan(111000);
    expect(inBounds([1, 1], [0, 0, 2, 2])).toBe(true);
    expect(centroid({ type: "Polygon", coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] })).toEqual([1, 1]);
  });
});

describe("georeferencing", () => {
  const truth = (px: number, py: number) => ({ px, py, lon: 110.4 + px * 1e-5, lat: -6.95 - py * 1e-5 });
  const pts: ControlPoint[] = [truth(0, 0), truth(1000, 0), truth(1000, 800), truth(0, 800), truth(500, 400)];
  for (const m of ["affine", "projective"] as const)
    it(`${m} recovers an exact transform`, () => {
      const t = fit(pts, m);
      expect(t.rmseM!).toBeLessThan(0.01);
      const [lon, lat] = t.toLonLat(200, 300);
      expect(lon).toBeCloseTo(110.402, 6);
      expect(lat).toBeCloseTo(-6.953, 6);
    });
  it("reports error for a bad point and no RMSE without redundancy", () => {
    const bad = [...pts.slice(0, 4), { ...pts[4], lon: pts[4].lon + 0.001 }];
    expect(fit(bad, "affine").rmseM!).toBeGreaterThan(10);
    expect(fit(pts.slice(0, 3), "affine").rmseM).toBeNull();
  });
  it("rejects too few or collinear points", () => {
    expect(() => fit(pts.slice(0, 2), "affine")).toThrow();
    expect(() => fit([truth(0, 0), truth(1, 1), truth(2, 2)], "affine")).toThrow(/collinear/);
  });
  it("plans a north-up warp", () => {
    const w = warpPlan(fit(pts, "affine"), 1000, 800, 100);
    expect(w.width).toBeGreaterThan(w.height);
    const [px, py] = w.source(0, 0);
    expect(px).toBeLessThan(20);
    expect(py).toBeLessThan(20);
  });
});

function grid(): Grid {
  const n = 20, cover = new Uint8Array(n * n).fill(OPEN), elevation = new Float32Array(n * n).fill(10);
  for (let y = 0; y < n; y++) {
    cover[y * n] = WATER; elevation[y * n + 1] = 0.5;
    for (let x = 8; x < 11; x++) cover[y * n + x] = BUILT;
    for (let x = 14; x < 20; x++) cover[y * n + x] = TREE;
  }
  elevation[5 * n + 5] = -1; // isolated hollow, not connected to water
  return { width: n, height: n, cellM: 100, cover, elevation };
}
const params: ScenarioParams = { id: "t", rateKm2PerYear: 0.02, greenProtection: 0, transitWeight: 0, heritageRadiusM: 0, waterLevelM: 0, avoidFlood: false, years: 20, seed: 1 };

describe("scenario model", () => {
  it("is deterministic for a seed and leaves the input untouched", () => {
    const g = grid(), before = g.cover.slice();
    const a = runScenario(g, { transit: [], heritage: [] }, params), b = runScenario(g, { transit: [], heritage: [] }, params);
    expect(a.cover).toEqual(b.cover);
    expect(g.cover).toEqual(before);
    expect(a.indicators.newBuiltKm2).toBeCloseTo(0.4, 5);
  });
  it("protects trees, heritage buffers and water", () => {
    const g = grid();
    const r = runScenario(g, { transit: [], heritage: [[7, 10]] }, { ...params, rateKm2PerYear: 1, greenProtection: 1, heritageRadiusM: 200 });
    expect(r.indicators.treeLostKm2).toBe(0);
    expect(r.added[10 * 20 + 7]).toBe(0);
    g.cover.forEach((c, i) => { if (c === WATER) expect(r.cover[i]).toBe(WATER); });
    expect(r.indicators.unmetKm2).toBeGreaterThan(0);
  });
  it("floods only cells connected to water", () => {
    const g = grid(), f = inundation(g, 1);
    expect(f[1]).toBe(1);
    expect(f[5 * 20 + 5]).toBe(0);
    expect(inundation(g, 0).some(Boolean)).toBe(false);
  });
});

describe("exports and moderation", () => {
  it("quotes CSV and neutralises formulas", () => {
    expect(toCSV([["a,b", "=1+1", -5]])).toBe('"a,b",\'=1+1,-5');
  });
  it("keeps attribution in GeoJSON", () => {
    const g = toGeoJSON(FEATURES.slice(0, 3));
    expect(g.features).toHaveLength(3);
    for (const f of g.features) {
      expect(f.properties.attribution.length).toBeGreaterThan(0);
      expect(f.properties.recordEvidence).toMatch(/[A-E]/);
    }
  });
  it("flags contact details and addresses", () => {
    expect(sensitiveContent("call 0812-3456-7890")).toContain("phone");
    expect(sensitiveContent("a@b.com")).toContain("email");
    expect(sensitiveContent("Jalan Mawar No. 12")).toContain("address");
    expect(sensitiveContent("Kota Lama in 1975, near the church")).toHaveLength(0);
  });
});
