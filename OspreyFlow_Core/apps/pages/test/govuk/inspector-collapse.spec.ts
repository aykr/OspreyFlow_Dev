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

test("IC1 (F07): with nothing selected, the Inspector is as tall as what it says, and Metrics follows it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withCases(assets, async (base) => {
    await openCases(page, base, "/cases/graph?case=k-harbour");
    const box = (slot: string) =>
      page.evaluate((id) => {
        const r = document.querySelector(`[data-panel-slot='${id}']`)?.getBoundingClientRect();
        return r ? { top: r.top, bottom: r.bottom, height: r.height } : null;
      }, slot);
    await expect.poll(async () => (await box("inspector"))?.height ?? 0).toBeGreaterThan(0);
    const inspector = await box("inspector");
    const metrics = await box("metrics");
    expect(inspector?.height, "the Inspector's height with nothing selected").toBeLessThan(160);
    expect((metrics?.top ?? 0) - (inspector?.bottom ?? 0), "the gap from the Inspector to Metrics").toBeLessThan(40);
  });
});
