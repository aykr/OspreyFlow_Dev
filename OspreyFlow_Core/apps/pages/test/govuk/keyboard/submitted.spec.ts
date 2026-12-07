// The Submitted data tab by keyboard alone, with scripts on (FC11 step 3b; `CLAUDE.md` rule 13; scenario SD). Every action on the page
// is proved end to end by keys: a state's link opens its rows; *Verify* opens the page that asks; the reason is typed and *Verify*
// verifies it, back on the list, which says so; *Cancel* goes back and sends nothing. No `page.mouse`, no `.click()`.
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

test.describe("the Submitted data tab with scripts", () => {
  test("SK1: Enter on a state opens its rows; Enter on All opens every row again", async ({ page }) => {
    await withSubmitted(assets, async (base) => {
      await openSubmitted(page, base);
      await page.getByRole("link", { name: "Verified (1)" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("table", { name: "Submitted items" }).getByRole("rowheader")).toHaveText([/Visit log 21 March/]);
      await page.getByRole("link", { name: "All (3)" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("table", { name: "Submitted items" }).getByRole("rowheader")).toHaveCount(3);
    });
  });

  test("SK2: Enter on Verify opens the page that asks; the reason typed and Enter on Verify verifies it, the list saying so", async ({ page }) => {
    await withSubmitted(assets, async (base) => {
      await openSubmitted(page, base);
      await page.getByRole("link", { name: "Verify SIM card 1930" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Verify SIM card 1930");
      await page.getByRole("textbox", { name: "Why you are verifying it" }).focus();
      await page.keyboard.type("Matches the search log for 14 March.");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Verify" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toContainText("SIM card 1930 is verified.");
      await expect(page.getByRole("link", { name: "Verify SIM card 1930" })).toHaveCount(0);
    });
  });

  test("SK3: with no reason, Enter on Verify says the problem and keeps the box; Enter on Cancel goes back and sends nothing", async ({ page }) => {
    await withSubmitted(assets, async (base) => {
      await openSubmitted(page, base, "&verify=w-alex");
      await page.getByRole("button", { name: "Verify" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Say why you are verifying it");
      await expect(page.getByRole("textbox", { name: "Why you are verifying it" })).toBeVisible();
      await page.getByRole("link", { name: "Cancel" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("link", { name: "Verify SIM card 1930" })).toBeVisible();
      // The reader's own item is not theirs to verify, and says so.
      await expect(page.getByRole("table", { name: "Submitted items" })).toContainText("Another analyst verifies it");
    });
  });
});
