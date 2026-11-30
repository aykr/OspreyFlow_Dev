// The live graph page's Ranking section with scripts switched off (slice GG4i2; ADR-152 decision 6 and invariant I4; scenario MT15): the
// panel is not drawn, so no control of it is reached and no metric is asked; the page says the live graph needs scripts. Whether the
// owner's parity line covers ranking is his: the proposed word is `GG4i2_PARITY_EXCEPTIONS.diff`, beside the slice's report.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openLive, withLive } from "../liveGraphServer.js";
import { METRICS_WORLD, metricsSnapshot } from "../metricsConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test("MT15f: with scripts off no control of the Ranking section is shown or reached, and no metric is asked", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, metricsCalls }) => {
      await openLive(page, base);
      await expect(page.getByText("The live graph needs scripts switched on.")).toBeVisible();
      // Drawn by the server, inside the canvas region that only the module shows.
      await expect(page.locator("#live-graph #live-metrics")).toBeAttached();
      await expect(page.locator("#live-metrics")).toBeHidden();
      await expect(page.getByRole("button", { name: "Ranking" })).toHaveCount(0);
      await expect(page.getByRole("combobox", { name: "Rank by" })).toHaveCount(0);
      for (let i = 0; i < 12; i += 1) {
        await page.keyboard.press("Tab");
        const inPanel = await page.evaluate(() => document.activeElement?.closest("#live-metrics") !== null);
        expect(inPanel).toBe(false);
      }
      expect(metricsCalls).toHaveLength(0);
    },
    { snapshots: [metricsSnapshot("analyst")], level: "editor", rightsByReader: [METRICS_WORLD.answers.rights["analyst"]?.rights ?? []], metrics: { readers: ["analyst"] } },
  );
});
