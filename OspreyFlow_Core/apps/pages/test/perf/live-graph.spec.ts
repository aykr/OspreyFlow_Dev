// The live graph page's budget (slice GG2e1; scenario GW12; ADR-152 I12): the real page, the real proxy and a fixture stream whose snapshot
// is the shared package's own 50,000 / 250,000 fixture (`packages/glass-shared/src/perf/fixture.ts`, the workspace's and the budget page's).
// The first frame is timed from the page's navigation to the graph module's ready mark, under GG2a's CI gate unchanged (30,000 ms,
// calibrated for CI's software WebGL), every figure recorded with the machine and the WebGL renderer (`renderer.ts`). §5's own numbers are
// measured on the owner's Mac with PAGES_PERF_GPU=1; **never on the build server** (the owner, 28 November 2026). The readiness mark is
// shown red first by the page's own spec (`test/govuk/live-graph.spec.ts` GW1).
//
//   npm run test:perf --workspace apps/pages -- live-graph.spec.ts
//   PAGES_PERF_RECORD=<file> appends each figure there as a JSON line, for the three-run record.
import { appendFileSync } from "node:fs";
import { cpus, hostname } from "node:os";

import { expect, test } from "@playwright/test";

import { FIXTURE_EDGE_COUNT, FIXTURE_NODE_COUNT, generateFixture } from "@ospreyflow/glass-shared";
import { buildScratchAssets, viaProxy } from "../govuk/helpServer.js";
import type { Assets } from "../govuk/helpServer.js";
import { READY, openLive, withLive } from "../govuk/liveGraphServer.js";
import { webglRendererForRun, type FigureRenderer } from "./renderer.js";

/** GG2a's CI gate, unchanged (`test/perf/graph.spec.ts`, from the workspace's own). */
const FIRST_FRAME_GATE_MS = 30_000;

let assets: Assets;
let renderer: FigureRenderer;
test.beforeAll(async ({ browser }) => {
  const blank = await browser.newPage();
  try {
    renderer = await webglRendererForRun(blank, process.env["PAGES_PERF_GPU"] === "1");
  } finally {
    await blank.close();
  }
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test("GW12: the live snapshot of 50,000 items and 250,000 links is drawn and ready under the CI gate, recorded with the machine", async ({ page }) => {
  test.setTimeout(240_000);
  const { nodes, edges } = generateFixture();
  const snapshot = { seq: 1, op: "snapshot", withheld: false, nodes, edges };
  await withLive(
    assets,
    async ({ base }) => {
      await page.goto(`${base}/session/sign-in`);
      const started = Date.now();
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 200_000 });
      const firstFrameMs = Date.now() - started;
      await expect(page.locator("#graph")).toHaveAttribute("data-drawn-items", String(FIXTURE_NODE_COUNT));
      await expect(page.locator("#graph")).toHaveAttribute("data-drawn-links", String(FIXTURE_EDGE_COUNT));
      const figure = { case: "live-graph-first-frame", firstFrameMs, gateMs: FIRST_FRAME_GATE_MS, machine: { host: hostname(), cpus: cpus().length, cpu: cpus()[0]?.model }, ...renderer, at: new Date().toISOString() };
      console.log(JSON.stringify(figure));
      if (process.env["PAGES_PERF_RECORD"]) appendFileSync(process.env["PAGES_PERF_RECORD"], `${JSON.stringify(figure)}\n`);
      expect(firstFrameMs).toBeLessThan(FIRST_FRAME_GATE_MS);
    },
    { snapshots: [snapshot] },
  );
});
