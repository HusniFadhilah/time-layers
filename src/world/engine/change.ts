import type { ImageryLayer } from "cesium";
import type { Engine } from "./Engine";
import { S } from "@/world/lib/store";
import { latToY, lonToX, xToLon, yToLat } from "@/world/lib/geo";
import { s2Url } from "./providers";
import { heightNow } from "@/world/lib/terrain";

/** Compares two yearly Sentinel-2 mosaics pixel by pixel. Visible bands only, so results are indicative. */
export class ChangeMap {
  private layer?: ImageryLayer;
  private run = 0;
  stats: { gain: number; loss: number; other: number; bbox: number[] } | null = null;
  constructor(private e: Engine) {}
  clear() {
    if (this.layer) this.e.viewer.imageryLayers.remove(this.layer);
    this.layer = undefined;
    this.stats = null;
    this.e.render();
  }
  toggle(on: boolean) {
    this.clear();
    const r = ++this.run;
    if (on) void this.compute(r);
  }
  private async tile(y: number, z: number, x: number, t: number) {
    const r = await fetch(s2Url(y).replace("{z}", `${z}`).replace("{x}", `${x}`).replace("{y}", `${t}`));
    if (!r.ok) throw new Error("imagery");
    return createImageBitmap(await r.blob());
  }
  private async mosaic(y: number, z: number, x0: number, y0: number, n: number) {
    const c = new OffscreenCanvas(n * 256, n * 256),
      g = c.getContext("2d", { willReadFrequently: true })!;
    g.filter = "blur(1px)";
    const ts = await Promise.all(Array.from({ length: n * n }, (_, i) => this.tile(y, z, x0 + (i % n), y0 + Math.floor(i / n))));
    ts.forEach((b, i) => g.drawImage(b, (i % n) * 256, Math.floor(i / n) * 256));
    return g.getImageData(0, 0, n * 256, n * 256).data;
  }
  private async compute(run: number) {
    const e = this.e,
      st = S(),
      { left, right } = st.compare;
    if (left === right) {
      st.say("Choose two different years.");
      return;
    }
    st.set({ busy: `Comparing ${left} and ${right}` });
    try {
      const p = e.look(),
        agl = e.hud().agl,
        z = agl > 40000 ? 11 : agl > 16000 ? 12 : agl > 7000 ? 13 : 14,
        n = 5,
        x0 = Math.floor(lonToX(p[0], z)) - 2,
        y0 = Math.floor(latToY(p[1], z)) - 2,
        [a, b] = await Promise.all([this.mosaic(left, z, x0, y0, n), this.mosaic(right, z, x0, y0, n)]);
      if (run !== this.run) return;
      const N = a.length / 4,
        W = n * 256,
        norm = [a, b].map((d) =>
          [0, 1, 2].map((c) => {
            let m = 0,
              q = 0;
            for (let i = c; i < d.length; i += 4) {
              m += d[i];
              q += d[i] * d[i];
            }
            m /= N;
            return [m, Math.sqrt(Math.max(1, q / N - m * m))];
          }),
        );
      // Match the second mosaic to the first (mean and spread per band), then remove the remaining median shift.
      const second = (i: number, c: number) => ((b[i * 4 + c] - norm[1][c][0]) / norm[1][c][1]) * norm[0][c][1] + norm[0][c][0],
        dg = new Float32Array(N),
        db = new Float32Array(N),
        sea = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        const j = i * 4,
          r2 = second(i, 0),
          g2 = second(i, 1),
          b2 = second(i, 2),
          s1 = a[j] + a[j + 1] + a[j + 2] + 24,
          s2 = Math.max(24, r2 + g2 + b2 + 24);
        dg[i] = (2 * g2 - r2 - b2) / s2 - (2 * a[j + 1] - a[j] - a[j + 2]) / s1;
        db[i] = (s2 - s1) / 3;
      }
      for (let y = 0; y < W; y += 8)
        for (let x = 0; x < W; x += 8) {
          const h = heightNow(xToLon(x0 + (x + 4) / 256, z), yToLat(y0 + (y + 4) / 256, z));
          if (h !== undefined && Math.abs(h) < 0.03) for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) sea[(y + v) * W + x + u] = 1;
        }
      const robust = (d: Float32Array) => {
          const s: number[] = [];
          for (let i = 0; i < N; i += 37) if (!sea[i]) s.push(d[i]);
          s.sort((p, q) => p - q);
          const m = s[s.length >> 1] ?? 0,
            k = s.map((v) => Math.abs(v - m)).sort((p, q) => p - q);
          return [m, k[k.length >> 1] ?? 0];
        },
        [mg, kg] = robust(dg),
        [mb, kb] = robust(db),
        tg = Math.max(0.09, kg * 3.4),
        tb = Math.max(40, kb * 3.4);
      const cv = document.createElement("canvas");
      cv.width = cv.height = W;
      const g = cv.getContext("2d")!,
        im = g.createImageData(W, W),
        o = im.data;
      let gain = 0,
        loss = 0,
        other = 0,
        land = 0;
      for (let i = 0; i < N; i++) {
        if (sea[i]) continue;
        land++;
        const ex = dg[i] - mg,
          br = db[i] - mb,
          j = i * 4;
        let c: number[] | null = null;
        if (ex < -tg) {
          c = [255, 92, 84];
          loss++;
        } else if (ex > tg) {
          c = [72, 214, 130];
          gain++;
        } else if (Math.abs(br) > tb) {
          c = [255, 184, 77];
          other++;
        }
        if (c) {
          o[j] = c[0];
          o[j + 1] = c[1];
          o[j + 2] = c[2];
          o[j + 3] = 200;
        }
      }
      g.putImageData(im, 0, 0);
      const C = e.C,
        box = [xToLon(x0, z), yToLat(y0 + n, z), xToLon(x0 + n, z), yToLat(y0, z)];
      const pr = await C.SingleTileImageryProvider.fromUrl(cv.toDataURL(), {
        rectangle: C.Rectangle.fromDegrees(...(box as [number, number, number, number])),
      });
      if (run !== this.run) return;
      this.layer = e.viewer.imageryLayers.addImageryProvider(pr);
      this.stats = { gain: (gain / (land || 1)) * 100, loss: (loss / (land || 1)) * 100, other: (other / (land || 1)) * 100, bbox: box };
      report(this.stats);
      e.render();
    } catch {
      S().say("The change map needs both yearly mosaics, and one of them did not load.");
    } finally {
      S().set({ busy: null });
    }
  }
}
const report = (s: ChangeMap["stats"]) =>
  S().set({
    measure: s && {
      tool: "area",
      lines: [
        { label: "Greener", value: `${s.gain.toFixed(1)} %` },
        { label: "Less green", value: `${s.loss.toFixed(1)} %` },
        { label: "Other strong change", value: `${s.other.toFixed(1)} %` },
      ],
      note: "Share of the compared land area. Based on visible colours of two yearly 10 m mosaics: crops, tides, haze and mosaic dates also show up as change.",
    },
  });
