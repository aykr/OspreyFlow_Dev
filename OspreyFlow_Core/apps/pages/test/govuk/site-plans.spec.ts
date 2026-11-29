// The site plan over the map in a browser (slice GG5e1; scenario MP58 and MP59): the map module the production build writes draws the
// plan's picture, read from the page's own origin through the forwarder, at its four points over the basemap, with the grid's lines,
// and marks itself ready, under the page service's one policy (I2) and with nothing from another origin (I3).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { POINTS, READY, TURNED_PATH, openSites, withSites } from "./sitesServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the site plan over the map", () => {
  test("MP58: the picture is drawn at its four points over the basemap, with the grid's lines; the map reaches ready", async ({ page }) => {
    await withSites(assets, async ({ base }) => {
      await openSites(page, base);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      const map = page.locator("#site-map");
      await expect(map).toHaveAttribute("data-plan-corners", POINTS.map((p) => `${p.lon},${p.lat}`).join(";"));
      await expect(map).toHaveAttribute("data-grid-cells", String(3 * 4));
      // The picture, read from the page's own origin, is loaded into its image source.
      await expect(map).toHaveAttribute("data-plan-loaded", "true");
    });
  });

  test("MP59: no policy violation with an image source, the picture read from the page's own origin, nothing from another", async ({ page }) => {
    const refused: string[] = [];
    const elsewhere: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy|Refused/.test(message.text())) refused.push(message.text());
    });
    await withSites(assets, async ({ base, calls }) => {
      page.on("request", (request) => {
        if (!request.url().startsWith(base) && !request.url().startsWith("data:")) elsewhere.push(request.url());
      });
      await openSites(page, base);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      expect(refused).toEqual([]);
      expect(elsewhere).toEqual([]);
      expect(calls().filter((c) => c.url.endsWith("/sites/k-site/image")).length).toBeGreaterThan(0);
    });
  });

  // ---------------------------------------------------------------------------------------------- GG5e2: rotation and pitch

  const bearingOf = async (page: import("@playwright/test").Page): Promise<number> => Number(await page.locator("#site-map").getAttribute("data-bearing"));
  const pitchOf = async (page: import("@playwright/test").Page): Promise<number> => Number(await page.locator("#site-map").getAttribute("data-pitch"));

  test("MP66: Turn to the plan sets the live map's bearing to the plan's 135, read back from the map", async ({ page }) => {
    await withSites(assets, async ({ base }) => {
      await openSites(page, base, TURNED_PATH);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      await page.getByRole("button", { name: "Turn to the plan" }).click();
      // MapLibre reads 135 back as 135 (it is within -180 to 180).
      await expect.poll(() => bearingOf(page)).toBeCloseTo(135, 0);
    });
  });

  test("MP68: turn left and right from north write 345 and 15 and read back -15 and 15", async ({ page }) => {
    await withSites(assets, async ({ base }) => {
      await openSites(page, base, TURNED_PATH);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      await page.getByRole("button", { name: "Turn to the plan" }).click();
      await page.getByRole("button", { name: "North up" }).click();
      await expect.poll(() => bearingOf(page)).toBeCloseTo(0, 0);
      await page.getByRole("button", { name: "Turn left 15°" }).click();
      await expect.poll(() => bearingOf(page)).toBeCloseTo(-15, 0);
      await expect(page).toHaveURL(/bearing=345(&|$)/);
      await page.getByRole("button", { name: "Turn right 15°" }).click();
      await page.getByRole("button", { name: "Turn right 15°" }).click();
      await expect.poll(() => bearingOf(page)).toBeCloseTo(15, 0);
      await expect(page).toHaveURL(/bearing=15(&|$)/);
    });
  });

  test("MP69: Tilt 30, Tilt 60 and Flat: pitch 30, 60 and 0, read back from the map", async ({ page }) => {
    await withSites(assets, async ({ base }) => {
      await openSites(page, base);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      for (const [name, pitch] of [["Tilt 30°", 30], ["Tilt 60°", 60], ["Flat", 0]] as const) {
        await page.getByRole("button", { name }).click();
        await expect.poll(() => pitchOf(page), name).toBeCloseTo(pitch, 0);
      }
      await expect(page).toHaveURL(/pitch=0(&|$)/);
    });
  });

  test("MP70: under a turn and a tilt the picture's corners stay at its points, and the policy refuses nothing", async ({ page }) => {
    const refused: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy|Refused/.test(message.text())) refused.push(message.text());
    });
    await withSites(assets, async ({ base }) => {
      await openSites(page, base);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      await page.getByRole("button", { name: "Turn right 15°" }).click();
      await page.getByRole("button", { name: "Tilt 60°" }).click();
      await expect.poll(() => pitchOf(page)).toBeCloseTo(60, 0);
      await expect(page.locator("#site-map")).toHaveAttribute("data-plan-corners", POINTS.map((p) => `${p.lon},${p.lat}`).join(";"));
      expect(refused).toEqual([]);
    });
  });

  test("MP67: North up sets the bearing to 0 from the plan's own", async ({ page }) => {
    await withSites(assets, async ({ base }) => {
      await openSites(page, base, TURNED_PATH);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      await page.getByRole("button", { name: "Turn to the plan" }).click();
      await expect.poll(() => bearingOf(page)).toBeCloseTo(135, 0);
      await page.getByRole("button", { name: "North up" }).click();
      await expect.poll(() => bearingOf(page)).toBeCloseTo(0, 0);
      await expect(page).toHaveURL(/bearing=0(&|$)/);
    });
  });

  test("MP76: no policy violation with the map turned to the plan and tilted, from an address that asks for both", async ({ page }) => {
    const refused: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy|Refused/.test(message.text())) refused.push(message.text());
    });
    await withSites(assets, async ({ base }) => {
      await openSites(page, base, `${TURNED_PATH}&bearing=135&pitch=60`);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      await expect.poll(() => bearingOf(page)).toBeCloseTo(135, 0);
      await expect.poll(() => pitchOf(page)).toBeCloseTo(60, 0);
      expect(refused).toEqual([]);
    });
  });
});
