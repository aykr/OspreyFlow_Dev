// The Submitted data tab with scripts switched off (FC11 step 3b; ADR-152 decision 7; scenario SD): every action works by Enter on the
// server's own links and form, with no script.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openSubmitted, withSubmitted } from "../submittedServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the Submitted data tab with scripts switched off", () => {
  test("SO1: a state's link, Verify, the reason and the post all work with no script, the list saying it is verified", async ({ page }) => {
    await withSubmitted(assets, async (base) => {
      await openSubmitted(page, base);
      await page.getByRole("link", { name: "Added (2)" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("table", { name: "Submitted items" }).getByRole("rowheader")).toHaveCount(2);
      await page.getByRole("link", { name: "Verify SIM card 1930" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("textbox", { name: "Why you are verifying it" }).fill("Matches the search log.");
      await page.getByRole("button", { name: "Verify" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toContainText("SIM card 1930 is verified.");
    });
  });
});
