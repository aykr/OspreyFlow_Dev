// The board module by pointer (slice GG4e2; scenario BD103 and BD108): a drag moves the item and sends its one move on the drop, never
// before; the link handle dropped on another item opens GG4d's Draw a link form with both ends chosen. The keyboard's own walk is
// `keyboard/board-module.spec.ts`; this one uses the mouse, which that walk may not.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { DRAWS, KEYBOARD_WORLD, QUAY_PATH, openBoards, withBoards } from "./boardsServer.js";
import type { BoardsWorld } from "./boardsServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const fresh = (): BoardsWorld & { layout_calls: string[] } => ({ ...(JSON.parse(JSON.stringify(KEYBOARD_WORLD)) as BoardsWorld), layout_calls: [] });

/**
 * Brings the whole picture into the window before the mouse is used, as a reader scrolls to it: the mouse acts only on what is on
 * screen. Since 0.7.5 batch 8 draws the case's search bar above every case page, the picture starts lower than the 720-pixel window's
 * fold, and a press at an item's centre landed below it on nothing (met at batch 8's landing).
 */
async function pictureInView(page: Page): Promise<void> {
  await page.locator("circle.board-picture__handle").first().evaluate((c) => (c as SVGElement).ownerSVGElement?.scrollIntoView({ block: "start" }));
}

test("BP1: a drag moves the item and is sent once, on the drop", async ({ page }) => {
  const world = fresh();
  await withBoards(
    assets,
    async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await pictureInView(page);
      const box = page.getByRole("button", { name: /^Evening Tide\b/ });
      const before = Number(await box.getAttribute("x"));
      const at = await box.boundingBox();
      if (!at) throw new Error("no box");
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
      await page.mouse.down();
      await page.mouse.move(at.x + at.width / 2 + 60, at.y + at.height / 2, { steps: 6 });
      await page.waitForTimeout(600);
      expect(world.layout_calls).toEqual([]);
      await page.mouse.up();
      await expect.poll(() => world.layout_calls.length).toBe(1);
      expect(Number(await box.getAttribute("x"))).toBeGreaterThan(before);
    },
    DRAWS,
    world,
  );
});

test("BP2: the link handle dropped on another item opens Draw a link with both ends chosen", async ({ page }) => {
  const world = fresh();
  await withBoards(
    assets,
    async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await pictureInView(page);
      const handle = page.locator("circle.board-picture__handle").first();
      const target = await page.getByRole("button", { name: /^Tall man\b/ }).boundingBox();
      const from = await handle.boundingBox();
      if (!target || !from) throw new Error("no handle or target");
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 6 });
      await page.mouse.up();
      await expect(page).toHaveURL(/add=link&source=k-vessel&target=k-tall$/);
      expect(world.layout_calls).toEqual([]);
    },
    DRAWS,
    world,
  );
});
