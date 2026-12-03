// Drawing a boundary on the case map with the pointer, and by keyboard alone (0.7.5 batch 7, piece 4; R31; the owner's ruling of
// 3 December, item 4; rule 13). Each drawing action the page offers (`OFFERED_MAP_DRAW_ACTIONS`) is proved end to end here by keyboard,
// registered under `CASE_MAP_DRAW_ACTIONS`, and the last case checks every id was proved. Drawing by pointer is proved beside them,
// on a map turned 90° and tilted, where only MapLibre's own `unproject` puts a corner where the person pressed. Finishing sends the typed
// form of batch 6, so the server's count of the places inside is the proof that the corners arrived.
//
// Which test fails if it is broken (rule 12):
//  - a press on the map not adding a corner, or the live line not saying how many                   -> "pointer: three presses"
//  - a press placed by the module's own arithmetic, not `unproject` (turned or tilted map)            -> "pointer: turned and tilted"
//  - finishing not filling the typed form and sending it; the drawn boundary not filled on the map    -> "pointer: three presses"
//  - a double press not finishing                                                                     -> "pointer: three presses"
//  - drawing needing a pointer: Space on the map, or the centre button, not adding a corner             -> "keyboard: arrows and Space", "buttons"
//  - Enter, Esc, Undo, Finish or Cancel not doing what they say; fewer than three not said in words     -> "keyboard: ...", "buttons"
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { DRAW_MODULE_WORDS, DRAW_WORDS, OFFERED_MAP_DRAW_ACTIONS } from "../../../server/views/batch7DrawWords.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { READY, TWELVE_PATH, openMap, withCaseMap } from "../caseMapServer.js";

const REGISTRY = "CASE_MAP_DRAW_ACTIONS";
const DRAWN = '#map[data-layers-state="ready"]';
const said = (template: string, n: number): string => template.replace("{n}", String(n));

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const attr = async (page: Page, name: string): Promise<string> => (await page.locator("#map").getAttribute(name)) ?? "";
const num = async (page: Page, name: string): Promise<number> => Number(await attr(page, name));
const centre = async (page: Page): Promise<[number, number]> => (await attr(page, "data-centre")).split(",").map(Number) as [number, number];

async function drawn(page: Page, base: string, path = TWELVE_PATH): Promise<void> {
  await openMap(page, base, path);
  await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(DRAWN)).toHaveCount(1, { timeout: 30_000 });
}

/** Presses Tab until the button named `name` has focus; fails if it never does (the control is not reachable). */
async function tabToButton(page: Page, name: string, limit = 80): Promise<void> {
  await page.locator("body").focus();
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => (document.activeElement?.tagName === "BUTTON" ? (document.activeElement.textContent ?? "").trim() : ""));
    if (at === name) return;
  }
  throw new Error(`Tab never reached the button ${name}`);
}

/** Tab on from where focus is to the button named `name`. */
async function tabOnTo(page: Page, name: string, limit = 40): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => (document.activeElement?.tagName === "BUTTON" ? (document.activeElement.textContent ?? "").trim() : ""));
    if (at === name) return;
  }
  throw new Error(`Tab never reached the button ${name}`);
}

