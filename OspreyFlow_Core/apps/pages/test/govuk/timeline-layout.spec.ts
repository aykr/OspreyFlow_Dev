// The timeline page's layout (the owner's visual sweep of 9 December 2026, F06; an owner-approved exception to the layout freeze for
// landing R's run 3), measured in the browser at 1440 and 390 wide against the 5 December prototype's frame (`proto_graph_1440.png`
// and the same screen rendered at 390: a working page the window's width with GOV.UK's gutters, its views a row of tabs):
//  - the page is the window's width, not GOV.UK's 960px column, and its table with it; the chart is wider than its old
//    750px column but stops where its axis words stay legible (60rem: they grow with it)                                    -> TLL1
//  - no heading butts the text above it: each h2 has at least 20px above it (the sweep: "Times are in UTC." / "Play week
//    by week"; the "Show one week at a time" link touching "Events over time")                                              -> TLL2
//  - "Over time / By weekday and hour / List" is a row of tabs, the current one marked, not a bulleted list                   -> TLL3
//  - at 390 nothing scrolls sideways, and the tabs wrap within the window                                                    -> TLL4
// Heading sizes are B6's (F05) and are not measured here. Synthetic throughout (rule 9).
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { buildAssetsWithPack } from "./studioFrameLayoutWalk.js";
import { CASE_ID, openTimeline, withTimeline } from "./timelineServer.js";

let assets: Assets;
test.beforeAll(async () => {
  // The pack's own stylesheet, so the frame's widths and the tabs' look are the deployment's.
  assets = await buildAssetsWithPack();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const tabs = (page: Page) => page.getByRole("navigation", { name: "Show the timeline" });

/** Each h2 in main, with the space between its top and the bottom of whatever is drawn above it in the flow. */
async function spaceAbove(page: Page): Promise<{ heading: string; above: number }[]> {
  return page.locator("main h2").evaluateAll((all) =>
    all
      .filter((h) => (h as HTMLElement).offsetParent !== null)
      .map((h) => {
        // The nearest drawn element before the heading: its previous sibling, or its parent's, up to main.
        let at: Element | null = h;
        let before: Element | null = null;
        while (at && at.tagName !== "MAIN" && before === null) {
          let sib = at.previousElementSibling;
          while (sib && (sib as HTMLElement).offsetParent === null) sib = sib.previousElementSibling;
          before = sib;
          at = at.parentElement;
        }
        const top = h.getBoundingClientRect().top;
        return { heading: (h.textContent ?? "").trim(), above: before ? top - before.getBoundingClientRect().bottom : Number.POSITIVE_INFINITY };
      }),
  );
}

test.describe("the timeline page's layout", () => {
  test("TLL1: at 1440 the page and its table are the window's width with its gutters; the chart is wider than 750px, at most 60rem", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      const main = await page.locator("main").boundingBox();
      const chart = await page.getByRole("img", { name: "Events over time" }).boundingBox();
      const table = await page.getByRole("table", { name: "Events in each period" }).boundingBox();
      expect(main?.width ?? 0).toBeGreaterThanOrEqual(1440 - 2 * 30 - 1);
      expect(table?.width ?? 0).toBeGreaterThanOrEqual((main?.width ?? 0) - 1);
      expect(chart?.width ?? 0).toBeGreaterThan(770);
      expect(chart?.width ?? 0).toBeLessThanOrEqual(960);
    });
  });

  for (const width of [1440, 390]) {
    test(`TLL2: at ${width} every heading has room above it, at least 20px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await withTimeline(assets, async (base) => {
        await openTimeline(page, base, CASE_ID);
        const cramped = (await spaceAbove(page)).filter((h) => h.above < 20);
        expect(cramped).toEqual([]);
      });
    });
  }

  test("TLL3: the three views are a row of tabs, the current one marked and not a link, with no bullets", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      const items = tabs(page).getByRole("listitem");
      await expect(items).toHaveText(["Over time", "By weekday and hour", "List"]);
      const tops = await items.evaluateAll((all) => all.map((li) => Math.round(li.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(1);
      expect(await items.first().evaluate((li) => getComputedStyle(li).listStyleType)).toBe("none");
      await expect(tabs(page).locator('[aria-current="page"]')).toHaveText("Over time");
      // A tab: a box with a border on its sides, the current one white on the rule.
      expect(await items.first().evaluate((li) => getComputedStyle(li).borderLeftStyle)).not.toBe("none");
    });
  });

  test("TLL4: at 390 nothing scrolls sideways and the tabs stay within the window", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await withTimeline(assets, async (base) => {
      await openTimeline(page, base, CASE_ID);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);
      const right = await tabs(page).getByRole("listitem").evaluateAll((all) => Math.max(...all.map((li) => li.getBoundingClientRect().right)));
      expect(right).toBeLessThanOrEqual(390);
    });
  });
});
