// The GOV.UK tree's published packs page with scripts switched off (slice GR6a1; ADR-152 decision 6 and invariant I4; scenario PB11):
// the list and a version, whole, followed by links alone. `../keyboard/published.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { withPackGoldens } from "../packTrendsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("published packs with scripts switched off", () => {
  test("PBO1: the list and a version are whole, and a version is whole, with its withheld sentence", async ({ page }) => {
    await withPackGoldens(assets, "reports-reader", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports/published?case=case-estuary`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Published packs");
      await expect(page.getByRole("link", { name: "Quayside review · Version 1, 12 November 2026" })).toHaveAttribute("href", "/reports/published?case=case-estuary&pack=pack-pub-b");
      await page.goto(`${base}/reports/published?case=case-estuary&pack=pack-pub-read`);
      await expect(page.locator("section.pack-item")).toHaveCount(4);
      await expect(page.getByText("Some items of this pack are not shown to you", { exact: false })).toHaveCount(1);
    });
  });
});
