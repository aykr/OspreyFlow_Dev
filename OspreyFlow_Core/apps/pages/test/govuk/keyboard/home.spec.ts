// The GOV.UK Home by keyboard alone, with scripts on (slice HM1; `CLAUDE.md` rule 13; scenario HO9): each card's way in is a link,
// reached by focus and opened by Enter, and each recent case's link opens its page. No `page.mouse`, no `.click()`. The service is
// started in the case for the `govuk` tree against the cases fixture Conduit, which answers the person's rights and cases.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openCases, withCases } from "../casesServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the GOV.UK Home with scripts", () => {
  test("HK1: Enter on the Glass's card opens the cases list; Enter on a recent case opens its page", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
      const card = page.getByRole("main").getByRole("heading", { level: 2, name: "The Glass" }).getByRole("link");
      await card.focus();
      await expect(card).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases$`));
      await openCases(page, base, "/");
      const recent = page.getByRole("table").getByRole("link").first();
      await recent.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=`));
    });
  });
});
