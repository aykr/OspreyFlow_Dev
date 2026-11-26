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
      await page.getByRole("textbox", { name: "Words to search for" }).focus();
      await page.keyboard.type("berth");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("table", { name: "Results for ‘berth’" }).getByRole("row")).toHaveCount(21);
      expect(searches(conduit)).toEqual(["POST /v1/investigations/k-harbour/search"]);
      expect(await fieldTabOrder(page)).toEqual(RESULTS_TAB_ORDER);
      await expect(page.getByRole("textbox", { name: "Words to search for" })).toHaveValue("berth");
      await page.getByRole("link", { name: "Next page" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Page 2")).toBeVisible();
      await expect(page.getByRole("table").getByRole("rowheader")).toHaveText(["Berth operator 21", "Berth operator 22", "Berthold, Sam"]);
    });
  });
});
