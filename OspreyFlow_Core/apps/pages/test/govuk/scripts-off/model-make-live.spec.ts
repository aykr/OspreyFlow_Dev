// Make live on the GOV.UK Model page with scripts switched off (slice IS2b; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant
// I4; scenario ML13): every step of `../keyboard/model-make-live.spec.ts`, each a link followed or the page's own form posted, on the
// GOV.UK service started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withStudio } from "../studioServer.js";
import { MAKE_LIVE_PERSON, addAListAndGiveItRows, firstMakeLiveWithOwners, makeLiveFromTheModelPage, openADraftFromAVersion } from "../studioMakeLiveWalk.js";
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
  withStudio(assets, async (base, conduit) => step(page, base, conduit), MAKE_LIVE_PERSON);

test.describe("Make live on the GOV.UK Model page with scripts switched off", () => {
  test("ML13: from the Model page, the impact read and the draft made live by posting the form", async ({ page }) => walk(page, makeLiveFromTheModelPage));
  test("ML13: a first Make live names its owner by posting the form", async ({ page }) => walk(page, firstMakeLiveWithOwners));
  test("ML21: the version history read, and a draft opened from a previous version by posting the form", async ({ page }) => walk(page, openADraftFromAVersion));
  test("ML30: a reference list added and given rows from one of the dataset's files by posting the forms", async ({ page }) => walk(page, addAListAndGiveItRows));
});
