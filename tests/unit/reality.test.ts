import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { visibility, pointInRing, buildingAt, CHURCH_ID, type PilotBuilding } from "@/lib/reality";

const none = new Set<string>();
describe("temporal visibility", () => {
  it("shows the pre-1894 roofs in 1850 only", () => {
    const old = { group: "church", fidelity: "E", valid_from: 1787, valid_to: 1894 };
    expect(visibility(old, 1850, false, none)).toBe("solid");
    expect(visibility(old, 1900, false, none)).toBe("hidden");
    expect(visibility(old, 2026, false, none)).toBe("hidden");
  });
  it("never shows the 1895 towers before they were built", () => {
    expect(visibility({ group: "church", valid_from: 1895 }, 1850, true, none)).toBe("hidden");
    expect(visibility({ group: "church", valid_from: 1895 }, 1900, false, none)).toBe("solid");
  });
  it("treats undated buildings as present-day, ghost at most in the past", () => {
    const b = { group: "building", fidelity: "D" };
    expect(visibility(b, 2026, false, none)).toBe("solid");
    expect(visibility(b, 1920, false, none)).toBe("hidden");
    expect(visibility(b, 1920, true, none)).toBe("ghost");
  });
  it("filters by fidelity class but keeps the ground", () => {
    expect(visibility({ fidelity: "D", group: "building" }, 2026, false, new Set(["D"]))).toBe("hidden");
    expect(visibility({ layer: "terrain", fidelity: "D" }, 1850, false, new Set(["D"]))).toBe("solid");
  });
});

describe("pilot data", () => {
  const data = JSON.parse(fs.readFileSync("public/reality/pilot.json", "utf8"));
  const list: PilotBuilding[] = data.buildings;
  it("finds the church at the local origin", () => {
    expect(buildingAt(-0.5, 4, list)?.id).toBeDefined();
    expect(pointInRing(-0.5, 4, list.find((b) => b.id === CHURCH_ID)!.r)).toBe(true);
  });
  it("labels every building with a fidelity class, height method and known sources", () => {
    for (const b of list) {
      expect(["C", "D", "E"]).toContain(b.f);
      expect(b.m.length).toBeGreaterThan(3);
      for (const s of b.s) expect(data.sources[s]).toBeDefined();
    }
  });
  it("claims no survey or photogrammetric class", () => {
    expect(list.some((b) => b.f === "A" || b.f === "B")).toBe(false);
  });
});
