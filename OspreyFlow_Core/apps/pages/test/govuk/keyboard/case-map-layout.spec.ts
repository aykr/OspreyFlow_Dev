// The case map laid out as the prototype's `map` screen, in a browser (PV-MAP item 5; the owner's look at 17:08 on 6 December 2026, item
// 5): the map large on the left, its side panel on the right (the layers and key, the trail, drawing a boundary), the tables folded below.
// Measured at the two widths the pairs are taken at, 1280 and 1440 px; with `PAIRS_DIR` set, each width's screenshot is written there for
// the built/prototype pairs. `case-map-layout.test.ts` holds the page's order and folds; `../scripts-off/case-map-layout.spec.ts` the same
// with scripts off.
//
// Which test fails if it is broken (rule 12):
//  - the panel under the map, or the map narrower than three fifths of the layout, at either width; a sideways scroll  -> PB1
//  - a second heading or loose rows of controls pushing the map down the window                                     -> PB1
//  - a fold above the map                                                                                            -> PB1
//  - the panel's switches, trail or boundary not reached by Tab straight after the map, or out of order               -> PB2
//  - a fold not opened by Enter on its summary, or what it holds not then reached by Tab                             -> PB2
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_MAP_LAYOUT_ACTIONS } from "../../../server/views/caseMapWords.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { READY, TWELVE_PATH, openMap, withCaseMap } from "../caseMapServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const DRAWN = '#map[data-layers-state="ready"]';

async function drawn(page: Page, base: string): Promise<void> {
  await openMap(page, base, TWELVE_PATH);
  await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(DRAWN)).toHaveCount(1, { timeout: 30_000 });
}

const box = async (page: Page, selector: string): Promise<{ x: number; y: number; width: number; height: number }> => {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} has no box`);
  return b;
};

const focused = (page: Page, selector: string): Promise<boolean> => page.locator(selector).first().evaluate((el) => el === document.activeElement);

for (const width of [1280, 1440]) {
  test(`PB1 at ${width} px: the map large on the left, its panel beside it on the right, the folds below, nothing sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      const layout = await box(page, "#case-map-layout");
      const map = await box(page, "#map");
      const panel = await box(page, "#case-map-panel");
      // Side by side: the panel starts at or after the map's right edge, level with its top.
      expect(panel.x).toBeGreaterThanOrEqual(map.x + map.width - 1);
      expect(Math.abs(panel.y - map.y)).toBeLessThan(80);
      // The map takes most of the layout, and the layout most of the window.
      expect(map.width).toBeGreaterThan(layout.width * 0.6);
      expect(layout.width).toBeGreaterThan(width - 2 * 24 - 20);
      // Straight under the page's one heading, with no second heading or rows of controls between: only the skip link is there.
      const heading = await box(page, "main h1");
      expect(map.y - (heading.y + heading.height)).toBeLessThan(80);
      const between = await page.evaluate(() => {
        const h1 = document.querySelector("main h1");
        const layout = document.getElementById("case-map-layout");
        const out: string[] = [];
        for (let el = h1?.nextElementSibling; el && el !== layout; el = el.nextElementSibling) out.push(el.className || el.tagName);
        return out;
      });
      expect(between).toEqual(["case-map__skip"]);
      expect(map.height).toBeGreaterThan(400);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      // The panel's parts are shown with scripts on: the layers and key, the trail, drawing a boundary.
      for (const id of ["#case-map-side", "#case-map-trail", "#case-map-boundary-form"]) await expect(page.locator(id)).toBeVisible();
      // Every fold is below the map.
      for (const fold of await page.locator("#case-map-below details").all()) {
        const f = await fold.boundingBox();
        expect(f && f.y > map.y + map.height).toBe(true);
      }
      if (process.env["PAIRS_DIR"]) await page.screenshot({ path: join(process.env["PAIRS_DIR"], `built-${width}.png`) });
    });
  });
}

test("PB2: by Tab from the map, the panel's switches, then the trail, then the boundary; a fold opened by Enter, then what it holds", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    const canvas = page.locator("#map canvas").first();
    await canvas.focus();
    await expect(canvas).toBeFocused();
    // In the panel, in order: the first layer switch, a field of the trail's form, then the boundary's corners.
    const steps = ["#case-map-side input[name='layer']", "#case-map-trail input, #case-map-trail select, #case-map-trail button", "#case-map-boundary"];
    for (const selector of steps) {
      let reached = false;
      for (let i = 0; i < 60 && !reached; i += 1) {
        await page.keyboard.press("Tab");
        reached = await page.locator(selector).evaluateAll((els) => els.some((el) => el === document.activeElement));
        // Nothing below the map is reached before the panel's parts are.
        expect(await page.evaluate(() => document.activeElement?.closest("details") ?? null)).toBeNull();
      }
      expect(reached, `Tab never reached ${selector}`).toBe(true);
    }
    // The places' fold: its summary reached by Tab, opened by Enter, and the first place's link then reached by Tab.
    const summary = page.locator("details:has(#places-heading) > summary");
    for (let i = 0; i < 80 && !(await focused(page, "details:has(#places-heading) > summary")); i += 1) await page.keyboard.press("Tab");
    await expect(summary).toBeFocused();
    await expect(page.locator("details:has(#places-heading)")).not.toHaveAttribute("open", "");
    await page.keyboard.press("Enter");
    await expect(page.locator("details:has(#places-heading)")).toHaveAttribute("open", "");
    await page.keyboard.press("Tab");
    await expect(page.locator("#case-map-places a").first()).toBeFocused();
    registerCovered("CASE_MAP_LAYOUT_ACTIONS", "open-a-fold-under-the-map-by-keyboard");
  });
});

test("PB9: every keyboard action of the layout was proved above (rule 13)", () => {
  assertAllCovered("CASE_MAP_LAYOUT_ACTIONS", OFFERED_MAP_LAYOUT_ACTIONS);
});
