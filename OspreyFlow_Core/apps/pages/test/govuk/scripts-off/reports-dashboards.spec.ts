// The GOV.UK tree's Dashboards page with scripts switched off (0.7.5 batch 4; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule
// 13): the same list and the same stops; a chosen dashboard says in words that a script draws it, frames nothing, and every way on
// works by Enter. `../keyboard/reports-dashboards.spec.ts` is the same page with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CHOSEN_TAB_ORDER, DASHBOARDS_CASE, DASHBOARDS_ORIGIN, LIST_TAB_ORDER, withDashboards } from "../dashboardsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the dashboards page with scripts switched off", () => {
  test("DO1: the list is whole and its stops come in the same order", async ({ page }) => {
    await withDashboards(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/dashboards?case=${DASHBOARDS_CASE}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dashboards");
      expect(await tabOrder(page)).toEqual(LIST_TAB_ORDER);
    });
  });

  test("DO2: a dashboard opened by Enter says a script draws it, frames nothing, and the way back to the list works by Enter", async ({ page, context }) => {
    const framed: string[] = [];
    await context.route(`${DASHBOARDS_ORIGIN}/**`, async (route) => {
      framed.push(route.request().url());
      await route.abort();
    });
    await withDashboards(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/dashboards?case=${DASHBOARDS_CASE}`);
      await page.getByRole("link", { name: "Harbour weekly figures" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbour weekly figures");
      await expect(page.getByText("This dashboard is drawn by a script, and your browser is not running scripts on this page.")).toBeVisible();
      await expect(page.locator("iframe")).toHaveCount(0);
      expect(await tabOrder(page)).toEqual(CHOSEN_TAB_ORDER);
      await page.getByRole("link", { name: "See all your dashboards" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dashboards");
      expect(framed).toEqual([]);
    });
  });
});
