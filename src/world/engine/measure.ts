import type { Cartesian3, Entity } from "cesium";
import type { Engine } from "./Engine";
import { S } from "@/world/lib/store";
import { fmtArea, fmtDist, fmtLL, geodesic, pathLength, polygonArea, type LonLat } from "@/world/lib/geo";
import { heightAt } from "@/world/lib/terrain";
import type { MeasureTool } from "@/world/lib/types";

export const TOOL_HELP: Record<MeasureTool, string> = {
  distance: "Pick two or more points. Double-click or press Finish to end.",
  ground: "Pick two or more points. The path follows the terrain.",
  height: "Pick a building, or pick a low point and then a high point.",
  area: "Pick three or more corners. Double-click or press Finish to end.",
  profile: "Pick two or more points to draw an elevation profile.",
  point: "Pick a point to read its coordinates.",
};
type P = { lon: number; lat: number; height: number };

export class Measure {
  tool: MeasureTool | null = null;
  pts: P[] = [];
  private hover: P | null = null;
  private en: Entity[] = [];
  private done = false;
  private run = 0;
  constructor(private e: Engine) {}
  select(t: MeasureTool | null) {
    this.clear();
    if (t && this.e.photoreal) {
      S().set({ tool: null });
      S().say("Google does not permit measuring from its photorealistic tiles. Switch to open data to measure.");
      return;
    }
    this.tool = t;
    S().set({ measure: null });
    this.e.viewer.scene.canvas.style.cursor = t ? "crosshair" : "";
  }
  clear() {
    this.en.forEach((x) => this.e.viewer.entities.remove(x));
    this.en = [];
    this.pts = [];
    this.hover = null;
    this.done = false;
    this.e.render();
  }
  restart() {
    this.clear();
    S().set({ measure: null });
  }
  escape() {
    if (this.pts.length) this.restart();
    else S().set({ tool: null });
  }
  click(p: Cartesian3 | null) {
    if (!p || !this.tool) return;
    if (this.done) this.restart();
    const q = this.e.carto(p);
    const l = this.pts[this.pts.length - 1];
    if (l && geodesic([l.lon, l.lat], [q.lon, q.lat]) < 0.05 && Math.abs(l.height - q.height) < 0.05) return;
    if (this.tool === "height" && !this.pts.length) {
      const h = this.e.photoreal ? null : this.e.city.find(q.lon, q.lat, 1);
      if (h) {
        this.pts = [
          { lon: q.lon, lat: q.lat, height: h.base },
          { lon: q.lon, lat: q.lat, height: h.base + h.h },
        ];
        this.e.select(h);
        this.done = true;
        this.draw();
        S().set({
          measure: {
            tool: "height",
            lines: [
              { label: "Building height", value: `${h.h.toFixed(1)} m` },
              { label: "Ground elevation", value: `${h.base.toFixed(1)} m` },
              { label: "Roof elevation", value: `${(h.base + h.h).toFixed(1)} m` },
            ],
            note:
              {
                1: "Height as tagged in the source map. Its survey method is not recorded.",
                2: "Floor count multiplied by 3.2 m per storey, plus 1 m for the roof.",
                3: "Model estimate from Google Open Buildings 2.5D. In Semarang it differs from mapped floor counts by 2.3 m on average, and by about 6 m for buildings of four or more storeys.",
                4: "No height is published for this building. 4 m is an assumption, not a measurement.",
              }[Number(h.props.hs)] ?? "",
          },
        });
        return;
      }
    }
    this.pts.push(q);
    if (this.tool === "point" || (this.tool === "height" && this.pts.length === 2)) this.done = true;
    this.draw();
    void this.compute();
  }
  move(p: Cartesian3 | null) {
    if (!this.tool || !this.pts.length || this.done) return;
    this.hover = p ? this.e.carto(p) : null;
    this.draw();
  }
  finish() {
    if (this.tool && this.pts.length > 1) {
      this.done = true;
      this.hover = null;
      this.draw();
      void this.compute();
    }
  }
  private draw() {
    const C = this.e.C,
      v = this.e.viewer.entities;
    this.en.forEach((x) => v.remove(x));
    this.en = [];
    const pts = this.hover ? [...this.pts, this.hover] : this.pts,
      cart = (q: P, up = 0.15) => C.Cartesian3.fromDegrees(q.lon, q.lat, q.height + up),
      ice = C.Color.fromCssColorString("#79CFFF"),
      drape = ["ground", "profile"].includes(this.tool!);
    for (const q of this.pts)
      this.en.push(
        v.add({
          position: cart(q),
          point: {
            pixelSize: 9,
            color: C.Color.WHITE,
            outlineColor: C.Color.fromCssColorString("#3478F6"),
            outlineWidth: 3,
            disableDepthTestDistance: 1e7,
          },
        }),
      );
    if (pts.length > 1) {
      const ring = this.tool === "area" && pts.length > 2 ? [...pts, pts[0]] : pts;
      this.en.push(
        v.add({
          polyline: {
            positions: ring.map((q) => cart(q)),
            width: 3,
            material: ice,
            clampToGround: drape,
            ...(drape ? {} : { depthFailMaterial: ice.withAlpha(0.35), arcType: C.ArcType.GEODESIC }),
          },
        }),
      );
    }
    if (this.tool === "area" && pts.length > 2)
      this.en.push(
        v.add({
          polygon: {
            hierarchy: pts.map((q) => cart(q)),
            material: ice.withAlpha(0.22),
            perPositionHeight: false,
            classificationType: C.ClassificationType.TERRAIN,
          },
        }),
      );
    this.e.render();
  }
  private async compute() {
    const t = this.tool!,
      p = this.pts,
      ll = p.map((q) => [q.lon, q.lat] as LonLat),
      st = S(),
      run = ++this.run,
      dem = "Terrain comes from a 30 m elevation model, so short bumps and cuts are not resolved.";
    if (t === "point") {
      const g = await heightAt(...ll[0]).catch(() => NaN);
      if (run !== this.run) return;
      st.set({
        measure: {
          tool: t,
          lines: [
            { label: "Coordinates (WGS84)", value: fmtLL(...ll[0], 6) },
            { label: "Picked surface", value: `${p[0].height.toFixed(1)} m` },
            { label: "Terrain", value: Number.isFinite(g) ? `${g.toFixed(1)} m` : "Unavailable" },
          ],
          note: "Picked on the rendered surface. Mapped footprints in Semarang sit within about 3 m of the independent Open Buildings raster.",
        },
      });
      return;
    }
    if (p.length < 2) {
      st.set({ measure: null });
      return;
    }
    const L = pathLength(ll);
    if (t === "distance") {
      const d3 = p.slice(1).reduce((s, q, i) => s + Math.hypot(geodesic(ll[i], ll[i + 1]), q.height - p[i].height), 0);
      st.set({
        measure: {
          tool: t,
          lines: [
            { label: "Geodesic distance", value: fmtDist(L) },
            { label: "Straight line incl. height", value: fmtDist(d3) },
            { label: "Height difference", value: `${(p[p.length - 1].height - p[0].height).toFixed(1)} m` },
          ],
          note: "WGS84 ellipsoid (Vincenty). Accuracy is limited by the map geometry and by where you clicked.",
        },
      });
    }
    if (t === "height")
      st.set({
        measure: {
          tool: t,
          lines: [
            { label: "Vertical difference", value: `${Math.abs(p[1].height - p[0].height).toFixed(1)} m` },
            { label: "Horizontal offset", value: fmtDist(L) },
          ],
          note: "Difference between two picked surface points.",
        },
      });
    if (t === "area" && p.length > 2)
      st.set({
        measure: {
          tool: t,
          lines: [
            { label: "Horizontal area", value: fmtArea(polygonArea(ll)) },
            { label: "Perimeter", value: fmtDist(L + geodesic(ll[ll.length - 1], ll[0])) },
          ],
          note: "Projected to the horizontal plane. Slopes have more surface than this figure.",
        },
      });
    if (t === "ground" || t === "profile") {
      const n = Math.min(240, Math.max(24, Math.round(L / 12))),
        prof: { d: number; h: number }[] = [],
        cum = [0];
      for (let i = 1; i < ll.length; i++) cum.push(cum[i - 1] + geodesic(ll[i - 1], ll[i]));
      for (let i = 0; i <= n; i++) {
        const d = (L * i) / n;
        let k = 1;
        while (k < cum.length - 1 && cum[k] < d) k++;
        const u = (d - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
        prof.push({ d, h: await heightAt(ll[k - 1][0] + (ll[k][0] - ll[k - 1][0]) * u, ll[k - 1][1] + (ll[k][1] - ll[k - 1][1]) * u) });
      }
      if (run !== this.run) return;
      let g = 0,
        up = 0,
        dn = 0;
      for (let i = 1; i < prof.length; i++) {
        const dh = prof[i].h - prof[i - 1].h;
        g += Math.hypot(prof[i].d - prof[i - 1].d, dh);
        if (dh > 0) up += dh;
        else dn -= dh;
      }
      const hs = prof.map((q) => q.h);
      st.set({
        measure: {
          tool: t,
          profile: t === "profile" ? prof : undefined,
          lines: [
            { label: "Distance over terrain", value: fmtDist(g) },
            { label: "Geodesic distance", value: fmtDist(L) },
            { label: "Climb and descent", value: `+${up.toFixed(0)} m / −${dn.toFixed(0)} m` },
            ...(t === "profile"
              ? [{ label: "Lowest and highest", value: `${Math.min(...hs).toFixed(0)} m / ${Math.max(...hs).toFixed(0)} m` }]
              : []),
          ],
          note: dem,
        },
      });
    }
  }
}
