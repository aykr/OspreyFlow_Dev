// R201 by keyboard alone, with scripts on (`CLAUDE.md` rule 13): the empty graph's Where to start link and an item's Put on graph, each by
// Tab and Enter. The walk is `../graphEmptyWalk.ts`'s, shared with the scripts-off spec.
import { test } from "@playwright/test";

import { walkEmptyGraph } from "../graphEmptyWalk.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the empty graph's top five, with scripts", () => {
  test("GE1 (R201): Where to start, then Put on graph, each by Tab and Enter", async ({ page }) => {
    await walkEmptyGraph(page, assets);
  });
});
