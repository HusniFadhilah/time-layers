import type { Page } from "@playwright/test";
import type { State } from "../../src/world/lib/store";
import type { Engine } from "../../src/world/engine/Engine";
declare global {
  interface Window {
    __store: { getState(): State };
    __engine: Engine;
    __peer?: Engine;
  }
}

export async function open(page: Page, start = true) {
  await page.addInitScript(() => {
    if (!localStorage.getItem("rw3d.quality")) localStorage.setItem("rw3d.quality", '"low"');
  });
  await page.goto("/world/");
  await page.waitForFunction(() => window.__store?.getState().ready, null, { timeout: 90_000 });
  if (start) await page.evaluate(() => window.__store.getState().set({ started: true, mode: "drone" }));
}
export const state = <K extends keyof State>(page: Page, k: K) =>
  page.evaluate((k) => window.__store.getState()[k], k) as Promise<State[K]>;
export const cam = (page: Page) => page.evaluate(() => window.__engine.cam());
export async function goto(page: Page, lon: number, lat: number, range = 700) {
  await page.evaluate(
    ([lon, lat, range]) => window.__engine.flyTo({ name: "test", lon, lat, source: "" }, { duration: 0, range }),
    [lon, lat, range],
  );
  await settle(page);
}
export async function settle(page: Page, ms = 120_000) {
  await page.waitForTimeout(800);
  await page.waitForFunction(
    () => {
      const e = window.__engine,
        c = e.city.stats;
      e.render();
      return e.pool.pending === 0 && c.total > 0 && c.ready === c.total;
    },
    null,
    { timeout: ms, polling: 500 },
  );
}
/** Share of pixels that differ from the most common colour: a blank canvas scores close to zero. */
export async function detail(page: Page) {
  const b = (await page.screenshot({ timeout: 120_000 })).toString("base64");
  return page.evaluate(async (b) => {
    const i = new Image();
    i.src = `data:image/png;base64,${b}`;
    await i.decode();
    const c = document.createElement("canvas");
    c.width = 220;
    c.height = 150;
    const g = c.getContext("2d")!;
    g.drawImage(i, 0, 0, 220, 150);
    const d = g.getImageData(0, 0, 220, 150).data,
      m = new Map<number, number>();
    for (let k = 0; k < d.length; k += 4) {
      const q = ((d[k] >> 4) << 8) | ((d[k + 1] >> 4) << 4) | (d[k + 2] >> 4);
      m.set(q, (m.get(q) ?? 0) + 1);
    }
    return 1 - Math.max(...m.values()) / (220 * 150);
  }, b);
}
