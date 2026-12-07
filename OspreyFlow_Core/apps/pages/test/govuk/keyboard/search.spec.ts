// The GOV.UK tree's case search page by keyboard alone, with scripts on (slice GG3a; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario SP13). The page's actions are a form and links, so the cases that prove it are the tab order through the page (every stop a
// native one, in the page's own order) and each action done: words typed and searched by Enter and by the button, a dataset ticked by
// Space, a group chosen by an arrow, each page of results followed, the error summary's link followed to its field, and the ways back.
// No `page.mouse`, no `.click()`. The service is started in the case for the `govuk` tree against a fixture Conduit that refuses what
// the real route refuses.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { FIRST_TAB_ORDER, RESULTS_TAB_ORDER, fieldTabOrder, openSearch, searches, withSearch } from "../searchServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the case search page with scripts", () => {
  test("SP13: Tab reaches the skip link, the sign-out, each field, Search, the pages' links and the ways back, in the page's order", async ({ page }) => {
    await withSearch(assets, async (base) => {
      await openSearch(page, base);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Search results");
      expect(await fieldTabOrder(page)).toEqual(FIRST_TAB_ORDER);
      await openSearch(page, base, "/cases/search?case=k-harbour&q=berth");
      await expect(page.getByRole("table", { name: "Results for ‘berth’" }).getByRole("row")).toHaveCount(21);
      expect(await fieldTabOrder(page)).toEqual(RESULTS_TAB_ORDER);
    });
  });

  test("SP13: the search is run by Enter and by the button, a dataset ticked by Space, a group chosen by an arrow, and each page followed", async ({ page }) => {
    await withSearch(assets, async (base, conduit) => {
      await openSearch(page, base);
      await page.getByRole("textbox", { name: "Search this case" }).focus();
      await page.keyboard.type("berth");
      await page.keyboard.press("Enter");
      await expect(page.getByText("Found 23 results.")).toBeVisible();
      expect(searches(conduit)).toEqual(["POST /v1/investigations/k-harbour/search"]);
      await page.getByRole("link", { name: "Next page" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Page 2")).toBeVisible();
      await expect(page.getByRole("table").getByRole("row")).toHaveCount(4);
      await page.getByRole("link", { name: "Previous page" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("link", { name: "Next page" })).toBeVisible();
      // A dataset by Space, then the button by Tab and Enter.
      await page.getByRole("checkbox", { name: "Gate camera log (11)" }).focus();
      await page.keyboard.press("Space");
      await expect(page.getByRole("checkbox", { name: "Gate camera log (11)" })).toBeChecked();
      // Each date's day, month and year (REQ-013), then the filters' button, which keeps the words.
      for (let i = 0; i < 6 + 1; i += 1) await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Filter" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Found 11 results.")).toBeVisible();
      await expect(page).toHaveURL(/[?&]dataset=ds-gate(&|$)/);
      // A group by the arrow keys, within the one stop.
      await page.getByRole("radio", { name: "All (11)" }).focus();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("radio", { name: "Organisations (11)" })).toBeChecked();
      await page.getByRole("button", { name: "Filter" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("This table lists one group: Organisations.")).toBeVisible();
    });
  });

  test("SP13: a refused search says so, its summary's link goes to the field by Enter, and the ways back are links", async ({ page }) => {
    await withSearch(assets, async (base) => {
      await openSearch(page, base);
      await page.getByRole("textbox", { name: "Search this case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("There is a problem");
      await page.getByRole("link", { name: "Enter the words to search for" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("textbox", { name: "Search this case" })).toBeFocused();
      await expect(page.getByRole("banner")).toHaveCount(1);
      await expect(page.getByRole("main")).toHaveCount(1);
      await page.getByRole("link", { name: "Back to Home" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/$`));
      await openSearch(page, base);
      await expect(page.getByRole("link", { name: "Back to this case" })).toHaveAttribute("href", "/cases/graph?case=k-harbour"); // the R54 fixes' review, N3
    });
  });
});

// The governing prototype (6 December 2026): the words are the navigation's Search's, which holds them on the results; the page says where
// to search again; the filters beside the results keep the words. By keyboard alone.
test("SR-K1: the navigation's Search holds the words; Enter there searches anew; the filters' Filter by Enter keeps the words", async ({ page }) => {
  await withSearch(assets, async (base, conduit) => {
    await openSearch(page, base, "/cases/search?case=k-harbour&q=berth");
    const box = page.getByRole("textbox", { name: "Search this case" });
    await expect(box).toHaveValue("berth");
    await expect(page.getByText("For “berth”. To search again, use the search bar at the top of the page.")).toBeVisible();
    await expect(page.getByRole("main").getByRole("textbox", { name: /search|words/i })).toHaveCount(0);
    await page.getByRole("checkbox", { name: "Quay ledger (12)" }).focus();
    await page.keyboard.press("Space");
    await page.getByRole("button", { name: "Filter" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/[?&]q=berth(&|$)/);
    await expect(page).toHaveURL(/[?&]dataset=ds-quay(&|$)/);
    await expect(page.getByRole("textbox", { name: "Search this case" })).toHaveValue("berth");
    await page.getByRole("textbox", { name: "Search this case" }).focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("operator");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${base}/cases/search?case=k-harbour&q=operator`);
    await expect(page.getByText("For “operator”. To search again, use the search bar at the top of the page.")).toBeVisible();
    expect(searches(conduit)).toHaveLength(3);
  });
});

// GG2f1b (scenario GW136): an Editor's Add to the case's graph is a stop after its hit's row, and Enter adds the hit; the person stays on
// the same search (REQ-069, 0.7.5), told what was added, and its link opens the case's live graph by Enter. A Viewer's results have no such
// stop (SP13 above).
test("GS1: an Editor's Add to the case's graph is reached by Tab after its row; Enter adds the hit, the search says so, and its link opens the live graph", async ({ page }) => {
  const added: string[] = [];
  await withSearch(
    assets,
    async (base) => {
      await openSearch(page, base, "/cases/search?case=k-harbour&q=berth");
      const buttons = page.getByRole("button", { name: /^Add .* to the case's graph$/ });
      await expect(buttons.first()).toBeVisible();
      const first = buttons.first();
      const name = (await first.getAttribute("aria-label")) ?? "";
      // From the filters' Filter (the page's own form, beside the results), past How are these connected? and the first row's Choose.
      await page.getByRole("button", { name: "Filter" }).focus();
      for (let i = 0; i < 5 && !(await first.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
      await expect(first).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/search\\?case=k-harbour&q=berth$`));
      await expect(page.getByRole("alert")).toContainText("has been added to the case's graph.");
      await page.getByRole("link", { name: "Open the case's graph" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=k-harbour$`));
      expect(added).toHaveLength(1);
      expect(name).toMatch(/^Add .+ to the case's graph$/);
    },
    "editor",
    added,
  );
});

// FE5 (R97; the final prototype's search screen): How are these connected? Each result's Choose box is a stop before its row's own, ticked
// by Space; the button is a stop after Search, pressed by Enter. One chosen is refused in words, linked to the first box, the choice kept;
// two land on the case's graph with both in the address, and no search is asked on the way.
test("CK1: results chosen by Space and How are these connected? by Enter: one is refused, linked and kept; two open the case's graph with both", async ({ page }) => {
  await withSearch(assets, async (base, conduit) => {
    await openSearch(page, base, "/cases/search?case=k-harbour&q=berth");
    const first = page.getByRole("checkbox", { name: "Choose Berth operator 1", exact: true });
    const connect = page.getByRole("button", { name: "How are these connected?" });
    await expect(page.getByText("Choose 2 to 25 results.")).toBeVisible();
    await page.getByRole("button", { name: "Filter", exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(connect).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(first).toBeFocused();
    await page.keyboard.press("Space");
    await expect(first).toBeChecked();
    await page.keyboard.press("Shift+Tab");
    await expect(connect).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("alert")).toContainText("Choose between 2 and 25 results");
    await expect(page.getByRole("checkbox", { name: "Choose Berth operator 1", exact: true })).toBeChecked();
    expect(searches(conduit)).toHaveLength(2);
    await page.getByRole("link", { name: "Choose between 2 and 25 results" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("checkbox", { name: "Choose Berth operator 1", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("checkbox", { name: "Choose Berth operator 2", exact: true })).toBeFocused();
    await page.keyboard.press("Space");
    await page.getByRole("button", { name: "How are these connected?" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${base}/cases/graph?case=k-harbour&analyse=connected&choose=nd-k-1&choose=nd-k-2#analyse`);
    expect(searches(conduit)).toHaveLength(2);
  });
});
