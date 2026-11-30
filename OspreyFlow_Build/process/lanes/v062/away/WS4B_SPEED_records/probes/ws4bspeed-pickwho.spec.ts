// WS4b-speed (Q4), a diagnostic probe (not a gate): on the budget fixture, what the renderer holds and which setting and
// refresh calls happen around zoomTo(0.3) (probe_run.py's `expose` edit).
import { test } from "@playwright/test";

test("probe: link picking's setting around a zoom on the budget fixture", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("/perf/harness.html");
  await page.waitForFunction(() => window.__PERF__?.readyAt != null, undefined, { timeout: 90_000 });
  await page.waitForTimeout(20_000);
  await page.evaluate(() => {
    const w = window as unknown as { __SIGMA__: Record<string, (...a: unknown[]) => unknown>; __LOG__: string[] };
    w.__LOG__ = [];
    const sigma = w.__SIGMA__;
    for (const name of ["setSetting", "refresh"]) {
      const own = sigma[name]!.bind(sigma);
      sigma[name] = (...args: unknown[]) => {
        w.__LOG__.push(`${Math.round(performance.now())} ${name}(${String(JSON.stringify(args[0] ?? null)).slice(0, 60)}, ${String(args[1])}) ${(new Error().stack ?? "").split("\n").slice(2, 5).join(" | ")}`);
        return own(...args);
      };
    }
  });
  const read = () =>
    page.evaluate(() => {
      const s = (window as unknown as { __SIGMA__: { getSetting(k: string): unknown; getCamera(): { ratio: number; getState(): unknown } } }).__SIGMA__;
      return { setting: s.getSetting("enableEdgeEvents"), ratio: s.getCamera().ratio, state: s.getCamera().getState(), handle: window.__CANVAS__?.cameraState() };
    });
  console.log(`probe pickwho: before ${JSON.stringify(await read())}`);
  await page.evaluate(() => window.__CANVAS__?.zoomTo(0.3));
  for (let i = 0; i < 6; i += 1) {
    await page.waitForTimeout(5000);
    console.log(`probe pickwho: +${5 * (i + 1)} s ${JSON.stringify(await read())}`);
  }
  for (const l of await page.evaluate(() => (window as unknown as { __LOG__: string[] }).__LOG__)) console.log(`probe pickwho: ${l}`);
});
