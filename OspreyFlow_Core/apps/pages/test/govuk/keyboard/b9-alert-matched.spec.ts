// Batch 9 (0.7.5, R52): an alert's What matched, by keyboard alone with scripts on (`CLAUDE.md` rule 13): the alert opened, Show on the
// graph followed by Enter, what it would change read, and its button pressed by Enter, landing on the case's graph with the message;
// over the kit's recorded Conduit (`test/recorded/b9-alert.json`). No `page.mouse`, no `.click()`.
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

test.describe("an alert's What matched with scripts (batch 9)", () => {
  test("B9CK2: open an alert, follow Show on the graph by Enter, then press its button by Enter", async ({ page }) => {
    const token = "tok-b9-alert-keyboard";
    const conduit = await recordedConduit(recording("b9-alert"), token);
    const service = await startQueueService(assets, conduit.url, token);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/alerts?alert=alert-b9-s1`);
      await expect(page.getByRole("heading", { name: "What matched", level: 2 })).toBeVisible();
      await expect(page.getByText("Robin Third (Person)")).toBeVisible();
      await page.getByRole("link", { name: "Show on the graph" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Show on the graph adds these 3 items to the case's graph", { exact: false })).toBeVisible();
      expect(conduit.sent).toEqual([]);
      await page.getByRole("button", { name: "Show on the graph" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/cases\/graph\?case=case-b9$/);
      await expect(page.getByText("What the alert matched: 3 items put on the case's graph.")).toBeVisible();
      // One write, exactly the matched items; then the graph page's own read (batch 8's timeline strip, `graphTimeline.ts`).
      expect(conduit.sent.map((s) => [s.request, JSON.parse(s.body) as unknown])).toEqual([
        ["POST /v1/investigations/case-b9/working-set/add-by-ids", { node_ids: ["n-b9-phone", "n-b9-person", "n-b9-device"], link_ids: [] }],
        ["POST /v1/analytics/histogram", { filter: { investigation_scope: "case-b9" }, bucketing: "fixed_interval", interval_seconds: 86400 }],
      ]);
    } finally {
      await service.stop();
      await conduit.close();
    }
  });
});