/** The map canvas's centre on the page. */
async function canvasCentre(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator("#map canvas").first().boundingBox();
  if (!box) throw new Error("no map canvas");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The corners the finished drawing sent, from the address the typed form went to. */
function sentCorners(url: string): [number, number][] {
  const typed = new URL(url).searchParams.get("boundary") ?? "";
  return typed.split("\n").filter(Boolean).map((line) => line.split(",").map((part) => Number(part.trim())) as [number, number]);
}

async function startByKeyboard(page: Page): Promise<void> {
  await tabToButton(page, DRAW_WORDS.start);
  await page.keyboard.press("Enter");
  await expect(page.locator("#case-map-draw-controls")).toBeVisible();
  // Starting puts the focus on the map, so a keyboard user moves it and adds corners straight away.
  await expect(page.locator("#map canvas").first()).toBeFocused();
  await expect(page.locator("#case-map-place")).toHaveText(said(DRAW_MODULE_WORDS.drawing, 0));
}

test.describe("drawing a boundary on the case map (batch 7, piece 4)", () => {
  test("pointer: three presses add three corners, said each time; a double press finishes, the typed form is sent and counted, and the boundary is filled", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await page.getByRole("button", { name: DRAW_WORDS.start }).click();
      const c = await canvasCentre(page);
      // Round the ring's middle: the twelve depots sit on a ring about the map's centre, so this triangle holds none of them.
      await page.mouse.click(c.x - 40, c.y - 30);
      await expect(page.locator("#case-map-place")).toHaveText(said(DRAW_MODULE_WORDS.drawing, 1));
      await page.mouse.click(c.x + 40, c.y - 30);
      await expect(page.locator("#case-map-place")).toHaveText(said(DRAW_MODULE_WORDS.drawing, 2));
      await expect.poll(async () => attr(page, "data-draw-corners")).toBe("2");
      await page.mouse.dblclick(c.x, c.y + 40);
      await expect(page).toHaveURL(/boundary=/, { timeout: 30_000 });
      expect(sentCorners(page.url())).toHaveLength(3);
      await expect(page.locator("#case-map-inside h2")).toContainText("inside the boundary");
      await expect(page.locator("#case-map-boundary")).toHaveValue(/^-?\d+\.\d{6}, -?\d+\.\d{6}\n/);
      await expect(page.locator(DRAWN)).toHaveCount(1, { timeout: 30_000 });
      expect(await attr(page, "data-boundary-fill")).toBe("on");
    });
  });

  test("pointer: on a map turned 90° and tilted, each corner is where the person pressed", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      // One turn at a time, each waited for: the camera's own buttons are piece 2's, and a press during a turn is theirs to settle.
      for (let i = 1; i <= 6; i += 1) {
        await page.getByRole("button", { name: "Turn right" }).click();
        await expect.poll(async () => num(page, "data-bearing")).toBeCloseTo(15 * i, 0);
      }
      await expect.poll(async () => num(page, "data-bearing")).toBeCloseTo(90, 0);
      await page.getByRole("button", { name: "3D" }).click();
      await expect.poll(async () => num(page, "data-pitch")).toBeGreaterThan(55);
      const [lng0, lat0] = await centre(page);
      await page.getByRole("button", { name: DRAW_WORDS.start }).click();
      const c = await canvasCentre(page);
      // Turned 90° to the right, the top of the screen faces east: a press to the right of the centre is south of it, one above is
      // east, one below is west; tilted, the same distance above reaches further than below.
      await page.mouse.click(c.x + 120, c.y);
      await expect.poll(async () => attr(page, "data-draw-corners")).toBe("1");
      await page.mouse.click(c.x, c.y - 100);
      await expect.poll(async () => attr(page, "data-draw-corners")).toBe("2");
      await page.mouse.click(c.x, c.y + 100);
      await expect.poll(async () => attr(page, "data-draw-corners")).toBe("3");
      await page.getByRole("button", { name: DRAW_WORDS.finish }).click();
      await expect(page).toHaveURL(/boundary=/, { timeout: 30_000 });
      const [south, east, west] = sentCorners(page.url()) as [[number, number], [number, number], [number, number]];
      expect(south[0]).toBeLessThan(lat0);
      expect(Math.abs(south[1] - lng0)).toBeLessThan((lat0 - south[0]) / 4 + 1e-5);
      expect(east[1]).toBeGreaterThan(lng0);
      expect(west[1]).toBeLessThan(lng0);
      expect(east[1] - lng0).toBeGreaterThan(lng0 - west[1]);
    });
  });

  test("keyboard: Draw on the map by Tab and Enter; the arrows move the map and Space adds a corner at its centre; Enter finishes", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await startByKeyboard(page);
      registerCovered(REGISTRY, "start-drawing-by-button");
      const [lng0, lat0] = await centre(page);
      await page.keyboard.press("Space");
      await expect(page.locator("#case-map-place")).toHaveText(said(DRAW_MODULE_WORDS.drawing, 1));
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await expect.poll(async () => (await centre(page))[0]).toBeGreaterThan(lng0);
      await page.keyboard.press("Space");
      await expect(page.locator("#case-map-place")).toHaveText(said(DRAW_MODULE_WORDS.drawing, 2));
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("ArrowUp");
      await expect.poll(async () => (await centre(page))[1]).toBeGreaterThan(lat0);
      await page.keyboard.press("Space");
      await expect(page.locator("#case-map-place")).toHaveText(said(DRAW_MODULE_WORDS.drawing, 3));
      registerCovered(REGISTRY, "add-a-corner-by-keyboard");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/boundary=/, { timeout: 30_000 });
      const corners = sentCorners(page.url());
      expect(corners).toHaveLength(3);
      expect(new Set(corners.map((c) => c.join(","))).size).toBe(3);
      await expect(page.locator("#case-map-inside h2")).toContainText("inside the boundary");
      registerCovered(REGISTRY, "finish-drawing-by-keyboard");
    });
  });

  test("keyboard: Esc on the map cancels; nothing is sent and the controls go away", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      const before = page.url();
      await startByKeyboard(page);
      await page.keyboard.press("Space");
      await expect.poll(async () => attr(page, "data-draw-corners")).toBe("1");
      await page.keyboard.press("Escape");
      await expect(page.locator("#case-map-place")).toHaveText(DRAW_MODULE_WORDS.cancelled);
      await expect(page.locator("#case-map-draw-controls")).toBeHidden();
      expect(await attr(page, "data-draw-corners")).toBe("0");
      expect(page.url()).toBe(before);
      registerCovered(REGISTRY, "cancel-drawing-by-keyboard");
    });
  });

  test("buttons: Add a corner at the centre, Undo the last corner, Finish (fewer than three said in words, then sent), and Cancel, each by Tab and Enter", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await startByKeyboard(page);
      await tabOnTo(page, DRAW_WORDS.addCentre);
      await page.keyboard.press("Enter");
      await expect(page.locator("#case-map-place")).toHaveText(said(DRAW_MODULE_WORDS.drawing, 1));
      registerCovered(REGISTRY, "add-a-corner-by-button");
      await tabOnTo(page, DRAW_WORDS.undo);
      await page.keyboard.press("Enter");
      await expect(page.locator("#case-map-place")).toHaveText(said(DRAW_MODULE_WORDS.undone, 0));
      expect(await attr(page, "data-draw-corners")).toBe("0");
      registerCovered(REGISTRY, "undo-a-corner-by-button");
      await tabOnTo(page, DRAW_WORDS.finish);
      await page.keyboard.press("Enter");
      await expect(page.locator("#case-map-place")).toHaveText(said(DRAW_MODULE_WORDS.tooFew, 0));
      await tabOnTo(page, DRAW_WORDS.cancel);
      await page.keyboard.press("Enter");
      await expect(page.locator("#case-map-place")).toHaveText(DRAW_MODULE_WORDS.cancelled);
      await expect(page.locator("#case-map-draw-controls")).toBeHidden();
      registerCovered(REGISTRY, "cancel-drawing-by-button");
      // Again, three corners from the centre with the map moved between, then Finish by its button.
      await startByKeyboard(page);
      const [lng0, lat0] = await centre(page);
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await expect.poll(async () => (await centre(page))[0]).toBeLessThan(lng0);
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await expect.poll(async () => (await centre(page))[1]).toBeLessThan(lat0);
      await page.keyboard.press("Space");
      await expect.poll(async () => attr(page, "data-draw-corners")).toBe("3");
      await tabOnTo(page, DRAW_WORDS.finish);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/boundary=/, { timeout: 30_000 });
      await expect(page.locator("#case-map-inside h2")).toContainText("inside the boundary");
      registerCovered(REGISTRY, "finish-drawing-by-button");
    });
  });

  test("every drawing action the page offers was proved by keyboard above", () => {
    assertAllCovered(REGISTRY, OFFERED_MAP_DRAW_ACTIONS);
  });
});
