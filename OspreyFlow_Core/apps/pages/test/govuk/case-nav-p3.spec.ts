// P3 of the 0.7.5 patterns (the owner's R223 and R225; the approved render, `ux_phase_2026-12-10/p3_render/`), as a deployment draws it (the
// pack's stylesheet joined in), at the three widths where its layout differs (R250): the case's navigation is one row at 1440 and 1024 and
// at most three at 390, with no sideways scroll; Case, opened, lies over the page inside the window and moves nothing; the graph's toolbar
// has one menu, Tools, which opened stays inside the window. Zoom's own check is `graph-zoom-clear.spec.ts` (P4), run beside this.
//
// Which case fails if it is broken (rule 12):
//  - the navigation in two rows (or four at 390), or the page wider than the window, Case open or closed  -> CN1 (graph), CN3 (case pages)
//  - Case's list pushing the page down, or running past the window's edge                                 -> CN1
//  - two menus in the graph's toolbar (More and Tools side by side), the toolbar wrapping at 1024 or 1440,
//    or Tools' box running past the window's edge or under the side column                                -> CN2
// Run: `npx playwright test --config test/govuk/playwright.config.ts case-nav-p3` from `OspreyFlow_Core/apps/pages`.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { openCases, withCases } from "./casesServer.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("p-a", "Person", { family_name: "Okafor", given_names: "Lee" }), nodeOf("p-b", "Location", { name: "Wing F" })],
  edges: [edgeOf("p-e", "p-a", "p-b")],
};
// Every right the row and the toolbar can offer, so every item is drawn (synthetic: rule 9).
const RIGHTS = ["investigate", "read_reports", "trace_ownership"];

const navOf = (page: Page): Locator => page.locator("main nav[aria-label='This case']");

/** The rows the navigation's items are drawn on (each item's middle, to 8px). */
async function rowsOf(page: Page): Promise<number> {
  const mids = await navOf(page).locator(":scope > ul > li").evaluateAll((items) => items.map((li) => {
    const b = li.getBoundingClientRect();
    return b.top + b.height / 2;
  }));
  expect(mids.length, "the navigation's items").toBeGreaterThan(0);
  // A row is the items whose middles lie within 8px of the row's first.
  const rows: number[] = [];
  for (const mid of mids.sort((a, b) => a - b)) if (rows.length === 0 || mid - (rows[rows.length - 1] as number) > 8) rows.push(mid);
  return rows.length;
}

const sideways = (page: Page): Promise<boolean> => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

async function box(page: Page, locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const b = await locator.boundingBox();
  expect(b, "drawn").not.toBeNull();
  return b as { x: number; y: number; width: number; height: number };
}

const WANT_ROWS: Record<number, number> = { 1440: 1, 1024: 1, 390: 3 };

for (const width of [1440, 1024, 390]) {
  test(`CN1: at ${width}, the graph's case navigation is ${WANT_ROWS[width]} row(s) with no sideways scroll; Case opened lies over the page, inside the window`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await withLive(
      assets,
      async ({ base }) => {
        await openLive(page, base);
        await expect(page.locator(READY)).toHaveCount(1);
        await expect(page.locator("nav[aria-label='Views of this case']"), "one navigation, not two").toHaveCount(0);
        expect(await rowsOf(page)).toBeLessThanOrEqual(WANT_ROWS[width] as number);
        expect(await sideways(page), "no sideways scroll").toBe(false);
        const toolbarTop = (await box(page, page.locator(".live-graph__toolbar"))).y;
        const menu = navOf(page).locator("details");
        await menu.locator("summary").click();
        await expect(menu).toHaveAttribute("open", "");
        const list = await box(page, menu.locator("ul"));
        expect(list.x, "the list's left edge inside the window").toBeGreaterThanOrEqual(0);
        expect(list.x + list.width, "the list's right edge inside the window").toBeLessThanOrEqual(width);
        expect((await box(page, page.locator(".live-graph__toolbar"))).y, "opened, Case moves nothing").toBe(toolbarTop);
        expect(await sideways(page), "no sideways scroll with Case open").toBe(false);
      },
      { snapshots: [SNAPSHOT], level: "editor", rights: RIGHTS },
    );
  });
}

for (const width of [1440, 1024, 390]) {
  test(`CN2: at ${width}, the graph's toolbar has one menu, Tools, which opened stays inside the window${width === 390 ? "" : "; the toolbar is one row"}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await withLive(
      assets,
      async ({ base }) => {
        await openLive(page, base);
        await expect(page.locator(READY)).toHaveCount(1);
        const bar = page.locator(".live-graph__toolbar");
        const menus = bar.locator("summary");
        const shown: string[] = [];
        for (const summary of await menus.all()) if (await summary.isVisible()) shown.push(((await summary.textContent()) ?? "").trim());
        expect(shown, "one menu in the toolbar").toEqual(["Tools"]);
        if (width !== 390) {
          // One line: every control's middle within 12px of every other's (a 12px bin can split one line at its edge).
          const mids: number[] = [];
          for (const control of await bar.locator(":is(button, a[role='button'], a.govuk-button, select, summary)").all()) {
            if (!(await control.isVisible())) continue;
            const b = await control.boundingBox();
            if (b) mids.push(b.y + b.height / 2);
          }
          expect(Math.max(...mids) - Math.min(...mids), "the toolbar on one row").toBeLessThan(12);
        }
        const tools = bar.locator("details");
        await tools.locator("summary").click();
        await expect(tools).toHaveAttribute("open", "");
        const panel = await box(page, tools.locator(".live-graph__more-items, .live-graph__more-panel").first());
        expect(panel.x, "Tools' box inside the window").toBeGreaterThanOrEqual(0);
        expect(panel.x + panel.width, "Tools' box inside the window").toBeLessThanOrEqual(width);
        const side = page.locator('[data-panel-frame="side"]');
        if (width >= 1200 && (await side.isVisible())) expect(panel.x + panel.width, "not under the side column").toBeLessThanOrEqual((await box(page, side)).x);
        await expect(tools.getByRole("link", { name: "Find paths", exact: true })).toBeVisible();
        await expect(tools.getByRole("button", { name: "Grid", exact: true })).toBeVisible();
      },
      { snapshots: [SNAPSHOT], level: "editor", rights: RIGHTS },
    );
  });
}

for (const width of [1440, 1024, 390]) {
  test(`CN3: at ${width}, About this case and a page under Case draw the same row, ${WANT_ROWS[width]} row(s), with no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await withCases(assets, async (base) => {
      for (const path of ["/cases?case=k-harbour", "/cases/history?case=k-harbour"]) {
        await openCases(page, base, path);
        await expect(page.locator("nav[aria-label='Views of this case']"), path).toHaveCount(0);
        expect(await rowsOf(page), path).toBeLessThanOrEqual(WANT_ROWS[width] as number);
        expect(await sideways(page), path).toBe(false);
        // Opened, Case's list stays inside the window (red before: at 1024 the history page's list ran 12px past it).
        const menu = navOf(page).locator("details");
        await menu.locator("summary").click();
        const list = await box(page, menu.locator("ul"));
        expect(list.x, `${path}: the list's left edge`).toBeGreaterThanOrEqual(0);
        expect(list.x + list.width, `${path}: the list's right edge`).toBeLessThanOrEqual(width);
        expect(await sideways(page), `${path}: open`).toBe(false);
      }
    });
  });
}
