// WS4b-perf, an experiment probe (not a gate; copied into perf/ for one run and removed): a Chrome trace of the budget's
// own sweep after the budget's own settling, summarised by thread and event name, to see what the CPU profile's
// "(program)" (native time outside JavaScript) is. `WS4B_TRACE_OUT` keeps the raw trace (outside the repository).
import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";

interface TraceEvent {
  name: string;
  cat: string;
  ph: string;
  pid: number;
  tid: number;
  ts: number;
  dur?: number;
  args?: { name?: string };
}

test("trace: what the first frame's native time is", async ({ page }) => {
  test.skip(process.env.WS4B_TRACE_PHASE !== "load", "the sweep is traced unless WS4B_TRACE_PHASE=load");
  test.setTimeout(300_000);
  const cdp = await page.context().newCDPSession(page);
  const events: TraceEvent[] = [];
  cdp.on("Tracing.dataCollected", (e: { value: TraceEvent[] }) => events.push(...e.value));
  const done = new Promise<void>((resolve) => cdp.once("Tracing.tracingComplete", () => resolve()));
  await cdp.send("Tracing.start", {
    categories: "devtools.timeline,disabled-by-default-devtools.timeline,gpu,disabled-by-default-gpu.service,blink,v8,toplevel,viz,cc",
    transferMode: "ReportEvents",
  });
  const start = Date.now();
  await page.goto("/perf/harness.html");
  await page.waitForFunction(() => window.__PERF__?.readyAt != null, undefined, { timeout: 90_000 });
  const firstMs = Date.now() - start;
  await cdp.send("Tracing.end");
  await done;
  console.log(summariseTrace(`trace load: first frame ${firstMs} ms`, events));
});

test("trace: what the sweep's native time is", async ({ page }) => {
  test.skip(process.env.WS4B_TRACE_PHASE === "load", "WS4B_TRACE_PHASE=load traces the first frame instead");
  test.setTimeout(300_000);
  await page.goto("/perf/harness.html");
  await page.waitForFunction(() => window.__PERF__?.readyAt != null, undefined, { timeout: 90_000 });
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
  await page.waitForTimeout(3000);
  const box = (await page.getByRole("application", { name: "Network canvas" }).boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  const cdp = await page.context().newCDPSession(page);
  const events: TraceEvent[] = [];
  cdp.on("Tracing.dataCollected", (e: { value: TraceEvent[] }) => events.push(...e.value));
  const done = new Promise<void>((resolve) => cdp.once("Tracing.tracingComplete", () => resolve()));
  await cdp.send("Tracing.start", {
    categories: "devtools.timeline,disabled-by-default-devtools.timeline,gpu,disabled-by-default-gpu.service,blink,v8,toplevel,viz,cc",
    transferMode: "ReportEvents",
  });
  const sweep = await page.evaluate(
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
  );
  await cdp.send("Tracing.end");
  await done;
  if (process.env.WS4B_TRACE_OUT) writeFileSync(process.env.WS4B_TRACE_OUT, JSON.stringify({ traceEvents: events }));
  console.log(
    summariseTrace(
      `trace sweep: ${(sweep.elapsedMs / Math.max(1, sweep.frames)).toFixed(1)} ms per frame over ${sweep.frames} frames in ${sweep.elapsedMs.toFixed(0)} ms`,
      events,
    ),
  );
});

function summariseTrace(head: string, events: TraceEvent[]): string {
  const threadName = new Map<string, string>();
  for (const e of events) if (e.ph === "M" && e.name === "thread_name") threadName.set(`${e.pid}:${e.tid}`, e.args?.name ?? "?");
  // Per thread: busy time (top-level complete events, nested ones not double counted) and the heaviest names.
  const perThread = new Map<string, Map<string, number>>();
  const busy = new Map<string, number>();
  const byThread = new Map<string, TraceEvent[]>();
  for (const e of events) {
    if (e.ph !== "X" || e.dur === undefined) continue;
    const key = `${e.pid}:${e.tid}`;
    (byThread.get(key) ?? byThread.set(key, []).get(key)!).push(e);
    const names = perThread.get(key) ?? perThread.set(key, new Map()).get(key)!;
    names.set(e.name, (names.get(e.name) ?? 0) + e.dur);
  }
  for (const [key, list] of byThread) {
    list.sort((a, b) => a.ts - b.ts);
    let end = -Infinity;
    let total = 0;
    for (const e of list) {
      const s = Math.max(e.ts, end);
      const f = e.ts + e.dur!;
      if (f > s) total += f - s;
      end = Math.max(end, f);
    }
    busy.set(key, total);
  }
  const lines = [`${head}; ${events.length} events`];
  for (const [key, us] of [...busy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) {
    lines.push(`  thread ${threadName.get(key) ?? key}: busy ${Math.round(us / 1000)} ms; heaviest names (total duration, nested included):`);
    const names = [...perThread.get(key)!.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18);
    for (const [n, d] of names) lines.push(`      ${Math.round(d / 1000)} ms  ${n}`);
  }
  return lines.join("\n");
}
