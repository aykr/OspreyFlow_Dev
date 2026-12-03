// The GOV.UK tree's timeline page with scripts switched off (slice GG3c; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario TL6): the same views, the same charts and tables, the same stops in the same order, and each link still does what it says,
// because the page needs no script. `../keyboard/timeline.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE_ID, ELSEWHERE_TAB_ORDER, EMPTY_ID, TIME_TAB_ORDER, WEEK_TAB_ORDER, openTimeline, withTimeline } from "../timelineServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the timeline page with scripts switched off", () => {
  test("TO1: each view and a case with no events are complete, and their stops come in the same order", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      await expect(page.locator("svg.timeline-chart rect.timeline-chart__bar")).toHaveCount(4);
      await expect(page.getByRole("table", { name: "Events in each period" }).getByRole("row")).toHaveCount(5);
      expect(await tabOrder(page)).toEqual(TIME_TAB_ORDER);
      await openTimeline(page, base, CASE_ID, "week");
      await expect(page.locator("svg.timeline-grid rect.timeline-grid__cell")).toHaveCount(168);
      await expect(page.getByRole("table", { name: "Events by weekday and hour, in UTC" }).getByRole("row")).toHaveCount(8);
      expect(await tabOrder(page)).toEqual(WEEK_TAB_ORDER);
      await openTimeline(page, base, EMPTY_ID);
      expect(await tabOrder(page)).toEqual(ELSEWHERE_TAB_ORDER);
    });
  });

  test("TO2: the other view, a holding case, the way back and Home all work by Enter with no script", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      await page.getByRole("link", { name: "By weekday and hour" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=week$`));
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      // The case's page is About this case, its name the caption above the heading (R54).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Harbour watch");
      await openTimeline(page, base, EMPTY_ID);
      await page.getByRole("link", { name: "Harbour watch" }).focus();
      await page.keyboard.press("Enter");
      // Opening a case opens its graph (R54).
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=${CASE_ID}$`));
      await page.goBack();
      await page.getByRole("link", { name: "Back to Home" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    });
  });
});
