// The saved view page's budget (slice GG2b; scenario GV10; ADR-152 I12): the real page, served by the real service for the `govuk` tree with
// the assets the production build writes, drawing a fixture view of 50,000 items and 250,000 links (the shared package's own fixture, the
// workspace's and the budget page's, `packages/glass-shared/src/perf/fixture.ts`) through the `/v1` forwarder. The first frame is timed from
// the page's navigation to the graph module's ready mark, under GG2a's CI gate unchanged (a first frame under 30,000 ms, calibrated for
// CI's software WebGL), every figure recorded with the machine and the WebGL renderer it was drawn by (`renderer.ts`). §5's own numbers
// are measured on the owner's Mac, with PAGES_PERF_GPU=1; **never on the build server** (the owner, 28 November 2026). The readiness mark is
// shown red first: the page's own spec (`test/govuk/saved-view.spec.ts` GV1) shows a selector for a value never set is never matched.
//
//   npm run test:perf --workspace apps/pages -- saved-view.spec.ts
//   PAGES_PERF_RECORD=<file> appends each figure there as a JSON line, for the three-run record.
import { appendFileSync } from "node:fs";
import { cpus, hostname } from "node:os";

import { expect, test } from "@playwright/test";

import { FIXTURE_EDGE_COUNT, FIXTURE_NODE_COUNT, generateFixture } from "@ospreyflow/glass-shared";
import { buildScratchAssets, viaProxy } from "../govuk/helpServer.js";
import type { Assets } from "../govuk/helpServer.js";
import { CASE, READY, openView, withSavedView } from "../govuk/savedViewServer.js";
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

/** The fixture as the route sends it: every field `CaseViewOpened`, `Node` and `Edge` always send. */
function fixtureView(): Record<string, unknown> {
  const { nodes, edges } = generateFixture();
  return {
    view: { id: "k-small", case_id: CASE, name: "The budget view", created_by: "acct-k", created_at: "2026-11-10T09:30:00Z", shared: false, chosen: nodes.length, first_item: null, filter: null, window: null, threshold: null, drawing: false, converted_from_case: null, merged_load: null },
    nodes: nodes.map((node) => ({ ...node, resolution: { cluster_id: null, cluster_score: null, resolution_run: null, manually_linked: [], manually_split: [] }, datasets: [] })),
    edges: edges.map((edge) => ({ ...edge, properties: {}, interval: null, basis: null, datasets: [] })),
    layout: {},
    missing: 0,
    annotations: [],
  };
}

test("GV10: the saved view of 50,000 items and 250,000 links is drawn and ready under the CI gate, the figure recorded with the machine", async ({ page }) => {
  test.setTimeout(240_000);
  const body = fixtureView();
  await withSavedView(
    assets,
    async ({ base }) => {
      await page.goto(`${base}/session/sign-in`);
      const started = Date.now();
      await openView(page, base, `/cases/views?case=${CASE}&view=k-small`);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 200_000 });
      const firstFrameMs = Date.now() - started;
      await expect(page.getByRole("application", { name: "The saved view as a graph" })).toHaveAttribute("data-drawn-items", String(FIXTURE_NODE_COUNT));
      await expect(page.getByRole("application", { name: "The saved view as a graph" })).toHaveAttribute("data-drawn-links", String(FIXTURE_EDGE_COUNT));
      const figure = { case: "saved-view-first-frame", firstFrameMs, gateMs: FIRST_FRAME_GATE_MS, machine: { host: hostname(), cpus: cpus().length, cpu: cpus()[0]?.model }, ...renderer, at: new Date().toISOString() };
      console.log(JSON.stringify(figure));
      if (process.env["PAGES_PERF_RECORD"]) appendFileSync(process.env["PAGES_PERF_RECORD"], `${JSON.stringify(figure)}\n`);
      expect(firstFrameMs).toBeLessThan(FIRST_FRAME_GATE_MS);
    },
    { answer: { status: 200, body } },
  );
});
