// The case map's two actions added in 0.7.5 batch 6 by keyboard alone (rule 13): drawing a boundary (slice M4, REQ-066) and choosing a
// hotspot cell (slice M3, REQ-067). Each of the page's `OFFERED_MAP_BATCH6_ACTIONS` is proved end to end by a case that reaches its
// control with Tab and works it with the keyboard, and a last case checks every offered id was proved (`assertAllCovered`). The page's
// forms and links are plain HTML, so the cases run with scripts off, as the page's other keyboard spec does.
//
// The hotspot case turns the analytics reads on (`switchReads`, the test seam of `analyticsGates.ts`) in this process, where the page service runs, and gives the fixture
// Conduit the two analytics answers in the shape A1 leaves them; the page asks both by default since A1 (map-heat.test.ts HM0).
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_MAP_BATCH6_ACTIONS } from "../../../server/views/batch6MapWords.js";
import { switchReads } from "../../support/analyticsSeam.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { TWELVE_PATH, openMap, withCaseMap } from "../caseMapServer.js";

const REGISTRY = "CASE_MAP_BATCH6_ACTIONS";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.use({ javaScriptEnabled: false });
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.afterEach(() => {
  switchReads({});
});

/** Presses Tab until the element `selector` has focus, at most `limit` times; fails if it never does (the control is not reachable). */
async function tabTo(page: Page, selector: string, limit = 80): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
  }
  throw new Error(`Tab never reached ${selector}`);
}

test.describe("the case map's batch 6 actions by keyboard", () => {
  test("draw-a-boundary-by-keyboard: Tab to the corners, type them, Tab to Draw boundary and Enter; the count inside is said", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await openMap(page, base, TWELVE_PATH);
      await tabTo(page, 'textarea[name="boundary"]');
      await page.keyboard.type("51.40, -1.20");
      await page.keyboard.press("Enter");
      await page.keyboard.type("51.46, -1.20");
      await page.keyboard.press("Enter");
      await page.keyboard.type("51.46, -1.10");
      await page.keyboard.press("Enter");
      await page.keyboard.type("51.40, -1.10");
      await tabTo(page, "#case-map-boundary-form button");
      await page.keyboard.press("Enter");
      await expect(page.locator("#case-map-inside h2")).toContainText("inside the boundary");
      // The action on them, by keyboard too.
      await tabTo(page, "#case-map-inside a.govuk-button");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/inside=1/);
      registerCovered(REGISTRY, "draw-a-boundary-by-keyboard");
    });
  });

  test("choose-a-hotspot-cell-by-keyboard: Tab to a cell's bar and Enter; the cell is said and shown", async ({ page }) => {
    switchReads({ heat: true });
    await withCaseMap(
      assets,
      async ({ base }) => {
        await openMap(page, base, TWELVE_PATH);
        // PV-MAP item 5: the hotspot cells are folded below the map; the fold opens by Enter on its summary, then Tab reaches a bar.
        await tabTo(page, "details:has(#hotspots-heading) > summary");
        await page.keyboard.press("Enter");
        await tabTo(page, "#case-map-hotspot-bars a");
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/cell=/);
        await expect(page.locator("#case-map-chosen")).toContainText("Showing one hotspot cell");
        registerCovered(REGISTRY, "choose-a-hotspot-cell-by-keyboard");
      },
      {
        answers: {
          "POST /v1/analytics/geobins": { status: 200, body: [{ cell_id: "c9-1", centroid_lon: -1.14, centroid_lat: 51.43, count: 5 }] },
          "POST /v1/analytics/histogram": { status: 200, body: { bucketing: "categorical", buckets: [{ label: "k-depot-02", count: 5 }], total: 5 } },
        },
      },
    );
  });

  test("every action the page offers was proved by keyboard", () => {
    assertAllCovered(REGISTRY, OFFERED_MAP_BATCH6_ACTIONS);
  });
});
