// The GOV.UK tree's cases page by keyboard alone, with scripts on (slices GR1a and GR1d; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario CS12 and CS31). The list's only actions are links, so the cases that prove it are the tab order through each page (every
// stop a native one, in the page's own order, the skip link first, the table with no stop of its own) and that each link does what it
// says when activated by Enter: a case's name opens its page, the way back returns to the list, Home is Home. A case's saved views add
// forms (slice GR1d): CK4 to CK6 save a view, share one and delete one by keyboard (Tab, typing and Enter; a control is reached with
// `.focus()` where the tab order is proved by its own step, as GR1a's cases do), each ending on the case's page with the sentence that
// says what was done. No `page.mouse`, no `.click()`. The service is started in the case for the `govuk` tree
// against a fixture Conduit that refuses what the real routes refuse.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ASKING_TAB_ORDER, LIST_TAB_ORDER, VIEWS_TAB_ORDER, caseTabOrder, openCases, withCases } from "../casesServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the cases page with scripts", () => {
  test("CK1: Tab reaches the skip link, the sign-out, each case's link and the way back, in the page's order; the table adds no stop", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your cases");
      await expect(page.getByRole("table", { name: "Your cases" }).getByRole("row")).toHaveCount(3);
      expect(await tabOrder(page)).toEqual(LIST_TAB_ORDER);
    });
  });

  test("CK2: Enter on a case's name opens its page; its stops come in order; Enter on the way back returns to the list, and Home is Home", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      await page.getByRole("link", { name: "Harbour watch" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbour watch");
      await expect(page.getByText("Which vessels berth after dark?")).toBeVisible();
      expect(await caseTabOrder(page)).toEqual(VIEWS_TAB_ORDER);
      await page.getByRole("link", { name: "Back to your cases" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases$`));
      await page.getByRole("link", { name: "Back to Home" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    });
  });

  test("CK3: the landmarks are there, and the cases are a table a reader can move through by its headers", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base);
      await expect(page.getByRole("banner")).toHaveCount(1);
      await expect(page.getByRole("main")).toHaveCount(1);
      const table = page.getByRole("table", { name: "Your cases" });
      await expect(table.getByRole("columnheader")).toHaveText(["Case", "Your level", "Domains", "Datasets", "Made"]);
      await expect(table.getByRole("rowheader")).toHaveText(["Harbour watch", /^Ferry routes\s*You closed this case's tab$/]);
    });
  });
});

test.describe("a case's saved views with scripts", () => {
  test("CK4: Tab and typing fill the save form, Enter saves the view, and the case's page says so and lists it", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/cases?case=k-harbour");
      await page.getByRole("link", { name: "See this case's drawing boards" }).focus();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
      await page.keyboard.type("Spring arrivals");
      for (const typed of ["1", "3", "2026", "30", "4", "2026"]) {
        await page.keyboard.press("Tab");
        await page.keyboard.type(typed);
      }
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Save the view" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour$`));
      await expect(page.getByRole("status")).toHaveText("Your view was saved. Only you can see it until you share it with the case.");
      const table = page.getByRole("table", { name: "Saved views in this case" });
      await expect(table.getByRole("rowheader")).toHaveText(["Night berths", "Shared manifests", "Spring arrivals"]);
      // A wrong form is said in a summary, each problem a link to its field.
      await page.getByRole("textbox", { name: "Name" }).focus();
      await page.getByRole("button", { name: "Save the view" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("There is a problem");
      await expect(page.getByRole("alert").getByRole("link", { name: "Enter a name for the view" })).toBeVisible();
      await expect(page.getByRole("alert").getByRole("link", { name: "Enter a start date, an end date, or both" })).toBeVisible();
    });
  });

  test("CK5: Enter on Share with the case shares the person's own view, and its row then says so", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/cases?case=k-harbour");
      expect(await caseTabOrder(page)).toEqual(VIEWS_TAB_ORDER);
      await page.getByRole("button", { name: /^Share with the case ?: Night berths$/ }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour$`));
      await expect(page.getByRole("status")).toHaveText("Your view is now shared with the case.");
      const row = page.getByRole("table", { name: "Saved views in this case" }).getByRole("row", { name: /Night berths/ });
      await expect(row.getByRole("cell").first()).toHaveText("Shared with the case");
      await expect(page.getByRole("button", { name: /Share with the case/ })).toHaveCount(0);
    });
  });

  test("CK6: Enter on Delete asks first; Enter on its button deletes the view; the way back changes nothing", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/cases?case=k-harbour");
      await page.getByRole("link", { name: "Delete Night berths" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour&delete=kv-night$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Delete the view “Night berths”?");
      expect(await caseTabOrder(page)).toEqual(ASKING_TAB_ORDER);
      // The way back first: nothing is deleted.
      await page.getByRole("link", { name: "No, go back to the case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("table", { name: "Saved views in this case" }).getByRole("rowheader")).toHaveText(["Night berths", "Shared manifests"]);
      await page.getByRole("link", { name: "Delete Night berths" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Delete the view" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour$`));
      await expect(page.getByRole("status")).toHaveText("Your view was deleted. Nothing else was deleted with it.");
      await expect(page.getByRole("table", { name: "Saved views in this case" }).getByRole("rowheader")).toHaveText(["Shared manifests"]);
    });
  });
});
