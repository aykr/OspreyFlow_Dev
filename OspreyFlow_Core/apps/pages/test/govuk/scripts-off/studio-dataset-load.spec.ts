// Load this dataset on the GOV.UK tree with scripts switched off (slice IS6b3; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant I4;
// scenario DL50): the same walk as `../keyboard/studio-dataset-load.spec.ts`, the start's form posting with no script.
import { test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import { LOAD_PERSON, loadByKeyboard, openALoadFromTheList } from "../studioDatasetLoadWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("Load this dataset on the GOV.UK tree with scripts switched off", () => {
  test("GLO1 (DL50): the same start, report and Check again with scripts off", async ({ page }) => {
    await withStudio(assets, async (base, conduit) => loadByKeyboard(page, base, conduit), LOAD_PERSON);
  });

  test("GLO2 (DL50): the same list and a load opened, with scripts off", async ({ page }) => {
    await withStudio(assets, async (base, conduit) => openALoadFromTheList(page, base, conduit), LOAD_PERSON);
  });
});
