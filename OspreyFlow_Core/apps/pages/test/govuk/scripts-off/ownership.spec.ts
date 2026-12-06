// The GOV.UK tree's Ownership page with scripts switched off (slice GG4h; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario OW17): the same pages, the same stops in the same order, and each form and link still does what it says, because the page needs
// no script: its two forms are plain GET forms. `../keyboard/ownership.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
// Told apart by the element, not its words: the case bar's words box and the find form's are both "input: " (0.7.5 batch 8).
import { patternTabOrder as tabOrder } from "../patternsServer.js";
import type { Assets } from "../helpServer.js";
import { CASE_ID, ENTITY_TAB_ORDER, FIND_TAB_ORDER, FOUND_TAB_ORDER, openCasePage, withOwnership } from "../ownershipServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the Ownership page with scripts switched off", () => {
  test("OO1: the case's link, the find form and a match's link each work by keyboard with no script, and the stops come in order", async ({ page }) => {
    await withOwnership(assets, async (base) => {
      await openCasePage(page, base);
      await page.getByRole("link", { name: "Ownership and due diligence in this case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ownership");
      expect(await tabOrder(page)).toEqual(FIND_TAB_ORDER);
      await page.getByLabel("Organisation, account or person").focus();
      await page.keyboard.type("Aegean");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/ownership\\?case=${CASE_ID}&q=Aegean$`));
      expect(await tabOrder(page)).toEqual(FOUND_TAB_ORDER);
      await page.getByRole("link", { name: "Aegean Fiduciary Trust" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Aegean Fiduciary Trust");
      expect(await tabOrder(page)).toEqual(ENTITY_TAB_ORDER);
    });
  });

  test("OO2: the threshold form traces again at the typed threshold with no script, and the way back opens the case", async ({ page }) => {
    await withOwnership(assets, async (base) => {
      await openCasePage(page, base);
      await page.goto(`${base}/cases/ownership?case=${CASE_ID}&node=n-halcyon&type=Organisation`);
      await expect(page.getByRole("table", { name: "Every owner and controller" }).getByRole("row")).toHaveCount(8);
      await expect(page.getByRole("table", { name: "Verifying documents" }).getByRole("row")).toHaveCount(3);
      await page.getByLabel("Beneficial owner at (%)").focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("40");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`threshold=40$`));
      await expect(page.getByText("Beneficial owners at 40%: A. Petrov (40%); Brook Vale (20%, possibly more); Cora Lind (0%, controls)")).toBeVisible();
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      // The way back opens the case's graph, which every reader of the case may open (the R54 fixes' review, N3).
      await expect(page).toHaveURL(new RegExp(`/cases/graph\\?case=${CASE_ID}$`));
      await expect(page.getByRole("heading", { level: 2, name: "Live graph: Harbour watch", exact: true })).toBeVisible();
    });
  });
});
