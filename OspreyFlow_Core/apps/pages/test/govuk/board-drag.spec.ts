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

// FE3 (R94; the final prototype's board screen): a double-click on an empty space adds an item there, and a file dropped on one of the
// reader's own items opens its picture's form below the board, filled with the file and the item. The keyboard's ways are
// `keyboard/board-module.spec.ts` BM5 (N) and BM7 (the item's picture page).
test("BP3: a double-click on an empty space opens the choice of type with that place, and the type's form keeps it", async ({ page }) => {
  const world = fresh();
  await withBoards(
    assets,
    async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await pictureInView(page);
      const svg = page.locator("svg.board-picture");
      const at = await svg.boundingBox();
      if (!at) throw new Error("no picture");
      // Three quarters across and near the bottom: no item stands there in the keyboard world.
      await page.mouse.dblclick(at.x + at.width * 0.75, at.y + at.height * 0.85);
      await expect(page).toHaveURL(/&add=item&x=0\.7\d\d?&y=0\.\d\d?\d?$/);
      const [, x, y] = /&x=([\d.]+)&y=([\d.]+)$/.exec(page.url()) ?? [];
      await page.getByRole("link", { name: "Person", exact: true }).click();
      await expect(page.locator("form input[name='x']")).toHaveValue(x as string);
      await expect(page.locator("form input[name='y']")).toHaveValue(y as string);
      expect(world.layout_calls).toEqual([]);
    },
    DRAWS,
    world,
  );
});

/** Drops a file at an item's centre, as a file dragged in from the desktop lands: dragenter, dragover and drop, with the file. */
async function dropFileOn(page: Page, label: string, name: string): Promise<void> {
  const target = await page.getByRole("button", { name: new RegExp(`^${label}\\b`) }).boundingBox();
  if (!target) throw new Error(`no ${label}`);
  const point = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  await page.evaluate(
    ({ point, name }) => {
      const svg = document.querySelector("svg.board-picture") as SVGSVGElement;
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], name, { type: "image/png" }));
      for (const type of ["dragenter", "dragover", "drop"]) svg.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: point.x, clientY: point.y, dataTransfer: data }));
    },
    { point, name },
  );
}

test("BP4: a file dropped on one's own item opens its picture's form, filled, and it is sent; dropped on another's, the board says why not", async ({ page }) => {
  await withBoards(
    assets,
    async (base) => {
      await openBoards(page, base, QUAY_PATH);
      await pictureInView(page);
      await expect(page.locator("#board-drop")).toBeHidden();
      await dropFileOn(page, "Evening Tide", "boat.png");
      await expect(page.locator("#board-moves")).toHaveText("Evening Tide is not one of your own drawn items, so it takes no picture here.");
      await expect(page.locator("#board-drop")).toBeHidden();
      await dropFileOn(page, "Tall man", "harbour.png");
      await expect(page.locator("#board-drop")).toBeVisible();
      await expect(page.locator("#board-drop-title")).toHaveText("Attach harbour.png to Tall man");
      await expect(page.locator("#board-drop-title")).toBeFocused();
      expect(await page.locator("#drop-file").evaluate((input) => Array.from((input as HTMLInputElement).files ?? []).map((f) => f.name))).toEqual(["harbour.png"]);
      await expect(page.locator("#board-drop input[name='node']")).toHaveValue("k-tall");
      await page.locator("#board-drop").getByRole("radio", { name: "OFFICIAL" }).first().check();
      await page.locator("#board-drop").getByRole("textbox", { name: "Source note" }).fill("Taken at the quay");
      await page.getByRole("button", { name: "Attach the picture" }).click();
      await expect(page.getByRole("alert")).toContainText("Picture added to Tall man.");
    },
    DRAWS,
    fresh(),
  );
});
