import { test, expect, type Page } from "@playwright/test";

// External hosts are blocked so that results do not depend on the network; this also exercises the base-map fallback.
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route((url) => url.hostname !== "127.0.0.1" && !["blob:", "data:"].includes(url.protocol), (r) => r.abort());
});
test.afterEach(() => expect(errors).toEqual([]));

const ROUTES = ["/", "/explore/", "/place/", "/time-machine/", "/compare/", "/lost/", "/ghost/", "/evolution/", "/future/", "/stories/", "/georeference/", "/collections/", "/community/", "/sources/", "/about/", "/reality/", "/google-3d/"];

for (const r of ROUTES)
  test(`route ${r} renders in both languages without horizontal overflow on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 780 });
    await page.goto(r);
    await expect(page.locator("h1").first()).toBeVisible();
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: "ID", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "id");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

const downloaded = async (page: Page, button: RegExp | string) => {
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).first().click()]);
  return d.suggestedFilename();
};

test("home leads to exploration", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/only one layer/i);
  await expect(page.getByTestId("hero-epoch")).toBeVisible();
  await page.getByRole("link", { name: "Explore a Place" }).click();
  await expect(page).toHaveURL(/explore/);
  await expect(page.getByTestId("place-list").getByRole("button").first()).toBeVisible();
});

test("time machine: map, years, inspector with sources, export, saved view", async ({ page }) => {
  await page.goto("/time-machine/?city=semarang&year=1900");
  await expect(page.getByTestId("map")).toHaveAttribute("data-status", /online|offline/, { timeout: 40_000 });
  await expect(page.getByTestId("map").locator("canvas").first()).toBeVisible();
  await page.getByTestId("feature-list").getByRole("button").first().click();
  await expect(page.getByTestId("inspector")).toContainText(/Source|source/);
  expect(await downloaded(page, /GeoJSON/)).toMatch(/\.geojson$/);
  await page.getByRole("button", { name: /Save view/i }).click();
  await expect(page.getByText("Saved to My Collections")).toBeVisible(); // the write is async: leaving early drops it
  await page.goto("/collections/");
  await expect(page.getByTestId("collections").getByRole("link")).toHaveCount(1);
});

test("then and now compares two periods and exports an image", async ({ page }) => {
  await page.goto("/compare/?city=semarang");
  await expect(page.getByTestId("epoch-THEN").locator("option")).toHaveCount(4);
  await page.getByTestId("split").fill("30");
  expect(await downloaded(page, /Export comparison image/)).toMatch(/compare-semarang-wide\.png/);
});

test("lost world lists demolished places", async ({ page }) => {
  await page.goto("/lost/?city=semarang");
  await expect(page.locator("main")).toContainText(/Jurnatan|Pendrikan|Samarang/);
});

test("ghost architecture draws 3D or falls back to a plan", async ({ page }) => {
  await page.goto("/ghost/?city=semarang");
  await expect(page.getByTestId("scene3d")).toHaveAttribute("data-state", /ready|fallback/, { timeout: 40_000 });
});

test("urban evolution computes change and exports CSV", async ({ page }) => {
  await page.goto("/evolution/");
  await expect(page.getByTestId("change-table").locator("tbody tr")).toHaveCount(4);
  expect(await downloaded(page, /CSV/)).toBe("timelayers-change-semarang.csv");
});

test("future layers runs four scenarios", async ({ page }) => {
  await page.goto("/future/");
  await expect(page.getByTestId("futures").locator("canvas")).toHaveCount(4, { timeout: 40_000 });
  await expect(page.getByTestId("indicators")).toContainText("Demand not placed");
  expect(await downloaded(page, /Parameters/)).toMatch(/params\.json/);
});

test("georeferencing accepts control points and reports RMSE", async ({ page }) => {
  await page.goto("/georeference/");
  const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 400; c.height = 300; const x = c.getContext("2d")!; x.fillStyle = "#c9a66b"; x.fillRect(0, 0, 400, 300); return c.toDataURL().split(",")[1]; });
  await page.getByTestId("georef-file").setInputFiles({ name: "scan.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.getByTestId("map")).toHaveAttribute("data-status", /online|offline/, { timeout: 40_000 });
  const img = page.getByTestId("georef-image"), map = page.getByTestId("map").locator("canvas").first();
  for (const [ix, iy, mx, my] of [[0.1, 0.1, 0.3, 0.3], [0.9, 0.1, 0.7, 0.3], [0.9, 0.9, 0.7, 0.7], [0.1, 0.9, 0.3, 0.7]]) {
    const a = (await img.boundingBox())!;
    await img.click({ position: { x: a.width * ix, y: a.height * iy } });
    const b = (await map.boundingBox())!;
    await map.click({ position: { x: b.width * mx, y: b.height * my } });
    await page.waitForTimeout(400);
  }
  await expect(page.getByTestId("rmse")).toContainText(/\d m/);
  await page.getByRole("button", { name: "Overlay on map" }).click();
  await expect(page.getByLabel("Opacity")).toBeVisible();
});

test("community entries are screened, moderated and removable", async ({ page }) => {
  await page.goto("/community/");
  await page.getByLabel(/Place/).fill("Kota Lama");
  await page.getByLabel(/Approximate date/).fill("1980s");
  await page.getByLabel(/Permission to share/).selectOption("CC BY 4.0");
  await page.getByLabel(/^Description/).fill("Call me on 0812 3456 7890");
  await page.getByLabel(/my own work/).check();
  await page.getByRole("button", { name: "Save contribution" }).click();
  await expect(page.getByRole("status")).toContainText("private details");
  await page.getByLabel(/^Description/).fill("A market stood near the church.");
  await page.getByRole("button", { name: "Save contribution" }).click();
  await expect(page.getByTestId("contributions")).toContainText("pending");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("contributions")).toContainText("approved");
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByTestId("contributions").locator("li")).toHaveCount(0);
});

test("stories advance through chapters and sources are listed", async ({ page }) => {
  await page.goto("/stories/");
  await expect(page.getByTestId("chapter")).toContainText("Early settlement");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByTestId("chapter")).toContainText("fortified");
  await page.goto("/sources/");
  await expect(page.getByTestId("sources").locator("li")).not.toHaveCount(0);
});

test("slow connection: the home page is usable before the imagery arrives", async ({ page }) => {
  await page.route("**/data/**/*.png", async (r) => { await new Promise((s) => setTimeout(s, 4000)); await r.continue(); });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("link", { name: "Explore a Place" })).toBeVisible({ timeout: 3000 });
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("growth animation exports a video and a social image", async ({ page }) => {
  await page.goto("/evolution/");
  const video = page.waitForEvent("download", { timeout: 60_000 });
  await page.getByRole("button", { name: /Time-lapse video/ }).click();
  expect((await video).suggestedFilename()).toBe("timelayers-semarang-growth.webm");
  expect(await downloaded(page, /PNG/)).toBe("timelayers-semarang-landcover-square.png");
});

test("3D scene builds with WebGL and structures can be selected from the list", async ({ page }) => {
  await page.goto("/ghost/?city=semarang");
  await expect(page.getByTestId("scene3d")).toHaveAttribute("data-state", "ready", { timeout: 40_000 });
  await page.getByTestId("feature-list").getByRole("button", { name: /Jurnatan/ }).click();
  await expect(page.getByTestId("inspector")).toContainText("Jurnatan");
});

test("reality engine: model loads, periods change, a building shows its evidence", async ({ page }) => {
  await page.goto("/reality/");
  const viewer = page.getByTestId("reality-viewer");
  await expect(viewer).toHaveAttribute("data-status", "ready", { timeout: 60_000 });
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.waitForTimeout(2500);
  const box = (await viewer.locator("canvas").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByTestId("asset-info")).toContainText("GPIB Immanuel");
  await page.getByTestId("periods").getByRole("button", { name: "1850" }).click();
  await expect(page.getByTestId("period-note")).toContainText("without the towers");
  await expect(page.getByTestId("periods").getByRole("button", { name: "1756" })).toBeDisabled();
  await expect(page.getByTestId("renders").locator("img").first()).toHaveAttribute("src", /renders/);
});

test("reality engine: a building study shows its model, renders and limits", async ({ page }) => {
  await page.goto("/reality/");
  await page.getByTestId("places").getByRole("button", { name: "Lawang Sewu" }).click();
  await expect(page.getByTestId("study-viewer")).toHaveAttribute("data-status", "ready", { timeout: 60_000 });
  await expect(page.getByTestId("building-study")).toContainText("Every height");
  await expect(page.getByTestId("building-study").locator("img")).toHaveCount(3);
  await expect(page.getByTestId("study-viewer")).toHaveAttribute("data-context", "ready", { timeout: 60_000 });
  await page.getByRole("button", { name: "Area", exact: true }).click();
  await page.getByRole("button", { name: "Surroundings", exact: true }).click();
  await expect(page.getByTestId("study-viewer")).toHaveAttribute("data-context", "off");
  await page.getByTestId("places").getByRole("button", { name: /Kota Lama/ }).click();
  await expect(page.getByTestId("reality-viewer")).toBeVisible();
});

test("google 3d page draws nothing and calls nobody until a key is given", async ({ page }) => {
  const google: string[] = [];
  page.on("request", (r) => { if (/google/.test(new URL(r.url()).hostname)) google.push(r.url()); });
  await page.goto("/google-3d/");
  await expect(page.getByRole("button", { name: "Load" })).toBeDisabled();
  await expect(page.getByTestId("google-host")).toBeEmpty();
  await expect(page.locator(".maplibregl-map, canvas")).toHaveCount(0);
  expect(google).toEqual([]);
});
