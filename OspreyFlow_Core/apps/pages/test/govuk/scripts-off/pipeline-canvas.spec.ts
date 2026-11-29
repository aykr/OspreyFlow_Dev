// The pipeline canvas on the GOV.UK tree with scripts switched off (slice IS4g1; ADR-152 decision 6 and invariant I4;
// `PARITY_EXCEPTIONS.yaml`'s `scripts-off-drawn-canvas`; scenario PC12): the drawing is drawn by the server, so it shows, and a box
// opens its drawer, with no script at all.
import { test } from "@playwright/test";

import { startEditorService } from "../../support/pipelineEditorConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { canvasTargetsScriptsOffWalk, canvasDotsScriptsOffWalk, canvasEditScriptsOffWalk, canvasWalk } from "../pipelineCanvasWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the pipeline canvas, with scripts switched off", () => {
  test("PC12: with scripts switched off the drawing shows and a box opens its drawer", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await canvasWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
  test("PC23: in the editor with scripts off there is no palette, and the editor's own form still adds a step", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await canvasEditScriptsOffWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
  test("PC34: in the editor with scripts off there are no dots, and Join two boxes still joins two boxes", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await canvasDotsScriptsOffWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
  test("PC44: in the editor with scripts off there is no palette and no dot, and the editor's own forms add the item and the link", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await canvasTargetsScriptsOffWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
});
