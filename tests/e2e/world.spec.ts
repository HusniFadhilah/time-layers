import { expect, test } from "@playwright/test";
import { cam, detail, goto, open, settle, state } from "./world-helpers";

test("opens on the globe and searches for a real place", async ({ page }) => {
  await open(page, false);
  await expect(page.getByRole("heading", { name: "TIME LAYERS 3D" })).toBeVisible();
  await page.getByRole("combobox").fill("Borobudur");
  // A name is only sent to OpenStreetMap once the visitor asks for it (Nominatim's usage policy).
  await page.getByRole("option", { name: /Search OpenStreetMap/ }).click();
  await expect(page.getByRole("option", { name: /Search OpenStreetMap/ })).toHaveCount(0);
  await page.getByRole("option").first().click();
  await expect.poll(async () => (await cam(page)).lat, { timeout: 60_000 }).toBeLessThan(-7.5);
  const c = await cam(page);
  expect(Math.abs(c.lon - 110.204)).toBeLessThan(0.15);
  expect(Math.abs(c.lat + 7.608)).toBeLessThan(0.15);
});
test("accepts coordinates and bounding boxes without a geocoder", async ({ page }) => {
  await open(page);
  const box = page.getByRole("combobox");
  await box.fill("-6.98389, 110.41049");
  await page.getByRole("option").first().click();
  await expect.poll(async () => Math.abs((await cam(page)).lon - 110.41), { timeout: 60_000 }).toBeLessThan(0.05);
  await box.fill("110.3,-7.1,110.5,-6.9");
  await expect(page.getByRole("option", { name: /Bounding box/ })).toBeVisible();
});
test("streams Semarang and identifies Lawang Sewu with its provenance", async ({ page }) => {
  await open(page);
  await goto(page, 110.41049, -6.98389, 420);
  const c = await state(page, "coverage");
  expect(c.origin).toBe("snapshot");
  expect(c.buildings).toBeGreaterThan(5000);
  expect(await detail(page)).toBeGreaterThan(0.6);
  await page.evaluate(async () => {
    const e = window.__engine,
      C = e.C,
      h = e.city.find(110.41049, -6.98389)!,
      v = e.viewer;
    const p = C.Cartesian3.fromDegrees(110.41049, -6.98389, h.base + h.h);
    const m = v.scene.canvas.getBoundingClientRect(),
      w = C.SceneTransforms.worldToWindowCoordinates(v.scene, p)!;
    (window as unknown as { __p: number[] }).__p = [m.left + w.x, m.top + w.y];
  });
  const [x, y] = await page.evaluate(() => (window as unknown as { __p: number[] }).__p);
  await page.mouse.click(x, y);
  const card = page.getByRole("region", { name: "Selected object" });
  await expect(card.getByRole("heading", { name: "Lawang Sewu" })).toBeVisible();
  await expect(card.getByText("Estimated reconstruction")).toBeVisible();
  await expect(card.getByText("OpenStreetMap contributors (ODbL)")).toBeVisible();
});
test("terrain loads and agrees with the rendered globe", async ({ page }) => {
  await open(page);
  await goto(page, 110.4398, -7.0506, 700);
  await page.waitForFunction(
    () => {
      window.__engine.render();
      return window.__engine.viewer.scene.globe.tilesLoaded;
    },
    null,
    { timeout: 120_000, polling: 500 },
  );
  const d = await page.evaluate(() => {
    const e = window.__engine;
    return [
      [110.4398, -7.0506],
      [110.4405, -7.051],
      [110.439, -7.05],
    ].map(([a, b]) => {
      const h = e.city.find(a, b, 60);
      return h ? Math.abs(e.groundAt(h.ring[0], h.ring[1]) - h.base) : 0;
    });
  });
  for (const v of d) expect(v).toBeLessThan(4);
  expect(await page.evaluate(() => window.__engine.groundAt(110.4398, -7.0506))).toBeGreaterThan(100);
});
test("keyboard walking moves the camera and stays out of buildings", async ({ page }) => {
  await open(page);
  await goto(page, 110.4229, -6.9903, 500);
  await page.getByRole("button", { name: "Street" }).click();
  await page.waitForFunction(() => window.__engine.walk.active, null, { timeout: 90_000 });
  const a = await cam(page),
    g = await page.evaluate(() => {
      const c = window.__engine.cam();
      return c.height - window.__engine.groundAt(c.lon, c.lat);
    });
  expect(g).toBeGreaterThan(0.8);
  expect(g).toBeLessThan(3.5);
  await page.keyboard.down("w");
  await page.waitForTimeout(9000);
  await page.keyboard.up("w");
  const b = await cam(page);
  expect(Math.hypot(b.lon - a.lon, b.lat - a.lat) * 111000).toBeGreaterThan(0.5);
  const inside = await page.evaluate(() => {
    const e = window.__engine;
    let n = 0;
    for (const m of [...e.city.chunks.values()].flatMap((c) => (c.meta ? [c.meta] : [])))
      for (let i = 0; i < Math.min(m.count, 40); i++) {
        let x = 0,
          y = 0;
        const k = (m.off[i + 1] - m.off[i]) / 2;
        for (let j = m.off[i]; j < m.off[i + 1]; j += 2) {
          x += m.rings[j] / k;
          y += m.rings[j + 1] / k;
        }
        if (!e.city.insideAny(x, y)) continue;
        const q = e.city.collide(x, y, 0.45);
        if (!e.city.insideAny(q[0], q[1])) n++;
        else n += 0;
      }
    return n;
  });
  expect(inside).toBeGreaterThan(20);
  await page.keyboard.press("Escape");
  await expect.poll(async () => await state(page, "mode")).toBe("drone");
});
test("drives on mapped roads and follows a computed route", async ({ page }) => {
  await open(page);
  await goto(page, 110.4229, -6.9903, 500);
  await page.getByRole("button", { name: "Drive", exact: true }).click();
  await page.waitForFunction(() => window.__engine.drive.active && window.__engine.drive.v > 1, null, { timeout: 90_000 });
  expect(
    await page.evaluate(() => {
      const c = window.__engine.drive.at(0);
      return window.__engine.roads.nearest(c[0], c[1])!.d;
    }),
  ).toBeLessThan(2);
  const ok = await page.evaluate(() =>
    window.__engine.drive.route([110.4229, -6.992], { name: "Tugu Muda", lon: 110.40925, lat: -6.98435, source: "" }),
  );
  expect(ok).toBe(true);
  const r = await state(page, "route");
  expect(r.distance).toBeGreaterThan(1500);
  expect(r.distance).toBeLessThan(6000);
  expect(r.source).toBeTruthy();
});
test("routing falls back to the local road graph when the services fail", async ({ page }) => {
  await page.route(/project-osrm|routing\.openstreetmap/, (r) => r.abort());
  await open(page);
  await goto(page, 110.4229, -6.9903, 500);
  await page.evaluate(() =>
    window.__engine.drive.route([110.4229, -6.992], { name: "Tugu Muda", lon: 110.40925, lat: -6.98435, source: "" }),
  );
  const r = await state(page, "route");
  expect(r.status).toBe("ready");
  expect(r.source).toContain("Overture");
  expect(r.distance).toBeLessThan(6000);
});
test("measures distance, terrain profile and building height", async ({ page }) => {
  await open(page);
  await goto(page, 110.4229, -6.9903, 700);
  await page.getByRole("button", { name: "Measure" }).click();
  await page.getByRole("button", { name: "Profile" }).click();
  await page.mouse.click(480, 520);
  await page.waitForTimeout(700);
  await page.mouse.click(760, 330);
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("img", { name: "Elevation profile" })).toBeVisible();
  await expect(page.getByText("Distance over terrain")).toBeVisible();
  await page.getByRole("button", { name: "Height", exact: true }).click();
  const m = await page.evaluate(() => {
    const e = window.__engine,
      h = e.city.find(110.42441, -6.99142)!;
    e.measure.click(e.C.Cartesian3.fromDegrees(110.42441, -6.99142, h.base + h.h));
    return window.__store.getState().measure!.lines[0].value;
  });
  expect(m).toMatch(/^80\.0 m$/);
});
test("switches layers, views, weather and year", async ({ page }) => {
  await open(page);
  await goto(page, 110.4229, -6.9903, 700);
  await page.getByRole("button", { name: "Layers and views" }).click();
  await page.getByRole("button", { name: /^Data confidence/ }).click();
  await expect(page.getByText("Footprint and height tag")).toBeVisible();
  await page.getByRole("switch", { name: "Buildings", exact: true }).click();
  expect(await page.evaluate(() => [...window.__engine.city.chunks.values()].some((c) => c.model?.show))).toBe(false);
  await page.getByRole("switch", { name: "Buildings", exact: true }).click();
  await page.getByRole("button", { name: "Light and weather" }).click();
  await page.getByRole("button", { name: "Fog" }).click();
  expect((await state(page, "env")).weather).toBe("fog");
  await page.getByRole("button", { name: "Sunset" }).click();
  await expect(page.getByText(/Sun at [0-4]\.\d° above/)).toBeVisible();
  await page.getByRole("button", { name: "Time travel" }).click();
  await page.getByTitle(/footprints by 2018/).click();
  await expect(page.getByText(/not a historical reconstruction/)).toBeVisible();
  await page.getByRole("switch", { name: /Split screen/ }).click();
  await expect(page.getByRole("slider", { name: "Divider between years" })).toBeVisible();
});
test("saves views and notes across a reload", async ({ page }) => {
  await open(page);
  await goto(page, 110.4229, -6.9903, 700);
  await page.getByRole("button", { name: "Saved places and notes" }).click();
  await page.getByLabel("Name for this view").fill("My square");
  await page.getByRole("button", { name: "Save view" }).click();
  await expect(page.getByText("My square")).toBeVisible();
  await page.reload();
  await page.waitForFunction(() => window.__store?.getState().ready);
  expect((await state(page, "bookmarks"))[0].name).toBe("My square");
});
test("exports a screenshot with credits", async ({ page }) => {
  await open(page);
  await goto(page, 110.4229, -6.9903, 700);
  const c = await page.evaluate(async () => {
    const b = await window.__engine.screenshot();
    return { size: b.size, type: b.type, credits: window.__engine.credits() };
  });
  expect(c.type).toBe("image/png");
  expect(c.size).toBeGreaterThan(100_000);
  const t = c.credits.join(" ");
  for (const k of ["OpenStreetMap contributors", "Copernicus", "Open Buildings"]) expect(t).toContain(k);
});
test("plays a cinematic move and a recorded journey", async ({ page }) => {
  await open(page);
  await goto(page, 110.4229, -6.9903, 500);
  await page.getByRole("button", { name: "Cinematic camera" }).click();
  await page.getByRole("button", { name: /^Landmark orbit/ }).click();
  await page.waitForFunction(() => window.__engine.cinema.playing, null, { timeout: 60_000 });
  const a = await cam(page);
  await page.waitForTimeout(6000);
  const b = await cam(page);
  expect(Math.abs(a.heading - b.heading)).toBeGreaterThan(0.5);
  await page.getByRole("button", { name: /^Landmark orbit\. Stop/ }).click();
  await page.evaluate(() => {
    const c = window.__engine.cinema,
      k = window.__engine.cam();
    c.addKey();
    window.__engine.setCam({ ...k, height: k.height + 200 });
    c.addKey();
    c.save("Test path");
  });
  await expect(page.getByText("Test path")).toBeVisible();
});
test("shows a clear message when vector tiles and search are down", async ({ page }) => {
  await page.route(/tiles\.overturemaps\.org|\/data\/semarang\/vector/, (r) => r.abort());
  await page.route(/api\/geocode|nominatim/, (r) => r.abort());
  await open(page);
  await page.evaluate(() => window.__engine.flyTo({ name: "x", lon: 110.4229, lat: -6.9903, source: "" }, { duration: 0, range: 700 }));
  await expect(page.getByText("Building data unavailable").first()).toBeVisible({ timeout: 60_000 });
  await page.getByRole("combobox").fill("Yogyakarta");
  await page.getByRole("option", { name: /Search OpenStreetMap/ }).click();
  await expect(page.locator("#results")).toContainText(/fail|not answering|fetch/i);
});
test("photorealistic mode explains that it needs a key", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("radio", { name: "Photorealistic" }).click();
  await expect(page.getByRole("status")).toContainText("API key");
  expect(await state(page, "provider")).toBe("open");
});
test("frees chunks when leaving an area", async ({ page }) => {
  await open(page);
  await goto(page, 110.4229, -6.9903, 700);
  const a = await page.evaluate(() => window.__engine.viewer.scene.primitives.length);
  await goto(page, 110.4398, -7.0506, 700);
  await goto(page, 110.4229, -6.9903, 700);
  const b = await page.evaluate(() => window.__engine.viewer.scene.primitives.length);
  expect(b).toBeLessThan(a * 1.6 + 6);
  await page.evaluate(() => window.__engine.overview());
  await expect.poll(() => page.evaluate(() => window.__engine.city.chunks.size), { timeout: 60_000 }).toBe(0);
});

