// Merging a drawn dataset on the GOV.UK tree by keyboard, with scripts on (slice IS5d4; `CLAUDE.md` rule 13; scenario DW12): React's cases
// (`apps/workspace/keyboard/drawn-merge.spec.ts`) rebuilt for the page on the GOV.UK service, OSPREY_PAGES_TREE: "govuk", started by
// `../studioServer.ts`. `../scripts-off/studio-drawn-merge.spec.ts` is the same with scripts off.
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { DRAWN_MERGE_PERSON, cancelTheMerge, chooseAndMapAndMatch, mapOntoAnotherType, mergeAsTheDryRunShowed, seedDrawing, tickAMatchAndDryRun } from "../studioDrawnMergeWalk.js";
import { withStudio } from "../studioServer.js";
import type { FakeConduit } from "../../support/fakeConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const walk = (page: Page, step: (page: Page, base: string, conduit: FakeConduit) => Promise<void>) =>
  withStudio(
    assets,
    async (base, conduit) => {
      seedDrawing(conduit);
      await step(page, base, conduit);
    },
    DRAWN_MERGE_PERSON,
  );

test.describe("Merging a drawn dataset on the GOV.UK tree by keyboard", () => {
  test("DW12: a dataset is chosen and the drawing mapped and matched by keyboard", async ({ page }) => walk(page, chooseAndMapAndMatch));
  test("DW12: a match is ticked and the dry run made by keyboard, and the merge waits for it", async ({ page }) => walk(page, tickAMatchAndDryRun));
  test("DW12: the drawing is merged as its dry run showed, by keyboard", async ({ page }) => walk(page, mergeAsTheDryRunShowed));
  test("DW12: a drawn type is mapped onto another of the target's types, its properties placed, by keyboard", async ({ page }) => walk(page, mapOntoAnotherType));
  test("DW12: the merge is cancelled by keyboard, nothing sent", async ({ page }) => walk(page, cancelTheMerge));
});
