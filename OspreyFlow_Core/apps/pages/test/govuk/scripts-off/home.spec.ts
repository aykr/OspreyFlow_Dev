// The GOV.UK Home with scripts switched off (slice HM1; ADR-152 decision 6 and invariant I4; scenario HO9): the same page, and its
// cards' links still open their places by Enter, because the page needs no script.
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
test.use({ javaScriptEnabled: false });

test.describe("the GOV.UK Home with scripts switched off", () => {
  test("HO1-off: the Glass's card opens the cases list by Enter, with no script", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/");
      const card = page.getByRole("main").getByRole("heading", { level: 2, name: "The Glass" }).getByRole("link");
      await card.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases$`));
    });
  });
});
