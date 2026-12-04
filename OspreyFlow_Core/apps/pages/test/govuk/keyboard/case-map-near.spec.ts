// "Who was near" by keyboard alone, with scripts off (0.7.5 batch 7, piece 4 builds piece 6's page; rule 13; R33, R47). Each of the page's
// `OFFERED_MAP_NEAR_ACTIONS` is proved end to end here, registered under `CASE_MAP_NEAR_ACTIONS`, and a last case checks every id was
// proved. The fixture Conduit (`caseMapConduit.ts`) models the route as the "near" lane built it: the right first, then R47's 501 until
// security fix A1; a canned answer stands in for the route A1 turns on.
//
// Which test fails if it is broken (rule 12):
//  - the way from a drawn boundary's result to the page not reachable by Tab, or not carrying the boundary  -> "open-who-was-near"
//  - R47's refusal not said as "not available yet" in a real browser and server                          -> "open-who-was-near"
//  - the form not workable by keyboard with scripts off, or not asking what was typed and ticked          -> "ask-who-was-near"
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { DRAW_WORDS } from "../../../server/views/batch7DrawWords.js";
import { NEAR_WORDS, OFFERED_MAP_NEAR_ACTIONS } from "../../../server/views/batch7NearWords.js";
import { switchReads } from "../../support/analyticsSeam.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { TWELVE_PATH, openMap, withCaseMap } from "../caseMapServer.js";

const REGISTRY = "CASE_MAP_NEAR_ACTIONS";
const BOUNDARY = "51.42, -1.142\n51.44, -1.142\n51.44, -1.13\n51.42, -1.13";
const WITH_BOUNDARY = `${TWELVE_PATH}&boundary=${encodeURIComponent(BOUNDARY)}`;

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.use({ javaScriptEnabled: false });
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.afterEach(() => switchReads({}));

/** Presses Tab until the element `selector` has focus, at most `limit` times; fails if it never does (the control is not reachable). */
async function tabTo(page: Page, selector: string, limit = 80): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
  }
  throw new Error(`Tab never reached ${selector}`);
}

test.describe("who was near by keyboard (batch 7, piece 6's page)", () => {
  test("open-who-was-near-by-keyboard: from the boundary's result, Tab to the way on and Enter; the page asks its route once and lists who was near", async ({ page }) => {
    await withCaseMap(
      assets,
      async ({ base, calls }) => {
      await openMap(page, base, WITH_BOUNDARY);
      await expect(page.locator("#case-map-inside h2")).toContainText("inside the boundary");
      await tabTo(page, `#case-map-inside a[href^="/cases/map/near"]`);
      await expect(page.locator(":focus")).toHaveText(DRAW_WORDS.near);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/cases\/map\/near\?/);
      expect(new URL(page.url()).searchParams.get("boundary")).toBe(BOUNDARY);
      // Since A1 the route serves and the page asks it (`analyticsGates.ts`, `near`, on): one read, its answer listed.
      await expect(page.locator("#near-results table tbody tr")).toHaveCount(1);
      await expect(page.locator("#near-results")).not.toContainText(NEAR_WORDS.notYet);
      await expect(page.locator("[role='alert']")).toHaveCount(0);
      expect(calls().filter((c) => c.url === "/v1/analytics/near-incidents")).toHaveLength(1);
      registerCovered(REGISTRY, "open-who-was-near-by-keyboard");
      },
      {
        answers: {
          "POST /v1/analytics/near-incidents": {
            status: 200,
            body: { state: "inferred", tolerance_minutes: 15, incidents: 3, total: 1, subjects: [{ node_id: "k-depot-0", incidents: 2, days: 2, matches: [] }] },
          },
        },
      },
    );
  });

  test("ask-who-was-near-by-keyboard: Tab to the minutes, type 30, tick more than once with Space, Tab to Find who was near and Enter", async ({ page }) => {
    await withCaseMap(
      assets,
      async ({ base, calls }) => {
        switchReads({ near: true });
        await openMap(page, base, `/cases/map/near?case=k-depots&view=k-twelve&boundary=${encodeURIComponent(BOUNDARY)}`);
        await tabTo(page, "input[name='minutes']");
        await page.keyboard.press("ControlOrMeta+A");
        await page.keyboard.type("30");
        await tabTo(page, "input[name='more']");
        await page.keyboard.press("Space");
        await tabTo(page, "#near-form button");
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/minutes=30/);
        await expect(page).toHaveURL(/more=1/);
        await expect(page.locator("#near-results table tbody tr")).toHaveCount(1);
        await expect(page.locator("#near-results table tbody tr")).toContainText("Depot A");
        await expect(page.locator("#near-results")).toContainText(NEAR_WORDS.tolerance(30));
        await expect(page.locator("#near-results")).toContainText(NEAR_WORDS.inferred);
        const asked = calls().filter((c) => c.url === "/v1/analytics/near-incidents");
        expect(asked).toHaveLength(2);
        registerCovered(REGISTRY, "ask-who-was-near-by-keyboard");
      },
      {
        answers: {
          "POST /v1/analytics/near-incidents": {
            status: 200,
            body: { state: "inferred", tolerance_minutes: 30, incidents: 3, total: 1, subjects: [{ node_id: "k-depot-0", incidents: 2, days: 2, matches: [] }] },
          },
        },
      },
    );
  });

  test("every action the page offers was proved by keyboard", () => {
    assertAllCovered(REGISTRY, OFFERED_MAP_NEAR_ACTIONS);
  });
});
