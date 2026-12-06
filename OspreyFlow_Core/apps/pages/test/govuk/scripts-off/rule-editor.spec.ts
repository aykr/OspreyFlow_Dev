// The rule editor, step 1 with scripts switched off (B6, RULE-ED; the owner's R113; ADR-146 Amendment 9; ADR-152 decision 6 and
// invariant I4; `CLAUDE.md` rule 13): each flow of `../ruleEditorWalk.ts` on plain links and GET forms, every control focused and followed
// by Enter. `../keyboard/rule-editor.spec.ts` is the same flows with scripts on.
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
test.use({ javaScriptEnabled: false });

const focus = async (_page: Page, target: Locator): Promise<void> => target.focus();

test.describe("the rule editor (R113, step 1), with scripts switched off", () => {
  for (const [name, world, flow] of EDITOR_FLOWS) {
    test(name, async ({ page }) => {
      await withRecording(assets, world, async (base, conduit) => {
        await page.goto(`${base}/session/sign-in`);
        await flow(page, withMode(focus, false), base, conduit);
        await expect(page.getByRole("main")).toBeVisible();
      });
    });
  }
});
