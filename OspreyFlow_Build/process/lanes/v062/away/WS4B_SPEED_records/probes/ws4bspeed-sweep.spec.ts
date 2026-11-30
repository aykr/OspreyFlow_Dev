// WS4b-speed (Q2), a probe at the real call site (not a gate; copied into perf/ for a run and removed by md5, with
// probe_run.py's `count` edit, WS4b-perf's E1 counter, in the canvas's reducers): the budget's own harness, its own
// settling and its own sweep, with the reducers' calls counted in the sweep and the camera's zoom band read at every
// frame, so a pass the canvas asks for at a band change is told apart from Sigma's own. Then, after the sweep, the
// calls until the canvas is still again (the refresh when the camera stops).
// Red when the sweep re-runs the link reducer more than once over every link for each band change, plus once:
// Sigma 4's full pass at each graph-state change (two a frame, WS4b-perf's E1) is that; the canvas's own band-change
// refresh is one pass a change.
import { expect, test } from "@playwright/test";

import { zoomBandForRatio } from "../../../packages/glass-shared/src/canvas/zoomBands";

const HARNESS = "/perf/harness.html";
type Counts = { node: number; edge: number };

test("probe: the reducers' calls in the budget's sweep", async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => {
    (window as unknown as { __WS4B_COUNTS__: Counts }).__WS4B_COUNTS__ = { node: 0, edge: 0 };
  });
  const counts = () => page.evaluate(() => ({ ...(window as unknown as { __WS4B_COUNTS__: Counts }).__WS4B_COUNTS__ }));
  const answers = () =>
    expect
      .poll(
        async () => {
          const asked = Date.now();
          await page.evaluate(() => 1);
          return Date.now() - asked;
        },
        { timeout: 150_000, intervals: [0] },
      )
      .toBeLessThan(100);
  const start = Date.now();
  await page.goto(HARNESS);
  await page.waitForFunction(() => window.__PERF__?.readyAt != null, undefined, { timeout: 90_000 });
  const firstMs = Date.now() - start;
  await answers();
  await page.waitForTimeout(3000);
  const toSettled = await counts();
  console.log(`probe sweep: first frame ${firstMs} ms; reducer calls to settled ${JSON.stringify(toSettled)}`);

  const canvas = page.getByRole("application", { name: "Network canvas" });
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const before = await counts();
  const sweep = await page.evaluate(
    async ({ cx, cy }) => {
      const samples: number[] = [];
      const ratios: number[] = [];
      const started = performance.now();
      let last = started;
      let raf = 0;
      const loop = () => {
        const now = performance.now();
        samples.push(now - last);
        ratios.push(window.__CANVAS__?.cameraState()?.ratio ?? NaN);
        last = now;
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      const el = document.elementFromPoint(cx, cy);
      const minimumUntil = performance.now() + 2000;
      const cap = performance.now() + 20_000;
      let angle = 0;
      while (performance.now() < cap && (performance.now() < minimumUntil || samples.length < 8)) {
        angle += 0.2;
        el?.dispatchEvent(
          new WheelEvent("wheel", {
            deltaY: Math.sin(angle) * 50,
            clientX: cx + Math.cos(angle) * 50,
            clientY: cy + Math.sin(angle) * 50,
            bubbles: true,
          }),
        );
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      cancelAnimationFrame(raf);
      return { frames: samples.length, elapsedMs: performance.now() - started, ratios };
    },
    { cx, cy },
  );
  const after = await counts();
  // Then until the canvas is still: the page answering, and no reducer call for two seconds.
  let still = await counts();
  for (let i = 0; i < 30; i += 1) {
    await answers();
    await page.waitForTimeout(2000);
    const now = await counts();
    if (now.node === still.node && now.edge === still.edge) break;
    still = now;
  }
  const bands = sweep.ratios.map((r) => zoomBandForRatio(r));
  const bandChanges = bands.filter((b, i) => i > 0 && b !== bands[i - 1]).length;
  const frames = Math.max(1, sweep.frames);
  const inSweep = { node: after.node - before.node, edge: after.edge - before.edge };
  const afterSweep = { node: still.node - after.node, edge: still.edge - after.edge };
  console.log(
    `probe sweep: ${(sweep.elapsedMs / frames).toFixed(1)} ms per frame over ${sweep.frames} frames in ${sweep.elapsedMs.toFixed(0)} ms; ` +
      `bands ${[...new Set(bands)].join(",")}, ${bandChanges} band changes; reducer calls in the sweep ${JSON.stringify(inSweep)}; ` +
      `after it, until still ${JSON.stringify(afterSweep)}`,
  );
  // The fixture's 250,000 links (`perf/fixture.ts`).
  expect(inSweep.edge, "link reducer calls in the sweep").toBeLessThanOrEqual(250_000 * (bandChanges + 1));
});
