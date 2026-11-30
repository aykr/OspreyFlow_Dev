// WS4b-speed (Q2 on review), a diagnostic probe (not a gate; probe_run.py's `expose` edit): on `?fixture=large`, which
// refreshes a remove delta causes (the hub's label follows its degree with or without `refreshEndpoints`'s wiring).
import { expect, test } from "@playwright/test";

test("probe: who refreshes on a remove delta", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/keyboard/harness.html?fixture=large");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.rendererSettings() ?? null), { timeout: 60_000 }).not.toBeNull();
  await page.waitForTimeout(15_000);
  await page.evaluate(() => {
    const w = window as unknown as { __SIGMA__: Record<string, (...a: unknown[]) => unknown>; __LOG__: string[] };
    w.__LOG__ = [];
    const sigma = w.__SIGMA__;
    const own = sigma.refresh!.bind(sigma);
    sigma.refresh = (...args: unknown[]) => {
      const o = args[0] as { partialGraph?: { nodes?: string[]; edges?: string[] } } | undefined;
      const what = o?.partialGraph ? `partial nodes ${o.partialGraph.nodes?.length ?? 0} edges ${o.partialGraph.edges?.length ?? 0}` : "FULL";
      w.__LOG__.push(`refresh ${what} ${(new Error().stack ?? "").split("\n").slice(2, 6).map((l) => l.trim().split(" (")[0]).join(" < ")}`);
      return own(...args);
    };
  });
  console.log(`probe removewho: hub label before "${await page.evaluate(() => window.__CANVAS__!.labelOf("hub"))}"`);
  await page.evaluate(() => window.__CANVAS__!.removeNode!("leaf10"));
  await page.waitForTimeout(3000);
  console.log(`probe removewho: hub label after "${await page.evaluate(() => window.__CANVAS__!.labelOf("hub"))}"`);
  for (const l of await page.evaluate(() => (window as unknown as { __LOG__: string[] }).__LOG__)) console.log(`probe removewho: ${l}`);
});
