// Maps and sites with scripts switched off (0.7.5 group 4, task FE8; the final prototype's `mapx`): Choose a map, and Add a site's
// four steps, each a plain HTML form worked by the mouse. `../keyboard/sites.spec.ts` is the same by keyboard. The answers are its world
// (`sitesConduit.ts`).
//
// Which case fails if it is broken:
//  - a map card not chosen by a click on it, Use this map not a plain post, or the choice not remembered on the next visit   -> MS-O1
//  - the tabs not plain links between Choose a map and Sites                                                                  -> MS-O1
//  - Add a site's steps not plain posts, a press on the plan not placing the next point, or the fit not shown before Save    -> MS-O2
//  - step 2's page not sent, a placed PDF not opening step 4 or not saved, an unplaced one not at step 3 saying why, or a
//    page past the end not said at the page field (SITE-STEP2)                                                               -> MS-O3
//  - a GeoTIFF not placed and saved from step 4, or a TIFF without coordinates not at step 3 saying the Conduit's own reason
//    (the SITE-STEP2 review's S4 and S5)                                                                                     -> MS-O4
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE, FRESH_PATH, LIST_PATH, POINTS, openSites, withSites } from "../sitesServer.js";
import { pdfOf, tiffOf } from "../sitesConduit.js";
import { solidPng, tokenColour } from "../../csp/mapServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

const CHOOSE_PATH = `/cases/sites?case=${CASE}&tab=map`;

