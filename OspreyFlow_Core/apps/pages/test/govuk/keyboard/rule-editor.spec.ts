// The rule editor, step 1, by keyboard alone with scripts on (B6, RULE-ED; the owner's R113; ADR-146 Amendment 9; `CLAUDE.md`
// rule 13): each flow of `../ruleEditorWalk.ts`, every control reached by Tab from where the page has focus and followed by Enter. No
// `page.mouse`, no `.click()`. `../scripts-off/rule-editor.spec.ts` is the same flows with scripts off.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { EDITOR_FLOWS, withMode } from "../ruleEditorWalk.js";
import { withRecording } from "../caseFlowServer.js";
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

test.describe("the rule editor (R113, step 1), by keyboard", () => {
  for (const [name, world, flow] of EDITOR_FLOWS) {
    test(name, async ({ page }) => {
      await withRecording(assets, world, async (base, conduit) => {
        await page.goto(`${base}/session/sign-in`);
        await flow(page, withMode(tabTo, true), base, conduit);
        await expect(page.getByRole("main")).toBeVisible();
      });
    });
  }
});
