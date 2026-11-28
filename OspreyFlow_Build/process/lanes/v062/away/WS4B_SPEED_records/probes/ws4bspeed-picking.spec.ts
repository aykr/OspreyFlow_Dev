// WS4b-speed (Q4), a probe at the real call site (not a gate; copied into perf/ for a run and removed by md5, with
// probe_run.py's `expose` edit putting the renderer on the window): on the budget fixture (50,000 nodes, 250,000 links,
// opening zoomed out), whether Sigma picks links at load, from the neighbourhood band in and back out; and that a link
// chosen as the keyboard chooses one (`selectLink`) is drawn zoomed out, as before.
// Red when Sigma picks links at load (where ADR-119 draws none of them one by one) or does not from the neighbourhood
// band in.
import { expect, test } from "@playwright/test";

const HARNESS = "/perf/harness.html";

test("probe: link picking on the budget fixture, by band", async ({ page }) => {
  test.setTimeout(300_000);
  const picking = () =>
    page.evaluate(() => (window as unknown as { __SIGMA__: { getSetting(k: string): unknown } }).__SIGMA__.getSetting("enableEdgeEvents"));
  const start = Date.now();
  await page.goto(HARNESS);
  await page.waitForFunction(() => window.__PERF__?.readyAt != null, undefined, { timeout: 90_000 });
  const firstMs = Date.now() - start;
  const atLoad = await picking();
  console.log(`probe picking: first frame ${firstMs} ms; picking at load ${String(atLoad)}`);
  // Grouped by community and fitted first, as community-links.spec.ts waits: the fit after grouping resets the camera
  // (a zoom made before it is undone: this probe's first run on the fix, q4-picking-green-1.log, and q4-pickwho-1.log).
  await expect(page.getByRole("combobox").first()).toHaveValue("bubbles", { timeout: 120_000 });
  await page.waitForTimeout(5000);
  await expect.poll(picking, { timeout: 120_000 }).toBe(false);
  console.log(`probe picking: grouped and fitted, picking false, ${Date.now() - start} ms`);
  await page.evaluate(() => window.__CANVAS__?.zoomTo(0.3));
  await expect.poll(picking, { timeout: 120_000 }).toBe(true);
  console.log(`probe picking: at the neighbourhood band (0.3) true, ${Date.now() - start} ms`);
  await page.evaluate(() => window.__CANVAS__?.zoomTo(1));
  await expect.poll(picking, { timeout: 120_000 }).toBe(false);
  console.log(`probe picking: back at the structure band (1) false, ${Date.now() - start} ms`);
  await page.evaluate(() => window.__CANVAS__?.selectLink("e0"));
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.linkDrawn("e0")), { timeout: 120_000 }).toBe(true);
  console.log(`probe picking: e0 chosen as the keyboard chooses, drawn zoomed out, ${Date.now() - start} ms`);
  expect(atLoad, "picking at load, zoomed out").toBe(false);
});
