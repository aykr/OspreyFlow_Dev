// Batch 9 (0.7.5, R52): an alert's What matched with scripts switched off: every item it matched with its type, Show on the graph a
// plain link that changes nothing, and its button a plain form that puts those items on the case's graph; over the kit's recorded
// Conduit (`test/recorded/b9-alert.json`). `../keyboard/b9-alert-matched.spec.ts` is the same walk with scripts on.
import { expect, test } from "@playwright/test";

import { recordedConduit, recording } from "../../kit/page.js";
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

test.describe("an alert's What matched with scripts switched off (batch 9)", () => {
  test("B9CO2: open an alert, see every item it matched, follow Show on the graph, and put them on the graph", async ({ page }) => {
    const token = "tok-b9-alert-off";
    const conduit = await recordedConduit(recording("b9-alert"), token);
    const service = await startQueueService(assets, conduit.url, token);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/alerts?alert=alert-b9-s1`);
      const matched = page.locator("main ul", { has: page.getByText("Robin Third (Person)") });
      await expect(matched.locator("li")).toHaveText(["07700 900418 (Phone number)", "Robin Third (Person)", "Handset seized in Wing F (Device)"]);
      await page.getByRole("link", { name: "Show on the graph" }).press("Enter");
      await expect(page).toHaveURL(/\/alerts\?alert=alert-b9-s1&show=graph#what-matched$/);
      expect(conduit.sent).toEqual([]);
      await page.getByRole("button", { name: "Show on the graph" }).press("Enter");
      await expect(page).toHaveURL(/\/cases\/graph\?case=case-b9$/);
      await expect(page.getByText("What the alert matched: 3 items put on the case's graph.")).toBeVisible();
      // One write, then the graph page's own read (batch 8's timeline strip, `graphTimeline.ts`).
      expect(conduit.sent.map((s) => s.request)).toEqual(["POST /v1/investigations/case-b9/working-set/add-by-ids", "POST /v1/analytics/histogram"]);
    } finally {
      await service.stop();
      await conduit.close();
    }
  });
});
