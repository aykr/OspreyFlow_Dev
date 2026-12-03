// The GOV.UK tree's Ownership page by keyboard alone, with scripts on (slice GG4h; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario OW17). Its actions are the find form, each match's link and the threshold form, so the cases that prove it are each one end to
// end by keyboard: from the case's own page, Enter on its link opens the place; typing a name and Enter finds it; Enter on a match opens
// its trace; typing a threshold and Enter traces again at it; and each page's stops come in its own order, the skip link first, the
// tables with no stop of their own. No `page.mouse`, no `.click()`: a control is reached with `.focus()` where the tab order is proved by
// its own step, as GR1a's cases do. The service is started in the case for the `govuk` tree against fixture Conduits that refuse what
// the real routes refuse.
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

test.describe("the Ownership page with scripts", () => {
  test("OK1: from the case's page, Enter on its link opens the find form; typing a name and Enter finds it; the stops come in order", async ({ page }) => {
    await withOwnership(assets, async (base) => {
      await openCasePage(page, base);
      await page.getByRole("link", { name: "Ownership and due diligence in this case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/ownership\\?case=${CASE_ID}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ownership");
      expect(await tabOrder(page)).toEqual(FIND_TAB_ORDER);
      await page.getByLabel("Organisation, account or person").focus();
      await page.keyboard.type("Aegean");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/ownership\\?case=${CASE_ID}&q=Aegean$`));
      await expect(page.getByRole("heading", { name: "Matching entities" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Aegean Fiduciary Trust" })).toBeVisible();
      await expect(page.getByLabel("Organisation, account or person")).toHaveValue("Aegean");
      expect(await tabOrder(page)).toEqual(FOUND_TAB_ORDER);
    });
  });

  test("OK2: Enter on a match opens its trace; typing a threshold and Enter traces again at it; the stops come in order", async ({ page }) => {
    await withOwnership(assets, async (base) => {
      await openCasePage(page, base);
      await page.goto(`${base}/cases/ownership?case=${CASE_ID}&q=Aegean`);
      await page.getByRole("link", { name: "Aegean Fiduciary Trust" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/ownership\\?case=${CASE_ID}&node=n-trust&type=Organisation$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Aegean Fiduciary Trust");
      await expect(page.getByText("Beneficial owners at 25%: A. Petrov (100%)")).toBeVisible();
      expect(await tabOrder(page)).toEqual(ENTITY_TAB_ORDER);
      // Halcyon Shipping at 40: the field's own value replaced by typing, and the form sent by Enter.
      await page.goto(`${base}/cases/ownership?case=${CASE_ID}&node=n-halcyon&type=Organisation`);
      await expect(page.getByRole("table", { name: "Every owner and controller" }).getByRole("row")).toHaveCount(8);
      await page.getByLabel("Beneficial owner at (%)").focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("40");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/ownership\\?case=${CASE_ID}&node=n-halcyon&type=Organisation&threshold=40$`));
      await expect(page.getByText("Beneficial owners at 40%: A. Petrov (40%); Brook Vale (20%, possibly more); Cora Lind (0%, controls)")).toBeVisible();
      await expect(page.getByLabel("Beneficial owner at (%)")).toHaveValue("40");
    });
  });

  test("OK3: a threshold out of bounds is said in the error summary; Enter on its link reaches the field; the way back opens the case", async ({ page }) => {
    await withOwnership(assets, async (base) => {
      await openCasePage(page, base);
      await page.goto(`${base}/cases/ownership?case=${CASE_ID}&node=n-halcyon&type=Organisation&threshold=150`);
      const summary = page.getByRole("alert");
      await expect(summary).toContainText("The threshold is a percentage above 0 and at most 100.");
      await summary.getByRole("link").focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#threshold$/);
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=${CASE_ID}$`));
      // The case's page is About this case, its name the caption above the heading (R54).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Harbour watch");
    });
  });
});
