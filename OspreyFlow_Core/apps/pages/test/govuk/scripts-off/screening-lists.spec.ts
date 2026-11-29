// The Studio's screening lists on the GOV.UK tree with scripts switched off (slice IS5c1; `CLAUDE.md` rule 13; ADR-152 decision 6;
// scenario SL12): every walk of `../keyboard/screening-lists.spec.ts`, each change a POST of the page's own form, on the GOV.UK
// service started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
import { test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { listsPerson, opensTheListsByKeyboard, stopsReadingByKeyboard, subscribesByKeyboard } from "../screeningListsWalk.js";
import { withStudio } from "../studioServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the Studio's screening lists on the GOV.UK tree with scripts switched off", () => {
  test("SL12: the lists are opened from Sources with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => opensTheListsByKeyboard(page, base, conduit), listsPerson()));
  test("SL12: a dataset subscribes to a list by its id, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => subscribesByKeyboard(page, base, conduit), listsPerson()));
  test("SL12: a dataset stops reading a list, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => stopsReadingByKeyboard(page, base, conduit), listsPerson()));
});
