// The GOV.UK tree's cases page with scripts switched off (slices GR1a and GR1d; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario CS13 and CS31): the same pages, the same stops in the same order, and each link and form still does what it says, because the
// page needs no script: a saved view is saved, shared and deleted by plain forms. `../keyboard/cases.spec.ts` is the same walk with
// scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ASKING_TAB_ORDER, CASE_TAB_ORDER, LIST_TAB_ORDER, VIEWS_TAB_ORDER, caseTabOrder, openCases, withCases } from "../casesServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the cases page with scripts switched off", () => {
  test("CO1: both pages are complete and their stops come in the same order", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base);
      await expect(page.getByRole("table", { name: "Your cases" }).getByRole("row")).toHaveCount(3);
      expect(await tabOrder(page)).toEqual(LIST_TAB_ORDER);
      await openCases(page, base, "/cases?case=k-harbour");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbour watch");
      await expect(page.getByText("A saved trend")).toBeVisible();
      expect(await caseTabOrder(page)).toEqual(VIEWS_TAB_ORDER);
      await openCases(page, base, "/cases?case=k-ferry");
      expect(await caseTabOrder(page)).toEqual(CASE_TAB_ORDER);
      await openCases(page, base, "/cases?case=k-harbour&delete=kv-night");
      expect(await caseTabOrder(page)).toEqual(ASKING_TAB_ORDER);
    });
  });

  test("CO2: a case's link and the ways back work by Enter with no script", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base);
      await page.getByRole("link", { name: "Ferry routes" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ferry routes");
      await expect(page.getByText("This case has no brief yet.")).toBeVisible();
      await page.getByRole("link", { name: "Back to your cases" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your cases");
    });
  });

  test("CO3: with no script a view is saved, shared and deleted by its forms, each saying what was done", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/cases?case=k-harbour");
      await page.getByRole("textbox", { name: "Name" }).focus();
      await page.keyboard.type("Spring arrivals");
      for (const typed of ["1", "3", "2026"]) {
        await page.keyboard.press("Tab");
        await page.keyboard.type(typed);
      }
      await page.getByRole("button", { name: "Save the view" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toHaveText("Your view was saved. Only you can see it until you share it with the case.");
      await page.getByRole("button", { name: /^Share with the case ?: Spring arrivals$/ }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toHaveText("Your view is now shared with the case.");
      await page.getByRole("link", { name: "Delete Spring arrivals" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Delete the view" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toHaveText("Your view was deleted. Nothing else was deleted with it.");
      await expect(page.getByRole("table", { name: "Saved views in this case" }).getByRole("rowheader")).toHaveText(["Night berths", "Shared manifests"]);
      // A window that ends before it starts is said with no script, against the end date.
      await page.getByRole("textbox", { name: "Name" }).focus();
      await page.keyboard.type("Backwards");
      for (const typed of ["2", "3", "2026", "1", "3", "2026"]) {
        await page.keyboard.press("Tab");
        await page.keyboard.type(typed);
      }
      await page.getByRole("button", { name: "Save the view" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert").getByRole("link", { name: "The end date must be the same as or after the start date" })).toBeVisible();
      await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("Backwards");
    });
  });
});
