// The GOV.UK tree's Ask & Chat page by keyboard alone, with scripts on (slice GA1a; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario AC13). The page is read-only and its only actions are links, so the cases that prove it are the tab order through the page
// (every stop a native one, in the page's own order, the skip link first, the conversation adding no stop) and that each link does what
// it says when activated by Enter: the way back to the case opens the case's own page, and Home is Home. No `page.mouse`, no
// `.click()`. The service is started in the case for the `govuk` tree against fixtures that refuse what the real routes refuse.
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

test.describe("the Ask & Chat page with scripts", () => {
  test("AK1: Tab reaches the skip link, the sign-out and the two ways back, in the page's order; the conversation adds no stop", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ask & Chat");
      await expect(page.getByRole("heading", { level: 2 })).toHaveCount(5);
      expect(await tabOrder(page)).toEqual(ASK_TAB_ORDER);
    });
  });

  test("AK2: the skip link goes to the main landmark; Enter on the way back opens the case's page, and Home is Home", async ({ page }) => {
    await withAsk(assets, async (base) => {
      await openAsk(page, base);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}${CASE_PATH}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbour watch");
      await openAsk(page, base);
      await page.getByRole("link", { name: "Back to Home" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    });
  });
});
