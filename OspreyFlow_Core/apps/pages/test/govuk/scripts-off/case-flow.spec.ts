// The chosen case flowing through with scripts switched off (B6, CASE-FLOW; the owner's R109; ADR-146 Amendment 8; ADR-152 decision 6 and
// invariant I4; `CLAUDE.md` rule 13): each flow of `../caseFlowWalk.ts` on plain links and GET forms, every control focused and followed
// by Enter. `../keyboard/case-flow.spec.ts` is the same flows with scripts on.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { FLOWS } from "../caseFlowWalk.js";
import { withCaseFlow } from "../caseFlowServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

const focus = async (_page: Page, target: Locator): Promise<void> => target.focus();

test.describe("the chosen case flows through, with scripts switched off", () => {
  for (const [name, flow] of FLOWS) {
    test(name, async ({ page }) => {
      await withCaseFlow(assets, async (base) => {
        await page.goto(`${base}/session/sign-in`);
        await flow(page, focus, base);
        await expect(page.getByRole("main")).toBeVisible();
      });
    });
  }
});
