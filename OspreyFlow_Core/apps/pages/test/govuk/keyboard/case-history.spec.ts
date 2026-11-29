// A case's history and a restore by keyboard alone, with scripts on (slice GR1e2; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario CS121): from the live graph page's *History and restore* link to the history, the asking page, *Cancel*, and *Restore the graph*,
// which ends on the live graph page. The walk is `../caseHistoryServer.ts`'s, shared with the scripts-off spec.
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

test.describe("a case's history with scripts", () => {
  test("HK1 (CS121): History and restore, Restore, Cancel and Restore the graph, each by Tab and Enter, ending on the live graph", async ({ page }) => {
    await walkHistory(page, assets);
  });
});
