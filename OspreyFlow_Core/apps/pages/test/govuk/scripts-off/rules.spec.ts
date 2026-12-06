// Rules and Monitoring's *What raises alerts* with scripts switched off (slice RM2a1; ADR-152 decision 6 and invariant I4; scenario RU12):
// the inventory and the lists whole, and the filter sent as a plain GET form. `../keyboard/rules.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { goldenConduit, goldenReaders } from "../../support/goldenConduit.js";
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
test.use({ javaScriptEnabled: false });

test.describe("what raises alerts with scripts switched off", () => {
  test("RUO1: the inventory and the lists are whole, and the filter is a form that works without a script", async ({ page }) => {
    const routes = ["rules-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-rules-off-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["rules-official"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      // The sign-in's Home render (FRM1: HM1) reads the case the golden world lists: not the page's, so not a case's misses.
      conduit.misses.splice(0);
      await page.goto(`${service.base}/rules?case=case-rules`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("All alert rules"); // batch 9
      await expect(page.locator("table.rules__table tbody tr")).toHaveCount(5);
      // Batch 9: the lists are a view of their own (the tree's Screening lists leaf), not repeated under the inventory.
      await expect(page.locator("table.rules__lists")).toHaveCount(0);
      // The filters are folded (the final prototype's All alert rules): a details element, which opens with no script.
      await page.locator("summary", { hasText: "Filter the rules" }).click();
      await page.getByLabel("Filter by about").fill("identifier");
      await page.getByRole("button", { name: "Filter" }).press("Enter");
      await expect(page.locator("table.rules__table tbody tr")).toHaveCount(1);
      await page.goto(`${service.base}/rules?case=case-rules&part=screening`);
      await expect(page.locator("table.rules__lists tbody tr")).toHaveCount(2);
      expect(conduit.misses).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });

  test("RUO2: one rule's page and Changes are whole, and Show more is a link that works without a script (RM2a2)", async ({ page }) => {
    const routes = ["rule-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-rule-off-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["rule-author"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      // The sign-in's Home render (FRM1: HM1) reads the case the golden world lists: not the page's, so not a case's misses.
      conduit.misses.splice(0);
      await page.goto(`${service.base}/rules?case=case-rulebook&rule=rulebook-scheduled`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accounts checked each morning");
      await expect(page.getByRole("list", { name: "Runs of Accounts checked each morning" }).locator("li")).toHaveCount(2);
      await page.goto(`${service.base}/rules?case=case-rulebook&changes=1`);
      await expect(page.locator("table.rule__audit tbody tr")).toHaveCount(100);
      await page.getByRole("link", { name: "Show more" }).press("Enter");
      await expect(page.getByText("Showing 101 to 200 of 340 entries.")).toBeVisible();
      expect(conduit.misses).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });

  test("RUO3: held rows are whole, and a rejection is asked and sent as plain forms without a script (RM6)", async ({ page }) => {
    const routes = ["held-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-held-off-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["held-author"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      // The sign-in's Home render (FRM1: HM1) reads the case the golden world lists: not the page's, so not a case's misses.
      conduit.misses.splice(0);
      await page.goto(`${service.base}/rules?case=case-held&held=1`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Held rows");
      await expect(page.locator("section.held__load")).toHaveCount(4);
      // Release load A first, as this world's golden does, so each read after a write is the route's own.
      await page.locator("section.held__load").nth(0).getByRole("button", { name: /^Release and load/ }).press("Enter");
      await page.getByRole("button", { name: "Yes, release and load" }).press("Enter");
      await expect(page.getByText("Released and loaded: 2 link(s) made.")).toBeVisible();
      const second = page.locator("section.held__load").nth(0);
      await second.getByLabel(/^Reason \(required to reject\)/).fill("Checked with the bank: the payments are a payroll run");
      await second.getByRole("button", { name: /^Reject/ }).press("Enter");
      await page.getByRole("button", { name: "Yes, reject" }).press("Enter");
      await expect(page.getByText("Rejected 1 row(s); they will not be loaded.")).toBeVisible();
      expect(conduit.misses).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });

  test("RUO4: a rule's frame is a plain form without a script: the dataset chosen by a GET form, the frame saved by a POST (RM2b1)", async ({ page }) => {
    const routes = ["rule-draft-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-draft-off-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["draft-author"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      // The sign-in's Home render (FRM1: HM1) reads the case the golden world lists: not the page's, so not a case's misses.
      conduit.misses.splice(0);
      await page.goto(`${service.base}/rules?case=case-drafting&new=1`);
      await page.getByLabel("Harbour payments (synthetic)", { exact: true }).check();
      await page.getByRole("button", { name: "Continue" }).press("Enter");
      await page.getByLabel("Rule name", { exact: true }).fill("Payments to new payees");
      await page.getByLabel("Wing team", { exact: true }).check();
      await page.getByLabel("On a schedule", { exact: true }).check();
      await page.getByLabel("At", { exact: true }).selectOption("7");
      await page.getByRole("button", { name: "Save as a draft" }).press("Enter");
      await expect(page.getByText("is saved as a draft. A draft never runs.")).toBeVisible();
      expect(conduit.misses).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });
});
