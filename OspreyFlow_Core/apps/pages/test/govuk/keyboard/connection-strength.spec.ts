// Connection strength on the GOV.UK tree by keyboard alone, with scripts on (slice RM4a; `CLAUDE.md` rule 13; ADR-139; scenario CN10):
// an influencer switched off, the composition left as the installation chooses, why typed, and Enter on Change, over the golden Conduit.
// No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";

import { caseListBeside, goldenConduit, goldenReaders } from "../../support/goldenConduit.js";
import { startQueueService } from "../alertQueueServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("connection strength with scripts", () => {
  test("CNK1: an influencer switched off and why typed by keyboard alone, and Enter on Change saves it", async ({ page }) => {
    const routes = ["strength-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-strength-keyboard-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["strength-author"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/connection-strength?case=case-strength`);
      await page.getByLabel("Paid in cash", { exact: true }).focus();
      await page.keyboard.press("Space");
      await page.getByLabel("Why, in words", { exact: true }).focus();
      await page.keyboard.type("Cash payments mislead in this case");
      await page.getByRole("button", { name: "Change" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("This case's influencers are saved.")).toBeVisible();
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });
});

test.describe("the installation set with scripts (RM4b1)", () => {
  test("CNK2: Enter on Approve asks first, and Enter on the answer approves the waiting version", async ({ page }) => {
    const routes = ["strength-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-set-keyboard-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["set-checker"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/connection-strength?case=case-strength`);
      await page.getByRole("button", { name: /^Approve version 3/ }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Approve version 3 of the installation's influencers?")).toBeVisible();
      await page.getByRole("button", { name: "Yes, approve it" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Approved. It is the set in force now.")).toBeVisible();
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });
});

test.describe("an influencer written by form with scripts (RM4b2)", () => {
  test("CNK3: each step by keyboard alone, and Enter on Add this influencer proposes it in a new version", async ({ page }) => {
    const routes = ["strength-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-form-keyboard-${n}-${r}`])), { beside: caseListBeside("case-strength", "Strength review") });
    const service = await startQueueService(assets, conduit.url, conduit.tokens["set-proposer"] as string);
    const choose = async (label: string): Promise<void> => {
      await page.getByLabel(label, { exact: true }).focus();
      await page.keyboard.press("Space");
    };
    const next = async (name = "Next"): Promise<void> => {
      await page.getByRole("button", { name }).focus();
      await page.keyboard.press("Enter");
    };
    try {
      await page.goto(`${service.base}/session/sign-in`);
      // The sign-in's Home render (FRM1: HM1) reads the case the golden world lists: not the page's, so not a case's misses.
      conduit.misses.splice(0);
      await page.goto(`${service.base}/connection-strength?case=case-strength`);
      await page.getByRole("link", { name: "Add an influencer to a new version" }).focus();
      await page.keyboard.press("Enter");
      await page.getByLabel("Label in the legend").focus();
      await page.keyboard.type("Paid in cash or by card");
      await choose("A kind of record");
      await next();
      await choose("Payment");
      await next();
      await choose("method");
      await next();
      for (const label of ["cash", "card", "PAID", "KNOWS", "Add a boost before the curve"]) await choose(label);
      await next();
      await page.getByLabel("The boost (above 0, at most 2)").focus();
      await page.keyboard.type("0.4");
      await page.getByLabel("Why, in words, for the approver").focus();
      await page.keyboard.type("Card payments weigh more");
      await next("Add this influencer");
      await expect(page.getByText("Proposed. It changes nothing until a second person who holds the right approves it.")).toBeVisible();
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });
});
