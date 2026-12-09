// F07 of the visual sweep of 9 December 2026 (the owner's R205, an exception to the freeze; frame sketch §3 B and C): with nothing
// selected, the graph's Inspector takes only the height of what it says, so Metrics, Query builder and Analyse move up under it, instead
// of the Inspector stretching to an equal share of the side column (about 480px of nothing). Measured as a deployment draws it (the
// pack's stylesheet joined in), at 1440, in GR1a's keyboard world (`casesServer.ts`), whose case graph holds nothing and selects nothing.
import { expect, test } from "@playwright/test";

import { openCases, withCases } from "./casesServer.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
test(`IC1 (F07): at ${width.toString()}, with nothing selected, the Inspector is as tall as what it says, and Metrics follows it`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await withCases(assets, async (base) => {
    await openCases(page, base, "/cases/graph?case=k-harbour");
    const box = (slot: string) =>
      page.evaluate((id) => {
        const r = document.querySelector(`[data-panel-slot='${id}']`)?.getBoundingClientRect();
        return r ? { top: r.top, bottom: r.bottom, height: r.height } : null;
      }, slot);
    if (width < 1200) {
      // Below 1200px the side column starts closed (`panelFrame.css`: it lies over the canvas), so the column's rule has nothing to size
      // until the reader opens it: the closed column draws no Inspector at all, and opened it has the same short Inspector.
      expect((await box("inspector"))?.height ?? 0, "the closed column draws nothing").toBe(0);
      await page.locator('[data-action="show-side-panel"]:visible').first().click();
    }
    await expect.poll(async () => (await box("inspector"))?.height ?? 0).toBeGreaterThan(0);
    const inspector = await box("inspector");
    const metrics = await box("metrics");
    expect(inspector?.height, "the Inspector's height with nothing selected").toBeLessThan(160);
    expect((metrics?.top ?? 0) - (inspector?.bottom ?? 0), "the gap from the Inspector to Metrics").toBeLessThan(40);
  });
});
}