test("MS-O1: Choose a map by a click on its card and Use this map, remembered on the next visit; the tabs are plain links", async ({ page }) => {
  await withSites(assets, async ({ base }) => {
    await openSites(page, base, CHOOSE_PATH);
    await expect(page.locator('input[name="map"]')).toHaveCount(4);
    await page.locator('label[for="map-plain"]').click();
    await expect(page.locator("#map-plain")).toBeChecked();
    await page.getByRole("button", { name: "Use this map" }).click();
    await expect(page.locator("main")).toContainText("The map is now Plain. It is remembered for you.");
    await page.goto(`${base}${CHOOSE_PATH}`);
    await expect(page.locator("#map-plain")).toBeChecked();
    // The tabs: Sites is a plain link, and back again.
    await page.getByRole("navigation", { name: "Map settings" }).getByRole("link", { name: "Sites" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Sites" })).toBeVisible();
    await page.getByRole("navigation", { name: "Map settings" }).getByRole("link", { name: "Choose a map" }).click();
    await expect(page.locator("#map-plain")).toBeChecked();
  });
});

test("MS-O2: Add a site's four steps by plain posts: the name, the plan, a press on the plan for point 1, the fit, then Save", async ({ page }) => {
  await withSites(
    assets,
    async ({ base, calls }) => {
      await openSites(page, base, LIST_PATH);
      await page.locator('a[href$="&add=1"]').click();
      await page.getByLabel("Name").fill("Mouse yard");
      await page.locator('input[name="marking"]').first().check();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.locator('input[name="image"]').setInputFiles({ name: "yard.png", mimeType: "image/png", buffer: solidPng(16, 16, tokenColour("ch-jade")) });
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page).toHaveURL(/site=site-new-1&pin=1/);
      expect(calls().filter((c) => c.method === "POST" && c.url.endsWith("/sites"))).toHaveLength(1);
    },
    { listRoute: true },
  );
  await withSites(assets, async ({ base, calls }) => {
    await openSites(page, base, `${FRESH_PATH}&pin=1`);
    // A press on the plan's picture places the next point with no place on the plan yet (point 1 here).
    await page.locator('input[type="image"][name="pick"]').click({ position: { x: 40, y: 30 } });
    await expect(page.locator('input[name="p1x"]')).not.toHaveValue("");
    await expect(page.locator('input[name="p2x"]')).toHaveValue("");
    for (const n of [1, 2, 3]) {
      const p = POINTS[n - 1]!;
      await page.locator(`input[name="p${n}x"]`).fill(String(p.px));
      await page.locator(`input[name="p${n}y"]`).fill(String(p.py));
      await page.locator(`input[name="p${n}where"]`).fill(`${p.lat}, ${p.lon}`);
    }
    await page.getByRole("button", { name: "Check the fit" }).click();
    await expect(page.locator("#site-fit")).toBeVisible();
    expect(calls().filter((c) => c.method === "PATCH")).toHaveLength(0);
    await page.getByRole("button", { name: "Save the site" }).click();
    await expect(page.locator("main")).toContainText("New yard is added and pinned to the map.");
    expect(calls().filter((c) => c.method === "PATCH")).toHaveLength(1);
  });
});

test("MS-O3: a PDF plan by plain posts (SITE-STEP2, C-0137b): sent with no page, its page chosen from the list of its titles; a GeoPDF's page opens step 4 placed, then Save; any other step 3 saying why; none chosen said", async ({ page }) => {
  await withSites(
    assets,
    async ({ base, calls }) => {
      for (const [chosen, placed] of [["Page 2: Wing F, ground floor", true], ["Page 1: Site layout", false]] as const) {
        await openSites(page, base, `/cases/sites?case=${CASE}&add=1`);
        await page.getByLabel("Name").fill(placed ? "Placed depot" : "Plain depot");
        await page.locator('input[name="marking"]').first().check();
        await page.getByRole("button", { name: "Continue" }).click();
        await expect(page.locator('input[name="page"]')).toHaveCount(0);
        await page.locator('input[name="image"]').setInputFiles({ name: "depot.pdf", mimeType: "application/pdf", buffer: pdfOf(2, [2], ["Site layout", "Wing F, ground floor"]) });
        await page.getByRole("button", { name: "Continue" }).click();
        await expect(page).toHaveURL(/&choose=1$/);
        if (placed) {
          // None chosen first: said at the list, nothing sent.
          await page.getByRole("button", { name: "Continue" }).click();
          await expect(page.locator(".govuk-error-summary a[href='#site-plan-page']")).toContainText("Choose the page the plan is on");
          expect(calls().filter((c) => c.method === "PATCH" && c.url.endsWith("/page"))).toHaveLength(0);
        }
        await page.getByRole("radio", { name: chosen }).check();
        await page.getByRole("button", { name: "Continue" }).click();
        if (placed) {
          await expect(page).toHaveURL(/&check=1$/);
          await expect(page.locator("main")).toContainText("Placed from the file's own map coordinates.");
          await expect(page.locator("#site-fit")).toBeVisible();
          await page.getByRole("button", { name: "Save the site" }).click();
          await expect(page.locator("main")).toContainText("Placed depot is added and pinned to the map.");
          expect(calls().filter((c) => c.method === "PATCH" && c.url.endsWith("/control-points"))).toHaveLength(1);
        } else {
          await expect(page).toHaveURL(/&pin=1&unplaced=1$/);
          // The Conduit's own reason (the review's S4), then what to do.
          await expect(page.locator("main")).toContainText("The file holds no map coordinates. Pin it to the map by three points.");
          await expect(page.locator('input[name="p1x"]')).toHaveValue("");
        }
      }
      expect(calls().filter((c) => c.method === "PATCH" && c.url.endsWith("/page")).map((c) => JSON.parse(c.body.toString("utf8")))).toEqual([{ page: 2 }, { page: 1 }]);
    },
    { listRoute: true },
  );
});

test("MS-O4: a TIFF plan by plain posts (the SITE-STEP2 review's S5): a GeoTIFF opens step 4 placed, then Save; a plain TIFF step 3 saying why", async ({ page }) => {
  await withSites(
    assets,
    async ({ base, calls }) => {
      for (const placed of [true, false]) {
        await openSites(page, base, `/cases/sites?case=${CASE}&add=1`);
        await page.getByLabel("Name").fill(placed ? "GeoTIFF depot" : "Plain TIFF depot");
        await page.locator('input[name="marking"]').first().check();
        await page.getByRole("button", { name: "Continue" }).click();
        await page.locator('input[name="image"]').setInputFiles({ name: "depot.tif", mimeType: "image/tiff", buffer: tiffOf(400, 300, placed) });
        await page.getByRole("button", { name: "Continue" }).click();
        if (placed) {
          await expect(page).toHaveURL(/&check=1$/);
          await expect(page.locator("main")).toContainText("Placed from the file's own map coordinates.");
          await page.getByRole("button", { name: "Save the site" }).click();
          await expect(page.locator("main")).toContainText("GeoTIFF depot is added and pinned to the map.");
          expect(calls().filter((c) => c.method === "PATCH")).toHaveLength(1);
        } else {
          await expect(page).toHaveURL(/&pin=1&unplaced=1$/);
          await expect(page.locator("main")).toContainText("The file holds no map coordinates. Pin it to the map by three points.");
        }
      }
    },
    { listRoute: true },
  );
});
