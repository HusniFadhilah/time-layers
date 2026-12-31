import { describe, expect, it } from "vitest";
import { parseShare, shareUrl } from "@/world/lib/share";
import { recordsAt } from "@/world/lib/history";
import { LANDMARKS, landmarkAt, landmarkIndex } from "@/world/lib/landmarks";
import { coverage, landmarkPresence } from "@/world/engine/landmarks";

describe("share link", () => {
  const cam = { lat: -6.983916, lon: 110.410503, height: 182.4, heading: 370, pitch: -28 };
  it("round-trips a camera and a historical year", () => {
    const u = new URL(shareUrl("https://example.org", cam, 1910));
    expect(u.pathname).toBe("/world/");
    expect(parseShare(u.search)).toEqual({ cam: { ...cam, heading: 10 }, history: 1910 });
    expect(parseShare(new URL(shareUrl("https://example.org", cam)).search)?.history).toBe(0);
  });
  it("refuses incomplete or impossible cameras", () => {
    for (const q of ["", "?lat=1&lon=2", "?v=1,2,3,4", "?v=1,2,3,4,", "?v=99,0,10,0,0", "?v=a,0,10,0,0", "?v=0,0,1e12,0,0"])
      expect(parseShare(q), q).toBeNull();
    expect(parseShare("?v=0,0,10,0,0&year=12")?.history).toBe(0);
  });
});

describe("dated records on the map", () => {
  const ids = (y: number) => recordsAt(y).map((r) => r.feature.id);
  it("shows what a year's records allow, including lost buildings", () => {
    expect(ids(1890)).toContain("sem-samarang-nis");
    expect(ids(1890)).not.toContain("sem-lawang-sewu");
    expect(ids(1950)).toContain("sem-lawang-sewu");
    expect(ids(1950)).not.toContain("sem-samarang-nis");
    expect(recordsAt(1890).find((r) => r.feature.id === "sem-samarang-nis")?.lost).toBe(true);
  });
});

describe("study models", () => {
  const [marba, tawang, lawang] = LANDMARKS;
  it("finds the footprint under a point", () => {
    expect(landmarkAt(marba.lon, marba.lat)?.key).toBe("marba");
    expect(landmarkAt(110.42, -6.99)).toBeUndefined();
    const r = marba.rings[0];
    expect(landmarkIndex(r.flatMap((v, i) => (i % 2 ? [] : [[v, r[i + 1]] as const])))).toBe(1);
  });
  it("only claims presence where a dated record exists", () => {
    expect(landmarkPresence(lawang, 1890)).toBe("absent");
    expect(landmarkPresence(tawang, 1950)).toBe("present");
    expect(landmarkPresence(marba, 1950)).toBe("undocumented");
  });
  it("hides a block only when something replaces it, or nothing stood there", () => {
    const all = [true, true, true];
    expect(coverage(all, true, 0)).toEqual([1, 1, 1]);
    expect(coverage([false, false, false], true, 0)).toEqual([0, 0, 0]);
    expect(coverage(all, false, 0)).toEqual([0, 0, 0]);
    expect(coverage(all, true, 1890)).toEqual([0, 1, 1]);
    expect(coverage(all, true, 1950)).toEqual([0, 1, 1]);
  });
});
