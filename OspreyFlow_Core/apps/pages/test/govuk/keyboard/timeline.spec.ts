// The GOV.UK tree's timeline page by keyboard alone, with scripts on (slice GG3c; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario TL6). The page is read-only and its only actions are links, so the cases that prove it are the tab order of each view and of
// a case with no events (every stop a native one, in the page's own order, the skip link first, the charts and tables adding no stop),
// and that each link does what it says when activated by Enter: the other view opens it, a case named as holding the events opens that
// case, the way back opens the case, Home is Home. No `page.mouse`, no `.click()`. The service is started in the case for the `govuk`
// tree against fixture Conduits that refuse what the real routes refuse.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { BUSY_ID, CASE_ID, CHOSEN_TAB_ORDER, ELSEWHERE_TAB_ORDER, EMPTY_ID, LIST_TAB_ORDER, THIS_WEEK_TAB_ORDER, TIME_SCRIPTED_TAB_ORDER, WEEK_TAB_ORDER, openTimeline, withTimeline } from "../timelineServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the timeline page with scripts", () => {
  test("TK5: the window of dates typed and sent by keys alone narrows the count, says the window, and links to the graph (GG3h)", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      await page.getByRole("textbox", { name: "From" }).focus();
      await page.keyboard.type("2026-03-03");
      await page.keyboard.press("Tab");
      await page.keyboard.type("2026-03-07");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Show", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#timeline-window-said")).toHaveText("From 3 March 2026 to 7 March 2026");
      // The 4th's and the 7th's events alone.
      await expect(page.getByRole("table", { name: "Events in each period" }).getByRole("rowheader")).toHaveText(["Wednesday 4 March 2026", "Saturday 7 March 2026"]);
      await page.getByRole("link", { name: "Show these dates on the graph" }).focus();
      await expect(page.getByRole("link", { name: "Show these dates on the graph" })).toHaveAttribute("href", `/cases/graph?case=${CASE_ID}&from=2026-03-03&to=2026-03-07`);
      // A wrong window is said in the summary, which has the focus.
      await page.getByRole("textbox", { name: "To" }).focus();
      await page.keyboard.press("Control+A");
      await page.keyboard.type("2026-03-01");
      await page.keyboard.press("Enter");
      // The summary's block takes the focus as the page arrives (0.7.5 batch 3, slice T1), and the summary links to the field.
      await expect(page.locator("[data-part=window-problem]")).toBeFocused();
      await expect(page.locator(".govuk-error-summary")).toContainText("The window ends before it starts.");
      await expect(page.locator(".govuk-error-summary a")).toHaveAttribute("href", "#timeline-window-to");
    });
  });

  test("TK1: Tab reaches the skip link, the sign-out, the other view and the ways back, in order; the chart and the table add no stop", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      await expect(page.getByRole("heading", { level: 2, name: "The case's timeline", exact: true })).toBeVisible();
      await expect(page.getByRole("img", { name: "Events over time" })).toBeVisible();
      await expect(page.getByRole("table", { name: "Events in each period" }).getByRole("rowheader")).toHaveText([
        "Monday 2 March 2026",
        "Wednesday 4 March 2026",
        "Saturday 7 March 2026",
        "Sunday 8 March 2026",
      ]);
      expect(await tabOrder(page)).toEqual(TIME_SCRIPTED_TAB_ORDER);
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
      // The case's page is About this case, its name the caption above the heading (R54).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("About this case");
      await expect(page.locator("[data-case-caption]")).toHaveText("Harbour watch");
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
      // Opening a case opens its graph (R54).
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=${CASE_ID}$`));
    });
  });

  test("TK6: Enter on List opens the list, whose stops come in order; Enter on an event chooses it; Enter on an item and on Show on the graph open the graph (FC6)", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      await page.getByRole("link", { name: "List", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=list$`));
      await expect(page.getByRole("table", { name: "Events, newest first" }).getByRole("row")).toHaveCount(6);
      await expect(page.getByText("Showing 1 to 5 of 5 events.")).toBeVisible();
      expect(await tabOrder(page)).toEqual(LIST_TAB_ORDER);
      await page.getByRole("link", { name: "Caller 2 to Number 2" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=list&event=ev-0002$`));
      await expect(page.getByRole("heading", { level: 2, name: "Caller 2 to Number 2" })).toBeVisible();
      await expect(page.getByText("Called · Wednesday 4 March 2026, 14:00")).toBeVisible();
      expect(await tabOrder(page)).toEqual(CHOSEN_TAB_ORDER);
      await page.getByRole("link", { name: "Number 2", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=${CASE_ID}&node=n-to-2$`));
      await page.goBack();
      await page.getByRole("link", { name: "Show on the graph" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/graph\\?case=${CASE_ID}&choose=n-from-2&choose=n-to-2$`));
    });
  });

  test("TK7: Enter on Show one week at a time opens the first week, its events listed; Next week and Previous week step it by keys alone (FC6)", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      await page.getByRole("link", { name: "Show one week at a time" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&from=2026-03-02&to=2026-03-08$`));
      await expect(page.getByRole("heading", { level: 2, name: "5 events this week" })).toBeVisible();
      expect(await tabOrder(page)).toEqual(THIS_WEEK_TAB_ORDER);
      await page.getByRole("link", { name: "Next week" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&from=2026-03-09&to=2026-03-15$`));
      await expect(page.getByRole("heading", { level: 2, name: "Nothing happened this week" })).toBeVisible();
      await page.getByRole("link", { name: "Previous week" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&from=2026-03-02&to=2026-03-08$`));
      // An event in the week chosen by Enter on its words.
      await page.getByRole("link", { name: "Caller 4 to Number 4" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&from=2026-03-02&to=2026-03-08&event=ev-0004$`));
      await expect(page.getByRole("heading", { level: 2, name: "Caller 4 to Number 4" })).toBeVisible();
    });
  });

  test("TK9: Play and Speed by keys alone: the speed chosen by the arrows, Enter on Play steps each week to the window's last and stops, the focus kept on it; Enter on Stop stops (FC6 part 3)", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      // A window of 2 to 20 March: the weeks of the 2nd, the 9th and the 16th, the last holding the 20th.
      await openTimeline(page, base, CASE_ID, "time", "&from=2026-03-02&to=2026-03-20");
      const player = page.locator("#timeline-player");
      await expect(player).toBeVisible();
      await expect(player).toHaveAttribute("data-playing", "off");
      await expect(player).toHaveAttribute("data-speed", "1000");
      // A move within the page (the skip link's #main) is not a Back to another address: the module leaves the page as it is, unreloaded
      // (a mark set on the window survives) and the focus where the skip link put it.
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.evaluate(() => Object.assign(window, { timelineMark: "kept" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      await page.waitForTimeout(750);
      expect(await page.evaluate(() => (window as unknown as { timelineMark?: string }).timelineMark)).toBe("kept");
      await expect(page.getByRole("main")).toBeFocused();
      // Opened again, so the history holds no `#main` of the skip link's for Back to land on: what follows proves Play's own push.
      await openTimeline(page, base, CASE_ID, "time", "&from=2026-03-02&to=2026-03-20");
      // Review2's S4: Play reached by Tab from the page's start, and the speed by Tab from Play; Fast by the arrow from Normal.
      const play = page.getByRole("button", { name: "Play" });
      for (let i = 0; i < 60 && !(await play.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
      await expect(play).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("radio", { name: "Normal: a week a second" })).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("radio", { name: "Fast: a week every 0.4 seconds" })).toBeChecked();
      await expect(player).toHaveAttribute("data-speed", "400");
      // Shift+Tab from the speed reaches Play; Enter plays.
      await page.keyboard.press("Shift+Tab");
      await expect(play).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: "Stop" })).toBeFocused();
      await expect(player).toHaveAttribute("data-playing", "on");
      // It plays to the week holding the 20th and stops by itself, each week the page's own: its address, its heading, its live line.
      await expect(player).toHaveAttribute("data-playing", "off", { timeout: 10_000 });
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&from=2026-03-16&to=2026-03-22$`));
      await expect(player).toHaveAttribute("data-week", "2026-03-16");
      await expect(page.locator("#timeline-player-said")).toHaveText("Played to the last week · From 16 March 2026 to 22 March 2026 · Nothing happened this week");
      await expect(page.getByRole("heading", { level: 2, name: "Nothing happened this week" })).toBeVisible();
      await expect(play).toBeFocused();
      await expect(play).toHaveAttribute("aria-pressed", "false");
      // Review2's S2: Play pushed its first week and replaced the rest, so one Back returns to the whole window it was played from.
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&from=2026-03-02&to=2026-03-20$`));
      await expect(page.locator("#timeline-window-said")).toHaveText("From 2 March 2026 to 20 March 2026");
      await expect(page.getByRole("link", { name: "Show one week at a time" })).toBeVisible();
      await expect(page.locator("#timeline-player")).toBeVisible();
      // Again from the start, slowly; Enter on Stop stops on the first week, which stays.
      await openTimeline(page, base, CASE_ID, "time", "&from=2026-03-02&to=2026-03-20");
      await page.getByRole("radio", { name: "Normal: a week a second" }).focus();
      await page.keyboard.press("ArrowUp");
      await expect(page.getByRole("radio", { name: "Slow: a week every 2 seconds" })).toBeChecked();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Enter");
      await expect(player).toHaveAttribute("data-week", "2026-03-02");
      await expect(page.getByRole("heading", { level: 2, name: "5 events this week" })).toBeVisible();
      await expect(page.locator("#timeline-player-said")).toHaveText("Playing · From 2 March 2026 to 8 March 2026 · 5 events this week");
      await expect(page.getByRole("button", { name: "Stop" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(player).toHaveAttribute("data-playing", "off");
      await expect(page.locator("#timeline-player-said")).toHaveText("Stopped · From 2 March 2026 to 8 March 2026 · 5 events this week");
      await expect(play).toBeFocused();
      // Stopped is stopped: past the slow speed's wait, the week has not moved.
      await page.waitForTimeout(2_500);
      await expect(player).toHaveAttribute("data-week", "2026-03-02");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&from=2026-03-02&to=2026-03-08$`));
      // The week shown is the page's own: Enter on an event in it chooses it, as on the week's page.
      await page.getByRole("link", { name: "Caller 4 to Number 4" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&from=2026-03-02&to=2026-03-08&event=ev-0004$`));
      // Review2's S3: playing again, Tab from Stop passes the speed and moves the focus into the week, which stops play there, the
      // focus kept on what it reached.
      await openTimeline(page, base, CASE_ID, "time", "&from=2026-03-02&to=2026-03-20");
      await play.focus();
      await page.keyboard.press("Enter");
      await expect(player).toHaveAttribute("data-playing", "on");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(player).toHaveAttribute("data-playing", "off");
      expect(await page.evaluate(() => document.activeElement?.closest("[data-part=stepped]") !== null)).toBe(true);
      await expect(page.locator("#timeline-player-said")).toHaveText(/^Stopped/);
      const held = await page.evaluate(() => document.activeElement?.textContent ?? "");
      const at = page.url();
      await page.waitForTimeout(2_500);
      expect(page.url()).toBe(at);
      expect(await page.evaluate(() => document.activeElement?.textContent ?? "")).toBe(held);
    });
  });

  test("TK10: the kinds by keys alone: Space unticks a kind, Enter on Show these kinds narrows every view; an item chosen from an event by Enter, and dropped (FC6 part 4)", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      await expect(page.getByRole("checkbox", { name: "Called (4)" })).toBeChecked();
      await expect(page.getByRole("checkbox", { name: "Met (1)" })).toBeChecked();
      // Review3's M1: Show these kinds with every box ticked is no narrowing: the page with no kind in its address.
      await page.getByRole("button", { name: "Show these kinds" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time$`));
      await page.getByRole("checkbox", { name: "Called (4)" }).focus();
      await page.keyboard.press("Space");
      await expect(page.getByRole("checkbox", { name: "Called (4)" })).not.toBeChecked();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Show these kinds" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=time&choose=kinds&kind=MET$`));
      // The meeting of the 7th alone: one event on one day, so counted by the hour (TL2).
      await expect(page.getByRole("table", { name: "Events in each period" }).getByRole("rowheader")).toHaveText(["Saturday 7 March 2026, 22:00 to 23:00"]);
      await page.getByRole("link", { name: "List", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=list&kind=MET$`));
      await expect(page.getByText("Showing 1 to 1 of 1 event.")).toBeVisible();
      await page.getByRole("link", { name: "Show every kind" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=list$`));
      // An item, from a chosen event: Only events with Number 2, then any item again.
      await page.getByRole("link", { name: "Caller 2 to Number 2" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("link", { name: "Only events with Number 2" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=list&item=n-to-2$`));
      await expect(page.getByText("Only events with Number 2")).toBeVisible();
      await expect(page.getByText("Showing 1 to 1 of 1 event.")).toBeVisible();
      await page.getByRole("link", { name: "Show events with any item" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${CASE_ID}&view=list$`));
    });
  });

  test("TK11: Save as a trend by keys alone: the title typed, Enter on Save as a trend posts the trend's own fields to the trends page (FC6 part 5)", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      // The trends page's own save is TB33's; here, what the timeline's form sends when a keyboard sends it.
      let posted = "";
      await page.route(/\/reports\/trends\?case=/, async (route) => {
        posted = route.request().postData() ?? "";
        await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html lang=\"en-GB\"><title>Saved</title><h1>Saved</h1></html>" });
      });
      await openTimeline(page, base, CASE_ID, "time", "&from=2026-03-02&to=2026-03-20");
      const title = page.getByRole("textbox", { name: "The trend's title" });
      await expect(title).toHaveValue("Called and Met by week");
      await title.focus();
      await page.keyboard.press("Control+A");
      await page.keyboard.type("Harbour calls by week");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Save as a trend" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
      const sent = new URLSearchParams(posted);
      expect([sent.get("action"), sent.get("title"), sent.getAll("types"), sent.get("weeks"), sent.get("group_by"), sent.get("interval"), sent.get("measure")]).toEqual(["save", "Harbour calls by week", ["CALLED", "MET"], "3", "event_type", "week", "count"]);
      expect(sent.get("_csrf")).toMatch(/.+/);
    });
  });

  test("TK8: on a list of 60, Enter on Next page opens the second page and Previous page the first (FC6)", async ({ page }) => {
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, BUSY_ID, "list");
      await expect(page.getByText("Showing 1 to 50 of 60 events.")).toBeVisible();
      await page.getByRole("link", { name: "Next page" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${BUSY_ID}&view=list&page=2$`));
      await expect(page.getByText("Showing 51 to 60 of 60 events.")).toBeVisible();
      await expect(page.getByRole("table", { name: "Events, newest first" }).getByRole("row")).toHaveCount(11);
      await page.getByRole("link", { name: "Previous page" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/cases/timeline\\?case=${BUSY_ID}&view=list&page=1$`));
      await expect(page.getByText("Showing 1 to 50 of 60 events.")).toBeVisible();
    });
  });
});
