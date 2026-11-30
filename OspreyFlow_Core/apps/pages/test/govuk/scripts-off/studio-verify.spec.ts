// Verify (Test) on the GOV.UK tree with scripts switched off (slice IS5g1; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant I4;
// scenario VF11): every walk of `../keyboard/studio-verify.spec.ts`, the Test run by posting the page's form, the tables in the graph's place, on the GOV.UK service started by
// `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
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
test.use({ javaScriptEnabled: false });

const walk = (page: Page, step: (page: Page, base: string, conduit: FakeConduit) => Promise<void>) =>
  withStudio(
    assets,
    async (base, conduit) => {
      seedTest(conduit);
      await step(page, base, conduit);
    },
    VERIFY_PERSON,
  );

test.describe("Verify (Test) on the GOV.UK tree with scripts switched off", () => {
  test("VF11: the whole pipeline is tested with scripts switched off, and the tables read", async ({ page }) => walk(page, runTheTest));
  test("VF11: the would-be alerts are read beside the rejections, with scripts switched off", async ({ page }) => walk(page, readTheWouldBeAlerts));
});
