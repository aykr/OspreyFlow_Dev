// The budget page (slice GG2a; ADR-152 I12): `spec/02_GLASS_FRONTEND.md` §5's budget measured on Sigma 4 in the page service,
// at 50,000 nodes and 250,000 links, before any graph module is built. The owner's ruling 2(a) of 25 November 2026: the gate
// is the workspace's CI gate unchanged (`apps/workspace/perf/perf.spec.ts`: a first frame under 30,000 ms, a sweep under
// 3,000 ms a frame, both calibrated for CI's software WebGL), every figure recorded with the machine it ran on; §5's own
// numbers (2.5 s, 60 fps, 800 ms) are measured on the owner's Mac and brought to him. If the gate is missed the slice stops
// and the figures go to the owner (ruling 5(a)); the gate is never loosened.
//
// The page is `modules/graph/` (Sigma 4.0.6) built alone by `buildDrawingModule`, the stylesheet `buildAssets` writes, and the
// shared package's fixture (`packages/glass-shared/src/perf/fixture.ts`, the workspace's own generator), bundled here: all
// served by the browser's request interception at an address that is never on the network, so nothing listens on a port.
//
// The readiness signal is the module's own (`data-graph-state="ready"`; Sigma 4 has no `canvas.sigma-nodes`), and the first
// case shows a selector that never matches is never ready (rule 15) before any figure here is believed. It also holds *when*
// the signal is given, where every first-frame figure ends: after a frame drawn after `mountGraph` and the animation frame that
// follows it, watched by the harness from before the mount. The same order, and the expansion's, is held on every run of the
// pages' tests by `test/server/budgetPageModule.test.ts`, with a stand-in for Sigma.
//
// Which renderer drew: every run reads the browser's WebGL renderer name once, before any test, and writes it into every figure
// (`webglRenderer`, with `webglRendererFrom`: `renderer.ts`). The default browser draws in software. PAGES_PERF_GPU=1 opens
// one that uses the GPU (`playwright.config.ts`) and fails the run, naming the renderer, if it is not a GPU's.
//
// The planted faults, each at the real call site, for showing a gate red (rule 15; unset in CI):
//   PAGES_PERF_READY_SELECTOR=<selector>   every case waits on this selector instead of the module's own
//   PAGES_PERF_PLANT_FIRST_FRAME_MS=<ms>   the harness waits this long before it calls `mountGraph`
//   PAGES_PERF_PLANT_STALL_MS=<ms>         each frame Sigma draws busy-waits this long in its own `afterRender`
// and PAGES_PERF_RECORD=<file> appends each figure there as a JSON line, for the three-run record.
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { hostname, cpus, tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";

import { build } from "esbuild";
import { expect, test, type Page } from "@playwright/test";

import { FIXTURE_EDGE_COUNT, FIXTURE_NODE_COUNT } from "@ospreyflow/glass-shared";
import { buildAssets, buildDrawingModule } from "../../scripts/assets.mjs";
import { webglRendererForRun, type FigureRenderer } from "./renderer.js";

const ORIGIN = "http://budget-page.invalid";
const READY = process.env["PAGES_PERF_READY_SELECTOR"] ?? '#graph[data-graph-state="ready"]';
const NEVER = '#graph[data-graph-state="never-matches"]';
const PLANT_FIRST_FRAME_MS = Number(process.env["PAGES_PERF_PLANT_FIRST_FRAME_MS"] ?? "0");
const PLANT_STALL_MS = Number(process.env["PAGES_PERF_PLANT_STALL_MS"] ?? "0");
const EXPANSION = 500;
// A diagnosis only, never a gate run: Sigma settings over the module's own, as JSON. Each figure records it.
const SIGMA_SETTINGS = process.env["PAGES_PERF_SIGMA_SETTINGS"] ?? "";

/** The workspace's CI gate, unchanged (`apps/workspace/perf/perf.spec.ts`). */
const FIRST_FRAME_GATE_MS = 30_000;
const SWEEP_GATE_MS = 3_000;

declare global {
  interface Window {
    __GRAPH__?: {
      graph: { order: number; size: number };
      renderer: { on(event: "afterRender", listener: () => void): void; getSetting(name: string): unknown };
      expand(data: unknown): Promise<number>;
    };
    __FIXTURE__?: { generateExpansion(count: number): unknown };
    /** For each half of the readiness signal, what had been drawn and shown when it was given (the harness's own watch). */
    __AT_SIGNAL__?: { signal: string; rendersAfterMount: number; framesSinceFirstRender: number }[];
  }
}

let root = "";
let files = new Map<string, string>();

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

function harnessHtml(graphModule: string, stylesheet: string): string {
  return `<!doctype html>
<html lang="en" data-theme="dark">
  <head>
    <meta charset="utf-8" />
    <title>Budget page</title>
    <link rel="stylesheet" href="/assets/${stylesheet}" />
  </head>
  <body>
    <div id="graph" style="width: 1280px; height: 800px"></div>
    <script type="module">
      import { mountGraph } from "/graph/${graphModule}";
      import { generateFixture, generateExpansion } from "/perf/fixture.js";
      const query = new URLSearchParams(location.search);
      const plant = Number(query.get("plantFirstFrameMs") ?? "0");
      const settings = JSON.parse(query.get("sigmaSettings") ?? "{}");
      if (plant > 0) await new Promise((resolve) => setTimeout(resolve, plant));
      const { nodes, edges } = generateFixture();
      const channels = { Person: "indigo", Endpoint: "cyan", Device: "plum", Organisation: "azure", Location: "ochre" };
      window.__FIXTURE__ = { generateExpansion };
      const container = document.getElementById("graph");
      // The watch, set up before the mount. Its frame count is asked for first, so it runs first in every frame (callbacks run
      // in the order they were asked for), and it stops once the module has said it is ready, before any later figure.
      let frame = 0;
      let renders = 0;
      let firstRenderFrame = 0;
      let saidReady = false;
      const count = () => {
        frame++;
        if (!saidReady) requestAnimationFrame(count);
      };
      window.__AT_SIGNAL__ = [];
      const note = (signal) =>
        window.__AT_SIGNAL__.push({ signal, rendersAfterMount: renders, framesSinceFirstRender: renders === 0 ? 0 : frame - firstRenderFrame });
      const setAttribute = container.setAttribute.bind(container);
      container.setAttribute = (name, value) => {
        if (name === "data-graph-state") {
          note("attribute");
          saidReady = true;
        }
        setAttribute(name, value);
      };
      const mark = performance.mark.bind(performance);
      performance.mark = (name, markOptions) => {
        if (name === "graph-ready") note("mark");
        return mark(name, markOptions);
      };
      requestAnimationFrame(count);
      window.__GRAPH__ = mountGraph(container, { nodes, edges }, { channels, settings });
      // In the mount's own task, so ahead of any frame it asked for. The constructor's own draw is over and is not counted.
      window.__GRAPH__.renderer.on("afterRender", () => {
        if (renders++ === 0) firstRenderFrame = frame;
      });
    </script>
  </body>
</html>
`;
}

/** The renderer every figure of this run was drawn by. Read before any test: under the GPU switch, a refusal stops them all. */
let renderer: FigureRenderer;

test.beforeAll(async ({ browser }) => {
  const blank = await browser.newPage();
  try {
    renderer = await webglRendererForRun(blank, process.env["PAGES_PERF_GPU"] === "1");
  } finally {
    await blank.close();
  }
  root = mkdtempSync(join(tmpdir(), "pages-budget-page-"));
  const graph = await buildDrawingModule({ name: "graph", outDir: join(root, "graph"), minify: process.env["PAGES_PERF_PROFILE"] !== "1" });
  const assets = await buildAssets({ outDir: join(root, "assets") });
  await build({
    entryPoints: [join(import.meta.dirname, "..", "..", "..", "..", "packages", "glass-shared", "src", "perf", "fixture.ts")],
    outfile: join(root, "perf", "fixture.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2018",
    logLevel: "warning",
  });
  files = new Map([
    ["/budget.html", harnessHtml(graph.manifest["modules/graph/index.ts"]!, assets.manifest["pages.css"]!)],
  ]);
});

test.afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

async function serve(page: Page): Promise<void> {
  // PAGES_PERF_CONSOLE=1: the page's console printed here (a diagnosis only, with Sigma's own `DEBUG_*` settings).
  if (process.env["PAGES_PERF_CONSOLE"] === "1") page.on("console", (message) => console.log(`page: ${message.text()}`));
  await page.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const inline = files.get(path);
    if (inline !== undefined) return route.fulfill({ status: 200, contentType: TYPES[".html"], body: inline });
    const file = normalize(join(root, path));
    if (!file.startsWith(root + sep)) return route.fulfill({ status: 404, body: "" });
    try {
      return await route.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: "" });
    }
  });
}

