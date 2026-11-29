// Make live on the GOV.UK Model page by keyboard, with scripts on (slice IS2b; `CLAUDE.md` rule 13; scenario ML12), on the GOV.UK
// service, OSPREY_PAGES_TREE: "govuk", started by `../studioServer.ts`. Each step by keyboard alone (`../studioMakeLiveWalk.ts`): from
// the Model page, the link, the impact read, Make live pressed and the banner read; and a first Make live with its owners.
// `../scripts-off/model-make-live.spec.ts` is the same with scripts off.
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

const walk = (page: Page, step: (page: Page, base: string, conduit: FakeConduit) => Promise<void>) =>
  withStudio(assets, async (base, conduit) => step(page, base, conduit), MAKE_LIVE_PERSON);

test.describe("Make live on the GOV.UK Model page by keyboard", () => {
  test("ML12: from the Model page, the impact read and the draft made live by keyboard", async ({ page }) => walk(page, makeLiveFromTheModelPage));
  test("ML12: a first Make live names its owner by keyboard", async ({ page }) => walk(page, firstMakeLiveWithOwners));
  test("ML20: the version history read, and a draft opened from a previous version by keyboard", async ({ page }) => walk(page, openADraftFromAVersion));
  test("ML29: a reference list added and given rows from one of the dataset's files by keyboard", async ({ page }) => walk(page, addAListAndGiveItRows));
});
