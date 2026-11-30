// The proposed link types on the GOV.UK tree with scripts switched off (slice IS2d; `CLAUDE.md` rule 13; ADR-152 decision 6 and
// invariant I4; scenario MP16): every decision of `../keyboard/model-proposals.spec.ts`, each made by posting the page's own form, on
// the GOV.UK service started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import { PROPOSALS_PERSON, addWithReason, addedAgain, cancelSendsNothing, declineWithReason, proposerRefused, seedProposals } from "../studioProposalsWalk.js";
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
      seedProposals(conduit);
      await step(page, base, conduit);
    },
    PROPOSALS_PERSON,
  );

test.describe("the proposed link types on the GOV.UK tree with scripts switched off", () => {
  test("MP16: a type is added to the draft model by posting the form", async ({ page }) => walk(page, addWithReason));
  test("MP16: a type is declined by posting the form", async ({ page }) => walk(page, declineWithReason));
  test("MP16: Cancel is a link back and sends nothing", async ({ page }) => walk(page, cancelSendsNothing));
  test("MP16: the proposer's own is refused in words", async ({ page }) => walk(page, proposerRefused));
  test("MP16: one lost from the model is added again by posting the form", async ({ page }) => walk(page, addedAgain));
});