/** Waits for the module's readiness signal (or the selector a planted fault names). */
async function ready(page: Page, selector = READY, timeout = 60_000): Promise<void> {
  await page.waitForSelector(selector, { state: "attached", timeout });
}

async function open(page: Page): Promise<number> {
  await serve(page);
  const start = Date.now();
  const query = new URLSearchParams();
  if (PLANT_FIRST_FRAME_MS > 0) query.set("plantFirstFrameMs", String(PLANT_FIRST_FRAME_MS));
  if (SIGMA_SETTINGS) query.set("sigmaSettings", SIGMA_SETTINGS);
  await page.goto(`${ORIGIN}/budget.html${query.size > 0 ? `?${query}` : ""}`);
  await ready(page);
  return Date.now() - start;
}

/** As the workspace's sweep: the page answers within 100 ms, then three seconds more, before anything is timed after loading. */
async function settle(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const asked = Date.now();
        await page.evaluate(() => 1);
        return Date.now() - asked;
      },
      { timeout: 90_000, intervals: [0] },
    )
    .toBeLessThan(100);
  await page.waitForTimeout(3000);
}

function record(figure: string, value: number, extra: Record<string, unknown> = {}): void {
  const line = { figure, value: Math.round(value * 10) / 10, at: new Date().toISOString(), machine: `${hostname()} (${cpus()[0]?.model ?? "?"}, ${cpus().length} CPUs)`, ...renderer, ...(SIGMA_SETTINGS ? { sigmaSettings: SIGMA_SETTINGS } : {}), ...extra };
  console.log(`perf pages ${figure}: ${JSON.stringify(line)}`);
  const file = process.env["PAGES_PERF_RECORD"];
  if (file) appendFileSync(file, `${JSON.stringify(line)}\n`);
}

