// WS4b-perf, an experiment probe (not a gate; copied into perf/ for one run and removed): community-links.spec.ts's own
// steps, every one, in its order, each timed; at the zoom-in, the canvas asked once a second for 60 s (the spec allows
// 30). Is the spec's red at its step 51 slowness (drawn later) or something never done?
import { expect, test, type Page } from "@playwright/test";

async function communityInk(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-canvas-layer="community-links"]');
    if (!canvas) return -1;
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let drawn = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) drawn += 1;
    return drawn;
  });
}

test("probe: community links' steps, each timed, and the zoom-in watched for 60 s", async ({ page }) => {
  test.setTimeout(400_000);
  const t0 = Date.now();
  const step = (what: string) => console.log(`zoomfull probe: +${Date.now() - t0} ms ${what}`);
  await page.goto("/perf/harness.html");
  await page.waitForFunction(() => window.__PERF__?.readyAt != null, undefined, { timeout: 90_000 });
  step("ready");
  await expect(page.getByRole("combobox").first()).toHaveValue("bubbles", { timeout: 60_000 });
  step("bubbles");
  await expect.poll(() => communityInk(page), { timeout: 30_000 }).toBeGreaterThan(1000);
  step("community ink");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.linkDrawn("e0")), { timeout: 30_000 }).toBe(false);
  step("e0 not drawn");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.nodeDrawnAs("n0")), { timeout: 30_000 }).toBe("dot");
  step("n0 a dot");
  await page.evaluate(() => window.__CANVAS__?.highlightNodes(["n0"]));
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.nodeDrawnAs("n0")), { timeout: 30_000 }).toBe("full");
  step("n0 full when highlighted");
  await page.evaluate(() => window.__CANVAS__?.highlightNodes([]));
  await page.evaluate(() => window.__CANVAS__?.selectLink("e0"));
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.linkDrawn("e0")), { timeout: 30_000 }).toBe(true);
  step("e0 drawn when selected");
  await page.evaluate(() => window.__CANVAS__?.selectLink(null));
  step("selection cleared");
  const asked = Date.now();
  await page.evaluate(() => window.__CANVAS__?.zoomTo(0.3));
  step("zoomTo(0.3) returned");
  for (let i = 0; i < 60; i += 1) {
    const s = await page.evaluate(() => ({
      camera: window.__CANVAS__?.cameraState()?.ratio,
      e1: window.__CANVAS__?.linkDrawn("e1"),
      n1: window.__CANVAS__?.nodeDrawnAs("n1"),
    }));
    console.log(`zoomfull probe: zoom +${Date.now() - asked} ms ${JSON.stringify(s)}`);
    if (s.e1 === true) break;
    await page.waitForTimeout(1000);
  }
  step("watch over");
});
