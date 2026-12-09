// The demo walkthrough's panel and How this works' contents by keyboard alone, with scripts on (`CLAUDE.md` rule 13; landing R's review):
// a step and Hide the walkthrough reached by Tab and pressed by Enter, and an in-page anchor of How this works. The walks are
// `../walkthroughServer.ts`'s, shared with the scripts-off spec.
import { test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { walkExplainers, walkWalkthrough } from "../walkthroughServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("the demo walkthrough and How this works, with scripts", () => {
  test("WK1: a step of the graph's panel, then Hide the walkthrough, each by Tab and Enter; the panel is gone for the session", async ({ page }) => {
    await walkWalkthrough(page, assets);
  });

  test("WK2: How this works' contents: How data reaches a dataset by Tab and Enter moves to its section", async ({ page }) => {
    await walkExplainers(page, assets);
  });
});
