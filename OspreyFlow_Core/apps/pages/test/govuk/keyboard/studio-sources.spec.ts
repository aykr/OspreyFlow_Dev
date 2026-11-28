// The Studio's Sources on the GOV.UK tree by keyboard, with scripts on (slice IS5b1; `CLAUDE.md` rule 13; scenario SN9): React's
// keyboard case (`apps/workspace/keyboard/ingest-studio.spec.ts`, "each of the four places opens by keyboard") rebuilt for the page on
// the GOV.UK service, OSPREY_PAGES_TREE: "govuk", started by `../studioServer.ts`. `../scripts-off/studio-sources.spec.ts` is the same
// with scripts off.
import { test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import { SOURCES_PERSON, opensSourcesByKeyboard } from "../studioSourcesWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the Studio's Sources on the GOV.UK tree by keyboard", () => {
  test("SN9: the Sources tab is reached from the frame and opened by keyboard, and the table follows the places", async ({ page }) =>
    withStudio(assets, (base) => opensSourcesByKeyboard(page, base), SOURCES_PERSON));
});
