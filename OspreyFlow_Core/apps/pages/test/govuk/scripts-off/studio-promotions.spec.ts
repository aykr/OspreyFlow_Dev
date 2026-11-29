// Analyst promotions on the GOV.UK tree with scripts switched off (slice IS5d3a; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant
// I4; scenario RP12): every walk of `../keyboard/studio-promotions.spec.ts`, each decision made by posting the page's own forms, on the
// GOV.UK service started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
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
test.use({ javaScriptEnabled: false });

const walk = (page: Page, step: (page: Page, base: string, conduit: FakeConduit) => Promise<void>) =>
  withStudio(
    assets,
    async (base, conduit) => {
      seedReviews(conduit);
      await step(page, base, conduit);
    },
    PROMOTIONS_PERSON,
  );

test.describe("Analyst promotions on the GOV.UK tree with scripts switched off", () => {
  test("RP12: a promotion is reviewed and approved by posting the form", async ({ page }) => walk(page, reviewAndApprove));
  test("RP12: a promotion is rejected with a reason by posting the form", async ({ page }) => walk(page, rejectWithAReason));
  test("RP12: a promotion's details are closed by following a link, nothing sent", async ({ page }) => walk(page, closeTheDetails));
  test("RP12: one who may not decide is told why, and offered no decision", async ({ page }) => walk(page, notOneWhoMayDecide));
});

// A removed case's layer (slice IS5d3b; scenario RP22): React's three cases (`apps/workspace/keyboard/promotions.spec.ts`).
test.describe("A removed case's layer on the GOV.UK tree by posting the form", () => {
  test("RP22: a removed case's layer is merged through its sheet by posting the form", async ({ page }) => walk(page, mergeALayer));
  test("RP22: a merge sheet is cancelled by posting the form, its grant closed", async ({ page }) => walk(page, cancelALayerMerge));
  test("RP22: a removed case's layer is deleted after asking once, by posting the form", async ({ page }) => walk(page, deleteALayer));
});
