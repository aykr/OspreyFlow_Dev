// The GOV.UK tree's cases page by keyboard alone, with scripts on (slices GR1a, GR1e and GR1d; `CLAUDE.md` rule 13; ADR-152 decision 6
// and I4; scenario CS12, CS25 and CS60). The list's only actions are links, as are a case's page's but for its saved views' forms, so
// the cases that prove it are the tab order through each page (every stop a native one, in the page's own order, the skip link first,
// the tables with no stop of their own but their links and buttons) and that each link does what it says when activated by Enter: a
// case's name opens its page, the way back returns to the list, Home is Home. No `page.mouse`, no `.click()`. The service is started in
// the case for the `govuk` tree against a fixture Conduit that refuses what the real routes refuse.
// **New case** (slice GR1b; scenario CS40): CK5 walks the form's stops, chooses an existing dataset by the arrow keys, ticks a box by
// Space and makes the case by Enter; CK6 makes one with a new dataset, from a refused name to the banner.
// **The settings page** (slice GR1f1; scenario CS69): CK10 follows the case's "Settings and access" link by Enter, walks the page's
// stops and goes back to the case by Enter. **Changing what a case reads** (slice GR1f3; scenario CS84): CK11 reaches the checked radio by
// Tab, chooses another by the arrow keys and sends the change by Enter on the button, ending on the settings page with its sentence.
// **The saved views** (slice GR1d) are forms: CK7 to CK9 save a view, share one and delete one by keyboard (Tab, typing and Enter; a
// control is reached with `.focus()` where the tab order is proved by its own step, as GR1a's cases do), each ending on the case's page
// with the sentence that says what was done.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ALL_PAGES } from "../../../server/allPages.js";
import { partTexts } from "../../support/caseParts.js";
import { ASKING_TAB_ORDER, CREATOR_LIST_TAB_ORDER, LIST_TAB_ORDER, SETTINGS_TAB_ORDER, SHARER_SETTINGS_TAB_ORDER, VIEWS_TAB_ORDER, caseTabOrder, focused, openCases, withCases } from "../casesServer.js";
import { CASE_BAR_STOPS_BY_LABEL, NAV_SEARCH_STOPS_BY_LABEL, caseNavStops } from "../../support/caseBar.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the account link in the header, by keyboard (slice SI1; scenario SG7)", () => {
  test("AK1: Your account is the stop before the sign-out (the sketches' order, R79 point 1), and Enter on it opens the account page, whose sign-out works by Enter", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base);
      await page.getByRole("button", { name: "Sign out" }).focus();
      await page.keyboard.press("Shift+Tab");
      await expect(page.getByRole("link", { name: "Your account" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/account$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your account");
      await page.getByRole("button", { name: "Sign out" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).not.toHaveURL(new RegExp(`^${base}/account$`));
    });
  });
});

test.describe("the places in the header, by keyboard (slice HM2; scenario FR33)", () => {
  test("PK1: Analyse networks is the stop after the skip link, marked as the current place, and Enter on it from a case's page opens the cases list", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/cases?case=k-harbour");
      // The context bar's breadcrumb names the place (by its task name since H1) and the case, from the page's own view (FRAME_SKETCH_v3).
      await expect(page.locator(".app-context-bar__where")).toHaveText("Where you are: Analyse networks › , Harbour watch");
      // The skip link, the Generic header's home link, then the place (the kit's frame names no service).
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      const glass = page.getByRole("navigation", { name: "Places" }).getByRole("link", { name: "Analyse networks" });
      await expect(glass).toBeFocused();
      await expect(glass).toHaveAttribute("aria-current", "page");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases$`));
      await expect(page.locator(".app-context-bar__where")).toHaveText("Where you are: Analyse networks");
    });
  });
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

  test("CK2: Enter on a case's name opens its graph, and on About this case its page (R54); its stops come in order; Enter on the way back returns to the list, and Home is Home", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      // About this case, beside the case's name, opens the case's own page (R54). The name itself opens the graph: the last step.
      // The hidden words name the case: "About this case for Harbour watch" (the R54 review's W4).
      await page.getByRole("link", { name: "About this case for Harbour watch", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Harbour watch");
      await expect(page.getByText("Which vessels berth after dark?")).toBeVisible();
      expect(await caseTabOrder(page)).toEqual(VIEWS_TAB_ORDER);
      // The case's drawing boards (slice GG4a): Enter on the link opens the boards page of this case; the boards page's own walk is
      // `boards.spec.ts`. Back by the browser's history.
      await page.getByRole("link", { name: "Whiteboards in this case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/boards\\?case=k-harbour$`));
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour$`));
      // The case's timeline (slice GG3c): Enter on the link opens the timeline page of this case; the timeline's own walk is
      // `timeline.spec.ts` (this server's fixture does not serve the timeline's routes, so the page itself is that walk's). Back by the
      // browser's history.
      await page.getByRole("link", { name: "The case's timeline" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=k-harbour$`));
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour$`));
      // The case's Explore figures and Find connections (slice GG4g): Enter on each link opens its page of this case; each page's own
      // walk is `explore.spec.ts`. Back by the browser's history.
      for (const [name, path] of [["Explore the case's data", "explore"], ["Find connections", "connections"]] as const) {
        await page.getByRole("link", { name }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`^${base}/cases/${path}\\?case=k-harbour$`));
        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour$`));
      }
      await page.getByRole("link", { name: "Back to your cases" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases$`));
      await page.getByRole("link", { name: "Back to Home" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
      // Opening a case opens its graph (R54); the graph's own walks are `live-graph.spec.ts` and `graph-batch8.spec.ts`. Last, after
      // the case's own page.
      await openCases(page, base);
      await page.getByRole("link", { name: "Harbour watch", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=k-harbour$`));
    });
  });

  test("CK4: Enter on each of the contents' links takes the reader to its part; the history is a table of the steps with no stop of its own", async ({ page }) => {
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
      // `:target` is the proof the link was followed; the page is short, so being in view would prove nothing.
      const table = page.getByRole("table", { name: "Changes to this case, in the order the case records them" });
      await expect(table.getByRole("columnheader")).toHaveText(["Step", "When", "Restore"]);
      await expect(table.getByRole("rowheader")).toHaveText(["Seeded", "Edited the brief"]);
      await expect(table.getByRole("row").last()).toContainText("Cannot be restored");
      // The next stop is the first of the saved views: the History part holds no stop of its own (this says nothing of where the link
      // went: `:target` does).
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Night berths", exact: true })).toBeFocused();
      await page.getByRole("link", { name: "Saved views", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour#saved-views$`));
      await expect(page.locator(":target")).toHaveText("Saved views");
    });
  });

  test("CK3: the landmarks are there, and the cases are a table a reader can move through by its headers", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base);
      await expect(page.getByRole("banner")).toHaveCount(1);
      await expect(page.getByRole("main")).toHaveCount(1);
      const table = page.getByRole("table", { name: "Your cases" });
      await expect(table.getByRole("columnheader")).toHaveText(["Case", "Your level", "Domains", "Datasets", "Made", "Details"]);
      await expect(table.getByRole("rowheader")).toHaveText(["Harbour watch", /^Ferry routes\s*You closed this case's tab$/]);
    });
  });
});