test("the readiness signal: a selector that never matches is never ready, and the module's own is given only after a shown frame, with the whole fixture drawn", async ({
  page,
}) => {
  await serve(page);
  await page.goto(`${ORIGIN}/budget.html`);
  // Red first (rule 15): the same wait on a selector that never matches times out, so the wait is what decides readiness.
  await expect(ready(page, NEVER, 5_000)).rejects.toThrow(/Timeout/);
  await ready(page);
  const drawn = await page.evaluate(() => ({
    order: window.__GRAPH__!.graph.order,
    size: window.__GRAPH__!.graph.size,
    stage: (() => {
      const canvas = document.querySelector<HTMLCanvasElement>("#graph canvas.sigma-stage");
      return canvas ? { width: canvas.width, height: canvas.height } : null;
    })(),
    mark: performance.getEntriesByName("graph-ready").length,
    // Read back from the renderer: Sigma 4 ignores settings given where Sigma 3 took them, without a word (GG2a's first runs).
    settings: Object.fromEntries(
      ["hideEdgesOnMove", "renderLabels", "renderEdgeLabels", "enableEdgeEvents", "labelRenderedSizeThreshold"].map((name) => [
        name,
        window.__GRAPH__!.renderer.getSetting(name),
      ]),
    ),
  }));
  // The workspace canvas's five that change the drawing work (`GlassCanvas.tsx`).
  expect(drawn.settings).toEqual({
    hideEdgesOnMove: true,
    renderLabels: true,
    renderEdgeLabels: true,
    enableEdgeEvents: true,
    labelRenderedSizeThreshold: 0,
  });
  expect(drawn.order).toBe(FIXTURE_NODE_COUNT);
  expect(drawn.size).toBe(FIXTURE_EDGE_COUNT);
  expect(drawn.stage?.width ?? 0).toBeGreaterThan(0);
  expect(drawn.mark).toBe(1);
  // Both halves of the signal were given, once each, and neither before a frame drawn after the mount had had a frame to be shown.
  const atSignal = await page.evaluate(() => window.__AT_SIGNAL__!);
  expect(atSignal.map((given) => given.signal).sort()).toEqual(["attribute", "mark"]);
  expect(atSignal.filter((given) => given.rendersAfterMount < 1 || given.framesSinceFirstRender < 1)).toEqual([]);
});

