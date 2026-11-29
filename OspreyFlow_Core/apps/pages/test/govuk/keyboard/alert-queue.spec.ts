// The GOV.UK tree's alert queue by keyboard alone, with scripts on (slice RM1a; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4; scenario AQ9).
// The page has no action of its own beyond links (it is read-only: nothing closes, assigns or edits), so the cases that prove it are the tab
// order through the queue and through the list of cases, in the page's own order with the skip link first, and that Enter on a link does what
// it says. The service is the real one for the `govuk` tree; the Conduit answers with the real queue route's and case list's own answers (the
// golden Conduit, slice RM1b), so the rows and the cases are the route's. No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { goldenConduit, goldenOf } from "../../support/goldenConduit.js";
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

const READERS = ["official-analyst", "secret-analyst", "harbour-analyst", "no-right", "counts-only", "nobody"];
const WING = "case-wing";
/** The reader's queue of the wing case and their cases, as the routes answered them. */
const rows = goldenOf("alert-queue-route", "wing", "official-analyst", "").body as { alert: { id: string }; summary: string }[];
const cases = goldenOf("case-list-route", "cases", "official-analyst", "").body as { id: string; name: string }[];

async function withService(run: (service: Govuk, conduit: GoldenConduit) => Promise<void>): Promise<void> {
  const conduit = await goldenConduit(["alert-queue-route", "case-list-route", "alert-address-route", "alert-explain-route"], Object.fromEntries(READERS.map((r, n) => [r, `tok-keyboard-${n}-${r}`])));
  const service = await startQueueService(assets, conduit.url, conduit.tokens["official-analyst"] as string);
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
      expect(await tabOrder(page)).toEqual(["a: Skip to main content", "button: Sign out", ...rows.map((row) => `a: ${row.summary}`), "a: All cases", "a: Back to Home"]);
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
      expect(await tabOrder(page)).toEqual(["a: Skip to main content", "button: Sign out", ...cases.map((c) => `a: ${c.name}`), "a: Back to Home"]);
      await page.getByRole("link", { name: "Wing review" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/alert-queue\\?case=${WING}$`));
      await expect(page.getByRole("table")).toBeVisible();
      await page.getByRole("link", { name: "All cases" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp("/alert-queue$"));
    });
  });

  test("QK3: the skip link takes focus to the main landmark, and the next Tab is the first link inside it", async ({ page }) => {
    await withService(async (s) => {
      await openQueue(page, s.base, `/alert-queue?case=${WING}`);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: (rows[0] as { summary: string }).summary })).toBeFocused();
    });
  });
});
