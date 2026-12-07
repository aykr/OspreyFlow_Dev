// The Graph | Map switch and "Play on the map" by keyboard alone, with scripts on (0.7.5 batch 7; the owner's ruling R68, option (b); R32,
// R62; `CLAUDE.md` rule 13): one case for each id of `OFFERED_GRAPH_MAP_ACTIONS`, each proving its action end to end and registering it
// under `GRAPH_MAP_SWITCH_ACTIONS`, and a last case that checks every id was proved. The live graph runs against the real proxy and its
// fixture stream (`liveGraphServer.ts`); the case map's "the graph now" reads are answered beside it (`graphMapAnswers.ts`, with the
// members route's refusals). No `page.mouse`, no `.click()`.
//
// Which case fails if it is broken:
//  - Map not reachable by Tab under the graph's title, or Enter not opening the graph's map with the graph's items       -> GS1
//  - Graph not reachable by Tab under the map's title, or Enter not opening the live graph with the same items drawn      -> GS2
//  - "Play on the map" missing from a person's menu, or Enter on it not opening the graph's map with that person chosen  -> GS3
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_GRAPH_MAP_ACTIONS } from "../../../server/views/batch7GraphMapWords.js";
import { switchReads } from "../../support/analyticsSeam.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { mapAnswersFor } from "../graphMapAnswers.js";
import type { ItemRow, LinkRow } from "../graphMapAnswers.js";
import { CASE, LIVE_PATH, READY, edgeOf, nodeOf, openLive, withLive } from "../liveGraphServer.js";

const REGISTRY = "GRAPH_MAP_SWITCH_ACTIONS";
const MAP_PATH = `/cases/map?case=${CASE}&graph=now`;

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.afterEach(() => switchReads({}));

/** Four items and three links, synthetic (rule 9): a person first, so the canvas's first focus is a person. */
const ITEMS: ItemRow[] = [
  ["a", "Person", { family_name: "Hale", given_names: "Rowan" }],
  ["b", "Vessel", { name: "Morning Star" }],
  ["c", "Location", { name: "North quay" }],
  ["d", "Vehicle", { name: "White van" }],
];
const LINKS: LinkRow[] = [
  ["ab", "a", "b"],
  ["bc", "b", "c"],
  ["dc", "d", "c"],
];
const SNAPSHOT = { seq: 1, op: "snapshot", withheld: false, nodes: ITEMS.map(([id, type, p]) => nodeOf(id, type, p)), edges: LINKS.map(([id, s, t]) => edgeOf(id, s, t)) };
const NAMES = ["Hale, Rowan", "Morning Star", "North quay", "White van"];

const ANSWERS = mapAnswersFor(ITEMS, LINKS);

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

// The switch is the case's views' tabs since FE2 (the frame's `views/case-tabs.njk`): each view a link, the page's own said and not linked.
const views = (page: Page): Locator => page.getByRole("navigation", { name: "Views of this case" });
const switchLink = (page: Page, name: "Graph" | "Map"): Locator => views(page).getByRole("link", { name, exact: true });
const currentView = (page: Page, name: "Graph" | "Map"): Locator => views(page).getByText(name, { exact: true });
const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const run = (body: (page: Page, base: string) => Promise<void>) => async ({ page }: { page: Page }) =>
  withLive(assets, async ({ base }) => body(page, base), { snapshots: [SNAPSHOT], answer: ANSWERS });

async function itemsOnTheMap(page: Page): Promise<string[]> {
  // The text as served: the items' table is folded below the map (PV-MAP item 5), and a closed fold's text is not rendered.
  return (await page.locator("#case-map-items tbody tr th").allTextContents()).map((t) => t.trim()).sort();
}

test.describe("the Graph | Map switch and Play on the map by keyboard (R68, R62)", () => {
  test("GS1: Map, under the graph's title, by Tab and Enter, opens the graph's map listing the graph's items", run(async (page, base) => {
    await openLive(page, base);
    await page.waitForSelector(READY);
    await tabTo(page, switchLink(page, "Map"));
    await page.keyboard.press("Enter");
    await page.waitForURL(`**${MAP_PATH}`);
    // FE1 (the owner's ruling (b)): the case's name is the view's h1. PV-MAP item 5: the map has no heading of its own; its title says it.
    await expect(page).toHaveTitle(/the graph now/);
    await expect(currentView(page, "Map")).toHaveAttribute("aria-current", "page");
    expect(await itemsOnTheMap(page)).toEqual(NAMES);
    registerCovered(REGISTRY, "graph-to-map-by-keyboard");
  }));

  test("GS2: Graph, under the map's title, by Tab and Enter, opens the live graph with the same items drawn", run(async (page, base) => {
    await openLive(page, base, MAP_PATH);
    expect(await itemsOnTheMap(page)).toEqual(NAMES);
    await tabTo(page, switchLink(page, "Graph"));
    await page.keyboard.press("Enter");
    await page.waitForURL(`**${LIVE_PATH}`);
    await page.waitForSelector(READY);
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", String(ITEMS.length));
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-links", String(LINKS.length));
    await expect(currentView(page, "Graph")).toHaveAttribute("aria-current", "page");
    registerCovered(REGISTRY, "map-to-graph-by-keyboard");
  }));

  test("GS3: a person's menu offers Play on the map; Enter on it opens the graph's map with that person chosen", run(async (page, base) => {
    switchReads({ trail: false });
    await openLive(page, base);
    await page.waitForSelector(READY);
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("\\");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const play = menu.getByRole("menuitem", { name: "Play on the map" });
    const items = menu.getByRole("menuitem");
    await expect(play).toHaveCount(1);
    // Play on the map heads the item's Actions (spec 02 §3.1d), so the entries that were there keep their places: End still reaches
    // the menu's last entry, Find paths… (a reader with no mark to offer). FC4 (C-2135): the item's Provenance is between them, so Play is
    // two above it.
    await page.keyboard.press("End");
    await expect(items.last()).toBeFocused();
    await expect(items.last()).toHaveText("Find paths…");
    await page.keyboard.press("ArrowUp");
    await expect(menu.getByRole("menuitem", { name: "Provenance" })).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(play).toBeFocused();
    // Home goes to the menu's first entry and away from Play; End and ArrowUp twice come back to it.
    await page.keyboard.press("Home");
    await expect(items.first()).toBeFocused();
    await expect(play).not.toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(play).toBeFocused();
    await page.keyboard.press("Enter");
    await page.waitForURL(`**${MAP_PATH}&play=a`);
    const chosen = page.locator('#case-map-trail input[name="trail"]:checked');
    await expect(chosen).toHaveCount(1);
    await expect(page.locator(`label[for="${(await chosen.getAttribute("id")) ?? ""}"]`)).toHaveText("Hale, Rowan");
    registerCovered(REGISTRY, "play-on-the-map-from-an-items-menu-by-keyboard");
  }));

  test("GS9: every action the slice offers was proved by keyboard", () => {
    assertAllCovered(REGISTRY, OFFERED_GRAPH_MAP_ACTIONS);
  });
});
