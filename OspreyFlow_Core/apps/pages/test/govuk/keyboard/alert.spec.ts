// An alert's own page on the GOV.UK tree by keyboard alone, with scripts on (slice RM1c; `CLAUDE.md` rule 13; ADR-146 decision 6; scenario
// AL14). The page is read-only, so its actions are its links: the tab order through them in the page's own order with the skip link first,
// and Enter on each doing what it says. The address `/alerts/<id>` is followed to the page. The service is the real one for the `govuk`
// tree, over the golden Conduit (the routes' own answers). No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";

import { goldenConduit } from "../../support/goldenConduit.js";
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

const READERS = ["official-analyst", "secret-analyst", "harbour-analyst", "no-right", "counts-only", "nobody", "claimer", "assigner", "lead", "member"];
const ROUTES = ["alert-address-route", "alert-explain-route", "alert-queue-route", "case-list-route", "me-route", "alert-work-route"];

async function withService(run: (service: Govuk, conduit: GoldenConduit) => Promise<void>, reader = "official-analyst"): Promise<void> {
  const conduit = await goldenConduit(ROUTES, Object.fromEntries(READERS.map((r, n) => [r, `tok-alert-keyboard-${n}-${r}`])));
  const service = await startQueueService(assets, conduit.url, conduit.tokens[reader] as string);
  try {
    await run(service, conduit);
  } finally {
    await service.stop();
    await conduit.stop();
  }
}

test.describe("an alert's own page with scripts", () => {
  test("AK1: the address opens the page, and Tab reaches the skip link, the sign-out and each link in the page's order", async ({ page }) => {
    await withService(async (s) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}/alerts/alert-wing-1`);
      await expect(page).toHaveURL(new RegExp("/alerts\\?alert=alert-wing-1$"));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Structuring");
      expect(await tabOrder(page)).toEqual(["a: Skip to main content", "button: Sign out", "button: Claim", "a: See the trend", "a: Back to the queue", "a: Back to Home"]);
    });
  });

  test("AK2: Enter on Back to the queue opens the alert's case's queue", async ({ page }) => {
    await withService(async (s) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}/alerts?alert=alert-wing-1`);
      await page.getByRole("link", { name: "Back to the queue" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp("/alert-queue\\?case=case-wing$"));
      await expect(page.getByRole("table")).toBeVisible();
    });
  });

  test("AK3: the refusal page's one way on is a tab stop, and Enter on it opens the queue", async ({ page }) => {
    await withService(async (s) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}/alerts?alert=alert-that-is-not-there`);
      await expect(page.getByText("There is no alert at this address that you can see.")).toBeVisible();
      await page.getByRole("link", { name: "Back to the queue" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp("/alert-queue$"));
    });
  });

  test("AK4: Enter on Claim claims the alert, and Enter on Release releases it (RM1d1)", async ({ page }) => {
    await withService(async (s) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}/alerts?alert=alert-wing-1`);
      await page.getByRole("button", { name: "Claim" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("You have claimed this alert.")).toBeVisible();
      await expect(page.getByText("Claimed by you")).toBeVisible();
      await page.getByRole("button", { name: "Release" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Released for someone else.")).toBeVisible();
    }, "claimer");
  });

  test("AK5: Give to by keyboard: a person chosen with Space, and Enter on Give (RM1d1)", async ({ page }) => {
    await withService(async (s) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}/alerts?alert=alert-words-1`);
      await page.getByRole("radio", { name: "Ash Assigner" }).focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("radio", { name: "Sam Example" })).toBeChecked();
      await page.getByRole("button", { name: "Give" }).focus();
      await page.keyboard.press("Enter");
      // The route said yes to Sam (the golden answers this body alone), and the page says it was given.
      await expect(page).toHaveURL(/done=given/);
      await expect(page.getByText(/^Given to /)).toBeVisible();
    }, "assigner");
  });
});
