// Load data's provenance report by keyboard (FC15; scenario PR; `CLAUDE.md` rule 13): the period chosen and shown, and the report
// downloaded. `../scripts-off/studio-provenance.spec.ts` is the same walk with scripts off.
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

test.describe("Load data's provenance report by keyboard", () => {
  test("PRK1 (PR1, PR5): the period chosen by the arrow keys and shown by Enter; the report downloaded by Enter", async ({ page }) => {
    await withStudio(assets, async (base) => choosesThePeriodAndDownloadsByKeyboard(page, base), PROVENANCE_PERSON);
  });
  test("PRK2 (PR11): One item, its switch on and a finder given: the name typed, Show its provenance by Enter, the item's history shown", async ({ page }) => {
    await withStudio(assets, async (base) => findsOneItemByKeyboard(page, base), ONE_ITEM_PERSON);
  });
});
