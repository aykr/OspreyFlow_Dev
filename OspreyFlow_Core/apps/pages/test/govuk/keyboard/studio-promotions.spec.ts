// Analyst promotions on the GOV.UK tree by keyboard, with scripts on (slice IS5d3a; `CLAUDE.md` rule 13; scenario RP11): React's cases
// (`apps/workspace/keyboard/promotions.spec.ts`) rebuilt for the page on the GOV.UK service, OSPREY_PAGES_TREE: "govuk", started by
// `../studioServer.ts`. `../scripts-off/studio-promotions.spec.ts` is the same with scripts off.
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import {
  PROMOTIONS_PERSON,
  cancelALayerMerge,
  closeTheDetails,
  deleteALayer,
  mergeALayer,
  notOneWhoMayDecide,
  rejectWithAReason,
  reviewAndApprove,
  seedReviews,
} from "../studioPromotionsWalk.js";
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
      seedReviews(conduit);
      await step(page, base, conduit);
    },
    PROMOTIONS_PERSON,
  );

test.describe("Analyst promotions on the GOV.UK tree by keyboard", () => {
  test("RP11: a promotion is reviewed and approved by keyboard", async ({ page }) => walk(page, reviewAndApprove));
  test("RP11: a promotion is rejected with a reason by keyboard", async ({ page }) => walk(page, rejectWithAReason));
  test("RP11: a promotion's details are closed by keyboard, nothing sent", async ({ page }) => walk(page, closeTheDetails));
  test("RP11: one who may not decide is told why, and offered no decision", async ({ page }) => walk(page, notOneWhoMayDecide));
});

// A removed case's layer (slice IS5d3b; scenario RP21): React's three cases (`apps/workspace/keyboard/promotions.spec.ts`).
test.describe("A removed case's layer on the GOV.UK tree by keyboard", () => {
  test("RP21: a removed case's layer is merged through its sheet by keyboard", async ({ page }) => walk(page, mergeALayer));
  test("RP21: a merge sheet is cancelled by keyboard, its grant closed", async ({ page }) => walk(page, cancelALayerMerge));
  test("RP21: a removed case's layer is deleted after asking once, by keyboard", async ({ page }) => walk(page, deleteALayer));
});