for (const [name, lon, lat, range, min] of [
  ["dense city: Manhattan", -73.9855, 40.758, 900, 1500],
  ["mountain: Merapi", 110.446, -7.5407, 5200, 0],
  ["coast: Rio de Janeiro", -43.1655, -22.9486, 1500, 1000],
] as const)
  test(`live open data, ${name}`, async ({ page }) => {
    await open(page);
    await page.evaluate((lon) => window.__store.getState().set({ date: Date.UTC(2026, 5, 21, 11) - Math.round(lon / 15) * 3600000 }), lon);
    await page.evaluate(
      ([lon, lat, range]) => window.__engine.flyTo({ name: "t", lon, lat, source: "" }, { duration: 0, range, pitch: -22 }),
      [lon, lat, range] as const,
    );
    if (min) {
      await settle(page, 150_000);
      const c = await page.evaluate(() => window.__engine.city.stats);
      expect(c.origin).toBe("overture");
      expect(c.n).toBeGreaterThan(min);
    } else {
      await page.waitForTimeout(25_000);
      expect(await page.evaluate(([lon, lat]) => window.__engine.groundAt(lon, lat), [lon, lat] as const)).toBeGreaterThan(2500);
    }
    expect(await detail(page)).toBeGreaterThan(0.5);
  });

