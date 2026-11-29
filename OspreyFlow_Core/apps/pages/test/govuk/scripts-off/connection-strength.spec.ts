// Connection strength with scripts switched off (slice RM4a; ADR-152 decision 6 and invariant I4; scenario CN10): the influencers whole,
// and the override changed as a plain POST form. `../keyboard/connection-strength.spec.ts` is the same walk with scripts on.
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
      await page.getByLabel("Why, in words").fill("Cash payments mislead in this case");
      await page.getByRole("button", { name: "Change" }).press("Enter");
      await expect(page.getByText("This case's influencers are saved.")).toBeVisible();
      await expect(page.locator("table.strength__table tbody tr")).toHaveCount(2);
      expect(conduit.misses).toEqual([]);
    } finally {
      await service.stop();
      await conduit.stop();
    }
  });
});
