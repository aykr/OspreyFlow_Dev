// The live graph's selection bar by keyboard alone (0.7.5 N2; the owner's "compare: 1", R241; `CLAUDE.md` rule 13): Expand, Provenance and
// Show on the map inline, a More menu (a native disclosure), Remove from the case kept apart, and Clear (Esc). No `page.mouse`, no `.click()`.
// Which test fails if an action is not reachable by keys: each case below, by its id; the last case fails if an offered id was never proved.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { OFFERED_SELECTION_BAR_ACTIONS } from "../../../modules/graph/liveSelectionBar.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { READY, edgeOf, nodeOf, openLive, withLive } from "../liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.describe.configure({ mode: "serial" });

const proved = new Set<string>();
const ID = "item-91c2-";
const NAMES = ["Hale, Rowan", "Morning Star", "North quay", "White van"];
const FOUR = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: NAMES.map((name, i) => (i === 0 ? nodeOf(`${ID}0`, "Person", { family_name: "Hale", given_names: "Rowan" }) : nodeOf(`${ID}${i}`, i % 2 ? "Vessel" : "Location", { name }))),
  edges: NAMES.slice(1).map((_, i) => ({ ...edgeOf(`${ID}e${i}`, `${ID}${i}`, `${ID}${i + 1}`), type: "SEEN_AT" })),
};

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const bar = (page: Page): Locator => page.locator("#live-graph-selection");
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 160; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}
const run = (body: (page: Page) => Promise<void>) => async ({ page }: { page: Page }) =>
  withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      await expect(canvasOf(page)).toHaveAttribute("data-level", "editor");
      await canvasOf(page).focus();
      await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale, Rowan");
      await body(page);
    },
    { snapshots: [FOUR], level: "editor", world: { around: {} } },
  );
async function walkTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 12; i += 1) {
    if ((await page.locator("#graph").getAttribute("data-selected-name")) === name) return;
    await page.keyboard.press("Control+Shift+ArrowRight");
  }
  throw new Error(`never reached ${name}`);
}

test("SB1: with one item chosen the bar offers Expand, Provenance, Show on the map, Remove from the case and Clear (Esc), in that order, and Provenance is a link reached by Tab and Enter", run(async (page) => {
  await expect(bar(page)).toBeVisible();
  const said = await bar(page).locator("#live-graph-selection-actions").locator("button:visible, a:visible, summary:visible").allInnerTexts();
  expect(said.map((s) => s.trim())).toEqual(["Expand", "Provenance", "Show on the map", "Remove from the case", "Clear (Esc)"]);
  const link = bar(page).getByRole("link", { name: "Provenance" });
  await tabTo(page, link);
  await Promise.all([page.waitForURL(/\/cases\/provenance\?case=k-harbour&node=item-91c2-0$/), page.keyboard.press("Enter")]);
  proved.add("provenance-link-on-the-selection-bar-by-keyboard");
}));

test("SB2: Show on the map is a link reached by Tab and Enter, to the graph's map with the item to play", run(async (page) => {
  const link = bar(page).getByRole("link", { name: "Show on the map" });
  await tabTo(page, link);
  await Promise.all([page.waitForURL(/\/cases\/map\?case=k-harbour&graph=now&play=item-91c2-0$/), page.keyboard.press("Enter")]);
  proved.add("show-on-the-map-link-on-the-selection-bar-by-keyboard");
}));

test("SB3: with two chosen, More holds How are these connected?; Enter opens it, Tab reaches it, Enter does it; Escape closes More and focus returns to it", run(async (page) => {
  await walkTo(page, "North quay");
  await page.keyboard.press("Space");
  await expect(page.locator("#live-graph-selection-count")).toHaveText("2 selected");
  const more = bar(page).locator("summary", { hasText: "More" });
  await expect(more).toHaveCount(1);
  await expect(bar(page).getByRole("button", { name: "How are these connected?" })).toBeHidden();
  await tabTo(page, more);
  await page.keyboard.press("Enter");
  const connect = bar(page).getByRole("button", { name: "How are these connected?" });
  await expect(connect).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(connect).toBeHidden();
  await expect(more).toBeFocused();
  proved.add("more-menu-closes-on-escape-and-returns-focus");
  await page.keyboard.press("Enter");
  await tabTo(page, connect);
  await Promise.all([page.waitForURL(/analyse=connected/), page.keyboard.press("Enter")]);
  proved.add("more-menu-opens-and-does-an-action-by-keyboard");
}));

test("SB4: Clear (Esc) is reached by Tab and Enter; Escape on the canvas does the same; the focus stays on the canvas", run(async (page) => {
  const clear = bar(page).getByRole("button", { name: "Clear (Esc)" });
  await tabTo(page, clear);
  await page.keyboard.press("Enter");
  await expect(bar(page)).toBeHidden();
  await expect(canvasOf(page)).toBeFocused();
  proved.add("clear-esc-button-on-the-selection-bar-by-keyboard");
  await page.keyboard.press("Space");
  await expect(bar(page)).toBeVisible();
  await canvasOf(page).focus();
  await page.keyboard.press("Escape");
  await expect(bar(page)).toBeHidden();
  await expect(canvasOf(page)).toBeFocused();
  proved.add("escape-on-the-canvas-clears-the-selection");
}));

test("SB5: every action the selection bar offers was proved by a case above", () => {
  expect([...OFFERED_SELECTION_BAR_ACTIONS].filter((id) => !proved.has(id))).toEqual([]);
});
