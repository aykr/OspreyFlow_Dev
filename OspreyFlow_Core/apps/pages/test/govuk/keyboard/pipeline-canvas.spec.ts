// The pipeline canvas on the GOV.UK tree by keyboard alone (slice IS4g1; `CLAUDE.md` rule 13; scenario PC11). The walk is
// `../pipelineCanvasWalk.ts`'s, made here with scripts on; `../scripts-off/pipeline-canvas.spec.ts` makes it with scripts off.
import { test } from "@playwright/test";

import { startEditorService } from "../../support/pipelineEditorConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { canvasWalk } from "../pipelineCanvasWalk.js";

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
});
