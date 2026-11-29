// The site plan over the map in a browser (slice GG5e1; scenario MP58 and MP59): the map module the production build writes draws the
// plan's picture, read from the page's own origin through the forwarder, at its four points over the basemap, with the grid's lines,
// and marks itself ready, under the page service's one policy (I2) and with nothing from another origin (I3).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { PLAN_COLOUR, POINTS, READY, openSites, withSites } from "./sitesServer.js";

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
      await expect(map).toHaveAttribute("data-grid-lines", String(3 + 1 + 4 + 1));
      // The picture's colour is drawn at the centre of the plan's box: the image source is on the map, the right way up.
      const pixel = await map.getAttribute("data-centre-pixel");
      expect(pixel).toBe(PLAN_COLOUR.toLowerCase());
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
});
