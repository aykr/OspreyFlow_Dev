// WS4b-perf, an experiment probe (not a gate; copied into perf/ for one run and removed): the budget's own harness and
// its own sweep, with (a) the reducers' calls counted, when the canvas under test has been patched to count them
// (`window.__WS4B_COUNTS__`), and (b) a CPU profile of the sweep: self time by function and by file. Settling is the
// budget's own (the page answering within 100 ms, then 3 s).
import { expect, test, type CDPSession } from "@playwright/test";

const HARNESS = "/perf/harness.html";

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
  children?: number[];
}
interface Profile {
  nodes: ProfileNode[];
  samples?: number[];
  timeDeltas?: number[];
}

function summarise(label: string, profile: Profile): string {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const self = new Map<string, number>();
  const byFile = new Map<string, number>();
  const inclusive = new Map<string, number>();
  let total = 0;
  (profile.samples ?? []).forEach((id, i) => {
    const us = profile.timeDeltas?.[i + 1] ?? 0;
    total += us;
    const node = byId.get(id);
    const f = node?.callFrame;
    const file = f?.url.split("/").pop()?.split("?")[0] || "(native)";
    const key = f ? `${f.functionName || "(anonymous)"} ${file}:${f.lineNumber + 1}` : "?";
    self.set(key, (self.get(key) ?? 0) + us);
    byFile.set(file, (byFile.get(file) ?? 0) + us);
    // Inclusive: every distinct function on this sample's stack.
    const seen = new Set<string>();
    for (let at: number | undefined = id; at !== undefined; at = parent.get(at)) {
      const g = byId.get(at)?.callFrame;
      if (!g) continue;
      const k = `${g.functionName || "(anonymous)"} ${g.url.split("/").pop()?.split("?")[0] || "(native)"}:${g.lineNumber + 1}`;
      if (seen.has(k)) continue;
      seen.add(k);
      inclusive.set(k, (inclusive.get(k) ?? 0) + us);
    }
  });
  const top = (m: Map<string, number>, n: number) =>
    [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => `    ${Math.round(us / 1000)} ms  ${k}`);
  return [
    `probe ${label}: ${Math.round(total / 1000)} ms sampled`,
    "  self, by function:",
    ...top(self, 20),
    "  self, by file:",
    ...top(byFile, 12),
    "  inclusive, by function:",
    ...top(inclusive, 30),
  ].join("\n");
}

async function profiled<T>(cdp: CDPSession, run: () => Promise<T>): Promise<{ result: T; profile: Profile }> {
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 1000 });
  await cdp.send("Profiler.start");
  const result = await run();
  const { profile } = await cdp.send("Profiler.stop");
  return { result, profile: profile as Profile };
}

test("probe: where the first frame and the sweep spend their time", async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => {
    const c = { node: 0, edge: 0, measureText: 0 };
    (window as unknown as { __WS4B_COUNTS__: Record<string, number> }).__WS4B_COUNTS__ = c;
    // Every 2D context's measureText, counted (Sigma 4's glyph atlas measures each new glyph once; the label side, each
    // label it measures).
    const measure = CanvasRenderingContext2D.prototype.measureText;
    CanvasRenderingContext2D.prototype.measureText = function (this: CanvasRenderingContext2D, text: string) {
      c.measureText += 1;
      return measure.call(this, text);
    };
  });
  const counts = () => page.evaluate(() => ({ ...(window as unknown as { __WS4B_COUNTS__: Record<string, number> }).__WS4B_COUNTS__ }));
  const cdp = await page.context().newCDPSession(page);
  const start = Date.now();
  const first = await profiled(cdp, async () => {
    await page.goto(HARNESS);
    await page.waitForFunction(() => window.__PERF__?.readyAt != null, undefined, { timeout: 90_000 });
    const firstMs = Date.now() - start;
    await expect
      .poll(
        async () => {
          const asked = Date.now();
          await page.evaluate(() => 1);
          return Date.now() - asked;
        },
        { timeout: 150_000, intervals: [0] },
      )
      .toBeLessThan(100);
    return { firstMs, settledMs: Date.now() - start };
  });
  console.log(`probe first frame: ${first.result.firstMs} ms; settled ${first.result.settledMs} ms; reducer calls to settled ${JSON.stringify(await counts())}`);
  console.log(summarise("load to settled", first.profile));
  await page.waitForTimeout(3000);
  const before = await counts();

  const canvas = page.getByRole("application", { name: "Network canvas" });
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const sweep = await profiled(cdp, () =>
    page.evaluate(
      async ({ cx, cy }) => {
        const samples: number[] = [];
        const started = performance.now();
        let last = started;
        let raf = 0;
        const loop = () => {
          const now = performance.now();
          samples.push(now - last);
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
        return { frames: samples.length, elapsedMs: performance.now() - started };
      },
      { cx, cy },
    ),
  );
  const after = await counts();
  const frames = Math.max(1, sweep.result.frames);
  console.log(
    `probe sweep: ${(sweep.result.elapsedMs / frames).toFixed(1)} ms per frame over ${sweep.result.frames} frames in ${sweep.result.elapsedMs.toFixed(0)} ms; ` +
      `reducer calls in the sweep: node ${after.node - before.node}, edge ${after.edge - before.edge}; ` +
      `measureText calls in the sweep: ${after.measureText - before.measureText}`,
  );
  console.log(summarise("sweep", sweep.profile));
});