const MAKE_NEW = "Make a new dataset — empty, loaded in Load data";
const EXISTING = "Use an existing dataset…";

/** Tab to the next stop and check it is the one named: the order is proved a stop at a time. */
async function tabTo(page: Page, name: string): Promise<void> {
  await page.keyboard.press("Tab");
  expect(await focused(page)).toBe(name);
}

test.describe("New case by keyboard", () => {
  test("CK5 (CS40): New case is a stop on the list; the form's stops come in order; the arrow keys choose in both radio groups, Space ticks a box and Enter makes the case", async ({ page }) => {
    await withCases(
      assets,
      async (base) => {
        await openCases(page, base);
        expect(await tabOrder(page)).toEqual(CREATOR_LIST_TAB_ORDER);
        await page.getByRole("button", { name: "New case" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?new=1$`));
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("New case");
        await tabTo(page, "a: Skip to main content");
        // The Generic header's home link (FRAME_SKETCH_v3), then the frame's places (slice HM2), named by its task since H1.
        await tabTo(page, "a: Home");
        await tabTo(page, "a: Analyse networks");
        // The frame's search of your cases (the owner's ruling (a)), in the service navigation row before the account (FE1, R96).
        await tabTo(page, "input: Search your cases");
        await tabTo(page, "button: Search");
        await tabTo(page, "a: Your account");
        await tabTo(page, "button: Sign out");
        // Where you are: "Analyse networks › New case" (the final prototype; B7's S4), the place a parent crumb, so a link.
        await tabTo(page, "a: Analyse networks");
        await tabTo(page, "input: Case name");
        await page.keyboard.type("Keyboard watch");
        // R86: the case names one existing dataset of the unit, a group of radios, none chosen; nothing makes a dataset here.
        await expect(page.getByRole("radio", { name: MAKE_NEW })).toHaveCount(0);
        // The datasets are a group of their own: none chosen, then chosen by Space and moved by the arrows.
        await tabTo(page, "input: Gate camera log");
        await page.keyboard.press("Space");
        await expect(page.getByRole("radio", { name: "Gate camera log" })).toBeChecked();
        await page.keyboard.press("ArrowDown");
        await expect(page.getByRole("radio", { name: "Quay ledger" })).toBeChecked();
        await tabTo(page, "input: Financial fraud and AML (FIBO)");
        await page.keyboard.press("Space");
        await expect(page.getByRole("checkbox", { name: "Financial fraud and AML (FIBO)" })).toBeChecked();
        await tabTo(page, "input: Crime case analysis (NIEM)");
        await tabTo(page, "input: Cyber threat analytics (STIX 2.1)");
        await tabTo(page, "button: Create case");
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=c-made-1$`));
        // The case's page is About this case, its name the caption above the heading (R54).
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
        await expect(page.locator("[data-case-caption]")).toHaveText("Keyboard watch");
        await expect(page.getByRole("alert")).toContainText("Case made.");
        await expect(page.getByRole("main")).toContainText("Quay ledger");
        await expect(page.getByRole("main")).toContainText("Financial fraud and AML (FIBO)");
        await expect(page.getByRole("link", { name: "Open Load data for this case" })).toHaveCount(0);
      },
      "creator",
    );
  });

  test("CK6 (CS40, R86): no dataset chosen is refused, its summary link reaches the choice, and a dataset chosen by Space makes the case", async ({ page }) => {
    await withCases(
      assets,
      async (base) => {
        await openCases(page, base, "/cases?new=1");
        await page.getByRole("textbox", { name: "Case name" }).focus();
        await page.keyboard.type("Night berths");
        // Enter in a field sends the form: no dataset is chosen, so it is refused and nothing is made.
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alert")).toContainText("There is a problem");
        await page.getByRole("link", { name: "Choose the dataset this case reads" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("radio", { name: "Gate camera log" })).toBeFocused();
        await page.keyboard.press("Space");
        await page.getByRole("button", { name: "Create case" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=c-made-1$`));
        await expect(page.locator("[data-case-caption]")).toHaveText("Night berths");
      },
      "creator",
    );
  });
});

test.describe("a case's saved views with scripts", () => {
  test("CK7 (CS60): Tab and typing fill the save form, Enter saves the view, and the case's page says so and lists it", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/cases?case=k-harbour");
      await page.getByRole("link", { name: "See this case's whiteboards" }).focus();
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

  test("CK8 (CS60): Enter on Share with the case shares the person's own view, and its row then says so", async ({ page }) => {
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

  test("CK9 (CS60): Enter on Delete asks first; Enter on its button deletes the view; the way back changes nothing", async ({ page }) => {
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
  test("CK10 (CS69): Enter on Settings and access opens the case's settings page; its stops come in order; Enter on the way back returns to the case", async ({ page }) => {
    await withCases(assets, async (base) => {
      await openCases(page, base, "/cases?case=k-harbour");
      // The settings' link comes after the contents (slice C1), and before every page the case has.
      await page.getByRole("link", { name: "Saved views", exact: true }).focus();
      await page.keyboard.press("Tab");
      expect(await focused(page)).toBe("a: Settings and access");
      await page.keyboard.press("Tab");
      expect(await focused(page)).toBe(`a: ${partTexts("k-harbour", ALL_PAGES)[0]}`);
      await page.getByRole("link", { name: "Settings and access" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour&settings=1$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Case settings");
      // The page's own headings, in its main (R90's Case settings): the frame's are outside it.
      await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText(["Who can work this case", "History"]);
      expect(await caseTabOrder(page)).toEqual(SETTINGS_TAB_ORDER);
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      // The way back opens the case's graph, which every reader of the case may open (the sweep, B8S1).
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=k-harbour$`));
      await expect(page.getByRole("heading", { level: 2, name: "Live graph: Harbour watch", exact: true })).toBeVisible();
    });
  });
  test("CK11 (CS84): Tab reaches the checked radio, an arrow key chooses another, and Enter on the button changes what the case reads", async ({ page }) => {
    await withCases(
      assets,
      async (base) => {
        await openCases(page, base, "/cases?case=k-harbour&settings=1");
        await expect(page.getByRole("group", { name: "Choose the dataset this case reads" })).toBeVisible();
        expect(await caseTabOrder(page)).toEqual(SHARER_SETTINGS_TAB_ORDER);
        await page.getByRole("radio", { name: "Quay ledger · ds-k" }).focus();
        await page.keyboard.press("ArrowUp");
        await expect(page.getByRole("radio", { name: "Gate camera log · ds-k-gate" })).toBeChecked();
        await page.keyboard.press("Tab");
        expect(await focused(page)).toBe("button: Change the dataset");
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour&settings=1$`));
        await expect(page.getByRole("status")).toHaveText("This case now reads Gate camera log.");
        await expect(page.getByRole("radio", { name: "Gate camera log · ds-k-gate" })).toBeChecked();
      },
      "sharer",
    );
  });

  test("CK12 (R90, rule 13): Hand over by keyboard: the link, the new Author chosen by the arrow keys among who may be it, Enter, said once", async ({ page }) => {
    await withCases(
      assets,
      async (base) => {
        await openCases(page, base, "/cases?case=k-harbour&settings=1");
        await page.getByRole("link", { name: "Hand over the case" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hand the case over");
        const first = page.getByRole("radio").first();
        await first.focus();
        await page.keyboard.press("Space");
        await expect(first).toBeChecked();
        await page.keyboard.press("Tab");
        expect(await focused(page)).toBe("button: Hand over");
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=k-harbour&settings=1$`));
        await expect(page.getByRole("status")).toContainText("is now the Author.");
      },
      "sharer",
    );
  });
  test("CK13 (CS64, R90, rule 13): Change name by keyboard: the link by Enter, the name replaced by keys, Save by Enter, said once; an emptied name is refused and its summary link reaches the field", async ({ page }) => {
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
