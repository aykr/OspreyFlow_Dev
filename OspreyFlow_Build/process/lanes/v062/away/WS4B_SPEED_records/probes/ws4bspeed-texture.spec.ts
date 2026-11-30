// WS4b-speed (Q5), a probe at the real call site (not a gate; copied into perf/ for a run and removed by md5): the
// budget's own harness, its own first-frame wait and its own long-frame record (Chrome's long animation frames), kept
// until well after the page has settled, so the finished icon texture's refresh lands inside it whichever side of the
// first-frame poll it falls. Every texture upload (`texImage2D`) is timed too, so a run shows the texture arrived.
// Red when any long frame holds a script from `@sigma/node-image` of 500 ms or more: the 3.5 s task WS4b-perf's runs
// showed in the budget's own summary (`TimerHandler:setTimeout @sigma_node-image.js`).
import { expect, test } from "@playwright/test";

const HARNESS = "/perf/harness.html";

interface Script { duration: number; startTime: number; sourceFunctionName?: string; sourceURL?: string; invoker?: string }
interface LongFrame { startTime: number; duration: number; renderStart?: number; scripts?: Script[] }

test("probe: the finished icon texture's refresh holds no long frame of its own", async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => {
    const w = window as unknown as { __LOAF__: unknown[]; __UPLOADS__: { at: number; w: number; h: number }[] };
    w.__LOAF__ = [];
    w.__UPLOADS__ = [];
    try {
      new PerformanceObserver((list) => w.__LOAF__.push(...list.getEntries().map((e) => e.toJSON()))).observe({
        type: "long-animation-frame",
        buffered: true,
      });
    } catch {
      // no entry type: the probe reports none
    }
    for (const proto of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) {
      const upload = proto.texImage2D as (...args: unknown[]) => void;
      proto.texImage2D = function (this: WebGL2RenderingContext, ...args: unknown[]) {
        const source = args[5] as { width?: number; height?: number } | undefined;
        if (args.length === 6 && source && typeof source.width === "number") {
          w.__UPLOADS__.push({ at: Math.round(performance.now()), w: source.width, h: source.height ?? 0 });
        }
        return upload.apply(this, args);
      } as typeof proto.texImage2D;
    }
  });
  const start = Date.now();
  await page.goto(HARNESS);
  await page.waitForFunction(() => window.__PERF__?.readyAt != null, undefined, { timeout: 90_000 });
  const firstMs = Date.now() - start;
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
  await answers();
  const settledMs = Date.now() - start;
  // Well past settling: the texture lands within seconds of the first frame on this server.
  await page.waitForTimeout(15_000);
  await answers();
  const { frames, uploads, readyAt } = await page.evaluate(() => {
    const w = window as unknown as { __LOAF__: unknown[]; __UPLOADS__: unknown[] };
    return { frames: w.__LOAF__ as LongFrame[], uploads: w.__UPLOADS__ as { at: number; w: number; h: number }[], readyAt: window.__PERF__!.readyAt! };
  });
  const file = (s: Script) => (s.sourceURL ?? "").split("/").pop()?.split("?")[0] ?? "";
  const imageScripts = frames.flatMap((f) =>
    (f.scripts ?? []).filter((s) => file(s).includes("node-image")).map((s) => ({ frameAt: Math.round(f.startTime), frameMs: Math.round(f.duration), scriptMs: Math.round(s.duration), what: `${s.sourceFunctionName || s.invoker || "?"} ${file(s)}` })),
  );
  console.log(`probe texture: first frame ${firstMs} ms, settled ${settledMs} ms, readyAt ${Math.round(readyAt)} ms`);
  console.log(`probe texture: uploads ${JSON.stringify(uploads)}`);
  console.log(`probe texture: long frames ${frames.length}; the 12 longest:`);
  for (const f of [...frames].sort((a, b) => b.duration - a.duration).slice(0, 12)) {
    const s = [...(f.scripts ?? [])].sort((a, b) => b.duration - a.duration)[0];
    console.log(`probe texture:   at ${Math.round(f.startTime)} ms: ${Math.round(f.duration)} ms (${s ? `${s.sourceFunctionName || s.invoker || "?"} ${file(s)} ${Math.round(s.duration)} ms` : "no script"})`);
  }
  console.log(`probe texture: scripts from @sigma/node-image in long frames ${JSON.stringify(imageScripts)}`);
  expect(uploads.filter((u) => u.at > readyAt).length, "a texture uploaded after readyAt").toBeGreaterThan(0);
  expect(imageScripts.filter((s) => s.scriptMs >= 500)).toEqual([]);
  // On review: red by the long frame, not only by a script's file. A refresh moved out of the texture's own task (into
  // a frame of the spread, say) would pass the check above: so no long frame within the texture's arrival (the frame
  // holding the upload, or starting in the second after it) may last 500 ms or more.
  const arrived = uploads.filter((u) => u.at > readyAt).map((u) => u.at);
  const near = frames.filter((f) => arrived.some((at) => (f.startTime <= at && at <= f.startTime + f.duration) || (f.startTime >= at && f.startTime <= at + 1000)));
  console.log(`probe texture: long frames at the texture's arrival ${JSON.stringify(near.map((f) => [Math.round(f.startTime), Math.round(f.duration)]))}`);
  expect(near.filter((f) => f.duration >= 500).map((f) => Math.round(f.duration))).toEqual([]);
});
