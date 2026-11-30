// Load this dataset on the GOV.UK tree by keyboard, with scripts on (slice IS6b3; `CLAUDE.md` rule 13; scenario DL49): from the dataset
// map, Tab to "Load the dataset" and Enter; the report opens; Tab to "Check again" and Enter; the outcome is read from the table; and from
// the map, "Loads of this dataset" and a load opened by Enter. `../scripts-off/studio-dataset-load.spec.ts` is the same with scripts off.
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

test.describe("Load this dataset on the GOV.UK tree by keyboard", () => {
  test("GL1 (DL49): Tab to Load the dataset and Enter, the report, Tab to Check again and Enter, the outcome read", async ({ page }) => {
    await withStudio(assets, async (base, conduit) => loadByKeyboard(page, base, conduit), LOAD_PERSON);
  });

  test("GL2 (DL49): Tab to Loads of this dataset and Enter, and a load opened by Enter", async ({ page }) => {
    await withStudio(assets, async (base, conduit) => openALoadFromTheList(page, base, conduit), LOAD_PERSON);
  });
});