test("speaks Indonesian and keeps the 3D view while switching", async ({ page }) => {
  await open(page, false);
  await page.getByRole("button", { name: "ID", exact: true }).click();
  await expect(page.getByText("Jelajahi Kenyataan. Melampaui Layar.")).toBeVisible();
  await page.evaluate(() => window.__store.getState().set({ started: true, mode: "drone" }));
  await page.getByRole("button", { name: "Pengaturan" }).click();
  await expect(page.getByText("Mutu tampilan")).toBeVisible();
  const engine = await page.evaluate(() => ((window as unknown as { __first: unknown }).__first = window.__engine) && 1);
  expect(engine).toBe(1);
  await page.getByRole("button", { name: "EN", exact: true }).last().click();
  await expect(page.getByText("Rendering quality")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __first: unknown }).__first === window.__engine)).toBe(true);
});
test("a link from the Time Machine flies to the place and lists its documented history", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("rw3d.quality", '"low"'));
  await page.goto("/world/?lat=-6.98389&lon=110.41049&name=Lawang%20Sewu");
  await page.waitForFunction(() => window.__store?.getState().ready, null, { timeout: 90_000 });
  await expect.poll(async () => Math.abs((await cam(page)).lon - 110.41049), { timeout: 60_000 }).toBeLessThan(0.02);
  await page.getByRole("button", { name: "Landmarks" }).last().click();
  await expect(page.getByText("Documented history")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the Semarang Time Machine" })).toHaveAttribute("href", "/time-machine/?city=semarang");
  await page.getByRole("link", { name: "TIME LAYERS home" }).first().click();
  await expect(page.getByRole("link", { name: "Explore in 3D" })).toBeVisible();
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("layout fits and the joystick walks", async ({ page }) => {
    await open(page);
    await goto(page, 110.4229, -6.9903, 500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const n of ["Globe", "Drone", "Street", "Drive", "Cinema", "Landmarks"])
      await expect(page.getByRole("button", { name: n, exact: true }).last()).toBeInViewport();
    await page.getByRole("button", { name: "Street", exact: true }).last().click();
    await page.waitForFunction(() => window.__engine.walk.active, null, { timeout: 90_000 });
    const j = page.getByLabel("Movement joystick"),
      b = (await j.boundingBox())!,
      a = await cam(page);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + 6);
    await page.waitForTimeout(8000);
    await page.mouse.up();
    const c = await cam(page);
    expect(Math.hypot(c.lon - a.lon, c.lat - a.lat) * 111000).toBeGreaterThan(0.4);
  });
});

