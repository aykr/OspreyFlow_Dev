// R201 with scripts switched off (`CLAUDE.md` rule 13): the same walk as `../keyboard/graph-empty.spec.ts`, the five drawn on the server
// and Put on graph a plain form posting with the anti-forgery token.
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
test.use({ javaScriptEnabled: false });

test.describe("the empty graph's top five, with scripts switched off", () => {
  test("GO1 (R201): Where to start, then Put on graph, with no script, by keyboard alone", async ({ page }) => {
    await walkEmptyGraph(page, assets);
  });
});
