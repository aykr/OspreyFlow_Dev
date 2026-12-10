// R223 (P5, the conductor's second look at the live re-capture of 10 December): the Analyse panel's tabs (How are these connected?, Query,
// Metrics) are drawn as a row of tabs in the pack's own tab look (the Reports pages' grey tabs, the current one white on the rule), not
// a bulleted list; they stay links, the current one marked `aria-current`. And the column's one Arrange control is drawn, visible, at the
// column's top at 1440. Measured as a deployment draws it (the pack's stylesheet joined in).
// Which test fails if it is broken: the tabs a bulleted list, or stacked one under another, or the current not drawn apart -> AT1;
// Arrange not visible at the column's top                                                                                       -> AT2
// Red at 06f75ff85 (the pack drew no rule for `.analyse-panel__tabs`): AT1 fails on the list style and the stacking.
import { expect, test } from "@playwright/test";

import { ANALYSE_SNAPSHOT, ANALYSE_WORLD } from "./analyseWorld.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { LIVE_PATH, openLive, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test("AT1: at 1440 the Analyse tabs are a row of tabs, links, the current one marked and drawn apart", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base, `${LIVE_PATH}&analyse=connected`);
      const tabs = await page.evaluate(() => {
        const items = Array.from(document.querySelectorAll("#analyse .analyse-panel__tabs > li"));
        return items.map((li) => {
          const s = getComputedStyle(li);
          const r = li.getBoundingClientRect();
          return { text: (li.textContent ?? "").trim(), listStyle: s.listStyleType, bg: s.backgroundColor, top: Math.round(r.top), current: li.querySelector("[aria-current]") !== null, link: li.querySelector("a") !== null };
        });
      });
      expect(tabs.map((t) => t.text)).toEqual(["How are these connected?", "Query", "Metrics"]);
      for (const t of tabs) expect(t.listStyle, `${t.text}: no bullet`).toBe("none");
      // A row, not a stack of three lines: the column is 340px, so the third tab may wrap to a second line, never a third.
      expect(new Set(tabs.map((t) => t.top)).size, `the tabs' tops ${tabs.map((t) => t.top).join(", ")}`).toBeLessThanOrEqual(2);
      // Links, but for the current, which is the page's own (as before).
      expect(tabs.filter((t) => t.link).map((t) => t.text)).toEqual(["Query", "Metrics"]);
      const current = tabs.find((t) => t.current);
      expect(current?.text).toBe("How are these connected?");
      expect(current?.bg, "the current tab is drawn apart from the others").not.toBe(tabs[1]?.bg);
    },
    { analyse: ANALYSE_WORLD, snapshots: [ANALYSE_SNAPSHOT] },
  );
});

test("AT2: at 1440 the column's Arrange control is drawn, visible, at the column's top, on the first panel's heading", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base, `${LIVE_PATH}&analyse=connected`);
      const arrange = page.locator("summary[aria-label='Arrange the column']");
      await expect(arrange).toBeVisible();
      const where = await page.evaluate(() => {
        const side = document.querySelector("[data-panel-frame='side']")?.getBoundingClientRect();
        const summary = Array.from(document.querySelectorAll("summary")).find((s) => s.getAttribute("aria-label") === "Arrange the column")?.getBoundingClientRect();
        // 0.7.5 N1: Arrange is a small link on the first panel's heading, so it stands within that panel's top, not above it.
        const first = document.querySelector("[data-panel-slot] > [data-panel-header]")?.getBoundingClientRect();
        return side && summary && first ? { fromTop: Math.round(summary.top - side.top), above: summary.top >= first.top - 1 && summary.bottom <= first.bottom + 1, inside: summary.left >= side.left && summary.right <= side.right } : null;
      });
      expect(where?.fromTop ?? 999).toBeLessThan(60);
      expect(where?.above).toBe(true);
      expect(where?.inside).toBe(true);
    },
    { analyse: ANALYSE_WORLD, snapshots: [ANALYSE_SNAPSHOT] },
  );
});
