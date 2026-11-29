// The pipeline canvas on the GOV.UK tree by keyboard alone (slice IS4g1; `CLAUDE.md` rule 13; scenario PC11). The walk is
// `../pipelineCanvasWalk.ts`'s, made here with scripts on; `../scripts-off/pipeline-canvas.spec.ts` makes it with scripts off.
import { test } from "@playwright/test";

import { startEditorService } from "../../support/pipelineEditorConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { canvasTargetsWalk, canvasDotsWalk, canvasEditWalk, canvasWalk } from "../pipelineCanvasWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the pipeline canvas, with scripts", () => {
  test("PC11: the list's steps are the tab stops in the drawing's order, the drawing adds none, and Enter opens a drawer", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await canvasWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
  test("PC22: in the editor, by keyboard alone: Tab to the palette and Enter adds a step, the arrows choose a box, Delete removes it, Enter opens its drawer, each said", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await canvasEditWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
  test("PC33: in the editor, by keyboard alone: every dot is a tab stop, a line is joined by pressing one dot then the other, and removed with L and Delete, each said", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await canvasDotsWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
  test("PC43: in the editor, by keyboard alone: an item added from the palette and its choice set, and a link drawn between two items by their link dots", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await canvasTargetsWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
});
