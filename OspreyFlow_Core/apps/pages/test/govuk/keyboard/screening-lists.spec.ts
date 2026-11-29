// The Studio's screening lists on the GOV.UK tree by keyboard, with scripts on (slice IS5c1; `CLAUDE.md` rule 13; scenario SL11):
// React's keyboard cases (`apps/workspace/keyboard/sources-connectors.spec.ts`) rebuilt for the pages on the GOV.UK service,
// OSPREY_PAGES_TREE: "govuk", started by `../studioServer.ts`. Each task is done by keyboard alone (`../screeningListsWalk.ts`).
// `../scripts-off/screening-lists.spec.ts` is the same with scripts off.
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

test.describe("the Studio's screening lists on the GOV.UK tree by keyboard", () => {
  test("SL11: the lists are opened from Sources by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => opensTheListsByKeyboard(page, base, conduit), listsPerson()));
  test("SL11: a dataset subscribes to a list by its id, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => subscribesByKeyboard(page, base, conduit), listsPerson()));
  test("SL11: a dataset stops reading a list, by keyboard", async ({ page }) =>
    withStudio(assets, (base, conduit) => stopsReadingByKeyboard(page, base, conduit), listsPerson()));
});
