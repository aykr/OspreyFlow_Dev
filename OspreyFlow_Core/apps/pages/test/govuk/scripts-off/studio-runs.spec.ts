// The Runs place on the GOV.UK tree with scripts switched off (slice IS5d1; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant I4;
// scenario RN11): every walk of `../keyboard/studio-runs.spec.ts`, each link followed with scripts off, on the GOV.UK service started by
// `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openADaysRuns, runNowFromRuns, runsPerson, seedRunsDrafts } from "../studioRunsWalk.js";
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
      seedRunsDrafts(conduit);
      await step(page, base, conduit);
    },
    runsPerson(),
  );

test.describe("The Runs place on the GOV.UK tree with scripts switched off", () => {
  test("RN11: a day's runs open from its cell with scripts switched off", async ({ page }) => walk(page, openADaysRuns));
  test("RN11: a deployed pipeline is run from Runs with scripts switched off, through Run now or schedule", async ({ page }) => walk(page, runNowFromRuns));
});
