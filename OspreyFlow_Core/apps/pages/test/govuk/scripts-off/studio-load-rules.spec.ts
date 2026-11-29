// Load rules on the GOV.UK tree with scripts switched off (slice CK1; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant I4; scenario
// CH10): the walk of `../keyboard/studio-load-rules.spec.ts`, the choice saved by posting the page's own form, on the GOV.UK service
// started by `../studioServer.ts` (OSPREY_PAGES_TREE: "govuk").
import { test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { LOAD_RULES_PERSON, attachLeaveOffHoldAndSave, seedRules } from "../studioLoadRulesWalk.js";
import { withStudio } from "../studioServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("load rules on the GOV.UK tree with scripts switched off", () => {
  test("CH10: the choice is saved by posting the form with scripts off", async ({ page }) =>
    withStudio(
      assets,
      async (base, conduit) => {
        seedRules(conduit);
        await attachLeaveOffHoldAndSave(page, base, conduit);
      },
      LOAD_RULES_PERSON,
    ));
});
