// The saved view page's Matrix by keyboard alone, with scripts on (slice GG2d; `CLAUDE.md` rule 13; scenario GV22, GV23 and GV26): one case
// for each `MATRIX_ACTIONS` id the view's Matrix offers (`OFFERED_MATRIX_ACTIONS`), each proving its action end to end and calling
// `registerCovered` where it does, and a last case that checks every offered id was proved (`assertAllCovered`). The four canvas-bound ids
// and the strength sort are GG2e2's (`NOT_OFFERED_MATRIX_ACTIONS`). No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_MATRIX_ACTIONS } from "../../../server/views/matrixWords.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { BIG_PATH, READY, SMALL_PATH, openView, withSavedView } from "../savedViewServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

const entities = (page: Page): Locator => page.locator("#matrix-entities");
const links = (page: Page): Locator => page.locator("#matrix-links");
const focusedText = (page: Page): Promise<string> => page.evaluate(() => (document.activeElement?.textContent ?? "").replace(/\s+/g, " ").trim());

/** The page open, the graph drawn (so the module's read has come), and the Entities grid focused by Tab. */
async function onGrid(page: Page, base: string, path = SMALL_PATH): Promise<void> {
  await openView(page, base, path);
  await expect(page.locator(READY)).toHaveCount(1);
  await expect(entities(page)).toHaveAttribute("role", "grid");
  await tabTo(page, entities(page).locator("tbody tr").first().locator("th"));
}

test.describe("the saved view's Matrix by keyboard", () => {
  test("MK1: the skip link reaches the Matrix's heading", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await openView(page, base, SMALL_PATH);
      await tabTo(page, page.getByRole("link", { name: "Skip to the Matrix" }));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 2, name: "Matrix" })).toBeFocused();
      registerCovered("MATRIX_ACTIONS", "reach-the-matrix-view-by-keyboard");
    });
  });

  test("MK2: one Tab stop for each grid; the arrow keys, Home, End and Ctrl with them move between cells", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onGrid(page, base);
      expect(await focusedText(page)).toBe("Hale, Rowan");
      await page.keyboard.press("ArrowRight");
      expect(await focusedText(page)).toBe("Person");
      await page.keyboard.press("ArrowDown");
      expect(await focusedText(page)).toBe("Person");
      await page.keyboard.press("ArrowLeft");
      expect(await focusedText(page)).toBe("Lone caller");
      await page.keyboard.press("End");
      expect(await focusedText(page)).toBe("0");
      await page.keyboard.press("Home");
      expect(await focusedText(page)).toBe("Lone caller");
      await page.keyboard.press("Control+End");
      expect(await focusedText(page)).toBe("2");
      await page.keyboard.press("Control+Home");
      expect(await focusedText(page)).toBe("Name");
      // One stop: Tab leaves the Entities grid for the Links grid, never another cell of the same grid.
      await page.keyboard.press("Tab");
      await expect(links(page).locator("tbody tr").first().locator("th")).toBeFocused();
      registerCovered("MATRIX_ACTIONS", "move-between-cells-by-keyboard");
    });
  });

  test("MK3: Enter selects the row it is on, and only that row", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onGrid(page, base);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      const rows = entities(page).locator("tbody tr");
      await expect(rows.nth(1)).toHaveAttribute("aria-selected", "true");
      await expect(rows.nth(0)).toHaveAttribute("aria-selected", "false");
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Enter");
      await expect(rows.nth(0)).toHaveAttribute("aria-selected", "true");
      await expect(rows.nth(1)).toHaveAttribute("aria-selected", "false");
      registerCovered("MATRIX_ACTIONS", "select-a-row-by-keyboard");
    });
  });

  test("MK4: Space adds the row to the selection, and takes it out again", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onGrid(page, base);
      const rows = entities(page).locator("tbody tr");
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press(" ");
      await expect(rows.nth(0)).toHaveAttribute("aria-selected", "true");
      await expect(rows.nth(1)).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press(" ");
      await expect(rows.nth(1)).toHaveAttribute("aria-selected", "false");
      registerCovered("MATRIX_ACTIONS", "add-a-row-to-the-selection-by-keyboard");
    });
  });

  test("MK5: Enter on a column's heading sorts the whole set by it", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onGrid(page, base);
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("ArrowRight");
      expect(await focusedText(page)).toBe("Type");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/&sort=type&order=ascending$/);
      await expect(entities(page).locator("th[aria-sort]")).toHaveText("Type");
      await expect(entities(page).locator("th[aria-sort]")).toHaveAttribute("aria-sort", "ascending");
      await expect(entities(page).locator("tbody tr").first().locator("td").first()).toHaveText("Location");
      registerCovered("MATRIX_ACTIONS", "sort-a-column-by-keyboard");
    });
  });

  test("MK6: Page Down and Page Up turn the page, and the grid keeps the focus", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onGrid(page, base, BIG_PATH);
      await expect(entities(page).locator("caption")).toContainText("Rows 1 to 100 of 150.");
      await page.keyboard.press("PageDown");
      await expect(page).toHaveURL(/&entities=2#matrix-entities$/);
      await expect(entities(page).locator("caption")).toContainText("Rows 101 to 150 of 150.");
      await expect(entities(page).locator("tbody tr").first().locator("th")).toBeFocused();
      await page.keyboard.press("PageUp");
      await expect(entities(page).locator("caption")).toContainText("Rows 1 to 100 of 150.");
      registerCovered("MATRIX_ACTIONS", "turn-the-page-by-keyboard");
    });
  });

  test("MK7: in the Links grid, Enter selects a link's row", async ({ page }) => {
    await withSavedView(assets, async ({ base }) => {
      await onGrid(page, base);
      await page.keyboard.press("Tab");
      const rows = links(page).locator("tbody tr");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect(rows.nth(1)).toHaveAttribute("aria-selected", "true");
      await expect(rows.nth(0)).toHaveAttribute("aria-selected", "false");
      registerCovered("MATRIX_ACTIONS", "select-a-link-row-by-keyboard");
    });
  });

  test("MK8: the reader's own label choice names that type's rows once the graph has read the view; no other request is made", async ({ page }) => {
    await withSavedView(assets, async ({ base, calls }) => {
      await page.addInitScript(() => window.localStorage.setItem("ospreyflow.node-labels", JSON.stringify({ Vessel: "imo" })));
      await openView(page, base, SMALL_PATH);
      await expect(page.locator(READY)).toHaveCount(1);
      await expect(entities(page).locator("tbody th")).toContainText(["9000001"]);
      await expect(links(page).locator("tbody tr").filter({ hasText: "Owns" }).locator("td").nth(1)).toHaveText("9000001");
      // A type with no choice keeps the server's name; the page asked the view twice (the server and the graph module) and nothing else.
      await expect(entities(page).locator("tbody th").first()).toHaveText("Hale, Rowan");
      expect(calls().map((c) => c.url)).toEqual(["/v1/investigations/k-harbour/views/k-small", "/v1/investigations/k-harbour/views/k-small"]);
    });
  });

  test("MK9: every action the view's Matrix offers was proved by a case above", () => {
    assertAllCovered("MATRIX_ACTIONS", OFFERED_MATRIX_ACTIONS);
  });
});
