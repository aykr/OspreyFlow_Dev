// A case's history and a restore with scripts switched off (slice GR1e2; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13;
// scenario CS121): the same walk as `../keyboard/case-history.spec.ts`, the live page's link drawn on the server and the restore a plain
// form posting, each page drawn with no script.
import { test } from "@playwright/test";

import { walkHistory } from "../caseHistoryServer.js";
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

test.describe("a case's history with scripts switched off", () => {
  test("HO1 (CS121): every step of the restore works with no script, by keyboard alone", async ({ page }) => {
    await walkHistory(page, assets);
  });
});
