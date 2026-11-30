// WS4b-speed (Q2), a diagnostic probe (not a gate): on the keyboard harness, which refreshes a pan causes, with the stack
// of each caller, and the reducers' calls around each (probe_run.py's `expose` edit puts the renderer on the window).
import { expect, test } from "@playwright/test";

test("probe: who refreshes during and after a pan", async ({ page }) => {
  await page.goto("/keyboard/harness.html");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.reducerCalls() ?? null), { timeout: 30_000 }).not.toBeNull();
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    const w = window as unknown as { __SIGMA__: Record<string, (...a: unknown[]) => unknown>; __LOG__: string[] };
    w.__LOG__ = [];
    const sigma = w.__SIGMA__;
    for (const name of ["refresh", "refreshState", "setGraphState", "_setPanning", "setNodeState", "setEdgeState"]) {
      const own = sigma[name]!.bind(sigma);
      sigma[name] = (...args: unknown[]) => {
        const c = window.__CANVAS__!.reducerCalls()!;
        const stack = (new Error().stack ?? "").split("\n").slice(2, 7).join("\n");
        w.__LOG__.push(`${Math.round(performance.now())} ${name}(${String(JSON.stringify(args[0] ?? null)).slice(0, 80)}) calls before ${c.nodes}/${c.edges}\n${stack}`);
        const out = own(...args);
        const d = window.__CANVAS__!.reducerCalls()!;
        w.__LOG__.push(`   ${name} returned, calls now ${d.nodes}/${d.edges}`);
        return out;
      };
    }
  });
  const box = (await page.getByRole("application", { name: "Network canvas" }).boundingBox())!;
  // The keyboard spec's own row (`canvas-reducer-passes.spec.ts`'s emptyRow): 40 px from every node.
  const at = await page.evaluate(() => ["n0", "n1", "n2", "n3", "n4"].map((id) => window.__CANVAS__!.viewportPositionOf(id)));
  let rowY = 100;
  while (!at.every((p) => !p || Math.abs(p.y - rowY) >= 40)) rowY += 10;
  console.log(`probe panwho: nodes at ${JSON.stringify(at)}, row ${rowY}, box ${JSON.stringify(box)}`);
  const y = box.y + rowY;
  await page.mouse.move(box.x + 20, y);
  await page.waitForTimeout(2000);
  await page.evaluate(() => (window as unknown as { __LOG__: string[] }).__LOG__.push("---- pointer arrived, settled; the drag starts"));
  await page.mouse.down();
  for (let i = 1; i <= 10; i += 1) await page.mouse.move(box.x + 20 + 12 * i, y);
  await page.waitForTimeout(300);
  await page.mouse.up();
  await page.waitForTimeout(3000);
  const log = await page.evaluate(() => (window as unknown as { __LOG__: string[] }).__LOG__);
  console.log(`probe panwho: final calls ${JSON.stringify(await page.evaluate(() => window.__CANVAS__!.reducerCalls()))}`);
  for (const l of log) console.log(`probe panwho: ${l}`);
});
