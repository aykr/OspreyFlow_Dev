// The GOV.UK tree's Ask & Chat page with scripts switched off (slice GA1a; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario AC14): the same page, whole, the same stops in the same order, and each link still does what it says, because the page needs
// no script. `../keyboard/ask.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { ASK_TAB_ORDER, CASE_PATH, openAsk, withAsk } from "../askServer.js";
import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the Ask & Chat page with scripts switched off", () => {
  test("AO1: every answer and its proposals are on the page, open, and the stops come in the same order", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await expect(page.getByRole("heading", { level: 2 })).toHaveCount(5);
      for (const words of ["The ledger names berth four [1].", "Answered by anthropic (claude-test)", "proposed by the model, not yet reviewed", "The model that answered was not recorded."]) {
        await expect(page.getByText(words).first()).toBeVisible();
      }
      expect(await tabOrder(page)).toEqual(ASK_TAB_ORDER);
    });
  });

  test("AO2: the way back to the case works by Enter with no script", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${CASE_PATH}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbour watch");
    });
  });
});
