// The GOV.UK tree's timeline page by keyboard alone, with scripts on (slice GG3c; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario TL6). The page is read-only and its only actions are links, so the cases that prove it are the tab order of each view and of
// a case with no events (every stop a native one, in the page's own order, the skip link first, the charts and tables adding no stop),
// and that each link does what it says when activated by Enter: the other view opens it, a case named as holding the events opens that
// case, the way back opens the case, Home is Home. No `page.mouse`, no `.click()`. The service is started in the case for the `govuk`
// tree against fixture Conduits that refuse what the real routes refuse.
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

test.describe("the timeline page with scripts", () => {
  test("TK1: Tab reaches the skip link, the sign-out, the other view and the ways back, in order; the chart and the table add no stop", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("The case's timeline");
      await expect(page.getByRole("img", { name: "Events over time" })).toBeVisible();
      await expect(page.getByRole("table", { name: "Events in each period" }).getByRole("rowheader")).toHaveText([
        "Monday 2 March 2026",
        "Wednesday 4 March 2026",
        "Saturday 7 March 2026",
        "Sunday 8 March 2026",
      ]);
      expect(await tabOrder(page)).toEqual(TIME_TAB_ORDER);
    });
  });

  test("TK2: Enter on the other view opens the grid, whose stops come in order; Enter on its way back opens the count over time", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      await page.getByRole("link", { name: "By weekday and hour" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=week$`));
      await expect(page.getByRole("img", { name: "Events by weekday and hour" })).toBeVisible();
      await expect(page.getByRole("table", { name: "Events by weekday and hour, in UTC" }).getByRole("rowheader")).toHaveText([
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
      ]);
      expect(await tabOrder(page)).toEqual(WEEK_TAB_ORDER);
      await page.getByRole("link", { name: "Over time" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time$`));
      await expect(page.getByRole("img", { name: "Events over time" })).toBeVisible();
    });
  });

  test("TK3: the way back opens the case, and Home is Home", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      await page.getByRole("link", { name: "Back to the case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=${CASE_ID}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbour watch");
      await page.getByRole("link", { name: "Back to Home" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    });
  });

  test("TK4: a case with no events names the case that holds them as a stop in its place, and Enter on it opens that case", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, EMPTY_ID);
      await expect(page.getByText("This case holds no events of its own")).toBeVisible();
      expect(await tabOrder(page)).toEqual(ELSEWHERE_TAB_ORDER);
      await page.getByRole("link", { name: "Harbour watch" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases\\?case=${CASE_ID}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbour watch");
    });
  });
});
