// The GOV.UK tree's Explore and Find connections pages by keyboard alone, with scripts on (slice GG4g; `CLAUDE.md` rule 13; ADR-152
// decision 6 and I4; scenario EX18). Explore's actions are links: the cases prove its tab order and that each paging link and each type's
// link does what it says when activated by Enter. Find connections' action is its one GET form: typed, matched, chosen by arrow keys and
// sent by Enter, then widened by Enter on its link. No `page.mouse`, no `.click()`. The service is started in the case for the `govuk`
// tree against fixture Conduits that refuse what the real routes refuse.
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

test.describe("the Explore page with scripts", () => {
  test("EK1: Tab reaches the skip link, the sign-out, each paging link and each type, and the ways back, in order", async ({ page }) => {
    await withExplore(assets, async (base) => {
      await openPage(page, base, "explore");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Explore the case's data");
      expect(await tabOrder(page)).toEqual(EXPLORE_TAB_ORDER);
    });
  });

  test("EK2: Enter on Show the next 10 pages the ranking by the route's offset; Enter on Show the first 10 goes back", async ({ page }) => {
    await withExplore(assets, async (base) => {
      await openPage(page, base, "explore");
      await page.getByRole("link", { name: "Show the next 10 most connected" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/cases/explore?case=${CASE_ID}&more=top&offset=10#top`);
      await expect(page.getByText("Most connected 11 to 20 of 3,204.")).toBeVisible();
      await page.getByRole("link", { name: "Show the first 10 most connected" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("The 10 most connected of 3,204.")).toBeVisible();
    });
  });

  test("B2X6: Enter on an item of the ranking shows it in the Inspector; Enter on Close the Inspector goes back (REQ-065, rule 13)", async ({ page }) => {
    await withExplore(assets, async (base) => {
      await openPage(page, base, "explore");
      await page.getByRole("link", { name: "Ashby Packaging · Supplier · 3,201 links" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/cases/explore?case=${CASE_ID}&item=n-supplier#inspector`);
      const inspector = page.getByRole("region", { name: "Inspector" });
      await expect(inspector).toContainText("Ashby Packaging");
      await expect(inspector).toContainText("3,201");
      await inspector.getByRole("link", { name: "Close the Inspector" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("region", { name: "Inspector" })).toHaveCount(0);
    });
  });

  test("EK3: Enter on a type opens its five most connected; Enter on the way back opens the case", async ({ page }) => {
    await withExplore(assets, async (base) => {
      await openPage(page, base, "explore");
      await page.getByRole("link", { name: "Order · 3,200" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/cases/explore?case=${CASE_ID}&type=Order#types`);
      await expect(page.getByRole("heading", { level: 3, name: "Order" })).toBeVisible();
      await expect(page.getByText("The 5 most connected of 3,200.")).toBeVisible();
      await page.getByRole("link", { name: "Show the next 5 most connected of Order" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Most connected 6 to 10 of 3,200.")).toBeVisible();
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      // The case's page is About this case, its name the caption above the heading (R54).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Depot deliveries");
    });
  });
});

test.describe("Find connections with scripts", () => {
  test("EK4: the form's stops come in order; names typed and Enter find the matches", async ({ page }) => {
    await withExplore(assets, async (base) => {
      await openPage(page, base, "connections");
      expect(await tabOrder(page)).toEqual(CONNECTIONS_TAB_ORDER);
      await page.getByRole("textbox", { name: "From" }).focus();
      await page.keyboard.type("halloran");
      await page.keyboard.press("Tab");
      await page.keyboard.type("clearwater");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/cases/connections?case=${ROUTE_ID}&from_name=halloran&to_name=clearwater&step=match`);
      await expect(page.getByRole("group", { name: "Which is From?" }).getByRole("radio")).toHaveCount(2);
      await expect(page.getByRole("radio", { name: "Clearwater Freight (Organisation)" })).toBeChecked();
    });
  });

  test("EK5: an end chosen by arrow keys and Find connections by Enter draw the routes; Enter on the widening link adds the next degree", async ({ page }) => {
    await withExplore(assets, async (base) => {
      await openPage(page, base, "connections");
      await page.getByRole("textbox", { name: "From" }).focus();
      await page.keyboard.type("halloran");
      await page.keyboard.press("Tab");
      await page.keyboard.type("clearwater");
      await page.keyboard.press("Enter");
      // Tab from Find matches into the From group, then the arrow keys choose within it.
      await page.getByRole("button", { name: "Find matches" }).focus();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("radio", { name: "R. Halloran (Endpoint)" })).toBeFocused();
      await page.keyboard.press("Space");
      await expect(page.getByRole("radio", { name: "R. Halloran (Endpoint)" })).toBeChecked();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("radio", { name: "Clearwater Freight (Organisation)" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Find connections" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByText("R. Halloran and Clearwater Freight are 2 degrees apart.")).toBeVisible();
      await expect(page.getByRole("heading", { level: 3 })).toHaveText(["At 2 degrees"]);
      await page.getByRole("link", { name: "Show routes at 3 degrees" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 3 })).toHaveText(["At 2 degrees", "At 3 degrees"]);
      await expect(page.getByText("R. Halloran → Delivered to → Pier Office → Delivered to → Quay Store → Supplies → Clearwater Freight")).toBeVisible();
    });
  });
});
