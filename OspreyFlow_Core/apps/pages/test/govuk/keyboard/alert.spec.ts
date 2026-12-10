// An alert's own page on the GOV.UK tree by keyboard alone, with scripts on (slice RM1c; `CLAUDE.md` rule 13; ADR-146 decision 6; scenario
// AL14). The page is read-only, so its actions are its links: the tab order through them in the page's own order with the skip link first,
// and Enter on each doing what it says. The address `/alerts/<id>` is followed to the page. The service is the real one for the `govuk`
// tree, over the golden Conduit (the routes' own answers). No `page.mouse`, no `.click()`.
import { FOOTER_TAB_STOPS } from "../../support/footerStops.js";
import { treeStops } from "../../support/placeTree.js";
import { expect, test } from "@playwright/test";

import { goldenConduit, goldenReaders } from "../../support/goldenConduit.js";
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

const ROUTES = ["alert-address-route", "alert-explain-route", "alert-queue-route", "case-list-route", "me-route", "alert-work-route"];

async function withService(run: (service: Govuk, conduit: GoldenConduit) => Promise<void>, reader = "official-analyst"): Promise<void> {
  const conduit = await goldenConduit(ROUTES, Object.fromEntries(goldenReaders(ROUTES).map((r, n) => [r, `tok-alert-keyboard-${n}-${r}`])));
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
      // The skip link and the sign-out first; then Claim (RM1d1) and the close form's fields (RM1d2); the links last, in the page's order.
      const order = await tabOrder(page);
      // The frame (FRM1): the reader's two places (HM2), then the sign-out and the account link (SI1).
      // Batch 9: then Rules and alerts' tree, beside the alert, for its case, no leaf current; then (R52) Show on the graph, before Claim.
      const tree = treeStops("case-wing", null);
      // R109: the alert's case chosen, so the tree begins with a plain Change case.
      // R223 (P2): the frame's plain Search link (both it and the box are stops in this world, which draws no pack stylesheet), then the
      // context bar's place and the case bar's Ask AI, the alert's case flowing through.
      expect(order.slice(0, 14 + tree.length)).toEqual(["a: Skip to main content", "a: Home", "a: Analyse networks", "a: Rules and alerts", "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out", "a: Rules and alerts", "a: AI Ask AI about this case", "a: Change case", ...tree, "a: Show on the graph", "button: Claim"]);
      expect(order).toContain("button: Close the alert");
      // The tail's length follows the footer's (S3 added its third link).
      expect(order.slice(-(3 + FOOTER_TAB_STOPS.length))).toEqual(["a: See the trend", "a: Back to the queue", "a: Back to Home", ...FOOTER_TAB_STOPS]);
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
      await page.getByRole("radio", { name: "Cam Closer" }).focus();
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

  test("AK6: Close the alert by keyboard: a reason by Space, why in words, Enter on the button, then the next alert (RM1d2)", async ({ page }) => {
    await withService(async (s) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}/alerts?alert=alert-words-2`);
      await page.getByRole("radio", { name: "True match" }).focus();
      await page.keyboard.press("Space");
      await page.getByLabel("Why, in words: the reason for closing").focus();
      await page.keyboard.type("Matched the bank's own record");
      await page.getByRole("button", { name: "Close the alert" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/alert=alert-words-12&done=closedTrue/);
      // The next alert is high and shared with the case: its proposal by keyboard.
      await page.getByRole("radio", { name: "False positive" }).focus();
      await page.keyboard.press("Space");
      await page.getByLabel("Why, in words: the reason for closing").focus();
      await page.keyboard.type("A different person of the same name");
      await page.getByRole("button", { name: "Propose the close" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/done=proposed/);
      await page.goto(`${s.base}/alerts?alert=alert-words-12`);
      await page.getByRole("button", { name: "Approve" }).count().then((n) => expect(n).toBe(0));
      await page.getByLabel("Why withdraw it").focus();
      await page.keyboard.type("I asked the wrong question");
      await page.getByRole("button", { name: "Withdraw the close" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Withdrawn: the alert is yours again.")).toBeVisible();
    }, "closer");
  });

  test("AK7: Approve and Send back by keyboard (RM1d2)", async ({ page }) => {
    await withService(async (s) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}/alerts?alert=alert-words-7`);
      await page.getByRole("button", { name: "Approve" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Approved: the alert is closed.")).toBeVisible();
      await page.goto(`${s.base}/alerts?alert=alert-words-14`);
      await page.getByLabel("Why send it back").focus();
      await page.keyboard.type("Look at the second account first");
      await page.getByRole("button", { name: "Send back" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Sent back to the member who proposed it.")).toBeVisible();
    }, "approver");
  });

  test("AK8: Suppress until… by keyboard: the date's three parts and why typed, Enter on the button (RM1e)", async ({ page }) => {
    await withService(async (s) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}/alerts?alert=alert-desk-1`);
      // The desk team's lead's flow first meets the route's two refusals: the keyboard walks the first, yesterday.
      await page.getByLabel("Day").focus();
      await page.keyboard.type("22");
      await page.keyboard.press("Tab");
      await page.keyboard.type("11");
      await page.keyboard.press("Tab");
      await page.keyboard.type("2026");
      await page.keyboard.press("Tab");
      await page.keyboard.type("Waiting for the bank");
      await page.getByRole("button", { name: "Suppress until…" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("A suppression ends today or later.")).toBeVisible();
    }, "suppressor");
  });
});
