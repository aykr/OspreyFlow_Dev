// Load rules on the GOV.UK tree by keyboard, with scripts on (slice CK1; `CLAUDE.md` rule 13; scenario CH9): React's keyboard case
// (`apps/workspace/keyboard/checks-on-load.spec.ts`) rebuilt for the page on the GOV.UK service, OSPREY_PAGES_TREE: "govuk", started by
// `../studioServer.ts`. `../scripts-off/studio-load-rules.spec.ts` is the same with scripts off.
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

test.describe("load rules on the GOV.UK tree by keyboard", () => {
  test("CH9: a rule is attached, left off and set to hold on a hit, and the choice saved, by keyboard", async ({ page }) =>
    withStudio(
      assets,
      async (base, conduit) => {
        seedRules(conduit);
        await attachLeaveOffHoldAndSave(page, base, conduit);
      },
      LOAD_RULES_PERSON,
    ));
});
