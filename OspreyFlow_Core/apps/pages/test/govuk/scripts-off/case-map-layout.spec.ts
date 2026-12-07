// The case map's layout with scripts switched off (PV-MAP item 5): the map, which needs a script, is not shown, so the panel takes the
// page's width; its trail and typed boundary are whole and work as plain forms; the layers and key, which need a script, are not offered;
// the tables are folded below and each opens by its summary. `../keyboard/case-map-layout.spec.ts` is the same with scripts on.
//
// Which test fails if it is broken (rule 12):
//  - the layers or key offered with scripts off; the trail or boundary hidden with the map                -> PO1
//  - the panel squeezed into a column beside an empty space where the map would be                        -> PO1
//  - a fold that does not open by its summary, or a boundary sent from the panel not counting the places  -> PO1
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { TWELVE_PATH, openMap, withCaseMap } from "../caseMapServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test("PO1: the panel takes the width; trail and boundary whole, layers and key not offered; a fold opens by its summary", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await withCaseMap(assets, async ({ base }) => {
    await openMap(page, base, TWELVE_PATH);
    await expect(page.locator("#case-map")).toBeHidden();
    await expect(page.locator("#case-map-side")).toBeHidden();
    await expect(page.locator("#case-map-trail")).toBeVisible();
    await expect(page.locator("#case-map-boundary-form")).toBeVisible();
    // With no map beside it, the panel takes the layout's width, not a side column's.
    const layout = await page.locator("#case-map-layout").boundingBox();
    const panel = await page.locator("#case-map-panel").boundingBox();
    expect(panel && layout && panel.width > layout.width * 0.9).toBe(true);
    // A fold opens by its summary, with no script.
    const fold = page.locator("details:has(#places-heading)");
    await expect(page.locator("#case-map-places")).toBeHidden();
    await fold.locator("> summary").click();
    await expect(page.locator("#case-map-places")).toBeVisible();
    // The boundary sent from the panel, as a plain form: the page comes back counting the places inside.
    await page.locator("#case-map-boundary").fill("51.42, -1.142\n51.44, -1.142\n51.44, -1.13\n51.42, -1.13");
    await page.locator("#case-map-boundary-form button").click();
    await expect(page.locator("#case-map-inside")).toBeVisible();
    await expect(page.locator("#case-map-panel #case-map-inside")).toHaveCount(1);
  });
});
