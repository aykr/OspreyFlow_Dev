// A pipeline step's drawer on the GOV.UK tree with scripts switched off (slice IS4b; ADR-152 decision 6 and invariant I4;
// `CLAUDE.md` rule 13; scenario PD12): the same walk as `../keyboard/pipeline-drawer.spec.ts`, by keyboard, because the drawer is
// links alone and the page needs no script.
import { test } from "@playwright/test";

import { deliveryRow, editor, seedPreview, startEditorService } from "../../support/pipelineEditorConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { definitionWalk, drawerWalk, previewWalk } from "../pipelineDrawerWalk.js";
import { previewGraphScriptsOffWalk, previewPerson } from "../previewGraphWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("a pipeline step's drawer with scripts switched off", () => {
  test("PD12: the same walk, with scripts switched off: a step's drawer opened, Close and Preview reached, and back to the step", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await drawerWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("PD26: the same preview walk with scripts switched off", async ({ page }) => {
    const s = await startEditorService(assets, seedPreview(editor(), { rows: Array.from({ length: 40 }, (_, i) => deliveryRow(i)) }));
    try {
      await previewWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("PD37: the same definition walk with scripts switched off", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await definitionWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("PD46: with scripts off the graph preview's region says so, and the tables show the same rows", async ({ page }) => {
    const s = await startEditorService(assets, previewPerson());
    try {
      await previewGraphScriptsOffWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
});
