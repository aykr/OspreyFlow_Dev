// FC2 (R96, R97; `CLAUDE.md` rule 13): the Analyse panel on the case's graph, by keyboard alone. How are these connected? from From
// and To: each end a radio chosen by Space, Up to left at 6, Find the connection by Enter, the steps said; the panel's tabs, each a link
// opened by Enter, Query on to the query builder. No `page.mouse`, no `.click()`. `scripts-off/analyse.spec.ts` is the same walk with
// no script.
import { expect, test } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_ANALYSE_ACTIONS } from "../../../server/analyse.js";
import { ANALYSE_SNAPSHOT, ANALYSE_WORLD } from "../analyseWorld.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { LIVE_PATH, openLive, withLive } from "../liveGraphServer.js";
import type { Locator, Page } from "@playwright/test";

/** Presses Tab from the top of the page until `target` has focus; fails if it never does (rule 13: by Tab, never `.focus()`). */
async function tabTo(page: Page, target: Locator, limit = 300): Promise<void> {
  await page.locator("body").focus();
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("Tab never reached the button");
}

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the Analyse panel by keyboard", () => {
  test("AK1: How are these connected? by keyboard: From and To by Space, Find the connection by Enter, the steps said in order", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base, `${LIVE_PATH}&analyse=connected`);
        const panel = page.locator("#analyse");
        await panel.getByRole("group", { name: "From" }).getByRole("radio", { name: "Vance, Ryan" }).focus();
        await page.keyboard.press("Space");
        await panel.getByRole("group", { name: "To" }).getByRole("radio", { name: "07700 900418" }).focus();
        await page.keyboard.press("Space");
        await panel.getByRole("button", { name: "Find the connection" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.locator("#analyse [data-analyse-said]")).toHaveText("2 steps, shown on the graph:");
        await expect(page.locator("#analyse [data-analyse-steps] li")).toHaveText(["Vance, Ryan", "USES → Seized handset", "CALLED → 07700 900418"]);
        // "Shown on the graph": the route's three items lit, the rest quiet, as Find paths lights a route (`lightRoute`).
        const canvas = page.getByRole("application", { name: "The case's live graph" });
        await expect(canvas).toHaveAttribute("data-path-lit", "3");
        await expect(canvas).not.toHaveAttribute("data-path-quiet", "0");
        registerCovered("ANALYSE_ACTIONS", "find-how-two-items-are-connected-by-keyboard");
      },
      { analyse: ANALYSE_WORLD, snapshots: [ANALYSE_SNAPSHOT] },
    );
  });

  test("AK2: the panel's tabs by Enter: Metrics names the most connected, Query opens the query builder", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base, `${LIVE_PATH}&analyse=connected`);
        await page.locator("#analyse").getByRole("link", { name: "Metrics" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.locator("#analyse [data-analyse-most] li").first()).toHaveText("Seized handset (2 links)");
        await page.locator("#analyse").getByRole("link", { name: "Query" }).focus();
        await page.keyboard.press("Enter");
        await page.locator("#analyse").getByRole("link", { name: "Build a query" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/\/cases\/patterns\?case=/);
        registerCovered("ANALYSE_ACTIONS", "open-the-analyse-tabs-by-keyboard");
      },
      { analyse: ANALYSE_WORLD, snapshots: [ANALYSE_SNAPSHOT] },
    );
  });

  // 0.7.5 P5 (the owner's 7c; rule 13): Metrics and Query are this panel's tabs, and the one Arrange control is the column's. Reached by
  // Tab alone (AK2 above focuses its link), each tab activated by Enter: Metrics shows its most connected, with the ranking in the same
  // panel; Query opens the query builder.
  test("AK10: Tab reaches the panel's Metrics tab and Query tab, Enter on each opens it; the panel is the only home of both (no Metrics or Query builder panel)", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base, `${LIVE_PATH}&analyse=connected`);
        await expect(page.locator('[data-panel-slot="metrics"], [data-panel-slot="query-builder"]')).toHaveCount(0);
        // The ranking's figures are in this panel, not in a panel of their own.
        await expect(page.locator("#analyse #live-metrics")).toHaveCount(1);
        await tabTo(page, page.locator("#analyse").getByRole("link", { name: "Metrics" }));
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/[?&]analyse=metrics(&|$|#)/);
        await expect(page.locator("#analyse [data-analyse-most] li").first()).toHaveText("Seized handset (2 links)");
        await tabTo(page, page.locator("#analyse").getByRole("link", { name: "Query" }));
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/[?&]analyse=query(&|$|#)/);
        await expect(page.locator("#analyse").getByRole("link", { name: "Build a query" })).toBeVisible();
        registerCovered("ANALYSE_ACTIONS", "open-the-analyse-tabs-by-keyboard");
      },
      { analyse: ANALYSE_WORLD, snapshots: [ANALYSE_SNAPSHOT] },
    );
  });

  // R97: Analyse on 2 to 25 chosen items, from the selection bar: two chosen on the canvas by keyboard, then How are these connected?
  // in the bar, which opens the panel on those two (the address the case's search hands over, `choose=`).
  test("AK3: two chosen on the graph by keyboard, How are these connected? in the selection bar by Enter opens the panel on them", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        const canvas = page.getByRole("application", { name: "The case's live graph" });
        await canvas.focus();
        await expect(canvas).toHaveAttribute("data-selected", "1");
        const bar = page.locator("#live-graph-selection");
        // One chosen: the bar offers no How are these connected?
        await expect(bar.getByRole("button", { name: "How are these connected?" })).toHaveCount(0);
        await page.keyboard.press("Control+Shift+ArrowRight");
        await page.keyboard.press("Space");
        await expect(canvas).toHaveAttribute("data-selected", "2");
        // 0.7.5 N2: in the selection bar's More, a native disclosure opened by Enter on its summary.
        await bar.locator("summary", { hasText: "More" }).focus();
        await page.keyboard.press("Enter");
        await bar.getByRole("button", { name: "How are these connected?" }).focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/[?&]analyse=connected(&|$|#)/);
        const chosen = new URL(page.url()).searchParams.getAll("choose");
        expect(chosen).toHaveLength(2);
        expect(new Set(chosen).size).toBe(2);
        await expect(page.locator("#analyse")).toBeVisible();
        registerCovered("ANALYSE_ACTIONS", "connect-the-chosen-from-the-selection-bar-by-keyboard");
      },
      { analyse: ANALYSE_WORLD, snapshots: [ANALYSE_SNAPSHOT] },
    );
  });

  // The review of FC2, M4 (rule 12's "a menu proved to open, but not that its item activates"): the same two chosen, then the
  // selection's menu by the backslash, How are these connected? reached by the arrows and activated by Enter.
  test("AK4: two chosen on the graph by keyboard, How are these connected? in the selection's menu by Enter opens the panel on them", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        const canvas = page.getByRole("application", { name: "The case's live graph" });
        await canvas.focus();
        await page.keyboard.press("Control+Shift+ArrowRight");
        await page.keyboard.press("Space");
        await expect(canvas).toHaveAttribute("data-selected", "2");
        await page.keyboard.press("\\");
        const menu = page.getByRole("menu");
        await expect(menu).toBeVisible();
        const item = menu.getByRole("menuitem", { name: "How are these connected?" });
        await expect(item).toHaveCount(1);
        for (let i = 0; i < 20 && !(await item.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("ArrowDown");
        await expect(item).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/[?&]analyse=connected(&|$|#)/);
        const chosen = new URL(page.url()).searchParams.getAll("choose");
        expect(chosen).toHaveLength(2);
        expect(new Set(chosen).size).toBe(2);
        await expect(page.locator("#analyse [data-analyse-said]")).toBeVisible();
        registerCovered("ANALYSE_ACTIONS", "connect-the-chosen-from-the-selection-menu-by-keyboard");
      },
      { analyse: ANALYSE_WORLD, snapshots: [ANALYSE_SNAPSHOT] },
    );
  });

  // FC1 (R96; the conductor's ruling C-0154): Add them to the case, under a found route with an item off the graph, by Enter, as an
  // Editor; the page says once how many were added.
  test("AK5: Add them to the case under a found route, by Enter, as an Editor: the add said once", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base, `${LIVE_PATH}&analyse=connected&source=n-callum&target=n-phone&steps=6`);
        await expect(page.locator("#analyse")).toContainText("1 of these isn't on the case's graph yet.");
        // The review of part 3, S1: reached by Tab from the top of the page, never by `.focus()` (rule 13).
        await tabTo(page, page.locator("#analyse").getByRole("button", { name: "Add them to the case" }));
        await page.keyboard.press("Enter");
        await expect(page.locator("#analyse [data-analyse-added]")).toHaveText("1 item added to the case. Case history records it.");
        registerCovered("ANALYSE_ACTIONS", "add-a-found-routes-items-to-the-case-by-keyboard");
      },
      { analyse: ANALYSE_WORLD, snapshots: [ANALYSE_SNAPSHOT], level: "editor" },
    );
  });
});

// I7: every `ANALYSE_ACTIONS` id the panel offers was proved by a case above.
test("AK9: every Analyse action the panel offers was proved by a case above", () => {
  assertAllCovered("ANALYSE_ACTIONS", OFFERED_ANALYSE_ACTIONS);
});
