// WS4b-perf, an experiment probe (not a gate; copied into perf/ for one run and removed): community-links.spec.ts's own
// steps up to its zoom-in, then what the canvas says for 40 s after `zoomTo(0.3)`: the camera's ratio, whether link e1
// is drawn, how n1 is drawn, and the community layer's ink. Is the spec's red slowness or something not done?
import { expect, test } from "@playwright/test";

test("probe: after zoomTo(0.3), what the canvas says, second by second", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("/perf/harness.html");
  await page.waitForFunction(() => window.__PERF__?.readyAt != null, undefined, { timeout: 90_000 });
  await expect(page.getByRole("combobox").first()).toHaveValue("bubbles", { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.linkDrawn("e0")), { timeout: 30_000 }).toBe(false);
  const before = await page.evaluate(() => window.__CANVAS__?.cameraState());
  console.log(`zoom probe: before, camera ${JSON.stringify(before)}`);
  const asked = Date.now();
  await page.evaluate(() => window.__CANVAS__?.zoomTo(0.3));
  for (let i = 0; i < 40; i += 1) {
    const s = await page.evaluate(() => ({
      camera: window.__CANVAS__?.cameraState(),
      e1: window.__CANVAS__?.linkDrawn("e1"),
      n1: window.__CANVAS__?.nodeDrawnAs("n1"),
    }));
    console.log(`zoom probe: +${Date.now() - asked} ms ${JSON.stringify(s)}`);
    if (s.e1 === true) break;
    await page.waitForTimeout(1000);
  }
});
