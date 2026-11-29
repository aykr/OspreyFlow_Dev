// The Map step on the GOV.UK tree with scripts switched off (slice IS4m1a; `CLAUDE.md` rule 13; scenario MF18). The walk is
// `../mapStepWalk.ts`'s.
import { test } from "@playwright/test";

import { mapper } from "../../support/mapStepFixture.js";
import { startEditorService } from "../../support/pipelineEditorConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { mapTemplateScriptsOffWalk, chooseAndBindWalk, mapStepWalk } from "../mapStepWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the Map step, with scripts switched off", () => {
  test("MF18: with scripts off, the Map step binds a column, pages the sample, ignores a column and uses a suggestion, by keyboard", async ({ page }) => {
    const s = await startEditorService(assets, mapper());
    try {
      await mapStepWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("MF27: with scripts off the region says the drawing needs scripts, and the forms below do the job", async ({ page }) => {
    const s = await startEditorService(assets, mapper());
    try {
      await mapTemplateScriptsOffWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("MF37: with scripts off, Choose and Bind here bind a column, as forms", async ({ page }) => {
    const s = await startEditorService(assets, mapper());
    try {
      await chooseAndBindWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
});
