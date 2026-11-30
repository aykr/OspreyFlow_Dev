// The Map step on the GOV.UK tree by keyboard alone (slice IS4m1a; `CLAUDE.md` rule 13; scenario MF17). The walk is
// `../mapStepWalk.ts`'s.
import { test } from "@playwright/test";

import { mapper } from "../../support/mapStepFixture.js";
import { startEditorService } from "../../support/pipelineEditorConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { mapTemplateWalk, chooseAndBindWalk, mapStepWalk } from "../mapStepWalk.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the Map step, by keyboard", () => {
  test("MF17: by keyboard alone, the Map step binds a column through an adapter, pages the sample, ignores a column with a note and uses a suggestion", async ({ page }) => {
    const s = await startEditorService(assets, mapper());
    try {
      await mapStepWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("MF26: by keyboard alone, Tab reaches the drawn row template, the arrows move between its elements, each said, and Enter opens one's fields", async ({ page }) => {
    const s = await startEditorService(assets, mapper());
    try {
      await mapTemplateWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });

  test("MF36: by keyboard alone, a column chosen and bound here, the binding read", async ({ page }) => {
    const s = await startEditorService(assets, mapper());
    try {
      await chooseAndBindWalk(page, s.base);
    } finally {
      await s.stop();
    }
  });
});