test("study models stand on their footprints and replace the plain blocks", async ({ page }) => {
  await open(page);
  await goto(page, 110.4278185, -6.9645614, 260);
  await expect.poll(() => page.evaluate(() => window.__engine.landmarks.ready.sort().join()), { timeout: 90_000 }).toContain("tawang");
  // The centre of the model, measured in metres east and north of its georeferenced origin.
  const [east, north] = await page.evaluate(() => {
    const e = window.__engine,
      C = e.C,
      m = e.landmarks.model("tawang")!,
      o = e.groundAt(110.4278185, -6.9645614),
      f = C.Transforms.eastNorthUpToFixedFrame(C.Cartesian3.fromDegrees(110.4278185, -6.9645614, o)),
      p = C.Matrix4.multiplyByPoint(C.Matrix4.inverseTransformation(f, new C.Matrix4()), m.boundingSphere.center, new C.Cartesian3());
    return [p.x, p.y];
  });
  expect(Math.abs(east + 0.45)).toBeLessThan(5);
  expect(Math.abs(north - 12.45)).toBeLessThan(5);
  const cover = () => page.evaluate(() => (window.__engine.city.shader.uniforms.u_cover.value as { y: number }).y);
  expect(await cover()).toBe(1);
  await page.evaluate(() => window.__store.getState().patch("layers", { models: false }));
  await expect.poll(cover).toBe(0);
  expect(await page.evaluate(() => window.__engine.landmarks.model("tawang")!.show)).toBe(false);
});
test("a historical year marks dated records and says what is from today", async ({ page }) => {
  await open(page);
  await goto(page, 110.431, -6.966, 1600);
  await page.getByRole("button", { name: "Time travel" }).click();
  await page.getByRole("button", { name: "1870", exact: true }).click();
  const list = page.getByTestId("records");
  await expect(list.getByText(/show today, for orientation only/)).toBeVisible();
  await expect(list.getByRole("button", { name: /Samarang NIS/ })).toBeVisible();
  await expect(list.getByRole("button", { name: /Lawang Sewu/ })).toHaveCount(0);
  expect(await page.evaluate(() => window.__engine.city.shader.uniforms.u_hist.value)).toBe(1);
  await page.getByRole("button", { name: "Time travel" }).click();
  await page.getByRole("button", { name: /Back to today/ }).click();
  expect(await state(page, "history")).toBe(0);
  expect(await page.evaluate(() => window.__engine.city.shader.uniforms.u_hist.value)).toBe(0);
});
test("a shared link opens the same camera and year", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("rw3d.quality", '"low"'));
  await page.goto("/world/?v=-6.970000,110.427000,260.0,35.0,-30.0&year=1910");
  await page.waitForFunction(() => window.__store?.getState().ready, null, { timeout: 90_000 });
  await expect.poll(async () => (await cam(page)).heading, { timeout: 60_000 }).toBeCloseTo(35, 0);
  const c = await cam(page);
  expect(c.lat).toBeCloseTo(-6.97, 3);
  expect(c.lon).toBeCloseTo(110.427, 3);
  expect(Math.abs(c.pitch + 30)).toBeLessThan(2);
  expect(await state(page, "history")).toBe(1910);
});
