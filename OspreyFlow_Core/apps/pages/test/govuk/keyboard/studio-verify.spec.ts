// Verify (Test) on the GOV.UK tree by keyboard, with scripts on (slice IS5g1; `CLAUDE.md` rule 13; scenario VF10): React's two cases
// (`apps/workspace/keyboard/ingest-studio.spec.ts`) rebuilt for the page on the GOV.UK service, OSPREY_PAGES_TREE: "govuk", started by
// `../studioServer.ts`. `../scripts-off/studio-verify.spec.ts` is the same with scripts off.
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { VERIFY_PERSON, readTheWouldBeAlerts, runTheTest, seedTest } from "../studioVerifyWalk.js";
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
      seedTest(conduit);
      await step(page, base, conduit);
    },
    VERIFY_PERSON,
  );

test.describe("Verify (Test) on the GOV.UK tree by keyboard", () => {
  test("VF10: the whole pipeline is tested by keyboard, and the tables read", async ({ page }) => walk(page, runTheTest));
  test("VF10: the would-be alerts are read beside the rejections, by keyboard", async ({ page }) => walk(page, readTheWouldBeAlerts));
});
