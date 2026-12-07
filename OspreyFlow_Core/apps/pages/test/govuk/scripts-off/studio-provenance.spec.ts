// Load data's provenance report with scripts switched off (FC15; scenario PR; `CLAUDE.md` rule 13): the same walk as
// `../keyboard/studio-provenance.spec.ts`; the page needs no script for any of it.
import { test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ONE_ITEM_PERSON, PROVENANCE_PERSON, choosesThePeriodAndDownloadsByKeyboard, findsOneItemByKeyboard } from "../studioProvenanceWalk.js";
import { withStudio } from "../studioServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("Load data's provenance report with scripts switched off", () => {
  test("PRO1 (PR1, PR5): the period chosen by the arrow keys and shown by Enter; the report downloaded by Enter", async ({ page }) => {
    await withStudio(assets, async (base) => choosesThePeriodAndDownloadsByKeyboard(page, base), PROVENANCE_PERSON);
  });
  test("PRO2 (PR11): One item, its switch on and a finder given: the name typed, Show its provenance by Enter, the item's history shown", async ({ page }) => {
    await withStudio(assets, async (base) => findsOneItemByKeyboard(page, base), ONE_ITEM_PERSON);
  });
});
