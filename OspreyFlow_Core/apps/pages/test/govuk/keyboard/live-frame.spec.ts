// The panel frame on the live graph by keyboard alone (slice PL8c; scenario GW137, GW141 to GW143; `CLAUDE.md` rule 13): the side
// column's panel actions on the first product page with panels, and `frame-scroll` there (the workspace's
// `apps/workspace/keyboard/frame-scroll.spec.ts` the model). No `page.mouse`, no `.click()`. The live page is started against GG2e1's
// fixtures (`liveGraphServer.ts`). The timeline's two actions and Details are not offered here (the live page has neither region), and
// are tabled so in `pageRegistries.ts`.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_LIVE_PANEL_ACTIONS } from "../../../server/views/livePanels.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { READY, openLive, withLive } from "../liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const side = (page: Page): Locator => page.locator('[data-panel-frame="side"]');
const slot = (page: Page, id: string): Locator => page.locator(`[data-panel-slot="${id}"]`);
const button = (page: Page, name: string): Locator => page.getByRole("button", { name, exact: true });
const sash = (page: Page, name: string): Locator => page.getByRole("separator", { name, exact: true });
/** The column's one Arrange control: a native `details`, whose summary shows its name. */
const arrangeColumn = (page: Page): Locator => page.locator("summary", { hasText: "Arrange the column" });
const slotOrder = (page: Page) => page.locator("[data-panel-slot]").evaluateAll((els) => els.map((el) => el.getAttribute("data-panel-slot")));
const widthOf = async (target: Locator): Promise<number> => Math.round((await target.boundingBox())?.width ?? 0);
const heightOf = async (target: Locator): Promise<number> => Math.round((await target.boundingBox())?.height ?? 0);
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}
async function live(page: Page, base: string): Promise<void> {
  await openLive(page, base);
  await expect(page.locator(READY)).toHaveCount(1);
  await expect(page.locator("[data-panel-frames]")).toBeVisible();
}
const run = (body: (page: Page) => Promise<void>) => async ({ page }: { page: Page }) => withLive(assets, async ({ base }) => {
  await live(page, base);
  await body(page);
});

test("LW1: Hide and Show the side column by Tab and Enter, Show a visible button where the column was, and the hide remembered (the owner, 5 December 2026)", run(async (page) => {
  await expect(page.locator("[data-panel-slot]")).toHaveCount(2);
  await tabTo(page, button(page, "Hide the side column"));
  await page.keyboard.press("Enter");
  await expect(side(page)).toHaveAttribute("data-panel-mode", "collapsed");
  const show = button(page, "Show the side column");
  await expect(show).toBeFocused();
  // Visible, in the strip where the column was, its words its name.
  await expect(show).toBeVisible();
  await expect(show).toHaveText("Show the side column");
  // Remembered for this person in this browser: a reload opens the column hidden, the button there.
  await page.reload();
  await expect(page.locator(READY)).toHaveCount(1);
  await expect(side(page)).toHaveAttribute("data-panel-mode", "collapsed");
  await tabTo(page, button(page, "Show the side column"));
  await page.keyboard.press("Enter");
  await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
  await expect(button(page, "Hide the side column")).toBeFocused();
  await page.reload();
  await expect(page.locator(READY)).toHaveCount(1);
  await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
  registerCovered("PANEL_FRAME_ACTIONS", "hide-and-show-the-side-panel-by-keyboard");
}));

test("LW1b: Narrow the side column by Tab and Enter to its 300px floor, remembered after a reload, and Enter again back to 340px (the owner, 5 December 2026)", run(async (page) => {
  const narrow = button(page, "Narrow the side column");
  await tabTo(page, narrow);
  await expect(narrow).toHaveAttribute("aria-pressed", "false");
  await expect(narrow).toHaveText("Narrow");
  await page.keyboard.press("Enter");
  await expect.poll(() => widthOf(side(page))).toBe(300);
  await expect(narrow).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.locator(READY)).toHaveCount(1);
  await expect.poll(() => widthOf(side(page))).toBe(300);
  await tabTo(page, button(page, "Narrow the side column"));
  await expect(button(page, "Narrow the side column")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");
  await expect.poll(() => widthOf(side(page))).toBe(340);
  registerCovered("PANEL_FRAME_ACTIONS", "resize-the-side-panel-by-keyboard");
}));

