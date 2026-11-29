// External orchestration on the GOV.UK tree with scripts switched off (slice IS5d5; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant I4;
// scenario XO12): every walk of `../keyboard/studio-external.spec.ts`, each write made by posting the page's form, on the GOV.UK service started by
// `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { EXTERNAL_PERSON, markOwnedExternally, seedOrchestration, takeItBack } from "../studioExternalWalk.js";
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
      seedOrchestration(conduit);
      await step(page, base, conduit);
    },
    EXTERNAL_PERSON,
  );

test.describe("External orchestration on the GOV.UK tree with scripts switched off", () => {
  test("XO12: a pipeline is handed to an orchestrator with scripts switched off, its quota read", async ({ page }) => walk(page, markOwnedExternally));
  test("XO12: a pipeline owned externally is taken back with scripts switched off", async ({ page }) => walk(page, takeItBack));
});
