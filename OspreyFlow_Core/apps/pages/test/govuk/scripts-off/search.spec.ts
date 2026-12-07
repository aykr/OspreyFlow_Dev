// The GOV.UK tree's case search page with scripts switched off (slice GG3a; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario SP14): the same page, the same stops in the same order, and the search completes by the form, because the page needs no
// script. `../keyboard/search.spec.ts` is the keyboard's walk with scripts on.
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
test.use({ javaScriptEnabled: false });

test.describe("the case search page with scripts switched off", () => {
  test("SP14: the page is whole, the search completes by the form, the stops come in the same order and the pages are followed", async ({ page }) => {
    await withSearch(assets, async (base, conduit) => {
      await openSearch(page, base);
      expect(await fieldTabOrder(page)).toEqual(FIRST_TAB_ORDER);
      await page.getByRole("textbox", { name: "Search this case" }).focus();
      await page.keyboard.type("berth");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("table", { name: "Results for ‘berth’" }).getByRole("row")).toHaveCount(21);
      expect(searches(conduit)).toEqual(["POST /v1/investigations/k-harbour/search"]);
      expect(await fieldTabOrder(page)).toEqual(RESULTS_TAB_ORDER);
      await expect(page.getByRole("textbox", { name: "Search this case" })).toHaveValue("berth");
      await page.getByRole("link", { name: "Next page" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Page 2")).toBeVisible();
      await expect(page.getByRole("table").getByRole("rowheader")).toHaveText(["Berth operator 21", "Berth operator 22", "Berthold, Sam"]);
      // The governing prototype (6 December 2026): the navigation's Search holds the words; the filters beside the results keep them.
      await expect(page.getByRole("textbox", { name: "Search this case" })).toHaveValue("berth");
      await expect(page.getByRole("main").getByRole("textbox", { name: /search|words/i })).toHaveCount(0);
      await page.getByRole("checkbox", { name: "Gate camera log (11)" }).focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Filter" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Found 11 results.")).toBeVisible();
      await expect(page).toHaveURL(/[?&]q=berth(&|$)/);
    });
  });
});

// FE5 (R97): How are these connected? with no script: the boxes join the GET form by their `form` attribute, so Space and Enter alone
// choose and send; one chosen comes back refused in words with the box still ticked, two open the case's graph with both.
test.describe("How are these connected? with scripts switched off", () => {
  test("CO1: one chosen is refused and kept; two chosen open the case's graph with both, by Space and Enter alone", async ({ page }) => {
    await withSearch(assets, async (base) => {
      await openSearch(page, base, "/cases/search?case=k-harbour&q=berth");
      await page.getByRole("checkbox", { name: "Choose Berth operator 3", exact: true }).focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "How are these connected?" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("link", { name: "Choose between 2 and 25 results" })).toBeVisible();
      await expect(page.getByRole("checkbox", { name: "Choose Berth operator 3", exact: true })).toBeChecked();
      await expect(page.getByRole("textbox", { name: "Search this case" })).toHaveValue("berth");
      await page.getByRole("checkbox", { name: "Choose Berth operator 5", exact: true }).focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "How are these connected?" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/cases/graph?case=k-harbour&analyse=connected&choose=nd-k-3&choose=nd-k-5#analyse`);
    });
  });
});