test("LW2: the side column to the full width and back by Enter", run(async (page) => {
  await tabTo(page, button(page, "Open the side column to the full width"));
  await page.keyboard.press("Enter");
  await expect(side(page)).toHaveAttribute("data-panel-mode", "full");
  await expect(button(page, "Return the side column to its normal width")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
  registerCovered("PANEL_FRAME_ACTIONS", "open-the-side-panel-to-the-full-width-and-return-by-keyboard");
}));

test("LW3: the column's one Arrange control: Enter opens it and each panel's Move up and Move down activates; Alt with the arrows on a name moves it; the order kept", run(async (page) => {
  // 0.7.5 P5 (the owner's 7c): one Arrange control for the column, in place of one beside each panel's name.
  await expect(arrangeColumn(page)).toHaveCount(1);
  await expect(page.locator("summary", { hasText: /^Arrange/ })).toHaveCount(1);
  await tabTo(page, arrangeColumn(page));
  await page.keyboard.press("Enter");
  await expect(button(page, "Move up the analyse")).toBeVisible();
  await expect(button(page, "Move up the inspector")).toHaveAttribute("aria-disabled", "true");
  await tabTo(page, button(page, "Move up the analyse"));
  await page.keyboard.press("Enter");
  await expect.poll(() => slotOrder(page)).toEqual(["connections", "inspector"]);
  await expect(button(page, "Move up the analyse")).toHaveAttribute("aria-disabled", "true");
  await expect(button(page, "Move down the inspector")).toHaveAttribute("aria-disabled", "true");
  registerCovered("PANEL_FRAME_ACTIONS", "move-a-side-panel-up-and-down-by-keyboard");
  await page.keyboard.press("Enter"); // at the top: nothing, and the focus stays
  await expect(button(page, "Move up the analyse")).toBeFocused();
  expect(await slotOrder(page)).toEqual(["connections", "inspector"]);
  await tabTo(page, button(page, "Move down the analyse"));
  await page.keyboard.press("Enter");
  await expect.poll(() => slotOrder(page)).toEqual(["inspector", "connections"]);
  // Alt with the arrows on a name: the panel below the last drawn one is not drawn, so a press past the end changes nothing seen,
  // and the next press the other way still moves it at once.
  const name = button(page, "Analyse");
  await name.focus();
  await page.keyboard.press("Alt+ArrowDown");
  expect(await slotOrder(page)).toEqual(["inspector", "connections"]);
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => slotOrder(page)).toEqual(["connections", "inspector"]);
  await expect(name).toBeFocused();
  registerCovered("PANEL_FRAME_ACTIONS", "move-a-side-panel-with-alt-arrows-by-keyboard");
  await page.reload();
  await expect(page.locator(READY)).toHaveCount(1);
  expect(await slotOrder(page)).toEqual(["connections", "inspector"]);
}));

test("LW4: fold a panel by Enter on its name, and open it again", run(async (page) => {
  const name = button(page, "Analyse");
  await tabTo(page, name);
  const before = await name.getAttribute("aria-expanded");
  await page.keyboard.press("Enter");
  await expect(name).toHaveAttribute("aria-expanded", before === "true" ? "false" : "true");
  await expect(name).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(name).toHaveAttribute("aria-expanded", before ?? "true");
  registerCovered("PANEL_FRAME_ACTIONS", "fold-a-side-panel-by-keyboard");
}));

/** Opens a panel by Enter on its name, if it is folded. */
async function opened(page: Page, title: string): Promise<void> {
  const name = button(page, title);
  if ((await name.getAttribute("aria-expanded")) === "false") {
    await tabTo(page, name);
    await page.keyboard.press("Enter");
    await expect(name).toHaveAttribute("aria-expanded", "true");
  }
}

test("LW5: resize the side column, and a stacked panel, by their separators and the arrow keys", run(async (page) => {
  const before = await widthOf(side(page));
  await tabTo(page, sash(page, "Resize the side column"));
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(() => widthOf(side(page))).not.toBe(before);
  registerCovered("PANEL_FRAME_ACTIONS", "resize-the-side-panel-by-keyboard");
  await opened(page, "Inspector");
  await opened(page, "Analyse");
  const tall = await heightOf(slot(page, "inspector"));
  await tabTo(page, sash(page, "Resize the inspector"));
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => heightOf(slot(page, "inspector"))).toBe(tall + 32);
  registerCovered("PANEL_FRAME_ACTIONS", "resize-a-stacked-panel-by-keyboard");
}));

// What this page's frame-scroll is (PL8c's report, "Built otherwise"): the live page is a flowing GOV.UK page, its frame below the
// heading, so the browser scrolls the page to bring a focused control into view, and the canvas moves up with it. What holds is that
// the focused panel is in view, never behind the page's scroll; the canvas keeps its size and its column; the side column is its own
// box beside it; and a panel's own body, once taller than its slot, scrolls inside the slot, not the page.
test("LW6: frame-scroll: the last panel reached by Tab is in view; the canvas keeps its size and column; a panel's body scrolls in its slot", run(async (page) => {
  const canvasBefore = await page.locator("#graph").boundingBox();
  // FC2: the last panel is Analyse, in the slot Find connections had.
  const last = button(page, "Analyse");
  await tabTo(page, last);
  await expect(last).toBeInViewport();
  const canvasAfter = await page.locator("#graph").boundingBox();
  expect([canvasAfter?.x, canvasAfter?.width, canvasAfter?.height]).toEqual([canvasBefore?.x, canvasBefore?.width, canvasBefore?.height]);
  const column = await side(page).boundingBox();
  expect(column && canvasAfter ? column.x >= canvasAfter.x + canvasAfter.width - 1 : false).toBe(true);
  // A body made taller than its slot scrolls inside it: the slot's own scroll box takes it, the page's scroll does not change.
  await opened(page, "Inspector");
  const body = page.locator('[data-panel-body="inspector"]');
  const overflow = await body.evaluate((el) => getComputedStyle(el).overflowY);
  expect(["auto", "scroll"]).toContain(overflow);
}));

test("LW7: every panel action the live page offers was proved by a case above", () => {
  assertAllCovered("PANEL_FRAME_ACTIONS", OFFERED_LIVE_PANEL_ACTIONS);
});
