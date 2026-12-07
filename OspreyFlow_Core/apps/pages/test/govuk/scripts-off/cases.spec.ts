// The GOV.UK tree's cases page with scripts switched off (slices GR1a, GR1e and GR1d; ADR-152 decision 6 and invariant I4; `CLAUDE.md`
// rule 13; scenario CS13, CS25 and CS60): the same pages, the same stops in the same order, and each link and form still does what it
// says, because the page needs no script. `../keyboard/cases.spec.ts` is the same walk with scripts on. New case (slice GR1b; scenario
// CS41): every field is shown and the form posts with no script. The saved views (slice GR1d): a view is saved, shared and deleted by
// plain forms. The settings page (slice GR1f1; scenario CS69): CO6 follows its link and walks it with no script. Changing what a case
// reads (slice GR1f3; scenario CS84): CO7 chooses a dataset and sends the change with no script.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { AUTHOR_CASE_TAB_ORDER, BEFORE_CONTENTS, CASE_TAB_ORDER, LIST_TAB_ORDER, SETTINGS_TAB_ORDER, caseTabOrder, openCases, tabFromTop, withCases } from "../casesServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the places in the header with scripts switched off (slice HM2; scenario FR33)", () => {
  test("PO1: Enter on Analyse networks in the header opens the cases list from a case's page, with no script", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/cases?case=k-harbour");
      // The place by its task name (H1); the banner under its own heading.
      await expect(page.locator(".app-context-bar__where")).toHaveText("Where you are: Analyse networks › , Harbour watch");
      await page.getByRole("navigation", { name: "Places" }).getByRole("link", { name: "Analyse networks" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases$`));
    });
  });
});

test.describe("the cases page with scripts switched off", () => {
  test("CO1: both pages are complete and their stops come in the same order", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base);
      await expect(page.getByRole("table", { name: "Your cases" }).getByRole("row")).toHaveCount(3);
      expect(await tabOrder(page)).toEqual(LIST_TAB_ORDER);
      await openCases(page, base, "/cases?case=k-harbour");
      // The case's page is About this case, its name the caption above the heading (R54).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Harbour watch");
      await expect(page.getByText("A saved trend")).toBeVisible();
      expect(await caseTabOrder(page)).toEqual(AUTHOR_CASE_TAB_ORDER);
    });
  });

  test("CO2: a case's link, its About this case and the ways back work by Enter with no script (R54)", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base);
      // The hidden words name the case: "About this case for Ferry routes" (the R54 review's W4).
      await page.getByRole("link", { name: "About this case for Ferry routes", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-ferry$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.getByText("This case has no brief yet.")).toBeVisible();
      await page.getByRole("link", { name: "Back to your cases" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your cases");
      // The case's name opens its graph (R54). Last, after the case's own page.
      await page.getByRole("link", { name: "Ferry routes", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=k-ferry$`));
    });
  });

  test("CO3: each of the contents' links works by Enter with no script, and a case with no step says so", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/cases?case=k-harbour");
      // The facts' part is Case details, the page itself About this case (R54).
      for (const [name, part] of [["Case details", "about"], ["Brief", "brief"]] as const) {
        await page.getByRole("link", { name, exact: true }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour#${part}$`));
        await expect(page.locator(":target")).toHaveText(name);
      }
      await page.getByRole("link", { name: "History", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour#history$`));
      await expect(page.locator(":target")).toHaveText("History");
      await page.getByRole("link", { name: "Save a view", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(":target")).toHaveText("Save a view of this case");
      await expect(page.getByRole("table", { name: "Changes to this case, in the order the case records them" }).getByRole("rowheader")).toHaveText(["Seeded", "Edited the brief"]);
      await openCases(page, base, "/cases?case=k-ferry");
      await expect(page.getByText("Nothing has changed in this case yet.")).toBeVisible();
      expect(await caseTabOrder(page)).toEqual(CASE_TAB_ORDER);
    });
  });

  test("CO4 (CS41): with no script every field of New case is shown, and a case is made", async ({ page }) => {
    await withCases(
      assets,
      async (base) => {
        await openCases(page, base);
        await page.getByRole("button", { name: "New case" }).focus();
        await page.keyboard.press("Enter");
        // R86: no field makes a dataset; the case names one of the unit's, chosen by Space.
        await expect(page.getByRole("textbox", { name: "Name of the new dataset" })).toHaveCount(0);
        await expect(page.getByRole("radio", { name: "Gate camera log" })).toBeVisible();
        await expect(page.getByRole("checkbox")).toHaveCount(3);
        await expect(page.getByText("With no box ticked: Bespoke POLE (the core model)")).toBeVisible();
        await page.getByRole("textbox", { name: "Case name" }).focus();
        await page.keyboard.type("No script");
        await page.getByRole("radio", { name: "Gate camera log" }).focus();
        await page.keyboard.press("Space");
        await page.getByRole("button", { name: "Create case" }).focus();
        await page.keyboard.press("Enter");
        // The case's page is About this case, its name the caption above the heading (R54).
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
        await expect(page.locator("[data-case-caption]")).toHaveText("No script");
        await expect(page.getByRole("alert")).toContainText("Case made.");
      },
      "creator",
    );
  });

  test("CO5 (CS60, CS126): with no script a view is saved by its form, the page says so, and its link opens the view", async ({ page }) => {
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
      await expect(page.getByRole("status")).toHaveText("Your view “Spring arrivals” was saved. Only you can see it. Open Spring arrivals");
      // No list, and no share or delete (FC1, C-0154 Q1 (a)).
      await expect(page.getByRole("table", { name: "Saved views in this case" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Share with the case/ })).toHaveCount(0);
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
      // The sentence's link opens the saved view's page by Enter, with no script.
      await openCases(page, base, "/cases?case=k-harbour");
      await page.getByRole("textbox", { name: "Name" }).focus();
      await page.keyboard.type("No script view");
      for (const typed of ["1", "3", "2026"]) {
        await page.keyboard.press("Tab");
        await page.keyboard.type(typed);
      }
      await page.getByRole("button", { name: "Save the view" }).focus();
      await page.keyboard.press("Enter");
      // Reached by Tab from the top, with no script, before the page's contents (S1).
      await expect(page.getByRole("status")).toContainText("“No script view” was saved");
      expect(await tabFromTop(page, "a: Open No script view")).toEqual(BEFORE_CONTENTS(AUTHOR_CASE_TAB_ORDER));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/views\\?case=k-harbour&view=[^&]+$`));
      await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Page not found");
    });
  });
  test("CO6 (CS69): with no script the settings page is whole, its link and its way back work by Enter, and its stops come in order", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/cases?case=k-harbour");
      await page.getByRole("link", { name: "Settings and access" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour&settings=1$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Case settings");
      // The prototype's screen: no domain models and no level here; who can work it, then the history.
      await expect(page.getByText("These come from the dataset's domain model, and change there, in Load data.")).toHaveCount(0);
      await expect(page.getByRole("main").getByText("Your level")).toHaveCount(0);
      await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText(["Who can work this case", "History"]);
      expect(await caseTabOrder(page)).toEqual(SETTINGS_TAB_ORDER);
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      // The way back opens the case's graph, which every reader of the case may open (the sweep, B8S1).
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=k-harbour$`));
      await expect(page.getByRole("heading", { level: 2, name: "Live graph: Harbour watch", exact: true })).toBeVisible();
    });
  });
  test("CO7 (CS84): with no script the change of what a case reads is chosen by Space and sent by Enter, and the page says what was done", async ({ page }) => {
    await withCases(
      assets,
      async (base) => {
        await openCases(page, base, "/cases?case=k-harbour&settings=1");
        await page.getByRole("radio", { name: "Gate camera log · ds-k-gate" }).focus();
        await page.keyboard.press("Space");
        await page.getByRole("button", { name: "Change the dataset" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("status")).toHaveText("This case now reads Gate camera log.");
        await expect(page.getByRole("radio", { name: "Gate camera log · ds-k-gate" })).toBeChecked();
      },
      "sharer",
    );
  });
  test("CO8 (CS64, R90, rule 13): Change name with no script: the link by Enter, the name replaced by keys, Save by Enter, said once; an emptied name is refused and its summary link reaches the field", async ({ page }) => {
    await withCases(
      assets,
      async (base) => {
        await openCases(page, base, "/cases?case=k-harbour&settings=1");
        await page.getByRole("link", { name: "Change name" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour&settings=1&edit=name$`));
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Change the case's name");
        const field = page.getByRole("textbox", { name: "Name" });
        await field.focus();
        await page.keyboard.press("ControlOrMeta+a");
        await page.keyboard.press("Delete");
        await page.keyboard.press("Tab");
        await expect(page.getByRole("button", { name: "Save" })).toBeFocused();
        await page.keyboard.press("Enter");
        // Refused in words, nothing sent: the summary's link takes the focus to the field.
        await expect(page.getByRole("alert")).toContainText("Enter the case's name");
        await page.getByRole("link", { name: "Enter the case's name" }).focus();
        await page.keyboard.press("Enter");
        await expect(field).toBeFocused();
        await page.keyboard.type("Harbour night watch");
        await page.keyboard.press("Tab");
        await expect(page.getByRole("button", { name: "Save" })).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour&settings=1$`));
        await expect(page.getByRole("status").filter({ hasText: "The case is now called Harbour night watch." })).toHaveCount(1);
      },
      "sharer",
    );
  });
});
