// Watches with scripts switched off (slice RM3a; ADR-152 decision 6 and invariant I4; scenario WH11): the watches and the patterns whole,
// a pattern watched and a schedule set as plain POST forms. `../keyboard/watches.spec.ts` is the same walk with scripts on.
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

test.describe("watches with scripts switched off", () => {
  test("WHO1: the watches are whole, and a pattern watched and a schedule set work as plain forms", async ({ page }) => {
    const routes = ["watches-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-watch-off-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["watch-owner"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/watches?case=case-watching`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Watches and hotlists"); // batch 4: the place's name
      await expect(page.locator("table", { has: page.locator("caption", { hasText: "Your watched patterns" }) }).locator("tbody tr")).toHaveCount(2);
      await page.getByLabel("Calls after midnight", { exact: true }).check();
      await page.getByRole("button", { name: "Watch it" }).press("Enter");
      await expect(page.locator("table", { has: page.locator("caption", { hasText: "Your watched patterns" }) }).locator("tbody tr")).toHaveCount(3);
      const row = page.locator("table", { has: page.locator("caption", { hasText: "Your watched patterns" }) }).locator("tbody tr").first();
      await row.getByLabel("Every week").check();
      await row.locator("select[name=hour]").selectOption("9");
      await row.locator("select[name=weekday]").selectOption("2");
      await row.getByRole("button", { name: /^Set the schedule/ }).press("Enter");
      await expect(page.getByText("The schedule is set.")).toBeVisible();
      expect(conduit.misses).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });

  test("WHO2: a hotlist kept and its audience changed as plain forms without a script (RM3b)", async ({ page }) => {
    const routes = ["hotlists-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-hot-off-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["watch-owner"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/watches?case=case-watching`);
      await page.getByLabel("Phone number, email address or account number").fill("07700 900111");
      await page.locator("#review-day").fill("1");
      await page.locator("#review-month").fill("3");
      await page.locator("#review-year").fill("2027");
      await page.locator("#new-audience-2").check();
      await page.getByRole("button", { name: "Keep the hotlist" }).press("Enter");
      await expect(page.getByText("07700 900111 is on your hotlists. Its alerts reach whom you chose.")).toBeVisible();
      const first = page.locator("table", { has: page.locator("caption", { hasText: "Your hotlists" }) }).locator("tbody tr").first();
      await first.locator("input[value=team]").check();
      await first.getByRole("button", { name: /^Change who its alerts reach/ }).press("Enter");
      await expect(page.getByText("Alerts from that hotlist now reach whom you chose.")).toBeVisible();
      expect(conduit.misses).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });
});
