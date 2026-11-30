// The GOV.UK tree's alert queue by keyboard alone, with scripts on (slice RM1a; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4; scenario AQ9).
// The page has no action of its own beyond links (it is read-only: nothing closes, assigns or edits), so the cases that prove it are the tab
// order through the queue and through the list of cases, in the page's own order with the skip link first, and that Enter on a link does what
// it says. The service is the real one for the `govuk` tree; the Conduit answers with the real queue route's and case list's own answers (the
// golden Conduit, slice RM1b), so the rows and the cases are the route's. No `page.mouse`, no `.click()`.
import { FOOTER_TAB_STOPS } from "../../support/footerStops.js";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { goldenConduit, goldenOf, goldenReaders } from "../../support/goldenConduit.js";
import type { GoldenConduit } from "../../support/goldenConduit.js";
import { startQueueService } from "../alertQueueServer.js";
import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets, Govuk } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const ROUTES = ["alert-queue-route", "case-list-route", "alert-address-route", "alert-explain-route"];
const WING = "case-wing";
/** The reader's queue of the wing case and their cases, as the routes answered them. */
const rows = goldenOf("alert-queue-route", "wing", "official-analyst", "").body as { alert: { id: string }; summary: string }[];
const cases = goldenOf("case-list-route", "cases", "official-analyst", "").body as { id: string; name: string }[];

/** RM1f: the filter form's stops, in React's order, each named as the browser names a focused field (a select by its options' words). */
const FILTER_STOPS = [
  "select: All, suppressed includedMineMy teams'Unassigned",
  "input: ",
  "select: Open, claimed and closingClosedAll",
  "select: Every kindRulesHotlistsWatched patternsRaised by an analystDrawn items",
  "select: AnyHighMediumLow",
  "button: Filter",
];

async function withService(run: (service: Govuk, conduit: GoldenConduit) => Promise<void>, reader = "official-analyst"): Promise<void> {
  const conduit = await goldenConduit(ROUTES, Object.fromEntries(goldenReaders(ROUTES).map((r, n) => [r, `tok-keyboard-${n}-${r}`])));
  const service = await startQueueService(assets, conduit.url, conduit.tokens[reader] as string);
  try {
    await run(service, conduit);
  } finally {
    await service.stop();
    await conduit.stop();
  }
}

async function openQueue(page: Page, base: string, path: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${path}`);
}

test.describe("the alert queue page with scripts", () => {
  test("QK1: Tab reaches the skip link first, then the sign-out, each alert's link (RM1c), the way to all cases and the way back, in the page's order", async ({ page }) => {
    await withService(async (s) => {
      await openQueue(page, s.base, `/alert-queue?case=${WING}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Alert queue");
      await expect(page.getByRole("row")).toHaveCount(rows.length + 1); // the header row and each alert the route sent
      expect(await tabOrder(page)).toEqual(["a: Skip to main content", "button: Sign out", "a: Your account", ...FILTER_STOPS, ...rows.map((row) => `a: ${row.summary}`), "a: All cases", "a: Back to Home", ...FOOTER_TAB_STOPS]);
    });
  });

  test("QK4: Enter on an alert's link opens its own page (RM1c, rule 13)", async ({ page }) => {
    await withService(async (s) => {
      await openQueue(page, s.base, `/alert-queue?case=${WING}`);
      const first = rows[0] as { alert: { id: string }; summary: string };
      await page.getByRole("link", { name: first.summary }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${s.base}/alerts?alert=${encodeURIComponent(first.alert.id)}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });
  });

  test("QK2: with no case, Tab reaches a link to each case, and Enter on one opens its queue", async ({ page }) => {
    await withService(async (s) => {
      await openQueue(page, s.base, "/alert-queue");
      expect(await tabOrder(page)).toEqual(["a: Skip to main content", "button: Sign out", "a: Your account", ...cases.map((c) => `a: ${c.name}`), "a: Back to Home", ...FOOTER_TAB_STOPS]);
      await page.getByRole("link", { name: "Wing review" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/alert-queue\\?case=${WING}$`));
      await expect(page.getByRole("table")).toBeVisible();
      await page.getByRole("link", { name: "All cases" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp("/alert-queue$"));
    });
  });

  test("QK3: the skip link takes focus to the main landmark, and the next Tab is the first field inside it (RM1f: Whose alerts)", async ({ page }) => {
    await withService(async (s) => {
      await openQueue(page, s.base, `/alert-queue?case=${WING}`);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByLabel("Whose alerts")).toBeFocused();
    });
  });
});

test.describe("the alert queue's filters by keyboard (RM1f)", () => {
  const filtered = goldenOf("alert-queue-route", "filters", "filter-official", "show=mine").body as { summary: string }[];

  test("QK5: Whose alerts chosen by keyboard alone, and Enter on Filter reads the queue for it", async ({ page }) => {
    await withService(async (s, conduit) => {
      await openQueue(page, s.base, "/alert-queue?case=case-filters");
      await page.getByLabel("Whose alerts").focus();
      await page.keyboard.press("ArrowDown");
      await page.getByRole("button", { name: "Filter" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/[?&]show=mine(&|$)/);
      await expect(page.getByRole("link", { name: (filtered[0] as { summary: string }).summary })).toBeVisible();
      await expect(page.getByLabel("Whose alerts")).toHaveValue("mine");
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    }, "filter-official");
  });

  test("QK6: a day count out of range typed and Enter: the error summary, and the queue is not read", async ({ page }) => {
    await withService(async (s, conduit) => {
      await openQueue(page, s.base, "/alert-queue?case=case-filters");
      const before = conduit.calls.length;
      await page.getByLabel("Older than, in days").focus();
      await page.keyboard.type("4000");
      await page.keyboard.press("Enter");
      await expect(page.getByText("Older than, in days, is a whole number from 1 to 3,650")).toBeVisible();
      expect(conduit.calls.slice(before).filter((c) => /alert-queue/.test(c.url))).toEqual([]);
    }, "filter-official");
  });
});

test.describe("the alert queue's filters with scripts switched off (RM1f)", () => {
  test.use({ javaScriptEnabled: false });
  const closed = goldenOf("alert-queue-route", "filters", "filter-official", "status=closed").body as { summary: string }[];

  test("QK7: Show which alerts set to Closed by the plain GET form, and the route's closed rows drawn", async ({ page }) => {
    await withService(async (s, conduit) => {
      await openQueue(page, s.base, "/alert-queue?case=case-filters");
      await page.getByLabel("Show which alerts").selectOption("closed");
      await page.getByRole("button", { name: "Filter" }).press("Enter");
      await expect(page).toHaveURL(/[?&]status=closed(&|$)/);
      await expect(page.getByRole("link", { name: (closed[0] as { summary: string }).summary })).toBeVisible();
      expect(conduit.misses).toEqual([]);
    }, "filter-official");
  });
});
