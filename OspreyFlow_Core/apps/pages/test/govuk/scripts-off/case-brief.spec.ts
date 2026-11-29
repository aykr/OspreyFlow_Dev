// The GOV.UK tree's brief page with scripts switched off (slice GR1g1; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario CS98): the same walk as `../keyboard/case-brief.spec.ts`, each plain form posting and each page drawn with no script.
import { test } from "@playwright/test";

import { walkBrief, withBrief } from "../caseBriefServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the brief page with scripts switched off", () => {
  test("BRO1 (CS98, CS110): every form of the brief, its attach and take off among them, works with no script, by keyboard alone", async ({ page }) => {
    await withBrief(assets, (base) => walkBrief(page, base));
  });
});
