// The GOV.UK tree's Data feeds page with scripts switched off (slice GR6b; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario DF8): the same page, every feed in its table, the same stops in the same order, and the way back works by Enter, because the
// page needs no script. `../keyboard/data-feeds.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { FEEDS_CASE, FEEDS_TAB_ORDER, withFeeds } from "../dataFeedsServer.js";
import { focusThenEnter } from "../focusThenEnter.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the data feeds page with scripts switched off", () => {
  test("DO1: the page is whole, every feed in its table, and its stops come in the same order", async ({ page }) => {
    await withFeeds(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/data-feeds?case=${FEEDS_CASE}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Data feeds");
      await expect(page.getByRole("table", { name: "Data feeds" }).getByRole("row")).toHaveCount(6);
      await expect(page.getByText("Stopped: the domain model changed since it was published")).toHaveCount(1);
      expect(await tabOrder(page)).toEqual(FEEDS_TAB_ORDER);
    });
  });

  test("DO2: the way back works by Enter with no script", async ({ page }) => {
    await withFeeds(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/data-feeds?case=${FEEDS_CASE}`);
      await focusThenEnter(page, page.getByRole("link", { name: "Back to Home" }));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    });
  });
});
