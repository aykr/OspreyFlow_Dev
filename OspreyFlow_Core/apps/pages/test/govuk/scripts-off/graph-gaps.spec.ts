// The Preview's graph gaps (the adviser's note of 6 December 2026, 16:00, items 3 and 7) with scripts switched off: How to use the
// graph is a native disclosure, opened by Enter with no script, and says what Draw your graph does; the jumps and the keyboard's help,
// which name what only the module draws, stay hidden; printed, no row is pinned and the side column comes after the graph.
// `../keyboard/graph-gaps.spec.ts` is the walk with scripts on.
import { expect, test } from "@playwright/test";

import { GAPS_SNAPSHOT } from "../graphGapsWorld.js";
import { buildPackedAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { LIVE_PATH, openLive, withLive } from "../liveGraphServer.js";
import { focusThenEnter } from "../focusThenEnter.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context, page }) => {
  await viaProxy(context);
  await page.setViewportSize({ width: 1280, height: 900 });
});
test.use({ javaScriptEnabled: false });

test("GO3: How to use the graph opens by Enter with no script and says what Draw your graph does; the module's parts stay hidden", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base);
      const how = page.locator("details.live-graph__how");
      await expect(page.locator("#graph-draw-hint")).toBeHidden();
      await focusThenEnter(page, how.locator("summary"));
      await expect(page.locator("#graph-draw-hint")).toBeVisible();
      await expect(page.locator("#graph-draw-hint")).toHaveText('"Draw your graph" opens a whiteboard: sketch people, places and links freely, then turn any of them into case data.');
      for (const selector of ["#live-graph-jumps", "#live-graph-help"]) await expect(page.locator(selector), selector).toBeHidden();
    },
    { snapshots: [GAPS_SNAPSHOT] },
  );
});

// PV-GRAPH item 5: the server's Inspector for an item named in the address (`&node=`) has the prototype's row of links, and each is a
// plain link followed by Enter with no script.
test("GO5: the server's Inspector has Show on the map, Relationships and Neighbourhood risk; Relationships by Enter is the Find connections form", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base, `${LIVE_PATH}&node=g-prison`);
      const row = page.locator("#inspector .inspector__jumps");
      await expect(row.getByRole("link")).toHaveText(["Show on the map", "Relationships", "Neighbourhood risk"]);
      await expect(row.getByRole("link", { name: "Show on the map" })).toHaveAttribute("href", /^\/cases\/map\?case=[^&]+&graph=now$/);
      await focusThenEnter(page, row.getByRole("link", { name: "Relationships" }));
      await expect(page).toHaveURL(/\/cases\/connections\?case=[^&]+$/);
      await expect(page.locator("#connections-from")).toBeVisible();
    },
    { snapshots: [GAPS_SNAPSHOT], rights: ["investigate", "trace_ownership"] },
  );
});

test("GO7: printed with no script, no row is pinned and the side column comes after the graph's part", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base);
      await page.emulateMedia({ media: "print" });
      for (const selector of [".app-marking-pin", ".app-frame-header"]) {
        const position = await page.locator(selector).first().evaluate((el) => getComputedStyle(el).position);
        expect(["static", "relative"], selector).toContain(position);
      }
      const side = await page.locator('[data-panel-frame="side"]').boundingBox();
      const main = await page.locator(".panel-frames__main").first().boundingBox();
      expect(side?.y ?? 0).toBeGreaterThanOrEqual((main?.y ?? 0) + (main?.height ?? 0) - 1);
    },
    { snapshots: [GAPS_SNAPSHOT] },
  );
});

// The owner's look of 6 December 2026, 17:08, item 4, changed deliberately by P3 (the owner's R225; the conductor's word of 11 December 2026):
// with no script the canvas's controls are not offered (each needs the canvas), but the toolbar's one menu, Tools, is there, since it
// holds the graph's own pages, plain links. So Draw your graph and Tools are the toolbar's two controls, and Tools' canvas controls hidden.
test("GO9: with no script Draw your graph and Tools are the toolbar's controls; Tools' canvas controls are not shown", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base);
      const bar = page.locator(".live-graph__toolbar");
      await expect(bar.locator("details.live-graph__more")).toHaveCount(1);
      await expect(bar.locator("details.live-graph__more > summary")).toBeVisible();
      const shown: string[] = [];
      for (const control of await bar.locator(":is(button, a, select, summary)").all()) if (await control.isVisible()) shown.push(((await control.textContent()) ?? "").trim());
      expect(shown).toEqual(["Draw your graph", "Tools"]);
      await expect(bar.locator("#live-graph-more-canvas")).toBeHidden();
    },
    { snapshots: [GAPS_SNAPSHOT], level: "editor" },
  );
});

// The owner's look of 6 December 2026, 17:08, item 1: with no script nothing is chosen on a canvas, and no "Selected item" block or
// "Item" row is shown; the server's Inspector for `&node=` is the one place an item is named.
test("GO8: with no script no Selected item block is shown, with or without an item in the address", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      for (const path of [undefined, `${LIVE_PATH}&node=g-prison`]) {
        await openLive(page, server.base, path);
        await expect(page.getByText("Selected item", { exact: true }), String(path)).toHaveCount(0);
        await expect(page.locator("dt", { hasText: /^Item$/ }), String(path)).toHaveCount(0);
        await expect(page.locator("#inspector-heading"), String(path)).toBeVisible();
      }
    },
    { snapshots: [GAPS_SNAPSHOT] },
  );
});