test("50k/250k fixture reaches a first interactive frame within the CI software-render budget", async ({ page }) => {
  const elapsedMs = await open(page);
  const inPage = await page.evaluate(() => performance.getEntriesByName("graph-ready")[0]?.startTime ?? -1);
  record("first-frame-ms", elapsedMs, { readyMarkMs: Math.round(inPage), gateMs: FIRST_FRAME_GATE_MS });
  expect(elapsedMs).toBeLessThan(FIRST_FRAME_GATE_MS);
});

test("a sustained pan/zoom sweep holds a CI-appropriate minimum frame rate", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page);
  await settle(page);
  if (PLANT_STALL_MS > 0) {
    await page.evaluate((ms) => {
      window.__GRAPH__!.renderer.on("afterRender", () => {
        const until = performance.now() + ms;
        while (performance.now() < until) {
          // the planted stall: Sigma's own frame, held
        }
      });
    }, PLANT_STALL_MS);
  }
  const box = await page.locator("#graph").boundingBox();
  if (!box) throw new Error("the graph's container was not found");
  // PAGES_PERF_PROFILE=1: a CPU profile of the sweep, its heaviest functions printed (a diagnosis only; off in a gate run).
  const cdp = process.env["PAGES_PERF_PROFILE"] === "1" ? await page.context().newCDPSession(page) : null;
  if (cdp) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 1000 });
    await cdp.send("Profiler.start");
  }
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  // The workspace's sweep, unchanged: wheel events at the element under the centre, for at least 2 s and until eight frames
  // have finished, up to 20 s; the time over the frames finished (`perf.spec.ts` gives the reasons for each choice).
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
            cancelable: true,
          }),
        );
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      cancelAnimationFrame(raf);
      return { frames: samples.length, elapsedMs: performance.now() - started, target: el?.className ?? "" };
    },
    { cx, cy },
  );
  if (cdp) console.log(summariseProfile((await cdp.send("Profiler.stop")).profile));
  const averageFrameMs = sweep.elapsedMs / Math.max(1, sweep.frames);
  record("sweep-ms-per-frame", averageFrameMs, { frames: sweep.frames, elapsedMs: Math.round(sweep.elapsedMs), target: sweep.target, gateMs: SWEEP_GATE_MS });
  expect(averageFrameMs).toBeLessThan(SWEEP_GATE_MS);
});

test("an expansion of 500 nodes and their 500 links is timed to the frame that shows it, and recorded", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page);
  await settle(page);
  const result = await page.evaluate(async (count) => {
    const { graph } = window.__GRAPH__!;
    const before = { order: graph.order, size: graph.size };
    const ms = await window.__GRAPH__!.expand(window.__FIXTURE__!.generateExpansion(count));
    return { ms, added: graph.order - before.order, linked: graph.size - before.size };
  }, EXPANSION);
  // §5's 800 ms is measured on the owner's Mac (ruling 2(a)); the workspace's CI gate has no expansion figure, so CI records it.
  record("expansion-500-ms", result.ms, { added: result.added, linked: result.linked });
  expect(result.added).toBe(EXPANSION);
  // The module leaves out, without a word, a link whose end is missing: a figure for fewer links would not be §5's expansion.
  expect(result.linked).toBe(EXPANSION);
});

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
}

/** Self time per function, the fifteen heaviest (the workspace's `summariseProfile`, for the sweep). */
function summariseProfile(profile: { nodes: ProfileNode[]; samples?: number[]; timeDeltas?: number[] }): string {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map<string, number>();
  let total = 0;
  (profile.samples ?? []).forEach((id, i) => {
    const frame = byId.get(id)?.callFrame;
    const file = frame?.url.split("/").pop()?.split("?")[0] ?? "";
    const key = frame ? `${frame.functionName || "(anonymous)"} ${file}:${frame.lineNumber + 1}` : "?";
    const us = profile.timeDeltas?.[i + 1] ?? 0;
    self.set(key, (self.get(key) ?? 0) + us);
    total += us;
  });
  const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  return `perf pages sweep profile: ${Math.round(total / 1000)} ms sampled; heaviest by self time:\n${top.map(([k, us]) => `  ${Math.round(us / 1000)} ms  ${k}`).join("\n")}`;
}

test("the fixture itself is the documented 50k/250k shape", () => {
  expect(FIXTURE_NODE_COUNT).toBe(50_000);
  expect(FIXTURE_EDGE_COUNT).toBe(250_000);
});
