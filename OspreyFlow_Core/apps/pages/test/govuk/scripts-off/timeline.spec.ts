// The GOV.UK tree's timeline page with scripts switched off (slice GG3c; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario TL6): the same views, the same charts and tables, the same stops in the same order, and each link still does what it says,
// because the page needs no script. `../keyboard/timeline.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { BUSY_ID, CASE_ID, CHOSEN_TAB_ORDER, ELSEWHERE_TAB_ORDER, EMPTY_ID, LIST_TAB_ORDER, THIS_WEEK_TAB_ORDER, TIME_TAB_ORDER, WEEK_TAB_ORDER, openTimeline, withTimeline } from "../timelineServer.js";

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

  test("TO3: the list, its pages, an event and its items, and the weeks all work by Enter with no script, their stops in the same order (FC6)", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID, "list");
      await expect(page.getByRole("table", { name: "Events, newest first" }).getByRole("row")).toHaveCount(6);
      expect(await tabOrder(page)).toEqual(LIST_TAB_ORDER);
      await page.getByRole("link", { name: "Caller 2 to Number 2" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 2, name: "Caller 2 to Number 2" })).toBeVisible();
      expect(await tabOrder(page)).toEqual(CHOSEN_TAB_ORDER);
      await page.getByRole("link", { name: "Show on the graph" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=${CASE_ID}&choose=n-from-2&choose=n-to-2$`));
      await openTimeline(page, base, CASE_ID, "time", "&from=2026-03-02&to=2026-03-08");
      await expect(page.getByRole("heading", { level: 2, name: "5 events this week" })).toBeVisible();
      expect(await tabOrder(page)).toEqual(THIS_WEEK_TAB_ORDER);
      await page.getByRole("link", { name: "Next week" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 2, name: "Nothing happened this week" })).toBeVisible();
      await openTimeline(page, base, BUSY_ID, "list");
      await page.getByRole("link", { name: "Next page" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Showing 51 to 60 of 60 events.")).toBeVisible();
    });
  });

  test("TO5: with no script the kinds' form narrows the count and keeps the window; the item's links work (FC6 part 4)", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID, "time", "&from=2026-03-02&to=2026-03-20");
      await page.getByRole("checkbox", { name: "Called (4)" }).focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Show these kinds" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&from=2026-03-02&to=2026-03-20&choose=kinds&kind=MET$`));
      // The meeting of the 7th alone: one event on one day, so counted by the hour (TL2).
      await expect(page.getByRole("table", { name: "Events in each period" }).getByRole("rowheader")).toHaveText(["Saturday 7 March 2026, 22:00 to 23:00"]);
      await page.getByRole("link", { name: "Show one week at a time" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&from=2026-03-02&to=2026-03-08&kind=MET$`));
      await expect(page.getByRole("heading", { level: 2, name: "1 event this week" })).toBeVisible();
    });
  });

  test("TO6: with no script Save as a trend posts the trend's fields to the trends page (FC6 part 5)", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      let posted = "";
      await page.route(/\/reports\/trends\?case=/, async (route) => {
        posted = route.request().postData() ?? "";
        await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html lang=\"en-GB\"><title>Saved</title><h1>Saved</h1></html>" });
      });
      await openTimeline(page, base, CASE_ID, "time", "&from=2026-03-02&to=2026-03-08&kind=MET");
      await page.getByRole("button", { name: "Save as a trend" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
      const sent = new URLSearchParams(posted);
      expect([sent.get("action"), sent.get("title"), sent.getAll("types"), sent.get("weeks")]).toEqual(["save", "Met by week", ["MET"], "1"]);
    });
  });

  test("TO4: with no script the player stays hidden and adds no stop; Show one week at a time and Next week do what Play does (FC6 part 3)", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID, "time", "&from=2026-03-02&to=2026-03-20");
      await expect(page.locator("#timeline-player")).toBeHidden();
      await expect(page.getByRole("button", { name: "Play" })).toHaveCount(0);
      await openTimeline(page, base, CASE_ID);
      expect(await tabOrder(page)).toEqual(TIME_TAB_ORDER);
      await page.getByRole("link", { name: "Show one week at a time" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 2, name: "5 events this week" })).toBeVisible();
      await page.getByRole("link", { name: "Next week" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&from=2026-03-09&to=2026-03-15$`));
    });
  });
});
