// Watches on the GOV.UK tree by keyboard alone, with scripts on (slice RM3a; `CLAUDE.md` rule 13; ADR-146 decision 4; scenario WH11):
// a saved pattern chosen and watched, and a watch's schedule set, each by Enter, over the golden Conduit (the watches routes' own
// answers). No `page.mouse`, no `.click()`.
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

test.describe("watches with scripts", () => {
  test("WHK1: a saved pattern watched by keyboard alone, then a watch's schedule set weekly, each by Enter", async ({ page }) => {
    const routes = ["watches-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-watch-keyboard-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["watch-owner"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/watches?case=case-watching`);
      await page.getByLabel("Calls after midnight", { exact: true }).focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Watch it" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Watched. It runs as data loads, and every day at 06:00.")).toBeVisible();
      const row = page.locator("table", { has: page.locator("caption", { hasText: "Your watched patterns" }) }).locator("tbody tr").first();
      await row.getByLabel("Every week").focus();
      await page.keyboard.press("Space");
      await row.locator("select[name=hour]").focus();
      for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowDown");
      await expect(row.locator("select[name=hour]")).toHaveValue("9");
      await row.locator("select[name=weekday]").focus();
      for (let i = 0; i < 2; i += 1) await page.keyboard.press("ArrowDown");
      await expect(row.locator("select[name=weekday]")).toHaveValue("2");
      await row.getByRole("button", { name: /^Set the schedule/ }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("The schedule is set.")).toBeVisible();
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });
});

test.describe("hotlists with scripts (RM3b)", () => {
  test("WHK2: a hotlist kept by keyboard alone, its identifier, date and audience typed and chosen, and Enter on Keep", async ({ page }) => {
    const routes = ["hotlists-routes"];
    const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r, n) => [r, `tok-hot-keyboard-${n}-${r}`])));
    const service = await startQueueService(assets, conduit.url, conduit.tokens["watch-owner"] as string);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/watches?case=case-watching`);
      await page.getByLabel("Phone number, email address or account number").focus();
      await page.keyboard.type("07700 900111");
      await page.keyboard.press("Tab");
      await page.keyboard.type("1");
      await page.keyboard.press("Tab");
      await page.keyboard.type("3");
      await page.keyboard.press("Tab");
      await page.keyboard.type("2027");
      await page.locator("#new-audience-2").focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Keep the hotlist" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("07700 900111 is on your hotlists. Its alerts reach whom you chose.")).toBeVisible();
      expect(conduit.misses.map((m) => `${m.method} ${m.url}`)).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });
});
