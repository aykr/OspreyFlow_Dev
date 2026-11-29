// A pipeline step's drawer on the GOV.UK tree with scripts switched off (slice IS4b; ADR-152 decision 6 and invariant I4;
// `CLAUDE.md` rule 13; scenario PD12): the same walk as `../keyboard/pipeline-drawer.spec.ts`, by keyboard, because the drawer is
// links alone and the page needs no script.
import { test } from "@playwright/test";

import { startEditorService } from "../../support/pipelineEditorConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { drawerWalk } from "../pipelineDrawerWalk.js";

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
});
