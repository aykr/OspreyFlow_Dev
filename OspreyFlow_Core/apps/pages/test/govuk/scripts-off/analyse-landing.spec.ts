// F10 (R208) with scripts switched off (`CLAUDE.md` rule 13): the case row's Analyse lands, by the `#analyse` anchor, on the Analyse
// panel, which is open. The walk is `../analyseLandingWalk.ts`'s.
import { test } from "@playwright/test";

import { walkToAnalyse } from "../analyseLandingWalk.js";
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

test.describe("Analyse's address, with scripts switched off", () => {
  test("AO1 (F10): Analyse by Tab and Enter lands on the open Analyse panel", async ({ page }) => {
    await walkToAnalyse(page, assets, false);
  });
});
