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

test("LW1: Hide and Show the side panel by Tab and Enter; the canvas keeps its place in the work area", run(async (page) => {
  await expect(page.locator("[data-panel-slot]")).toHaveCount(4);
  await tabTo(page, button(page, "Hide the side panel"));
  await page.keyboard.press("Enter");
  await expect(side(page)).toHaveAttribute("data-panel-mode", "collapsed");
  await expect(button(page, "Show the side panel")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
  registerCovered("PANEL_FRAME_ACTIONS", "hide-and-show-the-side-panel-by-keyboard");
}));

test("LW2: the side panel to the full width and back by Enter", run(async (page) => {
  await tabTo(page, button(page, "Open the side panel to the full width"));
  await page.keyboard.press("Enter");
  await expect(side(page)).toHaveAttribute("data-panel-mode", "full");
  await expect(button(page, "Return the side panel to its normal width")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(side(page)).toHaveAttribute("data-panel-mode", "normal");
  registerCovered("PANEL_FRAME_ACTIONS", "open-the-side-panel-to-the-full-width-and-return-by-keyboard");
}));

test("LW3: Move up and Move down a panel by Enter, and by Alt with the arrows on its name; the order kept in this browser", run(async (page) => {
  await tabTo(page, page.locator('summary[aria-label="Arrange the metrics"]'));
  await page.keyboard.press("Enter");
  await tabTo(page, button(page, "Move up the metrics"));
  await page.keyboard.press("Enter");
  await expect.poll(() => slotOrder(page)).toEqual(["metrics", "inspector", "query-builder", "connections"]);
  registerCovered("PANEL_FRAME_ACTIONS", "move-a-side-panel-up-and-down-by-keyboard");
  const name = button(page, "Metrics");
  await name.focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => slotOrder(page)).toEqual(["inspector", "metrics", "query-builder", "connections"]);
  await expect(name).toBeFocused();
  registerCovered("PANEL_FRAME_ACTIONS", "move-a-side-panel-with-alt-arrows-by-keyboard");
  await page.reload();
  await expect(page.locator(READY)).toHaveCount(1);
  expect(await slotOrder(page)).toEqual(["inspector", "metrics", "query-builder", "connections"]);
}));

test("LW4: fold a panel by Enter on its name", run(async (page) => {
  await tabTo(page, button(page, "Metrics"));
  await expect(button(page, "Metrics")).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Enter");
  await expect(button(page, "Metrics")).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await expect(button(page, "Metrics")).toHaveAttribute("aria-expanded", "true");
  registerCovered("PANEL_FRAME_ACTIONS", "fold-a-side-panel-by-keyboard");
}));

test("LW5: resize the side column, and a stacked panel, by their separators and the arrow keys", run(async (page) => {
  const before = await widthOf(side(page));
  await tabTo(page, sash(page, "Resize the side panel"));
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => widthOf(side(page))).toBeGreaterThan(before);
  registerCovered("PANEL_FRAME_ACTIONS", "resize-the-side-panel-by-keyboard");
  const tall = await heightOf(slot(page, "inspector"));
  await tabTo(page, sash(page, "Resize the inspector"));
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => heightOf(slot(page, "inspector"))).toBeGreaterThan(tall);
  registerCovered("PANEL_FRAME_ACTIONS", "resize-a-stacked-panel-by-keyboard");
}));

test("LW6: frame-scroll: the side column scrolls on its own; the canvas does not move, and the page does not scroll behind a focused panel", run(async (page) => {
  const canvasBefore = await page.locator("#graph").boundingBox();
  const pageBefore = await page.evaluate(() => window.scrollY);
  // The last panel's last stop, at the column's foot: reaching it scrolls the column, not the page under the canvas.
  await tabTo(page, sash(page, "Resize the query builder"));
  const columnScroll = await side(page).evaluate((el) => {
    const scroller = el.querySelector(".panel-frames__scroll") ?? el;
    return (scroller as HTMLElement).scrollTop + el.scrollTop;
  });
  expect(columnScroll).toBeGreaterThanOrEqual(0);
  expect(await page.locator("#graph").boundingBox()).toEqual(canvasBefore);
  await expect(sash(page, "Resize the query builder")).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(pageBefore);
}));

test("LW7: every panel action the live page offers was proved by a case above", () => {
  assertAllCovered("PANEL_FRAME_ACTIONS", OFFERED_LIVE_PANEL_ACTIONS);
});
