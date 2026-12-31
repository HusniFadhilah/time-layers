import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { inset, obb } from "@/world/workers/build";
import { writeGlb } from "@/world/lib/glb";
import { RoadNet } from "@/world/engine/roads";
import { edgeDist } from "@/world/engine/city";
import { look } from "@/world/lib/look";
import { latToY, lonToX } from "@/world/lib/geo";

const dir = "public/world/data/semarang",
  region = JSON.parse(readFileSync(`${dir}/region.json`, "utf8"));
const tile = (x: number, y: number) =>
  new VectorTile(new PbfReader(new Uint8Array(gunzipSync(readFileSync(`${dir}/vector/14/${x}/${y}.mvtz`)))));

describe("region snapshot", () => {
  it("has every listed vector, tree and terrain tile", () => {
    for (const t of region.tiles) {
      expect(existsSync(`${dir}/vector/14/${t}.mvtz`)).toBe(true);
      expect(existsSync(`${dir}/trees/14/${t}.bin.gz`)).toBe(true);
    }
    for (const t of region.terrainTiles) expect(existsSync(`${dir}/terrain/${t}.png`)).toBe(true);
  });
  it("contains the demonstration landmarks at their real position", () => {
    for (const [name, lon, lat] of [
      ["Lawang Sewu", 110.41049, -6.98389],
      ["Plaza Simpang Lima", 110.42454, -6.99036],
    ] as const) {
      const x = lonToX(lon, 14),
        y = latToY(lat, 14),
        l = tile(Math.floor(x), Math.floor(y)).layers.building;
      let ok = false;
      for (let i = 0; i < l.length; i++) {
        const f = l.feature(i);
        if (f.properties.n !== name) continue;
        const p = f.loadGeometry()[0][0];
        ok = Math.hypot(p.x / l.extent - (x % 1), p.y / l.extent - (y % 1)) < 0.08;
      }
      expect(ok, name).toBe(true);
    }
  });
  it("labels every building with a height basis and a source", () => {
    const l = tile(13217, 8510).layers.building;
    expect(l.length).toBeGreaterThan(10000);
    for (let i = 0; i < l.length; i++) {
      const p = l.feature(i).properties;
      expect([1, 2, 3, 4]).toContain(p.hs);
      expect(["o", "m", "g", "x"]).toContain(p.g);
      expect(Number(p.h)).toBeGreaterThan(0);
      if (p.hs === 4) expect(p.h).toBe(4);
    }
  });
});
describe("geometry", () => {
  it("finds the oriented box of a rotated rectangle", () => {
    const a = 0.6,
      r = [
        [0, 0],
        [20, 0],
        [20, 8],
        [0, 8],
      ].map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] as [number, number]);
    expect(obb(r).area).toBeCloseTo(160, 5);
  });
  it("insets a square and refuses to fold a thin one", () => {
    const q = inset(
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ],
      2,
    )!;
    expect(q[0][0]).toBeCloseTo(2);
    expect(q[2][1]).toBeCloseTo(8);
    expect(
      inset(
        [
          [0, 0],
          [10, 0],
          [10, 2],
          [0, 2],
        ],
        2,
      ),
    ).toBeNull();
  });
  it("writes a valid GLB container", () => {
    const g = writeGlb([
        {
          positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
          normals: new Float32Array(9),
          colors: new Uint8Array(12),
          indices: new Uint32Array([0, 1, 2]),
        },
      ]),
      d = new DataView(g);
    expect(d.getUint32(0, true)).toBe(0x46546c67);
    expect(d.getUint32(8, true)).toBe(g.byteLength);
    const n = d.getUint32(12, true),
      j = JSON.parse(new TextDecoder().decode(new Uint8Array(g, 20, n)));
    expect(j.accessors[0].max).toEqual([1, 1, 0]);
    expect(d.getUint32(20 + n, true)).toBe(j.buffers[0].byteLength);
  });
  it("gives a building the same look every time", () => {
    const p = { i: "abc", h: 6 };
    expect(look(p, 80, -7)).toEqual(look(p, 80, -7));
  });
  it("measures distance to a wall in metres", () => {
    expect(edgeDist(0.0001, 0.00005, [0, 0, 0.0002, 0, 0.0002, 0.0002, 0, 0.0002], 0, 8).d).toBeCloseTo(5.53, 1);
  });
});
describe("road graph", () => {
  const net = () => {
    const r = new RoadNet(null as never),
      s = (i: string, c: string, ow: number, ...p: number[]) => r.add({ i, c, ow, pts: Float64Array.from(p) });
    s("a", "primary", 0, 0, 0, 0.001, 0, 0.002, 0);
    s("b", "residential", 0, 0.001, 0, 0.001, 0.001);
    s("c", "primary", 1, 0.002, 0, 0.002, 0.001);
    return r;
  };
  it("joins segments that share a vertex", () => {
    expect(net().nodes.length).toBe(5);
  });
  it("routes along mapped roads and respects one-way streets", () => {
    const n = net(),
      a = n.route([0.0002, 0], [0.002, 0.0008])!;
    expect(a.distance).toBeGreaterThan(200);
    expect(n.nodes[4].e.length).toBe(0);
  });
  it("goes straight on unless a turn is requested", () => {
    const n = net();
    expect(n.nodes[n.next(0, 1, 0)!.to].p[0]).toBeCloseTo(0.002);
    expect(n.nodes[n.next(0, 1, -1)!.to].p[1]).toBeCloseTo(0.001);
  });
});
