// The case map that responds, in a browser (0.7.5 batch 7, piece 3; R31; the owner on batch 6's map: "looks very bland" and "not
// responsive"). Every keyboard action the piece offers is proved here end to end by keyboard alone (rule 13: `OFFERED_MAP_RESPOND_ACTIONS`,
// registered under `CASE_MAP_RESPOND_ACTIONS`; the last case checks each was proved). The module reports what MapLibre drew on its
// container (`data-drawn-*`, `data-grouped-places`), read here, never a timer.
//
// Which test fails if it is broken (rule 12):
//  - the map a fixed 480 px, not the window's width and height; a horizontal scroll; no resize with the window  -> RS1
//  - the map region shown with scripts off (the grid overriding `hidden`)                                         -> RS1b
//    (shown red on 3 December with `.case-map[hidden]` taken out of `caseMap.css`: "Expected: hidden, Received: visible")
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_MAP_RESPOND_ACTIONS } from "../../../server/views/batch7RespondWords.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { READY, TWELVE_PATH, openMap, withCaseMap } from "../caseMapServer.js";

const REGISTRY = "CASE_MAP_RESPOND_ACTIONS";
const DRAWN = '#map[data-layers-state="ready"]';

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function drawn(page: Page, base: string, path = TWELVE_PATH): Promise<void> {
  await openMap(page, base, path);
  await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(DRAWN)).toHaveCount(1, { timeout: 30_000 });
}

const box = async (page: Page, selector: string): Promise<{ x: number; y: number; width: number; height: number }> => {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} has no box`);
  return b;
};

test.describe("the case map that responds (batch 7, piece 3)", () => {
  test("RS1: the map fills the window's width and most of its height, never scrolls sideways, and resizes with the window", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      const map = await box(page, "#map");
      // The region spans the window (less a margin each side and a scroll bar), out of the page's column; the map takes most of it,
      // beside its panel; and it is taller than batch 6's fixed 480 px.
      const region = await box(page, "#case-map");
      expect(region.width).toBeGreaterThan(1400 - 2 * 24 - 20);
      expect(map.width).toBeGreaterThan(region.width * 0.6);
      expect(map.height).toBeGreaterThan(600);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      const canvas = await box(page, "#map canvas");
      await page.setViewportSize({ width: 1000, height: 700 });
      await expect.poll(async () => (await box(page, "#map canvas")).width).toBeLessThan(canvas.width - 200);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  });

  test.describe("with scripts off", () => {
    test.use({ javaScriptEnabled: false });
    test("RS1b: the map region stays hidden", async ({ page }) => {
      await withCaseMap(assets, async ({ base }) => {
        await openMap(page, base, TWELVE_PATH);
        await expect(page.getByRole("table", { name: /places/i }).first()).toBeVisible();
        await expect(page.locator("#case-map")).toBeHidden();
      });
    });
  });

  test("every responsive action the page offers was proved by keyboard above", () => {
    assertAllCovered(REGISTRY, OFFERED_MAP_RESPOND_ACTIONS);
  });
});

void registerCovered;
