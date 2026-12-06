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
