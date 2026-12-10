// The case map's side column with scripts off (0.7.5 N2; R243, R250): the column is open and there is no control: no bar, no Narrow, no Hide, no
// Show. The bar is made by the module (`modules/map/map-side-column.ts`), which a page with no script does not run.
// Which test fails if it is broken: the server writing a control into the column or over the map          -> MO1
import { expect, test } from "@playwright/test";

import { buildPackedAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { TWELVE_PATH, openMap, withCaseMap } from "../caseMapServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test("MO1: with scripts off the map's side column is open with no control: no bar, no Narrow, no Hide, no Show", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await withCaseMap(assets, async ({ base }) => {
    await openMap(page, base, TWELVE_PATH);
    await expect(page.locator("#sidecol")).toBeVisible();
    await expect(page.locator("#sidecol .side-column-bar")).toHaveCount(0);
    for (const id of ["#sc-narrow", "#sc-hide", "#sc-show"]) await expect(page.locator(id), id).toHaveCount(0);
    for (const name of ["Narrow the side column", "Hide the side column", "Show the side column"]) await expect(page.getByRole("button", { name }), name).toHaveCount(0);
    await expect(page.locator("#case-map-trail")).toBeVisible();
  });
});
