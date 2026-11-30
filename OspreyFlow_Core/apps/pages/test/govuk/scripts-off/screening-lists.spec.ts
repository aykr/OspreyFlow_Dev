// The Studio's screening lists on the GOV.UK tree with scripts switched off (slice IS5c1; `CLAUDE.md` rule 13; ADR-152 decision 6;
// scenario SL12): every walk of `../keyboard/screening-lists.spec.ts`, each change a POST of the page's own form, on the GOV.UK
// service started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
import { test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import {
  importsABlankList,
  importsATemplateList,
  importsOwnRows,
  listsPerson,
  managerPerson,
  opensTheListsByKeyboard,
  stopsReadingByKeyboard,
  stopsTheSchedule,
  subscribesByKeyboard,
} from "../screeningListsWalk.js";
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

// Managing the lists (slice IS5c2; scenario SL24): React's four cases (`apps/workspace/keyboard/sources-connectors.spec.ts`), by Tab,
// Space and Enter, the arrow keys on a radio.
test.describe("Managing the screening lists on the GOV.UK tree with scripts switched off", () => {
  test("SL24: a list is imported through a format's template, refreshed now, and scheduled, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => importsATemplateList(page, base, conduit), managerPerson()));
  test("SL24: a list is imported through the blank template's column picks, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => importsABlankList(page, base, conduit), managerPerson()));
  test("SL24: a dataset's own list's rows are imported from one of its files, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => importsOwnRows(page, base, conduit), managerPerson()));
  test("SL24: a list's schedule is stopped, so it is refreshed by hand only, with scripts switched off", async ({ page }) =>
    withStudio(assets, (base, conduit) => stopsTheSchedule(page, base, conduit), managerPerson()));
});
