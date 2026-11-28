// Each setting a renderer is given is the setting the live renderer holds (slice WS4b, draft question 5(a)). Sigma 4 reads
// its settings in `options.settings` and ignores them at the top level of the options without a word: GG2a's first five
// runs measured Sigma's defaults that way, and the typecheck caught it only once the module was typed for Sigma 4. So each
// renderer's declared settings are read back from the instance itself, against the constant the call site passes: a
// setting added to the constant is checked with no change here. The Map view's (`MAP_SIGMA_SETTINGS`) are held by the
// canvas-look comparison's map scene, whose harness exposes no renderer: without `itemSizesReference` each marker covers
// the map (WS4b's records, 99.6% of the scene).
import { expect, test } from "@playwright/test";

import { GLASS_SIGMA_SETTINGS } from "../src/canvas/sigmaSettings";
import { STUDIO_PREVIEW_SIGMA_SETTINGS } from "../src/ingest/map/previewSettings";

test("the network canvas's renderer holds every setting the canvas gives it", async ({ page }) => {
  await page.goto("/keyboard/harness.html");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.rendererSettings() ?? null), { timeout: 30_000 }).not.toBeNull();
  const live = await page.evaluate(() => window.__CANVAS__!.rendererSettings());
  expect(Object.keys(GLASS_SIGMA_SETTINGS).length, "the canvas gives settings").toBeGreaterThan(0);
  expect(live).toEqual(GLASS_SIGMA_SETTINGS);
});

test("the Studio's graph preview's renderer holds every setting the preview gives it", async ({ page }) => {
  await page.goto("/keyboard/map-canvas-harness.html");
  await expect.poll(() => page.evaluate(() => window.__MAP__?.rendererSettings() ?? null), { timeout: 30_000 }).not.toBeNull();
  const live = await page.evaluate(() => window.__MAP__!.rendererSettings());
  expect(Object.keys(STUDIO_PREVIEW_SIGMA_SETTINGS).length, "the preview gives settings").toBeGreaterThan(0);
  expect(live).toEqual(STUDIO_PREVIEW_SIGMA_SETTINGS);
});
