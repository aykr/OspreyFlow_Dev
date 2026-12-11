// The case map's date strip with scripts off (0.7.5 item 8, F04c): the server draws it whole. It shows the case's events by day as bars, what is
// shown, the From and To boxes and "Show these dates", which is a plain GET; with the map not drawn (no script) it is the page's own block.
// There is no drag and no word promising one: the drag is the module's.
// Which test fails if it is broken (rule 12):
//  - the strip, its bars or its form missing without a script, or a word about dragging in it                -> SO1
//  - the form not choosing the dates with no script, or the bars not marking them                            -> SO1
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

test("SO1: with scripts off the strip is whole: bars, words and the form; the form chooses the dates; no drag is promised", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await withCaseMap(
    assets,
    async ({ base }) => {
      await openMap(page, base, TWELVE_PATH);
      const strip = page.locator("#case-map-strip");
      await expect(strip).toBeVisible();
      await expect(strip.locator("rect[data-day]")).toHaveCount(8);
      await expect(strip.locator("[data-strip-shown]")).toHaveText("Shown: all dates");
      await expect(strip).not.toContainText("drag");
      await strip.locator("#case-map-strip-from").fill("2026-03-10");
      await strip.locator("#case-map-strip-to").fill("2026-03-12");
      await Promise.all([page.waitForURL(/from=2026-03-10/), strip.getByRole("button", { name: "Show these dates" }).click()]);
      await expect(page.locator("#case-map-strip [data-strip-shown]")).toHaveText("Shown: 10 March 2026 to 12 March 2026");
      expect(await page.locator("#case-map-strip rect[data-on]").evaluateAll((els) => els.map((e) => e.getAttribute("data-day")))).toEqual(["2026-03-10", "2026-03-11", "2026-03-12"]);
    },
    {
      eventsByDay: [
        ["2026-03-08", 3],
        ["2026-03-10", 5],
        ["2026-03-12", 1],
        ["2026-03-15", 4],
      ],
    },
  );
});
