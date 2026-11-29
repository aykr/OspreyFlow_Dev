// The proposed link types on the GOV.UK tree by keyboard, with scripts on (slice IS2d; `CLAUDE.md` rule 13; scenario MP15): React's
// keyboard cases (`apps/workspace/keyboard/model-proposals.spec.ts`) rebuilt for the page on the GOV.UK service, OSPREY_PAGES_TREE:
// "govuk", started by `../studioServer.ts`. Each decision is made by keyboard alone (`../studioProposalsWalk.ts`): add with a reason,
// decline, Cancel, the proposer's own refused, and one lost from the model added again. `../scripts-off/model-proposals.spec.ts` is
// the same with scripts off.
import { test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import { PROPOSALS_PERSON, addWithReason, addedAgain, cancelSendsNothing, declineWithReason, proposerRefused, seedProposals } from "../studioProposalsWalk.js";
import type { FakeConduit } from "../../support/fakeConduit.js";
import type { Page } from "@playwright/test";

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
      seedProposals(conduit);
      await step(page, base, conduit);
    },
    PROPOSALS_PERSON,
  );

test.describe("the proposed link types on the GOV.UK tree by keyboard", () => {
  test("MP15: a proposed type is added to the draft model by keyboard, with a reason", async ({ page }) => walk(page, addWithReason));
  test("MP15: a proposed type is declined by keyboard, with a reason", async ({ page }) => walk(page, declineWithReason));
  test("MP15: Cancel goes back to the list by keyboard and sends nothing", async ({ page }) => walk(page, cancelSendsNothing));
  test("MP15: the proposer's own is refused in the Conduit's words, by keyboard", async ({ page }) => walk(page, proposerRefused));
  test("MP15: an accepted type lost from the model is added again by keyboard", async ({ page }) => walk(page, addedAgain));
});
