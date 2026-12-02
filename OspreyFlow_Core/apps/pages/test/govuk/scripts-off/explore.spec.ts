// The GOV.UK tree's Explore and Find connections pages with scripts switched off (slice GG4g; ADR-152 decision 6 and invariant I4;
// `CLAUDE.md` rule 13; scenario EX18): the same figures and the same stops in the same order, and each link and the form still do what
// they say, because neither page needs a script. `../keyboard/explore.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE_ID, CONNECTIONS_TAB_ORDER, EXPLORE_TAB_ORDER, ROUTE_ID, openPage, withExplore } from "../exploreServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the Explore and Find connections pages with scripts switched off", () => {
  test("EO1: Explore is complete, its stops come in the same order, and a paging link works by Enter", async ({ page }) => {
    await withExplore(assets, async (base) => {
      await openPage(page, base, "explore");
      await expect(page.getByRole("table", { name: "Entity types in this case" }).getByRole("row")).toHaveCount(5);
      await expect(page.locator("main").getByRole("heading", { level: 2 })).toHaveText(["Starter questions", "What this case holds", "Most connected", "By entity type", "Busiest links", "Busiest days", "Groups and bridges", "What's new"]);
      expect(await tabOrder(page)).toEqual(EXPLORE_TAB_ORDER);
      await page.getByRole("link", { name: "Show the next 2 busiest days" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/cases/explore?case=${CASE_ID}&more=days&offset=10#days`);
      await expect(page.getByText("Busiest days 11 to 12 of 12: the last of them.")).toBeVisible();
    });
  });

  test("EO2: Find connections' form matches, chooses and finds with no script", async ({ page }) => {
    await withExplore(assets, async (base) => {
      await openPage(page, base, "connections");
      expect(await tabOrder(page)).toEqual(CONNECTIONS_TAB_ORDER);
      await page.getByRole("textbox", { name: "From" }).focus();
      await page.keyboard.type("halloran");
      await page.getByRole("textbox", { name: "To" }).focus();
      await page.keyboard.type("clearwater");
      await page.keyboard.press("Enter");
      await page.getByRole("radio", { name: "R. Halloran (Endpoint)" }).focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Find connections" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/connections\\?case=${ROUTE_ID}&from_name=halloran&to_name=clearwater&from=r-halloran&to=r-clearwater&step=find$`));
      await expect(page.getByText("R. Halloran → Communicated with → Northgate Depot → Supplies → Clearwater Freight")).toBeVisible();
      await page.getByRole("link", { name: "Show routes at 3 degrees" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 3 })).toHaveText(["At 2 degrees", "At 3 degrees"]);
    });
  });
});
