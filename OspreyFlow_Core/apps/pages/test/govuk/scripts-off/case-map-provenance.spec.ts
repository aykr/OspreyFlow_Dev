// FC4 on the map (the conductor's rulings C-2135 and C-2237b; rule 13) with no script: a place chosen by its row in the places table is the
// server's panel, which offers Provenance, a plain link to the map's own address with its item's check; Enter follows it, the server
// answers with a 303, and the item's Provenance page is drawn whole. No node id is on the map.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { TWELVE_PATH, depotProvenance, openMap, withCaseMap } from "../caseMapServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context, page }) => {
  await viaProxy(context);
  await page.setViewportSize({ width: 1280, height: 900 });
});
test.use({ javaScriptEnabled: false });

/** Presses Tab from the top of the page until the element matched has focus; fails if it never does (rule 13: by Tab, never `.focus()`). */
async function tabTo(page: Page, selector: string, limit = 200): Promise<void> {
  await page.locator("body").focus();
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    if (await page.locator(selector).first().evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("Tab never reached " + selector);
}

test("MO1: with no script, a place's row opens its panel; Provenance there, by Enter, opens the place's item's Provenance page", async ({ page }) => {
  await withCaseMap(
    assets,
    async ({ base }) => {
      await openMap(page, base, TWELVE_PATH);
      expect(await page.content()).not.toMatch(/k-depot-\d/);
      // PV-MAP item 5 (landing A): the places table is in a fold, drawn folded; Enter on its summary opens it, with no script.
      await tabTo(page, "summary:has(#case-map-places-summary)");
      await page.keyboard.press("Enter");
      await tabTo(page, '#case-map-places a[data-place="4"]');
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/[?&]place=4(&|$)/);
      const link = page.locator("#case-map-detail").getByRole("link", { name: "Provenance", exact: true });
      // Its item's check alone: never its id, nor its index (the review of C-2237b, M1; C-0057).
      await expect(link).toHaveAttribute("href", /^\/cases\/map\/provenance\?case=k-depots&view=k-twelve&item=[A-Za-z0-9_-]{43}$/);
      expect(await page.content()).not.toMatch(/k-depot-\d/);
      await tabTo(page, '#case-map-detail a[data-respond="provenance"]');
      await expect(link).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/cases\/provenance\?case=k-depots&node=k-depot-4$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Provenance: Depot E");
      await expect(page.locator("main").getByRole("heading", { level: 2 })).toHaveText(["Where each fact comes from", "How it reached the data", "In this case", "In dossiers", "In your other cases"]);
    },
    { provenance: depotProvenance(4) },
  );
});
