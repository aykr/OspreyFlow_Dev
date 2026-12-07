// Review submitted data with scripts switched off (FC11 step 4; ADR-152 decision 7; scenario RV): every action works by Enter on the
// server's own links and forms, with no script: the dry run and the merge, and a rejection with its reason.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openReview, withReview } from "../reviewSubmittedServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("Review submitted data with scripts switched off", () => {
  test("RO1: a box, the dry run and Merge all work with no script, the queue saying it is merged", async ({ page }) => {
    await withReview(assets, async (base) => {
      await openReview(page, base);
      await page.getByRole("checkbox", { name: "Choose SIM card 8812" }).check();
      await page.getByRole("button", { name: "Dry run the chosen items" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Nothing has been merged yet.")).toBeVisible();
      await page.getByRole("button", { name: "Merge 1 into the dataset" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert").filter({ hasText: "1 merged into" })).toContainText("as load L-0457");
    });
  });

  test("RO2: Reject, the reason and the post work with no script, the queue saying it is rejected", async ({ page }) => {
    await withReview(assets, async (base) => {
      await openReview(page, base);
      await page.getByRole("link", { name: "Reject SIM card 1930" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("textbox", { name: "Why it can't be merged" }).fill("Already loaded from the prison register.");
      await page.getByRole("button", { name: "Reject", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert").filter({ hasText: "is rejected" })).toContainText("SIM card 1930 is rejected.");
    });
  });
});
