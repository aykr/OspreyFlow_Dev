// A pipeline step's drawer on the GOV.UK tree by keyboard alone (slice IS4b; `CLAUDE.md` rule 13; scenario PD11): Tab to a step,
// Enter opens its drawer, Tab reaches Close and Preview, and Enter on Close returns to the step, whose link the next Tab reaches.
// The same for an item the pipeline makes. `../scripts-off/pipeline-drawer.spec.ts` is the same walk with scripts switched off.
import { test } from "@playwright/test";

import { deliveryRow, editor, seedPreview, startEditorService } from "../../support/pipelineEditorConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { definitionWalk, drawerWalk, previewWalk } from "../pipelineDrawerWalk.js";
import { previewGraphWalk, previewPerson } from "../previewGraphWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("a pipeline step's drawer with scripts", () => {
  test("PD11: Tab to a step, Enter opens its drawer, Tab reaches Close and Preview, Enter on Close returns to the step", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await drawerWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("PD25: from a step's drawer, Enter on Preview, the table read, and Tab to Settings, which goes back", async ({ page }) => {
    const s = await startEditorService(assets, seedPreview(editor(), { rows: Array.from({ length: 40 }, (_, i) => deliveryRow(i)) }));
    try {
      await previewWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("PD36: Tab to Definition, Enter; Tab into the field, type, Tab to Save the definition, Enter; the banner read", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await definitionWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("PD45: by keyboard alone, Tab reaches the graph preview and the arrow keys reach every node and link, each said", async ({ page }) => {
    const s = await startEditorService(assets, previewPerson());
    try {
      await previewGraphWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
});
