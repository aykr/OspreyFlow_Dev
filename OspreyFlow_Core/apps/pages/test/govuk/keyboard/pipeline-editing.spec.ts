// Editing a pipeline by form on the GOV.UK tree by keyboard alone (slice IS4c1; `CLAUDE.md` rule 13; scenario PE15). The walk is
// `../pipelineEditingWalk.ts`'s, made here with scripts on; `../scripts-off/pipeline-editing.spec.ts` makes it with scripts off.
import { test } from "@playwright/test";

import { editor, startEditorService } from "../../support/pipelineEditorConduit.js";
import { ALL_RIGHTS } from "../../support/studioWorld.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { actionsWalk, editingWalk, joiningWalk, sqlWalk, targetsWalk } from "../pipelineEditingWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("editing a pipeline by form, with scripts", () => {
  test("PE15: Edit the pipeline, add a Filter by keyboard, set and apply it, Save the pipeline, each result read", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await editingWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("PE29: a Join added and both sides set, a line added with Join two boxes, and a line removed, each result read", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await joiningWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("PE44: an item and a link added, and the item's choice set, each result read", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await targetsWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("PE55: a holder edits, checks and applies an SQL step by keyboard, each result read", async ({ page }) => {
    const s = await startEditorService(assets, editor({ rights: [...ALL_RIGHTS, "verify_pipelines", "write_sql_transforms"] }));
    try {
      await sqlWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("PE65: Tab to Test, Enter, the report read; Deploy as v2, Enter, the outcome read", async ({ page }) => {
    const s = await startEditorService(assets);
    try {
      await actionsWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
});
