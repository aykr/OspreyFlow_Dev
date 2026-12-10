// F07 of the visual sweep of 9 December 2026 (the owner's R205, an exception to the freeze; frame sketch §3 B and C): with nothing
// selected, the graph's Inspector takes only the height of what it says, so Analyse (which holds Query and Metrics as its tabs: P5) moves up under it, instead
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
test(`IC1 (F07): at ${width.toString()}, with nothing selected, the Inspector is as tall as what it says, and Analyse follows it`, async ({ page }) => {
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
    const analyse = await box("connections");
    expect(inspector?.height, "the Inspector's height with nothing selected").toBeLessThan(160);
    expect((analyse?.top ?? 0) - (inspector?.bottom ?? 0), "the gap from the Inspector to Analyse").toBeLessThan(40);
  });
});
}

// 0.7.5 P5 (the owner's 7c): the column's one Arrange control, opened, keeps all of its moves inside the column at 1440, 1024 and 390.
for (const [width, height] of [
  [1440, 900],
  [1024, 800],
  [390, 844],
] as const) {
test(`IC2 (P5): at ${width.toString()}, the Arrange control and its opened moves stay inside the side column`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await withCases(assets, async (base) => {
    await openCases(page, base, "/cases/graph?case=k-harbour");
    if (width < 1200) await page.locator('[data-action="show-side-panel"]:visible').first().click();
    const arrange = page.locator("summary", { hasText: "Arrange the column" });
    await expect(arrange).toBeVisible();
    await arrange.click();
    const inside = await page.evaluate(() => {
      const side = document.querySelector("[data-panel-frame='side']")?.getBoundingClientRect();
      const buttons = [...document.querySelectorAll("details.panel-frames__arrange button")].map((b) => b.getBoundingClientRect());
      if (!side) return { n: 0, ok: false };
      return { n: buttons.length, ok: buttons.every((r) => r.left >= side.left - 1 && r.right <= side.right + 1 && r.right <= window.innerWidth + 1) };
    });
    expect(inside.n).toBe(4);
    expect(inside.ok, "every move button lies inside the column and the window").toBe(true);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    expect(wide, "the page does not scroll sideways").toBe(true);
  });
});
}
