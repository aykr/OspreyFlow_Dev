// R223 (P6; the owner's ruling): each page, or each working area on it, has ONE primary (green) button, and the rest are secondary. A
// working area is the page's main region unless the template marks a block `data-working-area` (a block that is its own task, as Admin's
// Save access is apart from Save roles); the context bar draws none. Measured as the browser draws the page, over the pages the capture
// of 10 December found with more than one: the timeline, the query builder and the assessment. Which test fails if it is broken: a second
// primary button added to any of these pages, or to any area of them                                                        -> PB1 to PB3
// Shown red (rule 15) at 06f75ff85, where the timeline draws Show, Show these kinds and Save as a trend all primary, the query builder
// Propose a pattern, Add the part and Find, the assessment Save the judgement, Save the gap and Save the assumption.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { ASSESSMENT_PATH, openAssessment, withAssessment } from "./assessmentServer.js";
import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { BUILDER, openBuilder, withPatterns } from "./patternsServer.js";
import { CASE_ID, openTimeline, withTimeline } from "./timelineServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** The primary buttons drawn in each working area of the page: `[area, labels]` for an area holding more than one. */
const crowded = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const AREA = "[data-working-area]";
    const counts = new Map<Element, string[]>();
    for (const button of Array.from(document.querySelectorAll("main .govuk-button"))) {
      const drawn = (button as HTMLElement).getClientRects().length > 0;
      if (!drawn || button.matches(".govuk-button--secondary, .govuk-button--warning, .govuk-button--inverse")) continue;
      const area = button.closest(AREA) ?? document.querySelector("main") ?? document.body;
      counts.set(area, [...(counts.get(area) ?? []), (button.textContent ?? "").trim()]);
    }
    return [...counts.values()].filter((labels) => labels.length > 1).map((labels) => labels.join(" | "));
  });

test("PB1: the timeline has one primary button in each working area", async ({ page }) => {
  await withTimeline(assets, async (base) => {
    await openTimeline(page, base, CASE_ID);
    expect(await crowded(page)).toEqual([]);
  });
});

test("PB2: the query builder has one primary button in each working area", async ({ page }) => {
  await withPatterns(assets, async (base) => {
    await openBuilder(page, base, BUILDER);
    expect(await crowded(page)).toEqual([]);
  });
});

test("PB3: the assessment has one primary button in each working area", async ({ page }) => {
  await withAssessment(assets, async (base) => {
    await openAssessment(page, base);
    expect(ASSESSMENT_PATH).toContain("/cases/assessment");
    expect(await crowded(page)).toEqual([]);
  });
});
