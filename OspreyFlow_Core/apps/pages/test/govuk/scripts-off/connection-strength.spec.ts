// Connection strength with scripts switched off (slice RM4a; ADR-152 decision 6 and invariant I4; scenario CN10): the influencers whole,
// and the override changed as a plain POST form. `../keyboard/connection-strength.spec.ts` is the same walk with scripts on.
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
test.use({ javaScriptEnabled: false });

test.describe("connection strength with scripts switched off", () => {
  test("CNO1: the influencers are whole, and the override changes as a plain form", async ({ page }) => {
    const routes = ["strength-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-strength-off-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["strength-author"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/connection-strength?case=case-strength`);
      await expect(page.locator("table.strength__table tbody tr")).toHaveCount(3);
      await page.getByLabel("Paid in cash", { exact: true }).check();
      await page.getByLabel("Why, in words", { exact: true }).fill("Cash payments mislead in this case");
      await page.getByRole("button", { name: "Change" }).press("Enter");
      await expect(page.getByText("This case's influencers are saved.")).toBeVisible();
      await expect(page.locator("table.strength__table tbody tr")).toHaveCount(2);
      expect(conduit.misses).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });

  test("CNO2: a waiting version sent back with words as a plain form (RM4b1)", async ({ page }) => {
    const routes = ["strength-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-set-off-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["set-checker-2"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/connection-strength?case=case-strength`);
      await page.locator("#send-back-3").fill("Too strong a boost for cash in every case");
      await page.getByRole("button", { name: /^Send it back version 3/ }).press("Enter");
      await expect(page.getByText("Sent back, with your words. The set in force is unchanged.")).toBeVisible();
      expect(conduit.misses).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });

  test("CNO3: an influencer added to the case by forms alone (RM4b2)", async ({ page }) => {
    const routes = ["strength-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-form-off-${n}-${r}`])), { beside: caseListBeside("case-strength", "Strength review") });
    const service = await startQueueService(assets, conduit.url, conduit.tokens["strength-adder"] as string);
    const next = (name = "Next"): Promise<void> => page.getByRole("button", { name }).press("Enter");
    try {
      await page.goto(`${service.base}/session/sign-in`);
      // The sign-in's Home render (FRM1: HM1) reads the case the golden world lists: not the page's, so not a case's misses.
      conduit.misses.splice(0);
      await page.goto(`${service.base}/connection-strength?case=case-strength`);
      await page.getByRole("link", { name: "Add an influencer to this case" }).press("Enter");
      await page.getByLabel("Label in the legend").fill("Paid in cash or by card");
      await page.getByLabel("A kind of record", { exact: true }).check();
      await next();
      await page.getByLabel("Payment", { exact: true }).check();
      await next();
      await page.getByLabel("method", { exact: true }).check();
      await next();
      for (const label of ["cash", "card", "PAID", "KNOWS", "Add a boost before the curve"]) await page.getByLabel(label, { exact: true }).check();
      await next();
      await page.getByLabel("The boost (above 0, at most 2)").fill("0.4");
      await next("Add this influencer");
      await expect(page.getByText("This case's influencers are saved.")).toBeVisible();
      expect(conduit.misses).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });
});
