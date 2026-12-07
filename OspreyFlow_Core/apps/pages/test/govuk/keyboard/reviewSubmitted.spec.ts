// Review submitted data by keyboard alone, with scripts on (FC11 step 4; `CLAUDE.md` rule 13; scenario RV). Every action on the page is
// proved end to end by keys: a box is chosen and the dry run's button asks, the dry run's page offers Merge, which merges, the queue
// saying so; *Back* returns and sends nothing; *Reject* opens the page that asks, a missing reason is said with the box kept, a reason
// rejects, the queue saying so; with nothing chosen the dry run says so. No `page.mouse`, no `.click()`.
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

test.describe("Review submitted data with scripts", () => {
  test("RK1: Space chooses an item, Enter on the dry run asks, Enter on Merge merges it, the queue saying so", async ({ page }) => {
    await withReview(assets, async (base) => {
      await openReview(page, base);
      await page.getByRole("checkbox", { name: "Choose SIM card 8812" }).focus();
      await page.keyboard.press("Space");
      await expect(page.getByRole("checkbox", { name: "Choose SIM card 8812" })).toBeChecked();
      await page.getByRole("button", { name: "Dry run the chosen items" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "Dry run" })).toBeVisible();
      await expect(page.getByText("Nothing has been merged yet.")).toBeVisible();
      await page.getByRole("button", { name: "Merge 1 into the dataset" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert").filter({ hasText: "1 merged into" })).toContainText("as load L-0457");
      await expect(page.getByRole("checkbox", { name: "Choose SIM card 8812" })).toHaveCount(0);
      await expect(page.getByRole("checkbox", { name: "Choose SIM card 1930" })).toBeVisible();
    });
  });

  test("RK2: Enter on Back leaves the dry run and sends nothing; with nothing chosen Enter on the dry run says so", async ({ page }) => {
    await withReview(assets, async (base) => {
      await openReview(page, base);
      await page.getByRole("button", { name: "Dry run the chosen items" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert").filter({ hasText: "Choose at least one item to merge" })).toBeVisible();
      await page.getByRole("checkbox", { name: "Choose SIM card 1930" }).focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Dry run the chosen items" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("link", { name: "Back" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("checkbox", { name: "Choose SIM card 1930" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Dry run" })).toHaveCount(0);
    });
  });

  test("RK3: Enter on Reject opens the page that asks; with no reason Enter says so and keeps the box; a reason rejects, the queue saying so", async ({ page }) => {
    await withReview(assets, async (base) => {
      await openReview(page, base);
      await page.getByRole("link", { name: "Reject SIM card 1930" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "Reject SIM card 1930" })).toBeVisible();
      await page.getByRole("button", { name: "Reject", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert").filter({ hasText: "Give a reason: the analysts see it" })).toBeVisible();
      await page.getByRole("textbox", { name: "Why it can't be merged" }).focus();
      await page.keyboard.type("Already loaded from the prison register.");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Reject", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert").filter({ hasText: "is rejected" })).toContainText("SIM card 1930 is rejected. Priya Shah sees your reason in the case.");
      await expect(page.getByRole("link", { name: "Reject SIM card 1930" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Reject SIM card 8812" })).toBeVisible();
    });
  });

  test("RK4: Enter on Cancel leaves the asking page and rejects nothing", async ({ page }) => {
    await withReview(assets, async (base) => {
      await openReview(page, base);
      await page.getByRole("link", { name: "Reject SIM card 8812" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("link", { name: "Cancel" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("link", { name: "Reject SIM card 8812" })).toBeVisible();
      // The reader's own item has neither a box nor Reject, and says so.
      await expect(page.getByRole("table")).toContainText("You added or verified it");
    });
  });
});
