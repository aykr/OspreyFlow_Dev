// Merging a drawn dataset on the GOV.UK tree with scripts switched off (slice IS5d4; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant
// I4; scenario DW13): every walk of `../keyboard/studio-drawn-merge.spec.ts`, each step made by posting the page's own forms, on the
// GOV.UK service started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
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
test.use({ javaScriptEnabled: false });

const walk = (page: Page, step: (page: Page, base: string, conduit: FakeConduit) => Promise<void>) =>
  withStudio(
    assets,
    async (base, conduit) => {
      seedDrawing(conduit);
      await step(page, base, conduit);
    },
    DRAWN_MERGE_PERSON,
  );

test.describe("Merging a drawn dataset on the GOV.UK tree with scripts switched off", () => {
  test("DW13: a dataset is chosen and the drawing mapped and matched with scripts switched off", async ({ page }) => walk(page, chooseAndMapAndMatch));
  test("DW13: a match is ticked and the dry run made with scripts switched off, and the merge waits for it", async ({ page }) => walk(page, tickAMatchAndDryRun));
  test("DW13: the drawing is merged as its dry run showed, with scripts switched off", async ({ page }) => walk(page, mergeAsTheDryRunShowed));
  test("DW13: a drawn type is mapped onto another of the target's types, its properties placed, with scripts switched off", async ({ page }) => walk(page, mapOntoAnotherType));
  test("DW13: the merge is cancelled with scripts switched off, nothing sent", async ({ page }) => walk(page, cancelTheMerge));
});
