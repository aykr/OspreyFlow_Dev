// The Preview's graph gaps (the adviser's note of 6 December 2026, 16:00, items 3 and 4), by keyboard alone: How to use the graph
// opened by Enter shows what Draw your graph does, the jumps to the graph's main controls and the keyboard's help, and a jump is
// followed by Enter; Move the legend, whole in a legend taller than the canvas, is reached by Tab and moves the legend by Enter, with
// nothing scrolled first. No `page.mouse`, no `.click()`. `../scripts-off/graph-gaps.spec.ts` is the walk with no script.
import { expect, test } from "@playwright/test";

import { GAPS_SNAPSHOT } from "../graphGapsWorld.js";
import { buildPackedAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { openLive, withLive } from "../liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context, page }) => {
  await viaProxy(context);
  await page.setViewportSize({ width: 1280, height: 900 });
});

const READY = "#live-graph:not([hidden])";

test("GK3: How to use the graph by Enter shows the hint, the jumps and the keyboard's help; a jump is followed by Enter", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base);
      await expect(page.locator(READY)).toHaveCount(1);
      const how = page.locator("details.live-graph__how");
      await expect(page.locator("#graph-draw-hint")).toBeHidden();
      await how.locator("summary").focus();
      await page.keyboard.press("Enter");
      await expect(how).toHaveAttribute("open", "");
      for (const selector of ["#graph-draw-hint", "#live-graph-jumps", "#live-graph-help"]) await expect(page.locator(selector), selector).toBeVisible();
      await page.keyboard.press("Tab");
      await expect(page.locator("#live-graph-jumps a").first()).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#live-matrix$/);
    },
    { snapshots: [GAPS_SNAPSHOT] },
  );
});

test("GK4: Move the legend, whole in a legend taller than the canvas, is reached by Tab and moves the legend by Enter", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base);
      await expect(page.locator(READY)).toHaveCount(1);
      const legend = page.locator("#live-graph-legend");
      await expect(legend).toHaveAttribute("data-position", "top-right");
      const move = legend.getByRole("button", { name: "Move the legend" });
      for (let i = 0; i < 200 && !(await move.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
      await expect(move).toBeFocused();
      // Whole where it is drawn: inside the legend's own box, which nothing scrolled.
      const own = await legend.boundingBox();
      const at = await move.boundingBox();
      expect((at?.y ?? 0) + (at?.height ?? 0)).toBeLessThanOrEqual((own?.y ?? 0) + (own?.height ?? 0) + 1);
      await page.keyboard.press("Enter");
      await expect(legend).not.toHaveAttribute("data-position", "top-right");
    },
    { snapshots: [GAPS_SNAPSHOT] },
  );
});

// The owner's look of 6 December 2026, 17:08, item 4: More, on the toolbar's one row, opened by Enter; Tab reaches its tools in
// order, Enter on one acts and closes More with the focus back on it; Escape closes it the same way.
test("GK9: More by Enter opens the less-used tools; Enter on Grid acts and closes it; Escape closes it; the focus goes back to More", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base);
      await expect(page.locator(READY)).toHaveCount(1);
      const more = page.locator("details.live-graph__more");
      const summary = more.locator("summary");
      for (let i = 0; i < 200 && !(await summary.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
      await expect(summary).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(more).toHaveAttribute("open", "");
      await page.keyboard.press("Tab");
      const grid = more.locator('button[data-action="grid"]');
      await expect(grid).toBeFocused();
      await expect(grid).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("Enter");
      await expect(grid).toHaveAttribute("aria-pressed", "false");
      await expect(more).not.toHaveAttribute("open", "");
      await expect(summary).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(more).toHaveAttribute("open", "");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Escape");
      await expect(more).not.toHaveAttribute("open", "");
      await expect(summary).toBeFocused();
    },
    { snapshots: [GAPS_SNAPSHOT], level: "editor" },
  );
});

// The owner's look of 6 December 2026, 17:08, item 1: the item chosen by the keyboard is named once, by the Inspector's heading, with
// no "Selected item" block above it; the next item by an arrow moves the name the canvas carries and the Inspector's heading together.
test("GK8: an item chosen by Tab and an arrow is named by the Inspector alone, and the canvas carries its name", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base);
      await expect(page.locator(READY)).toHaveCount(1);
      const canvas = page.getByRole("application", { name: "The case's live graph" });
      for (let i = 0; i < 200 && !(await canvas.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
      await expect(canvas).toBeFocused();
      await expect(canvas).toHaveAttribute("data-selected-name", "Fenwick Moor Prison");
      await expect(page.locator("#inspector-heading")).toHaveText("Establishment: Fenwick Moor Prison");
      await page.keyboard.press("ArrowRight");
      await expect(canvas).not.toHaveAttribute("data-selected-name", "Fenwick Moor Prison");
      const name = (await canvas.getAttribute("data-selected-name")) ?? "";
      expect(name).not.toBe("");
      await expect(page.locator("#inspector-heading")).toHaveText(new RegExp(`: ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
      await expect(page.locator('[data-panel-frame="side"]').getByText("Selected item", { exact: true })).toHaveCount(0);
    },
    { snapshots: [GAPS_SNAPSHOT] },
  );
});
