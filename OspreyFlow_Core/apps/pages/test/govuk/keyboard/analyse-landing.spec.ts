// F10 (R208) by keyboard alone, with scripts on (`CLAUDE.md` rule 13): the graph toolbar's Tools, then Analyse, opens the side column's Analyse panel,
// unfolded (after the reader folded it) and in view, with focus on its heading. The walk is `../analyseLandingWalk.ts`'s.
import { test } from "@playwright/test";

import { tabBeforeLoad, walkToAnalyse } from "../analyseLandingWalk.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("Analyse's address, with scripts", () => {
  test("AL1 (F10): Analyse by Tab and Enter lands on the Analyse panel, unfolded, in view, focus on its heading", async ({ page }) => {
    await walkToAnalyse(page, assets, true);
  });

  test("AL2 (F10, review): a reader who presses Tab before the page has loaded is not pulled back to the Analyse panel", async ({ page }) => {
    await tabBeforeLoad(page, assets);
  });
});
