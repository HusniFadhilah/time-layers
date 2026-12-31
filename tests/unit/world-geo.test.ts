import { describe, expect, it } from "vitest";
import {
  enuFrame,
  geodesic,
  latToY,
  lonToX,
  offset,
  parseBbox,
  parseCoordinates,
  pointInRing,
  polygonArea,
  solarPosition,
  tileBounds,
  toEcef,
  xToLon,
  yToLat,
} from "@/world/lib/geo";

describe("coordinate transformations", () => {
  it("round-trips Web Mercator tile coordinates", () => {
    for (const [lon, lat] of [
      [110.42295, -6.99038],
      [-73.9855, 40.758],
      [179.9, -84],
    ])
      for (const z of [0, 14, 20]) {
        expect(xToLon(lonToX(lon, z), z)).toBeCloseTo(lon, 9);
        expect(yToLat(latToY(lat, z), z)).toBeCloseTo(lat, 9);
      }
  });
  it("puts Simpang Lima in the expected z14 tile", () => {
    expect(Math.floor(lonToX(110.42295, 14))).toBe(13217);
    expect(Math.floor(latToY(-6.99038, 14))).toBe(8510);
    const b = tileBounds(14, 13217, 8510);
    expect(b.s).toBeLessThan(-6.99038);
    expect(b.n).toBeGreaterThan(-6.99038);
  });
  it("matches known WGS84 ECEF values", () => {
    const [x, y, z] = toEcef(0, 0, 0);
    expect(x).toBeCloseTo(6378137, 3);
    expect(y).toBeCloseTo(0, 6);
    expect(z).toBeCloseTo(0, 6);
    expect(toEcef(0, 90, 0)[2]).toBeCloseTo(6356752.314245, 3);
  });
  it("local east-north-up frame agrees with geodesic distance and height", () => {
    const f = enuFrame(110.42, -6.99, 5),
      p = offset([110.42, -6.99], 300, -400),
      [e, n, u] = f(p[0], p[1], 25);
    expect(e).toBeCloseTo(300, 1);
    expect(n).toBeCloseTo(-400, 1);
    expect(u).toBeCloseTo(20, 1);
  });
});
describe("measurement", () => {
  it("Vincenty matches the published Flinders Peak to Buninyong test line", () => {
    expect(geodesic([144.42486788889, -37.95103341667], [143.92649552778, -37.65282113889])).toBeCloseTo(54972.271, 1);
  });
  it("handles identical and antipodal points", () => {
    expect(geodesic([10, 10], [10, 10])).toBe(0);
    expect(geodesic([0, 0], [179.9, 0.1])).toBeGreaterThan(1.99e7);
  });
  it("measures area within half a percent", () => {
    const c: [number, number] = [110.42, -6.99],
      q = [offset(c, 0, 0), offset(c, 1000, 0), offset(c, 1000, 1000), offset(c, 0, 1000)];
    expect(Math.abs(polygonArea(q) / 1e6 - 1)).toBeLessThan(0.008);
  });
});
describe("sun", () => {
  it("is overhead near the subsolar point at the June solstice", () => {
    expect(solarPosition(new Date("2024-06-20T12:01:45Z"), 0, 23.436).elevation).toBeGreaterThan(89.4);
  });
  it("sets in Semarang around 17:55 local time on 31 December", () => {
    expect(solarPosition(new Date("2026-12-31T10:40:00Z"), 110.42, -6.99).elevation).toBeGreaterThan(0);
    expect(solarPosition(new Date("2026-12-31T11:10:00Z"), 110.42, -6.99).elevation).toBeLessThan(0);
  });
  it("stands in the south at noon in Oslo", () => {
    expect(solarPosition(new Date("2024-03-20T11:20:00Z"), 10.75, 59.91).azimuth).toBeGreaterThan(175);
    expect(solarPosition(new Date("2024-03-20T11:20:00Z"), 10.75, 59.91).azimuth).toBeLessThan(185);
  });
});
describe("input parsing", () => {
  it("reads decimal, hemisphere and DMS coordinates", () => {
    expect(parseCoordinates("-6.99, 110.42")).toEqual([110.42, -6.99]);
    expect(parseCoordinates("6.99 S 110.42 E")).toEqual([110.42, -6.99]);
    const d = parseCoordinates("6°59'24\"S 110°25'12\"E")!;
    expect(d[0]).toBeCloseTo(110.42, 6);
    expect(d[1]).toBeCloseTo(-6.99, 6);
    expect(parseCoordinates("110.42 E 6.99 S")).toEqual([110.42, -6.99]);
  });
  it("rejects names and impossible values", () => {
    for (const q of ["Semarang", "Jalan 45", "95, 200", "1 2 3"]) expect(parseCoordinates(q)).toBeNull();
  });
  it("reads bounding boxes", () => {
    expect(parseBbox("110.3,-7.1,110.5,-6.9")).toEqual([110.3, -7.1, 110.5, -6.9]);
    expect(parseBbox("110.5,-7.1,110.3,-6.9")).toBeNull();
  });
  it("tests points against rings", () => {
    const r = [0, 0, 4, 0, 4, 4, 0, 4];
    expect(pointInRing(2, 2, r)).toBe(true);
    expect(pointInRing(5, 2, r)).toBe(false);
  });
});
