// External orchestration on the GOV.UK tree by keyboard, with scripts on (slice IS5d5; `CLAUDE.md` rule 13; scenario XO11): React's case less its job file
// (`apps/workspace/keyboard/ingest-studio.spec.ts`) rebuilt for the page on the GOV.UK service, OSPREY_PAGES_TREE: "govuk", started by
// `../studioServer.ts`. `../scripts-off/studio-external.spec.ts` is the same with scripts off.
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

const walk = (page: Page, step: (page: Page, base: string, conduit: FakeConduit) => Promise<void>) =>
  withStudio(
    assets,
    async (base, conduit) => {
      seedOrchestration(conduit);
      await step(page, base, conduit);
    },
    EXTERNAL_PERSON,
  );

test.describe("External orchestration on the GOV.UK tree by keyboard", () => {
  test("XO11: a pipeline is handed to an orchestrator by keyboard, its quota read", async ({ page }) => walk(page, markOwnedExternally));
  test("XO11: a pipeline owned externally is taken back by keyboard", async ({ page }) => walk(page, takeItBack));
});
