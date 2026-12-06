// The chosen case flowing through, by keyboard alone with scripts on (B6, CASE-FLOW; the owner's R109; ADR-146 Amendment 8; `CLAUDE.md`
// rule 13): each flow of `../caseFlowWalk.ts`, every control reached by Tab from where the page has focus and followed by Enter. No
// `page.mouse`, no `.click()`. `../scripts-off/case-flow.spec.ts` is the same flows with scripts off.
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

/** Tab until `target` has focus; fails if Tab never reaches it. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  const handle = await target.elementHandle();
  if (handle === null) throw new Error("the control to reach is not on the page");
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press("Tab");
    if (await handle.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("Tab never reached the control");
}

test.describe("the chosen case flows through, by keyboard", () => {
  for (const [name, flow] of FLOWS) {
    test(name, async ({ page }) => {
      await withCaseFlow(assets, async (base) => {
        await page.goto(`${base}/session/sign-in`);
        await flow(page, tabTo, base);
        await expect(page.getByRole("main")).toBeVisible();
      });
    });
  }
});
