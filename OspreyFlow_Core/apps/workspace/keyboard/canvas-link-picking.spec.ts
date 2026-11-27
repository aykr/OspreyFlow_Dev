// Where Sigma picks links (WS4b-speed, D282 Q4; `src/canvas/linkPicking.ts`): only where links are drawn one by one.
// On a large working set that is from the neighbourhood band in (ADR-119 draws links between communities zoomed out;
// WS4b-speed's probe reads it on the budget fixture, `WS4B_SPEED_records/probes/ws4bspeed-picking.spec.ts`). On this
// harness's small view every link is drawn at every band, so picking stays on at every band, and a link is clicked
// zoomed out as before (`link-selection.spec.ts` clicks at the fitted view).
import { expect, test } from "@playwright/test";

test("on a small view the renderer picks links at every zoom band, as before", async ({ page }) => {
  await page.goto("/keyboard/harness.html");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.rendererSettings() ?? null), { timeout: 30_000 }).not.toBeNull();
  // overview, structure, neighbourhood, link-detail (`zoomBands.ts`), and back out.
  for (const ratio of [3, 1, 0.3, 0.1, 3]) {
    await page.evaluate((r) => window.__CANVAS__!.zoomTo(r), ratio);
    await expect
      .poll(() => page.evaluate(() => window.__CANVAS__!.rendererSettings()!.enableEdgeEvents), { timeout: 10_000 })
      .toBe(true);
  }
});
