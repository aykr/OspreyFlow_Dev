// Add a site's map steps with scripts on (0.7.5 group 4, task FE8; the final prototype's `mapx`, steps 3 and 4), in a browser, with the
// production build's map module (`modules/map/site-plan.page.ts`). Step 3: the map is shown beside the plan, and a click on it places
// the next point with no place on the map yet, its latitude and longitude written into that point's field (the same field a keyboard
// reader types), the counts and a status line saying so. Step 4: the plan is drawn over the map at the four corners the fit worked out.
// Scripts off, both maps stay hidden and the fields are typed (`scripts-off/maps-sites.spec.ts`).
//
// Which case fails if it is broken:
//  - step 3's map not shown, a click on it not placing a point, or placing one already placed                                  -> MS-J1
//  - step 4's map not shown, or the plan drawn anywhere but at the corners worked out from the three points                    -> MS-J2
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { FRESH_PATH, POINTS, openSites, withSites } from "./sitesServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const PIN_PATH = `${FRESH_PATH}&pin=1`;
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-4;

test("MS-J1: step 3's map is shown, and a click on it places the next point with no place on the map, said", async ({ page }) => {
  await withSites(assets, async ({ base }) => {
    await openSites(page, base, PIN_PATH);
    const canvas = page.locator('#site-pin-canvas[data-map-state="ready"]');
    await expect(canvas).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator("#site-pin-map")).toBeVisible();
    // Point 1's place typed already: the click places point 2, the next with none.
    await page.locator('input[name="p1where"]').fill(`${POINTS[0]!.lat}, ${POINTS[0]!.lon}`);
    const centre = (await canvas.getAttribute("data-centre"))!.split(",").map(Number);
    await page.locator("#site-pin-canvas canvas").click();
    const typed = (await page.locator('input[name="p2where"]').inputValue()).split(",").map((s) => Number(s.trim()));
    expect(near(typed[0]!, centre[1]!) && near(typed[1]!, centre[0]!), `${typed} against ${centre}`).toBe(true);
    await expect(page.locator('input[name="p1where"]')).toHaveValue(`${POINTS[0]!.lat}, ${POINTS[0]!.lon}`);
    await expect(page.locator('input[name="p3where"]')).toHaveValue("");
    await expect(page.locator("#site-pin-status")).toHaveText("Point 2 is placed on the map.");
    await expect(page.locator("#site-pin-counts")).toContainText("2 of 3 on the map");
    await expect(canvas).toHaveAttribute("data-pins", "2");
  });
});

test("MS-J2: step 4 draws the plan over the map at the four corners worked out from the three points", async ({ page }) => {
  await withSites(assets, async ({ base }) => {
    await openSites(page, base, PIN_PATH);
    for (const n of [1, 2, 3]) {
      const p = POINTS[n - 1]!;
      await page.locator(`input[name="p${n}x"]`).fill(String(p.px));
      await page.locator(`input[name="p${n}y"]`).fill(String(p.py));
      await page.locator(`input[name="p${n}where"]`).fill(`${p.lat}, ${p.lon}`);
    }
    await page.getByRole("button", { name: "Check the fit" }).click();
    const canvas = page.locator('#site-check-canvas[data-map-state="ready"]');
    await expect(canvas).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator("#site-check-map")).toBeVisible();
    await expect(canvas).toHaveAttribute("data-plan-loaded", "true");
    // The fixture's plan is a rectangle: the fourth corner worked out is its bottom left.
    const drawn = (await canvas.getAttribute("data-plan-corners"))!.split(";").map((c) => c.split(",").map(Number));
    expect(drawn).toHaveLength(4);
    for (const [i, p] of POINTS.entries()) {
      expect(near(drawn[i]![0]!, p.lon) && near(drawn[i]![1]!, p.lat), `corner ${i + 1}: ${drawn[i]}`).toBe(true);
    }
  });
});
