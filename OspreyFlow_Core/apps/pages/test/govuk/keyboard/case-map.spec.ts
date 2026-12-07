// The case map's place search and gazetteers by keyboard alone (slice GG5d1; scenario MP48; rule 13): each of the three
// `MAP_VIEW_ACTIONS` ids this page offers is proved end to end by a case that reaches its control with Tab and works it with the
// keyboard, and a last case checks every offered id was proved (`assertAllCovered`). The page's forms are plain HTML, so the cases run
// with scripts off: what a keyboard reaches with scripts on is the same forms, after the map's own stops (MP31).
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_MAP_ACTIONS } from "../../../server/views/mapPlacesWords.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { TWELVE_PATH, openMap, withCaseMap } from "../caseMapServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.use({ javaScriptEnabled: false });
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Presses Tab until the element `selector` has focus, at most `limit` times; fails if it never does (the control is not reachable). */
async function tabTo(page: Page, selector: string, limit = 60): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
  }
  throw new Error(`Tab never reached ${selector}`);
}

const GAZETTEERS = {
  caseDatasets: { "k-depots": [{ id: "k-ds", name: "Deliveries", kind: "source" as const, owning_unit: "supply-unit" }] },
  gazetteers: [
    { id: "k-gz-north", name: "North region", owning_unit: "supply-unit" },
    { id: "k-gz-south", name: "South region", owning_unit: "supply-unit" },
  ],
  added: { "k-ds": ["k-gz-north"] },
  places: [{ id: "k-pl-1", name: "Ashford", lon: -1.14, lat: 51.43, marking: "OFFICIAL" as const }],
};

test.describe("the case map's place search and gazetteers by keyboard", () => {
  test("MP48: find-a-place-by-keyboard: Tab to the search, type, Enter; then the place's link by Tab and Enter centres the map on it", async ({ page }) => {
    await withCaseMap(
      assets,
      async ({ base }) => {
        await openMap(page, base, TWELVE_PATH);
        // PV-MAP item 5: the search is folded below the map; its fold opens by Enter on its summary.
        await tabTo(page, "details:has(#find-heading) > summary");
        await page.keyboard.press("Enter");
        await tabTo(page, 'input[name="find"]');
        await page.keyboard.type("Ash");
        await page.keyboard.press("Enter");
        await expect(page.locator("#case-map-found tbody tr")).toHaveCount(1);
        await tabTo(page, "#case-map-found a");
        await page.keyboard.press("Enter");
        await expect(page.locator("main")).toContainText("The map is centred on Ashford.");
        registerCovered("MAP_VIEW_ACTIONS", "find-a-place-by-keyboard");
      },
      GAZETTEERS,
    );
  });

  test("MP48: add-a-gazetteer-by-keyboard: Tab to Add, Enter; the list says it is added", async ({ page }) => {
    await withCaseMap(
      assets,
      async ({ base }) => {
        await openMap(page, base, TWELVE_PATH);
        await tabTo(page, "details:has(#gazetteers-heading) > summary");
        await page.keyboard.press("Enter");
        await tabTo(page, 'button[data-gazetteer="add"]');
        await page.keyboard.press("Enter");
        await expect(page.locator("#case-map-gazetteers tbody tr").nth(1)).toContainText("Added");
        // PV-MAP review S3: the page comes back with the gazetteers' fold open over the change.
        await expect(page.locator("details:has(#gazetteers-heading)")).toHaveAttribute("open", "");
        await expect(page.locator("#case-map-gazetteers")).toBeVisible();
        registerCovered("MAP_VIEW_ACTIONS", "add-a-gazetteer-by-keyboard");
      },
      GAZETTEERS,
    );
  });

  test("MP48: remove-a-gazetteer-by-keyboard: Tab to Remove, Enter; the route's words are said", async ({ page }) => {
    await withCaseMap(
      assets,
      async ({ base }) => {
        await openMap(page, base, TWELVE_PATH);
        await tabTo(page, "details:has(#gazetteers-heading) > summary");
        await page.keyboard.press("Enter");
        await tabTo(page, 'button[data-gazetteer="remove"]');
        await page.keyboard.press("Enter");
        await expect(page.locator("main")).toContainText("The gazetteer is removed");
        await expect(page.locator("#case-map-gazetteers tbody tr").first()).toContainText("Not added");
        await expect(page.locator("details:has(#gazetteers-heading)")).toHaveAttribute("open", "");
        await expect(page.locator("#case-map-gazetteers")).toBeVisible();
        registerCovered("MAP_VIEW_ACTIONS", "remove-a-gazetteer-by-keyboard");
      },
      GAZETTEERS,
    );
  });

  test("MP48: every map action the page offers was proved by a case above", () => {
    assertAllCovered("MAP_VIEW_ACTIONS", OFFERED_MAP_ACTIONS);
  });
});
