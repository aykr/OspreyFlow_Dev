// The demo walkthrough's panel and How this works' contents with scripts switched off (`CLAUDE.md` rule 13; landing R's review): the
// same walks as `../keyboard/walkthrough.spec.ts`, the panel's links and its hide form drawn on the server and posted as a plain form.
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
test.use({ javaScriptEnabled: false });

test.describe("the demo walkthrough and How this works, with scripts switched off", () => {
  test("WO1: a step of the graph's panel, then Hide the walkthrough, with no script, by keyboard alone", async ({ page }) => {
    await walkWalkthrough(page, assets);
  });

  test("WO2: How this works' contents: an in-page anchor with no script, by keyboard alone", async ({ page }) => {
    await walkExplainers(page, assets);
  });
});
