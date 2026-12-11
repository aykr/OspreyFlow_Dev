// The live graph page by keyboard alone, with scripts on (slice GG2e2; `CLAUDE.md` rule 13; scenario GW15 to GW22): one case for each
// `CANVAS_ACTIONS` id the live page offers (`OFFERED_LIVE_ACTIONS`) and each `MATRIX_ACTIONS` id its live Matrix offers
// (`OFFERED_LIVE_MATRIX_ACTIONS`), each proving its action end to end and calling `registerCovered` where it does, and a last case that
// checks every offered id was proved (`assertAllCovered`). The ids it does not offer are `NOT_OFFERED_LIVE_ACTIONS`, each with the slice
// that will. Exporting the chart (slice AE3, scenario AS41) is proved by its own two cases. The page runs against the real proxy and a fixture stream (`liveGraphServer.ts`). No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_LINK_MENU_ACTIONS, OFFERED_LIVE_ACTIONS, OFFERED_LIVE_MATRIX_ACTIONS } from "../../../modules/graph/liveActions.js";
import { OFFERED_TIMELINE_PLAYBACK } from "../../../modules/graph/livePlayback.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { limitOf } from "../expandConduit.js";
import type { ExpandWorld, Recorded } from "../expandConduit.js";
import { READY, edgeOf, moreTool, nodeOf, openLive, withLive } from "../liveGraphServer.js";
import { RESOLUTION_WORLD } from "../resolutionConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Five items on a line and one on its own, with four link types (as the saved view's keyboard world). */
const LINE = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf("a", "Person", { family_name: "Hale", given_names: "Rowan" }),
    nodeOf("b", "Vessel", { name: "Morning Star" }),
    nodeOf("c", "Location", { name: "North quay" }),
    nodeOf("d", "Vehicle", { name: "White van" }),
    nodeOf("e", "Organisation", { name: "Night crew" }),
    nodeOf("f", "Person", { name: "Lone caller" }),
  ],
  edges: [
    { ...edgeOf("ab", "a", "b"), type: "OWNS" },
    { ...edgeOf("bc", "b", "c"), type: "MOORED_AT" },
    { ...edgeOf("dc", "d", "c"), type: "SEEN_AT" },
    { ...edgeOf("de", "d", "e"), type: "USED_BY" },
  ],
};

async function tabTo(page: Page, target: Locator): Promise<void> {
  // A whole lap of the page, the frame's stops with it: the Icons menu's first picker is 61 Tabs on from its own button. Batch 8 (R50 B,
  // C, D, E): the case bar's three stops, the toolbar above the canvas and the timeline's and the folds' stops make the lap longer.
  for (let i = 0; i < 160; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

/** The owner's look at 17:08, item 4: the toolbar's less-used tools are under More, reached by Tab and opened by Enter. */
async function openMoreByTab(page: Page): Promise<void> {
  await tabTo(page, page.locator("details.live-graph__more summary"));
  await page.keyboard.press("Enter");
  await expect(page.locator("details.live-graph__more")).toHaveAttribute("open", "");
}

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const said = (page: Page): Locator => page.locator("#live-graph-announce");
const ratio = async (page: Page): Promise<number> => Number(await canvasOf(page).getAttribute("data-camera-ratio"));

async function live(page: Page, base: string): Promise<void> {
  await openLive(page, base);
  await expect(page.locator(READY)).toHaveCount(1);
}
async function onCanvas(page: Page, base: string): Promise<void> {
  await live(page, base);
  await tabTo(page, canvasOf(page));
}
async function settled(page: Page): Promise<number> {
  await expect
    .poll(async () => {
      const a = await ratio(page);
      await page.waitForTimeout(100);
      return a === (await ratio(page));
    })
    .toBe(true);
  return ratio(page);
}

const run = (body: (page: Page, base: string) => Promise<void>) => async ({ page }: { page: Page }) =>
  withLive(assets, async ({ base }) => body(page, base), { snapshots: [LINE] });

test.describe("the live graph's canvas by keyboard", () => {
  test("LK1: focusing the canvas starts at the first item and selects it", run(async (page, base) => {
    await onCanvas(page, base);
    await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale, Rowan");
    await expect(canvasOf(page)).toHaveAttribute("data-selected", "1");
    registerCovered("CANVAS_ACTIONS", "focus-establishes-ring");
  }));

  test("LK2: Tab leaves the canvas for the next stop on the page", run(async (page, base) => {
    await onCanvas(page, base);
    await page.keyboard.press("Tab");
    // The next stop: the selection bar's first action (GG2g1), since focusing the canvas selects its first item.
    // 0.7.5 N2: Expand, where offered, else Provenance, a link: the first of the bar's buttons, links and More.
    await expect(page.locator("#live-graph-selection").locator("button, a, summary").first()).toBeFocused();
    registerCovered("CANVAS_ACTIONS", "tab-leaves-the-canvas");
  }));

  test("LK3: the focused item's label, type and links are said in a polite live region", run(async (page, base) => {
    await onCanvas(page, base);
    await expect(said(page)).toHaveAttribute("aria-live", "polite");
    await expect(said(page)).toHaveText("Hale, Rowan, Person, 1 link");
    await page.keyboard.press("ArrowRight");
    await expect(said(page)).toHaveText("Morning Star, Vessel, 2 links");
    await expect(canvasOf(page)).toBeFocused();
    registerCovered("CANVAS_ACTIONS", "focused-node-is-announced");
  }));

  test("LK4: an arrow key walks forward to the first neighbour", run(async (page, base) => {
    await onCanvas(page, base);
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Morning Star");
    await page.keyboard.press("ArrowDown");
    await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale, Rowan");
    registerCovered("CANVAS_ACTIONS", "arrow-walk-forward");
  }));

  test("LK5: the arrow key back walks to the last neighbour", run(async (page, base) => {
    await onCanvas(page, base);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "North quay");
    registerCovered("CANVAS_ACTIONS", "arrow-walk-backward");
  }));

  test("LK6: Ctrl, Shift and an arrow key walk every item, linked or not", run(async (page, base) => {
    await onCanvas(page, base);
    const seen: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("Control+Shift+ArrowRight");
      seen.push((await page.locator("#graph").getAttribute("data-selected-name")) ?? "");
    }
    expect(seen).toEqual(["Morning Star", "North quay", "White van", "Night crew", "Lone caller", "Hale, Rowan"]);
    registerCovered("CANVAS_ACTIONS", "ctrl-shift-arrow-walks-every-node");
  }));

  test("LK7: Ctrl and an arrow key move within the selection", run(async (page, base) => {
    await onCanvas(page, base);
    await page.keyboard.press("Control+Shift+ArrowRight");
    await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Morning Star");
    await page.keyboard.press("Control+ArrowRight");
    await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale, Rowan");
    registerCovered("CANVAS_ACTIONS", "ctrl-arrow-cycles-ring");
  }));

  test("LK8: plus and minus, and Zoom in and Zoom out by Enter, zoom in and out", run(async (page, base) => {
    await onCanvas(page, base);
    const start = await settled(page);
    await page.keyboard.press("+");
    await expect.poll(() => ratio(page)).toBeLessThan(start);
    const zoomed = await settled(page);
    await page.keyboard.press("-");
    await expect.poll(() => ratio(page)).toBeGreaterThan(zoomed);
    const back = await settled(page);
    await page.getByRole("button", { name: "Zoom in" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => ratio(page)).toBeLessThan(back);
    registerCovered("CANVAS_ACTIONS", "zoom-in-and-out-by-keyboard");
  }));

  test("LK9: F, and Fit to view by Enter, bring the whole graph back into view", run(async (page, base) => {
    await onCanvas(page, base);
    // The whole graph's view is the drawing fitted clear of the legend (G4 GRAPH d, the review's S1), not the camera's ratio of 1.
    const fitted = await settled(page);
    await page.keyboard.press("+");
    await page.keyboard.press("+");
    await expect.poll(() => ratio(page)).toBeLessThan(fitted * 0.9);
    await settled(page);
    await page.keyboard.press("f");
    await expect.poll(() => ratio(page)).toBeCloseTo(fitted);
    await page.keyboard.press("+");
    await expect.poll(() => ratio(page)).toBeLessThan(fitted * 0.95);
    await settled(page);
    await page.getByRole("button", { name: "Fit to view" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => ratio(page)).toBeCloseTo(fitted);
    registerCovered("CANVAS_ACTIONS", "fit-to-view-by-keyboard");
  }));

  test("LK10: the legend folds and opens by Enter on its heading", run(async (page, base) => {
    await live(page, base);
    const fold = page.getByRole("button", { name: "Legend", exact: true });
    await tabTo(page, fold);
    await page.keyboard.press("Enter");
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#live-graph-legend-types")).toBeHidden();
    await page.keyboard.press("Enter");
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    registerCovered("CANVAS_ACTIONS", "legend-folds-by-keyboard");
  }));

  test("LK11: a link type left out of the drawing by Enter on its legend entry, and back", run(async (page, base) => {
    await live(page, base);
    const owns = page.getByRole("button", { name: "Owns (shown)" });
    await tabTo(page, owns);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Owns (left out)" })).toHaveAttribute("aria-pressed", "false");
    await expect(canvasOf(page)).toHaveAttribute("data-hidden-links", "1");
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-hidden-links", "0");
    registerCovered("CANVAS_ACTIONS", "legend-leaves-out-a-link-type-by-keyboard");
  }));

  test("LK12: the legend moves round the canvas's corners by Enter", run(async (page, base) => {
    await live(page, base);
    const move = page.getByRole("button", { name: "Move the legend" });
    await tabTo(page, move);
    await page.keyboard.press("Enter");
    await expect(page.locator("#live-graph-legend")).toHaveAttribute("data-position", "bottom-right");
    await page.keyboard.press("Enter");
    await expect(page.locator("#live-graph-legend")).toHaveAttribute("data-position", "bottom-left");
    registerCovered("CANVAS_ACTIONS", "legend-moves-by-keyboard");
  }));

  test("LK13: L steps through the focused item's links, said by type and ends", run(async (page, base) => {
    await onCanvas(page, base);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("l");
    await expect(said(page)).toHaveText("Owns, from Hale, Rowan to Morning Star");
    await page.keyboard.press("l");
    await expect(said(page)).toHaveText("Moored at, from Morning Star to North quay");
    await page.keyboard.press("l");
    await expect(said(page)).toHaveText("Owns, from Hale, Rowan to Morning Star");
    registerCovered("CANVAS_ACTIONS", "l-steps-through-the-focused-nodes-links");
  }));
});

test.describe("the live Matrix by keyboard", () => {
  test("LM1: Enter on a Matrix row selects its item on the canvas", run(async (page, base) => {
    await live(page, base);
    await tabTo(page, page.locator("#live-matrix-entities-grid tbody th").first());
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Lone caller");
    await expect(canvasOf(page)).toHaveAttribute("data-selected", "1");
    registerCovered("MATRIX_ACTIONS", "selection-carried-to-the-canvas");
  }));

  test("LM2: the canvas's selection selects the item's row in the Matrix, and a new item does not move it", run(async (page, base) => {
    await onCanvas(page, base);
    const rows = page.locator("#live-matrix-entities-grid tbody tr");
    await expect(rows.filter({ hasText: "Hale, Rowan" })).toHaveAttribute("aria-selected", "true");
    await expect(rows.filter({ hasText: "Lone caller" })).toHaveAttribute("aria-selected", "false");
    registerCovered("MATRIX_ACTIONS", "canvas-selection-carried-to-the-matrix");
  }));

  test("LM3: Show on a row puts the graph's focus on that row's item", run(async (page, base) => {
    await live(page, base);
    await tabTo(page, page.locator("#live-matrix-entities-grid tbody th").first());
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("End");
    await expect(page.getByRole("button", { name: "Show Morning Star on the graph" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Morning Star");
    registerCovered("MATRIX_ACTIONS", "show-a-row-on-the-graph-by-keyboard");
  }));

  test("LM4: Enter on Sort links by connection strength asks once, with the page's anti-forgery token, and sorts; no figure last", run(async (page, base) => {
    const asked: { headers: Record<string, string>; body: unknown }[] = [];
    // A regular expression, not a glob: a glob's slash then star reads as a comment's opening to the coverage scan (`apps/registryScan.ts`).
    await page.route(/\/v1\/investigations\/[^/]+\/connection-strength$/, async (route) => {
      asked.push({ headers: route.request().headers(), body: route.request().postDataJSON() });
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ links: [{ edge_id: "bc", edge_type: "MOORED_AT", base_weight: 1, strength: 0.8 }, { edge_id: "ab", edge_type: "OWNS", base_weight: 1, strength: 0.3 }], legend: {} }) });
    });
    await live(page, base);
    await tabTo(page, page.getByRole("button", { name: "Sort links by connection strength" }));
    await page.keyboard.press("Enter");
    const strength = page.locator("#live-matrix-links-grid tbody tr td:last-child");
    await expect(strength).toHaveText(["0.8", "0.3", "No figure", "No figure"]);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.headers["x-csrf-token"]).toBe(await page.locator('meta[name="csrf-token"]').getAttribute("content"));
    expect(asked[0]!.headers["authorization"]).toBeUndefined();
    expect((asked[0]!.body as { edge_ids: string[] }).edge_ids.sort()).toEqual(["ab", "bc", "dc", "de"]);
    registerCovered("MATRIX_ACTIONS", "sort-links-by-strength-and-rarity-by-keyboard");
  }));
});

// The expansion's keyboard cases (slice GG2f1a; scenario GW39): each id the page now offers, proved end to end by keys alone, as an Editor,
// against the fixture's working-set routes (`expandConduit.ts`) through the page service's real forwarder.
const asEditor = (world: ExpandWorld, body: (page: Page, base: string, writes: Recorded[]) => Promise<void>) => async ({ page }: { page: Page }) =>
  withLive(
    assets,
    async ({ base, writes }) => {
      await live(page, base);
      await expect(canvasOf(page)).toHaveAttribute("data-level", "editor");
      await body(page, base, writes);
    },
    { snapshots: [LINE], level: "editor", world },
  );
const expands = (writes: Recorded[]): unknown[] => writes.filter((w) => w.path.endsWith("/expand")).map((w) => w.body);
const prompt = (page: Page): Locator => page.locator("#live-graph-prompt");
const noticeOf = (page: Page): Locator => page.locator("#live-graph-notice");

test.describe("expanding the live graph by keyboard", () => {
  test("LX1: Enter on the focused item expands it", asEditor({ around: { a: { OWNS: 2 } } }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "8");
    registerCovered("CANVAS_ACTIONS", "enter-expand");
  }));

  test("LX2: backslash opens the focused item's menu, focused on its first entry; Escape gives the focus back", asEditor({ around: { a: { OWNS: 2 } } }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("\\");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(canvasOf(page)).toBeFocused();
    registerCovered("CANVAS_ACTIONS", "backslash-open-menu");
  }));

  test("LX3: an entry of the menu expands by that one type, by the arrows and Enter", asEditor({ around: { a: { OWNS: 2, SEEN_AT: 1 } } }, async (page, _base, writes) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("\\");
    const owns = page.getByRole("menuitem", { name: "Expand by Owns (2)" });
    await expect(owns).toBeVisible();
    for (let i = 0; i < 8 && !(await owns.evaluate((e) => e === document.activeElement)); i += 1) await page.keyboard.press("ArrowDown");
    await expect(owns).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "8");
    expect(expands(writes)).toEqual([{ request: { node_ids: ["a"], depth: 1, edge_types: ["OWNS"] } }]);
    registerCovered("CANVAS_ACTIONS", "menu-item-expand-by-edge-type");
  }));

  test("LX4: Show links among the view by Enter adds the links among every item", asEditor({ around: {}, linksAmong: { added: 2 } }, async (page, _base, writes) => {
    await openMoreByTab(page);
    await tabTo(page, page.getByRole("button", { name: "Show links among the view" }));
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-links", "6");
    await expect(noticeOf(page)).toHaveText("2 links added among these.");
    expect(writes.filter((w) => w.path.endsWith("/links-among")).map((w) => w.body)).toEqual([{ node_ids: null }]);
    registerCovered("CANVAS_ACTIONS", "show-links-among-all-by-keyboard");
  }));

  test("LX5: Escape puts the large expansion's prompt away and sends nothing", asEditor({ around: { a: { OWNS: 501 } } }, async (page, _base, writes) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toContainText("This would add 501 nodes, more than 500.");
    await expect(prompt(page).getByRole("button").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(prompt(page)).toBeHidden();
    await expect(canvasOf(page)).toBeFocused();
    expect(expands(writes)).toEqual([]);
    registerCovered("CANVAS_ACTIONS", "overlay-dismiss-large-expansion");
  }));

  test("LX6: an expansion that brings nothing new says so", asEditor({ around: { a: { OWNS: 0 } } }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("Enter");
    await expect(noticeOf(page)).toHaveText("No links from this node.");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "6");
    registerCovered("CANVAS_ACTIONS", "expand-with-nothing-new-says-so");
  }));

  test("B2N3: a short message has an obvious close, reached by Tab; Enter clears it and gives the focus back to the canvas (REQ-028)", asEditor({ around: { a: { OWNS: 0 } } }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("Enter");
    await expect(noticeOf(page)).toHaveText("No links from this node.");
    const close = page.getByRole("button", { name: "Close the message" });
    await expect(close).toBeVisible();
    await tabTo(page, close);
    await page.keyboard.press("Enter");
    await expect(noticeOf(page)).toHaveText("");
    await expect(close).toBeHidden();
    await expect(canvasOf(page)).toBeFocused();
  }));

  test("LX7: Add all on the large expansion's prompt, by Tab and Enter, sends the expansion by every type", asEditor({ around: { a: { OWNS: 501 } } }, async (page, _base, writes) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("Enter");
    const all = prompt(page).getByRole("button", { name: "Add all 501" });
    await expect(all).toBeVisible();
    for (let i = 0; i < 6 && !(await all.evaluate((e) => e === document.activeElement)); i += 1) await page.keyboard.press("Tab");
    await expect(all).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "507");
    expect(expands(writes)).toEqual([{ request: { node_ids: ["a"], depth: 1 } }]);
    registerCovered("CANVAS_ACTIONS", "large-expansion-add-all-by-keyboard");
  }));

  test("LX8: an expansion leaves the camera and the items already drawn where they were", asEditor({ around: { a: { OWNS: 4 } } }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("+");
    await settled(page);
    const camera = await canvasOf(page).getAttribute("data-camera");
    const layout = await canvasOf(page).getAttribute("data-layout");
    expect(layout?.split(";")).toHaveLength(6);
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "10");
    await page.waitForTimeout(300);
    expect(await canvasOf(page).getAttribute("data-camera")).toBe(camera);
    expect((await canvasOf(page).getAttribute("data-layout"))?.split(";").slice(0, 6)).toEqual(layout?.split(";"));
    registerCovered("CANVAS_ACTIONS", "an-expansion-leaves-the-view-and-the-settled-nodes-where-they-were");
  }));

  test("LX9: Escape puts an action's error away and gives the focus back to the canvas", asEditor({ around: {}, expandAnswers: [{ status: 409, body: { error: "something_else" } }] }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toContainText("Expand failed (409). Try again.");
    await page.keyboard.press("Escape");
    await expect(prompt(page)).toBeHidden();
    await expect(canvasOf(page)).toBeFocused();
    registerCovered("CANVAS_ACTIONS", "overlay-dismiss-action-error");
  }));

  test("LX10: the cap's refusal moves the focus into it; Escape puts it away", asEditor({ around: { a: { OWNS: 60_000 } } }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("alertdialog", { name: "This expansion is too large" })).toBeVisible();
    await expect(prompt(page)).toContainText(limitOf("nodes", 50_000, 60_006).would_be.toLocaleString("en-GB"));
    await expect(prompt(page).getByRole("button").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(prompt(page)).toBeHidden();
    await expect(canvasOf(page)).toBeFocused();
  }));
});

// The selection's keyboard cases (slice GG2g1; scenario GW73): each id this part offers, proved end to end by keys alone, as an Editor.
test.describe("the live graph's selection by keyboard", () => {
  const selected = (page: Page): Locator => page.locator("#live-graph-selection-count");
  test("LS1: Space adds the focused item to the selection and takes it out", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    await expect(selected(page)).toHaveText("2 selected");
    await page.keyboard.press("Space");
    await expect(selected(page)).toHaveText("1 selected");
    registerCovered("CANVAS_ACTIONS", "space-toggle-ring-membership");
  }));

  test("LS2: the ContextMenu key opens the focused item's menu on its first entry", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("ContextMenu");
    await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(canvasOf(page)).toBeFocused();
    registerCovered("CANVAS_ACTIONS", "menu-opens-on-the-context-menu-key");
  }));

  test("LS2: Shift+F10 opens the focused item's menu on its first entry", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("Shift+F10");
    await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(canvasOf(page)).toBeFocused();
    registerCovered("CANVAS_ACTIONS", "menu-opens-on-shift-f10");
  }));

  test("LS3: in the menu the arrows, Home and End move through it", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("\\");
    const items = page.getByRole("menu").getByRole("menuitem");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("End");
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("Home");
    await expect(items.first()).toBeFocused();
    registerCovered("CANVAS_ACTIONS", "menu-arrows-home-and-end-move-through-it");
  }));

  test("LS4: with two selected the menu offers the selection's actions in the bar's words, and Enter on one does it", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    // 0.7.5 N2: the bar's More holds some of the actions, opened by Enter on its summary; Clear reads "Clear (Esc)" there.
    await page.locator("#live-graph-selection summary", { hasText: "More" }).focus();
    await page.keyboard.press("Enter");
    const barSays = (await page.locator("#live-graph-selection").getByRole("button").allInnerTexts()).map((t) => t.replace(" (Esc)", ""));
    await page.keyboard.press("Escape");
    await canvasOf(page).focus();
    await page.keyboard.press("\\");
    await expect(page.locator("#live-graph-menu-heading")).toHaveText("2 selected");
    expect(await page.getByRole("menu").getByRole("menuitem").allInnerTexts()).toEqual(barSays);
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(page.locator("#live-graph-selection")).toBeHidden();
    registerCovered("CANVAS_ACTIONS", "menu-offers-the-selections-actions-in-the-bars-words");
  }));

  test("LS5: the types with no links are one line, opened in place by Enter", asEditor({ around: { a: { OWNS: 1 } } }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("\\");
    const folded = page.getByRole("menuitem", { name: /types with no links$/ });
    await expect(folded).toBeVisible();
    // The item's own entries come last (GG4g2's Find paths… is one for every reader). Item a is a Person, so batch 7's Play on the map
    // (R62) heads them, then FC4's Provenance (C-2135), above Find paths…: the folded line is three above End.
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(folded).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(folded).toHaveCount(0);
    await expect(page.getByRole("menuitem", { name: /\(0\)$/ }).first()).toBeFocused();
    registerCovered("CANVAS_ACTIONS", "menu-folds-types-with-no-links-and-opens-them-in-place");
  }));

  // FC9 (R94 (2); rule 13): to a holder of Submit data, the item's menu offers Add to a board and Attach evidence…, each the chooser's
  // address for that item; anyone else is offered neither. Item a is the line's first: no Play on the map before them in this world.
  const asSubmitter = (body: (page: Page) => Promise<void>) => async ({ page }: { page: Page }) =>
    withLive(
      assets,
      async ({ base }) => {
        await live(page, base);
        await body(page);
      },
      { snapshots: [LINE], level: "editor", rights: ["investigate", "submit_data"] },
    );
  test("LB1: Add to a board from the item's menu by keyboard opens the chooser for that item", asSubmitter(async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("\\");
    const add = page.getByRole("menuitem", { name: "Add to a board" });
    await expect(add).toBeVisible();
    while (!(await add.evaluate((e) => e === document.activeElement))) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/cases\/boards\?case=[^&]+&place=a$/);
    registerCovered("CANVAS_ACTIONS", "menu-item-add-to-a-board");
  }));
  test("LB2: Attach evidence… from the item's menu by keyboard opens the chooser for that item's evidence", asSubmitter(async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("\\");
    const attach = page.getByRole("menuitem", { name: "Attach evidence…" });
    await expect(attach).toBeVisible();
    while (!(await attach.evaluate((e) => e === document.activeElement))) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/cases\/boards\?case=[^&]+&evidence=a$/);
    registerCovered("CANVAS_ACTIONS", "menu-item-attach-evidence");
  }));
  test("LB3: without Submit data, the item's menu offers neither", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("\\");
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Add to a board" })).toHaveCount(0);
    await expect(page.getByRole("menuitem", { name: "Attach evidence…" })).toHaveCount(0);
  }));

  test("LS6: Delete hides the link L reached, and Show hidden links brings it back", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("l");
    await page.keyboard.press("Delete");
    await expect(canvasOf(page)).toHaveAttribute("data-hidden-links", "1");
    registerCovered("CANVAS_ACTIONS", "delete-hides-selected-link");
    await tabTo(page, page.getByRole("button", { name: "Show hidden links" }));
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-hidden-links", "0");
    registerCovered("CANVAS_ACTIONS", "show-hidden-links-by-keyboard");
  }));

  // FC1 (R96, C-0154): Remove from the case takes the selection off the case (one DELETE …/nodes), never the dataset.
  test("LS7: Remove from the case from the selection bar, by Tab and Enter", asEditor({ around: {} }, async (page, _base, writes) => {
    await tabTo(page, canvasOf(page));
    await tabTo(page, page.locator("#live-graph-selection").getByRole("button", { name: "Remove from the case" }));
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "5");
    expect(writes.filter((w) => w.path.endsWith("/nodes")).map((w) => ({ method: w.method, body: w.body }))).toEqual([{ method: "DELETE", body: { node_ids: ["a"] } }]);
    registerCovered("CANVAS_ACTIONS", "remove-selected-from-the-case-from-the-selection-bar");
  }));

  test("LS8: Remove from the case from a selected item's menu, by the arrows and Enter", asEditor({ around: {} }, async (page, _base, writes) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("\\");
    const remove = page.getByRole("menuitem", { name: "Remove from the case" });
    for (let i = 0; i < 8 && !(await remove.evaluate((e) => e === document.activeElement)); i += 1) await page.keyboard.press("ArrowDown");
    await expect(remove).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "5");
    expect(writes.filter((w) => w.path.endsWith("/nodes")).map((w) => ({ method: w.method, body: w.body }))).toEqual([{ method: "DELETE", body: { node_ids: ["a"] } }]);
    registerCovered("CANVAS_ACTIONS", "remove-selected-from-the-case-from-a-selected-nodes-menu");
  }));
});

// Arranging's keyboard cases (slice GG2g2; scenario GW81): each id this part offers, proved end to end by keys alone, as an Editor.
test.describe("arranging the live graph by keyboard", () => {
  const placeOf = async (page: Page): Promise<string> => ((await canvasOf(page).getAttribute("data-layout")) ?? "").split(";")[0] ?? "";
  test("LA1: Shift and an arrow key move the selection", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    const before = await placeOf(page);
    await page.keyboard.press("Shift+ArrowDown");
    await expect.poll(() => placeOf(page)).not.toBe(before);
    registerCovered("CANVAS_ACTIONS", "move-the-selection-with-shift-and-arrows");
  }));

  test("LA2: the Layout menu, reached by Tab, arranges by the arrow keys", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    const menu = page.getByRole("combobox", { name: "Layout" });
    await tabTo(page, menu);
    await page.keyboard.press("ArrowDown");
    await expect(canvasOf(page)).not.toHaveAttribute("data-layout-mode", "organic");
    registerCovered("CANVAS_ACTIONS", "layout-menu-chooses-layout");
  }));

  test("LA3: the Layout menu chooses the force-directed tree by keys", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    const menu = page.getByRole("combobox", { name: "Layout" });
    await tabTo(page, menu);
    for (let i = 0; i < 8 && (await canvasOf(page).getAttribute("data-layout-mode")) !== "tree"; i += 1) await page.keyboard.press("ArrowDown");
    await expect(canvasOf(page)).toHaveAttribute("data-layout-mode", "tree");
    registerCovered("CANVAS_ACTIONS", "layout-menu-chooses-force-directed-tree");
  }));

  test("LA4: Show previous positions, once a layout has moved items, toggles by Enter", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    await tabTo(page, page.getByRole("combobox", { name: "Layout" }));
    await page.keyboard.press("ArrowDown");
    await openMoreByTab(page);
    const previous = moreTool(page, "previous-positions");
    await expect(previous).toHaveText("Show previous positions");
    await tabTo(page, previous);
    await page.keyboard.press("Enter");
    await expect(previous).toHaveAttribute("aria-pressed", "true");
    registerCovered("CANVAS_ACTIONS", "show-previous-positions-by-keyboard");
  }));

  test("LA5: Grid toggles by Enter", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    await openMoreByTab(page);
    const grid = moreTool(page, "grid");
    await tabTo(page, grid);
    await page.keyboard.press("Enter");
    await expect(grid).toHaveAttribute("aria-pressed", "false");
    registerCovered("CANVAS_ACTIONS", "grid-toggles-by-keyboard");
  }));

  test("LA6: Delete with items selected and no link reached removes them", asEditor({ around: {} }, async (page, _base, writes) => {
    await tabTo(page, canvasOf(page));
    await page.keyboard.press("Delete");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "5");
    expect(writes.filter((w) => w.path.endsWith("/nodes")).map((w) => w.body)).toEqual([{ node_ids: ["a"] }]);
    registerCovered("CANVAS_ACTIONS", "delete-removes-selected-nodes");
  }));

  test("LA7: Clear the graph by Tab and Enter, asked first, Clear all by Enter", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    await openMoreByTab(page);
    await tabTo(page, page.getByRole("button", { name: "Clear the graph" }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Clear all 6" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "0");
    registerCovered("CANVAS_ACTIONS", "clear-view-by-keyboard");
  }));

  test("LA8: More on the toolbar opens by Enter, its first tool next by Tab, and closes by Escape with the focus back on it", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    await openMoreByTab(page);
    await page.keyboard.press("Tab");
    await expect(moreTool(page, "grid")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator("details.live-graph__more")).not.toHaveAttribute("open", "");
    await expect(page.locator("details.live-graph__more summary")).toBeFocused();
    registerCovered("CANVAS_ACTIONS", "open-and-close-the-toolbars-more-by-keyboard");
  }));
});

// The groups' keyboard cases (slice GG2g3; scenario GW89): each id this part offers, proved end to end by keys alone.
test.describe("groups on the live graph by keyboard", () => {
  const groupsOf = (page: Page): Locator => page.getByRole("list", { name: "Groups" }).getByRole("listitem");
  // The owner's answer 2 (5 December 2026): Communities is a display option in the toolbar beside Layout, reached by Tab from the top.
  const communities = async (page: Page): Promise<void> => {
    const button = page.locator(".live-graph__toolbar").getByRole("button", { name: "Communities" });
    await tabTo(page, button);
    await page.keyboard.press("Enter");
    await expect(groupsOf(page).first()).toBeVisible();
  };
  test("LG1: Communities by Tab and Enter finds the groups", asEditor({ around: {} }, async (page) => {
    await communities(page);
    await expect(page.getByRole("button", { name: "Communities" })).toHaveAttribute("aria-pressed", "true");
    registerCovered("CANVAS_ACTIONS", "communities-button-by-keyboard");
  }));

  test("LG2: g folds the focused item's group and opens it again", asEditor({ around: {} }, async (page) => {
    await communities(page);
    await canvasOf(page).focus();
    await page.keyboard.press("g");
    await expect(canvasOf(page)).toHaveAttribute("data-folded", "1");
    await page.keyboard.press("g");
    await expect(canvasOf(page)).toHaveAttribute("data-folded", "0");
    registerCovered("CANVAS_ACTIONS", "g-folds-and-opens-the-focused-nodes-group");
  }));

  test("LG3: a group's fold button by Tab and Enter", asEditor({ around: {} }, async (page) => {
    await communities(page);
    await tabTo(page, groupsOf(page).first().getByRole("button"));
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-folded", "1");
    registerCovered("CANVAS_ACTIONS", "box-fold-button-by-keyboard");
  }));

  test("LG4: Collapse all and Expand all by Tab and Enter", asEditor({ around: {} }, async (page) => {
    await communities(page);
    await tabTo(page, page.getByRole("button", { name: "Collapse all" }));
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).not.toHaveAttribute("data-folded", "0");
    await tabTo(page, page.getByRole("button", { name: "Expand all" }));
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-folded", "0");
    registerCovered("CANVAS_ACTIONS", "collapse-all-and-expand-all-by-keyboard");
  }));

  test("LG5: the Layout menu chooses Clustered bubbles, and Bubbles by chooses what they group by", asEditor({ around: {} }, async (page) => {
    await tabTo(page, canvasOf(page));
    const layout = page.getByRole("combobox", { name: "Layout" });
    await tabTo(page, layout);
    for (let i = 0; i < 8 && (await canvasOf(page).getAttribute("data-layout-mode")) !== "bubbles"; i += 1) await page.keyboard.press("ArrowDown");
    // Batch 2 (REQ-006): two choices, radios; Tab reaches the chosen one and the arrow key chooses the other.
    const by = page.getByRole("radio", { name: "Entity type" });
    await tabTo(page, by);
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("list", { name: "Bubbles" }).getByRole("listitem").first()).toContainText("Community 1");
    registerCovered("CANVAS_ACTIONS", "layout-menu-chooses-clustered-bubbles-and-what-they-group-by");
  }));
});

// The suppression mark's keyboard case (slice GG2g4; scenario GW98): the menu's item, reached by End, its reason box by keys alone.
test("LM5: Mark for suppression from the item's menu by End and Enter, the reason typed, the mark sent by Enter", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, writes }) => {
      await live(page, base);
      await expect(canvasOf(page)).toHaveAttribute("data-level", "editor");
      await tabTo(page, canvasOf(page));
      await page.keyboard.press("\\");
      await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
      await page.keyboard.press("End");
      await expect(page.getByRole("menuitem", { name: "Mark for suppression (hides nothing yet)" })).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.type("Duplicate record");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await expect.poll(() => writes.filter((w) => w.path.endsWith("/suppression-mark")).length).toBe(1);
      registerCovered("CANVAS_ACTIONS", "menu-item-mark-for-suppression");
    },
    { snapshots: [LINE], level: "editor", rights: ["investigate", "edit_graph"], world: { around: {} } },
  );
});

// The Labels menu and the legend's value icons by keyboard (slice GG2h2; scenario GW108): Tab to Labels, Enter opens it, Tab reaches a
// type's native picker and an arrow key chooses, the canvas's names change and Escape closes it; the legend's value-icon lines reached by
// Tab, folded and opened by Enter, and the focused item's icon said.
const LABEL_TYPES = [{ name: "Person", pole_class: "person", identifiers: [], properties: [{ name: "family_name", type: "string" }, { name: "given_names", type: "string" }] }];
test("LL1: Labels by Tab and Enter, a type's picker by Tab, an arrow key chooses, the names change, Escape closes", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      const button = page.getByRole("button", { name: "Labels" });
      await tabTo(page, button);
      await page.keyboard.press("Enter");
      await expect(button).toHaveAttribute("aria-expanded", "true");
      const person = page.getByRole("combobox", { name: "Name each Person by" });
      await tabTo(page, person);
      await page.keyboard.press("ArrowDown");
      await expect(person).toHaveValue("family_name");
      await expect(page.locator("#live-matrix-entities-grid tbody th").filter({ hasText: /^Hale$/ })).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(page.locator("#live-graph-labels")).toBeHidden();
      await expect(button).toBeFocused();
      await tabTo(page, canvasOf(page));
      await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale");
      registerCovered("CANVAS_ACTIONS", "labels-menu-by-keyboard");
    },
    { snapshots: [LINE], world: { around: {}, entityTypes: LABEL_TYPES } },
  );
});

const ICON_WORLD = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("v", "Delivery", { name: "Order 7 delivery", status: "late" }), nodeOf("w", "Delivery", { name: "Order 8 delivery", status: "booked" })],
  edges: [edgeOf("vw", "v", "w")],
};
const ICON_TYPES = [{ name: "Delivery", pole_class: "event", identifiers: [], properties: [{ name: "status", type: "enum", values: ["booked", "late"] }], icon_by_value: { property: "status", icons: { late: "flag" } } }];
test("LL2: the legend's value-icon line reached by Tab, folded and opened by Enter, and the focused item's icon said", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      const fold = page.getByRole("button", { name: "Legend", exact: true });
      await tabTo(page, fold);
      // N7 (R249): the value icons are behind a closed disclosure, which the legend's fold hides with the rest.
      const disclosure = page.locator("#live-graph-legend-icons-details");
      const icons = page.getByRole("list", { name: "Icons by value" });
      await expect(disclosure).toBeVisible();
      expect(await disclosure.getAttribute("open")).toBeNull();
      await page.keyboard.press("Enter");
      await expect(disclosure).toBeHidden();
      await page.keyboard.press("Enter");
      await expect(disclosure).toBeVisible();
      await tabTo(page, disclosure.locator("summary"));
      await page.keyboard.press("Enter");
      await expect(icons.getByRole("listitem")).toHaveText(["Flag: Delivery, status late"]);
      await tabTo(page, canvasOf(page));
      await expect(said(page)).toHaveText("Order 7 delivery, Delivery, 1 link, Flag (status late)");
      registerCovered("CANVAS_ACTIONS", "legend-says-which-value-icon-means-what-by-keyboard");
    },
    { snapshots: [ICON_WORLD], world: { around: {}, entityTypes: ICON_TYPES } },
  );
});

// What is lit by keyboard (slice GG3h; scenario GW118): Select what is lit by Tab and Enter, the lit items removed from the case from the bar (FC1),
// Undo from the bar and from the selection's menu.
const LIT_WORLD = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("ls", "Supplier", { name: "Northgate Supplies" }), nodeOf("lo", "Order", { name: "Order 4471" }), nodeOf("ld", "Delivery", { name: "Delivery 9" })],
  edges: [edgeOf("le1", "ls", "lo"), edgeOf("le2", "lo", "ld")],
};
const LIT_SEEN = [{ le1: "2026-03-05T10:00:00Z", le2: "2026-04-20T09:00:00Z" }];
const LIT_PATH = "/cases/graph?case=k-harbour&from=2026-03-03&to=2026-03-09";
const litRun = (body: (page: Page, writes: Recorded[]) => Promise<void>) => async ({ page }: { page: Page }) =>
  withLive(
    assets,
    async ({ base, writes }) => {
      await openLive(page, base, LIT_PATH);
      await expect(page.locator(READY)).toHaveCount(1);
      await expect(canvasOf(page)).toHaveAttribute("data-lit-items", "2");
      await body(page, writes);
    },
    { snapshots: [LIT_WORLD], level: "editor", world: { around: {}, firstSeen: LIT_SEEN } as ExpandWorld },
  );
const litSelected = (page: Page): Locator => page.locator("#live-graph-selection-count");

test("LT1: Select what is lit by Tab and Enter, then Remove from the case from the bar by Tab and Enter (FC1, R96)", litRun(async (page, writes) => {
  await tabTo(page, page.getByRole("button", { name: "Select what is lit" }));
  await page.keyboard.press("Enter");
  await expect(litSelected(page)).toHaveText("2 selected");
  await tabTo(page, page.locator("#live-graph-selection").getByRole("button", { name: "Remove from the case" }));
  await page.keyboard.press("Enter");
  await expect.poll(() => writes.filter((w) => w.path.endsWith("/nodes")).length).toBe(1);
  const sent = writes.filter((w) => w.path.endsWith("/nodes")).map((w) => ({ method: w.method, ids: [...(w.body as { node_ids: string[] }).node_ids].sort() }));
  expect(sent).toEqual([{ method: "DELETE", ids: ["lo", "ls"] }]);
  registerCovered("CANVAS_ACTIONS", "select-what-is-lit-then-remove-from-the-case-by-keyboard");
}));

test("LT2: Undo select what is lit from the bar by Tab and Enter", litRun(async (page) => {
  await tabTo(page, canvasOf(page));
  await expect(litSelected(page)).toHaveText("1 selected");
  await tabTo(page, page.getByRole("button", { name: "Select what is lit" }));
  await page.keyboard.press("Enter");
  await expect(litSelected(page)).toHaveText("2 selected");
  // 0.7.5 N2: Undo is in the bar's More: Tab to its summary, Enter opens it, Tab to Undo, Enter.
  await tabTo(page, page.locator("#live-graph-selection summary", { hasText: "More" }));
  await page.keyboard.press("Enter");
  await tabTo(page, page.locator("#live-graph-selection").getByRole("button", { name: "Undo select what is lit" }));
  await page.keyboard.press("Enter");
  await expect(litSelected(page)).toHaveText("1 selected");
  registerCovered("CANVAS_ACTIONS", "undo-select-what-is-lit-by-keyboard");
}));

test("LT3: Undo select what is lit from the selection's menu, by the backslash, End and Enter", litRun(async (page) => {
  await tabTo(page, canvasOf(page));
  await tabTo(page, page.getByRole("button", { name: "Select what is lit" }));
  await page.keyboard.press("Enter");
  await expect(litSelected(page)).toHaveText("2 selected");
  await tabTo(page, canvasOf(page));
  await page.keyboard.press("\\");
  await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "Undo select what is lit" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(litSelected(page)).toHaveText("1 selected");
  registerCovered("CANVAS_ACTIONS", "undo-select-what-is-lit-from-the-selections-menu");
}));

// An entity's own picture and the Icons menu by keyboard (slice GG2h1; scenario GW158): Set picture… from the item's menu hands over to
// the Picture part, whose controls are reached by Tab and sent by Enter; Icons opens by Enter, a type's picker chooses by an arrow key,
// and a picture of the reader's own is chosen from the file control reached by Tab.
const PICTURE_WORLD = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("pd", "Depot", { name: "Pier office" }), nodeOf("po", "Order", { name: "Order 4471" })],
  edges: [edgeOf("pe", "pd", "po")],
};
const PICTURE_TYPES = [
  { name: "Depot", pole_class: "location", identifiers: [], properties: [{ name: "name", type: "string" }] },
  { name: "Order", pole_class: "object", identifiers: [], properties: [{ name: "name", type: "string" }] },
];
const PICTURE_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const pictureRun = (body: (page: Page, server: import("../liveGraphServer.js").LiveServer) => Promise<void>) => async ({ page }: { page: Page }) =>
  withLive(
    assets,
    async (server) => {
      await live(page, server.base);
      await expect(canvasOf(page)).toHaveAttribute("data-pictures-read", /^[1-9]/);
      await body(page, server);
    },
    {
      snapshots: [PICTURE_WORLD],
      world: { around: {}, entityTypes: PICTURE_TYPES, moreEdgeTypes: [{ name: "DEPICTS", from: ["Document"], to: ["Depot"], label: "Depicts" }] },
      level: "editor",
      rights: ["investigate", "edit_graph"],
    },
  );

test("LI1: Set picture… from the item's menu by the backslash, End and Enter; the file, marking and legal basis by Tab; Set picture by Enter", pictureRun(async (page, server) => {
  await tabTo(page, canvasOf(page));
  await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Pier office");
  await page.keyboard.press("\\");
  await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "Set picture…" })).toBeFocused();
  await page.keyboard.press("Enter");
  const file = page.getByLabel("Picture file");
  await expect(file).toBeFocused();
  await file.setInputFiles({ name: "pier-office.png", mimeType: "image/png", buffer: PICTURE_PNG });
  await page.keyboard.press("Tab");
  // Batch 2 (REQ-006): the deployment's few markings are radios; Tab reaches the chosen one.
  await expect(page.locator("#live-graph-picture-marking input:checked")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Legal basis")).toBeFocused();
  await page.keyboard.type("Synthetic test");
  await tabTo(page, page.getByRole("button", { name: "Set picture" }));
  await page.keyboard.press("Enter");
  await expect(page.locator("#live-graph-picture-status")).toHaveText("The picture was set. Any earlier one is kept in the case.");
  expect(server.pictureCalls.filter((c) => c.method === "PUT").map((c) => c.status)).toEqual([200]);
  await expect(canvasOf(page)).toHaveAttribute("data-pictured-items", "1");
  registerCovered("CANVAS_ACTIONS", "menu-item-set-picture");
}));

test("LI2: Icons by Tab and Enter, a type's picker by Tab, an arrow key chooses a drawing, Escape closes", pictureRun(async (page) => {
  const button = page.getByRole("button", { name: "Icons" });
  await tabTo(page, button);
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const depot = page.getByRole("combobox", { name: "Draw each Depot with" });
  await tabTo(page, depot);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(depot).toHaveValue(/^glyph:/);
  await expect(canvasOf(page)).toHaveAttribute("data-icon-items", "1");
  await page.keyboard.press("Escape");
  await expect(page.locator("#live-graph-icons")).toBeHidden();
  await expect(button).toBeFocused();
  registerCovered("CANVAS_ACTIONS", "icons-menu-by-keyboard");
}));

test("LI3: a picture of the reader's own for a type, from the file control reached by Tab, drawn and said", pictureRun(async (page) => {
  await tabTo(page, page.getByRole("button", { name: "Icons" }));
  await page.keyboard.press("Enter");
  const file = page.getByLabel("Or a picture of your own for each Order (png, jpeg, webp or gif, up to 5 MB)");
  await tabTo(page, file);
  await file.setInputFiles({ name: "order.png", mimeType: "image/png", buffer: PICTURE_PNG });
  await expect(page.locator("#live-graph-icons-status")).toHaveText("Each Order is drawn with your own picture.");
  await expect(canvasOf(page)).toHaveAttribute("data-icon-items", "1");
  registerCovered("CANVAS_ACTIONS", "icon-picture-from-file");
}));

// Playback by keyboard (slice GG3i; scenario GW125): Play by Tab and Enter advances the clock; a case with no dated events says so,
// and Tab reaches no Play.
const PLAY_WORLD = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("ps", "Supplier", { name: "Northgate Supplies" }), nodeOf("po", "Order", { name: "Order 4471" })],
  edges: [edgeOf("pe", "ps", "po")],
};
test("LP1: Play by Tab and Enter advances the clock, and Enter again pauses it", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base, "/cases/graph?case=k-harbour&from=2026-03-01&to=2026-03-31");
      await expect(page.locator(READY)).toHaveCount(1);
      await expect(canvasOf(page)).toHaveAttribute("data-playback", "ready");
      const play = page.getByRole("button", { name: "Play" });
      await tabTo(page, play);
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: "Pause" })).toHaveAttribute("aria-pressed", "true");
      await expect.poll(async () => Date.parse((await canvasOf(page).getAttribute("data-playback-at")) ?? "0")).toBeGreaterThan(Date.parse("2026-03-01T00:00:00Z"));
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: "Play" })).toHaveAttribute("aria-pressed", "false");
      registerCovered("TIMELINE_PLAYBACK_ACTIONS", "toggle-playback-advances-the-clock");
    },
    { snapshots: [PLAY_WORLD], world: { around: {}, firstSeen: [{ pe: "2026-03-05T09:00:00Z" }] } as ExpandWorld },
  );
});

test("LP2: a case with no dated events says so, and Tab reaches no playback control", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      await expect(canvasOf(page)).toHaveAttribute("data-playback", "none");
      await expect(page.locator("#live-graph-playback-none")).toHaveText("This case has no dated events, so there is nothing to play.");
      for (let i = 0; i < 80; i += 1) {
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() => document.activeElement?.closest("#live-graph-playback") === null)).toBe(true);
      }
      registerCovered("TIMELINE_PLAYBACK_ACTIONS", "no-dated-events-says-so-and-offers-no-brush-or-playback");
    },
    // F02 (the visual sweep): the case's own count says none, which is what lets playback say so of the case.
    {
      snapshots: [PLAY_WORLD],
      world: { around: {}, firstSeen: [{}] } as ExpandWorld,
      histogram: { day: { bucketing: "fixed_interval", buckets: [], total: 0 }, week: { bucketing: "weekday_hour", buckets: [], total: 0 } },
    },
  );
});

test("LP3: every playback action the live page offers was proved by a case above", () => {
  assertAllCovered("TIMELINE_PLAYBACK_ACTIONS", OFFERED_TIMELINE_PLAYBACK);
});

// Exporting the chart by keyboard alone (slice AE3; scenario AS41; rule 13): *Export the chart* reached by Tab, the export sent by Enter
// and ending in its download; and a blocked export's override typed and sent by keys alone.
test("AS41: Export the chart reached by Tab, sent by Enter, ending in its download", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, chartLedger }) => {
      await live(page, base);
      await expect(canvasOf(page)).toHaveAttribute("data-level", "editor");
      await openMoreByTab(page);
      const exportButton = page.getByRole("button", { name: "Export the chart" });
      await expect(exportButton).toBeVisible();
      await tabTo(page, exportButton);
      await page.keyboard.press("Enter");
      const send = page.getByRole("dialog", { name: "Export the chart" }).getByRole("button", { name: "Export", exact: true });
      await expect(send).toBeFocused();
      const arrived = page.waitForEvent("download");
      await page.keyboard.press("Enter");
      expect((await arrived).suggestedFilename()).toMatch(/^osprey-chart-k-harbour-.+\.png$/);
      expect(chartLedger).toHaveLength(1);
      // Escape puts the panel away and gives the focus back: to More, which closed when Export the chart was chosen in it.
      await page.keyboard.press("Escape");
      await expect(page.locator("details.live-graph__more summary")).toBeFocused();
    },
    { snapshots: [LINE], level: "editor", rights: ["investigate", "export"] },
  );
});

test("AS41: a chart an originator must sign off, the override typed and sent by keys alone", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, chartCalls, chartLedger }) => {
      await live(page, base);
      await expect(canvasOf(page)).toHaveAttribute("data-level", "editor");
      await openMoreByTab(page);
      await tabTo(page, page.getByRole("button", { name: "Export the chart" }));
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      const justification = page.getByLabel("Justification");
      await expect(justification).toBeFocused();
      await page.keyboard.type("Agreed with the originator by telephone.");
      await page.keyboard.press("Tab");
      await page.keyboard.type("ORIG-2026-114");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Export with override" })).toBeFocused();
      const arrived = page.waitForEvent("download");
      await page.keyboard.press("Enter");
      await arrived;
      expect(chartLedger.map((l) => [l.justification_given, l.originator_reference_given])).toEqual([[true, true]]);
      expect(JSON.parse(chartCalls.filter((c) => c.method === "POST").at(-1)?.body ?? "{}")).toMatchObject({ justification: "Agreed with the originator by telephone.", originator_reference: "ORIG-2026-114" });
    },
    { snapshots: [LINE], level: "editor", rights: ["investigate", "export", "export_override"], chart: { consult: ["b"] } },
  );
});

// The pathfinder on the live graph by keyboard (slice GG4g2; scenario EX33 to EX35): *Find paths…* in the focused item's menu by the
// backslash and End, To chosen in its own list by the arrow keys, Find paths by Enter; one read through the forwarder lights the first
// route; *Next route* by Tab and Enter lights the second with no second read; Escape closes the routes, and the error, giving the focus
// back to the canvas. The route's graph: the line's items, a depot the graph does not hold joining Hale to North quay, and a yard above
// the reader's clearance that would join them too.
const PATHS_CASE = {
  id: "k-harbour",
  name: "Harbour watch",
  owning_unit: "keyboard-unit",
  nodes: [
    ...LINE.nodes.map((n) => ({ id: n.id, type: n.type, properties: n.properties as Record<string, unknown> })),
    { id: "x-depot", type: "Site", properties: { name: "Eastern Depot" } },
    { id: "x-yard", type: "Site", properties: { name: "Marlow Yard" }, marking: 5 },
  ],
  edges: [
    ...LINE.edges.map((e) => ({ id: e.id, type: e.type, source: e.source, target: e.target, occurrences: 1 })),
    { id: "xa", type: "DELIVERED_TO", source: "a", target: "x-depot", occurrences: 1 },
    { id: "xc", type: "SUPPLIES", source: "x-depot", target: "c", occurrences: 1 },
    { id: "ya", type: "DELIVERED_TO", source: "a", target: "x-yard", occurrences: 1 },
    { id: "yc", type: "SUPPLIES", source: "x-yard", target: "c", occurrences: 1 },
  ],
};
const routesSaid = (page: Page): Locator => page.locator("#live-graph-paths-said");
async function findPathsTo(page: Page, downs: number): Promise<void> {
  await page.keyboard.press("\\");
  await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "Find paths…" })).toBeFocused();
  await page.keyboard.press("Enter");
  // Batch 2 (REQ-006): a short list of items is radios, a long one a select; either way it has the focus and the arrow keys choose.
  const to = page.locator("#live-graph-paths-to").locator("input:checked, select");
  await expect(to).toBeFocused();
  for (let i = 0; i < downs; i += 1) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Find paths", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
}

// The B1 item 2 review, S1: items arriving while a route is lit are drawn in their type's look and then the route is lit again, so
/** How many of the canvas's pixels are drawn in the tertiary text colour (an item's look where its type has no channel), read from a
 * screenshot of the canvas with the parts laid over it (the legend, the routes' panel, the zoom buttons, the bar) set aside. */
async function lookColourPixels(page: Page): Promise<number> {
  const over = "#live-graph-legend, #live-graph-paths-result, .live-graph__zoom, #live-graph-selection";
  await page.locator(over).evaluateAll((els) => els.forEach((el) => ((el as HTMLElement).style.visibility = "hidden")));
  const look = await page.evaluate(() => getComputedStyle(document.getElementById("graph") as HTMLElement).getPropertyValue("--text-tertiary").trim());
  // The canvas's own screenshot: the walk has scrolled the page, and the element's shot follows it there.
  const shot = await canvasOf(page).screenshot();
  await page.locator(over).evaluateAll((els) => els.forEach((el) => ((el as HTMLElement).style.visibility = "")));
  return page.evaluate(
    async ({ png, hex }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const c = document.createElement("canvas");
      c.width = image.width;
      c.height = image.height;
      const ctx = c.getContext("2d") as CanvasRenderingContext2D;
      ctx.drawImage(image, 0, 0);
      const px = ctx.getImageData(0, 0, c.width, c.height).data;
      const w = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      let n = 0;
      for (let i = 0; i < px.length; i += 4) if ([0, 1, 2].every((k) => Math.abs((px[i + k] ?? 0) - (w[k] ?? 0)) <= 6)) n += 1;
      return n;
    },
    { png: shot.toString("base64"), hex: look },
  );
}

// the route still stands out and the newcomer is quiet with the rest (`applyLooks` ends by re-lighting the route held).
test("LF1b: a route lit by Find paths stays lit as an item arrives; the newcomer is drawn quiet with the rest", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await onCanvas(page, server.base);
      await findPathsTo(page, 3);
      await expect(canvasOf(page)).toHaveAttribute("data-path-lit", "3");
      await expect(canvasOf(page)).toHaveAttribute("data-path-quiet", "3");
      // What is drawn, not only counted (the S1 review): the items in the look's colour (the tertiary text colour, as no type here has a
      // channel) are the route's three alone, before the newcomer and after it; were the looks drawn over the lit route, all seven
      // would be.
      const looked = await lookColourPixels(page);
      expect(looked, "the route's three items drawn in their look").toBeGreaterThan(30);
      server.push({ op: "add", nodes: [nodeOf("g", "Person", { name: "Late arrival" })], edges: [] });
      await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "7");
      await expect(canvasOf(page)).toHaveAttribute("data-path-lit", "3");
      await expect(canvasOf(page)).toHaveAttribute("data-path-quiet", "4");
      await page.waitForTimeout(200);
      const after = await lookColourPixels(page);
      expect(after, `in the look's colour: ${looked} before the newcomer, ${after} after`).toBeLessThan(looked * 1.3);
    },
    { snapshots: [LINE], paths: PATHS_CASE },
  );
});

// FC4 (C-2135; rule 13): the item's menu offers Provenance, which opens the item's Provenance page by Enter.
test("LF0: Provenance in the item's menu by Enter opens the item's Provenance page", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await onCanvas(page, base);
      await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale, Rowan");
      await page.keyboard.press("\\");
      await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
      const item = page.getByRole("menuitem", { name: "Provenance" });
      for (let i = 0; i < 30 && !(await item.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("ArrowDown");
      await expect(item).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/cases\/provenance\?case=k-harbour&node=a$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Provenance: Hale, Rowan");
      registerCovered("CANVAS_ACTIONS", "menu-item-provenance");
    },
    {
      snapshots: [LINE],
      provenance: {
        a: { ...{"node": {"id": "sup", "label": "Harbour Freight Ltd", "entity_type": "Organisation"}, "state": "asserted", "stays_inferred": false, "extracted_by": null, "extraction_confidence": null, "first_seen": "2026-03-03T00:00:00Z", "last_confirmed": null, "drawn": false, "sources_withheld": false, "sources_per_item": true, "facts": [{"name": "name", "value": "Harbour Freight Ltd"}], "loaded": {"pipeline": "Companies House loader", "run_started_at": "2026-03-02T06:00:00Z", "run_finished_at": "2026-03-02T06:05:00Z"}, "cluster": null, "in_this_case": [], "other_cases": [], "other_cases_limited": false}, node: { id: "a", label: "Hale, Rowan", entity_type: "Person" } },
      },
    },
  );
});

test("LF1: Find paths… from the item's menu, To by the arrow keys, Enter: one read, the first route lit", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, paths }) => {
      await onCanvas(page, base);
      await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale, Rowan");
      await findPathsTo(page, 3);
      await expect(routesSaid(page)).toHaveText("Route 1 of 2: 2 links. Hale, Rowan → Owns → Morning Star → Moored at → North quay");
      await expect(canvasOf(page)).toHaveAttribute("data-path-lit", "3");
      await expect(canvasOf(page)).toHaveAttribute("data-path-quiet", "3");
      expect(paths?.calls.map((c) => `${c.method} ${c.url} ${c.body}`)).toEqual([`POST /v1/investigations/k-harbour/paths ${JSON.stringify({ source: "a", target: "c", max_hops: 6, k: 3 })}`]);
      expect(paths?.calls[0]?.headers["x-csrf-token"]).toBeUndefined();
      await expect(page.locator("#live-graph-paths-result")).not.toContainText("Marlow");
      registerCovered("CANVAS_ACTIONS", "menu-item-find-paths");
    },
    { snapshots: [LINE], paths: PATHS_CASE },
  );
});

test("LF2: Next route by Tab and Enter lights the second route with no second read; its item off the graph is said, with the table's link", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, paths }) => {
      await onCanvas(page, base);
      await findPathsTo(page, 3);
      await expect(routesSaid(page)).toContainText("Route 1 of 2");
      const next = page.getByRole("button", { name: "Next route" });
      await tabTo(page, next);
      await page.keyboard.press("Enter");
      await expect(routesSaid(page)).toHaveText("Route 2 of 2: 2 links. Hale, Rowan → Delivered to → Eastern Depot → Supplies → North quay");
      await expect(page.locator("#live-graph-paths-missing")).toHaveText("1 of this route's items is not on the graph.");
      await expect(page.getByRole("link", { name: "See the route as a table" })).toHaveAttribute("href", "/cases/paths?case=k-harbour&step=find&from=a&to=c&links=6&routes=3#routes");
      await expect(canvasOf(page)).toHaveAttribute("data-path-lit", "2");
      await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "6");
      await page.getByRole("button", { name: "Previous route" }).focus();
      await page.keyboard.press("Enter");
      await expect(routesSaid(page)).toContainText("Route 1 of 2");
      expect(paths?.calls).toHaveLength(1);
      registerCovered("CANVAS_ACTIONS", "path-selector-cycles-highlighted-path");
    },
    { snapshots: [LINE], paths: PATHS_CASE },
  );
});

test("LF3: Escape on the routes closes them, draws the graph as it was, and gives the focus back to the canvas", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await onCanvas(page, base);
      await findPathsTo(page, 3);
      await expect(canvasOf(page)).toHaveAttribute("data-path-lit", "3");
      await page.keyboard.press("Escape");
      await expect(page.locator("#live-graph-paths-result")).toBeHidden();
      await expect(canvasOf(page)).toBeFocused();
      expect(await canvasOf(page).getAttribute("data-path-lit")).toBeNull();
      registerCovered("CANVAS_ACTIONS", "overlay-dismiss-pathfinder-result");
    },
    { snapshots: [LINE], paths: PATHS_CASE },
  );
});

test("LF4: a failed read is said in its own dialog, which Escape closes, the focus back on the canvas", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await onCanvas(page, base);
      await findPathsTo(page, 3);
      const error = page.getByRole("alertdialog");
      await expect(error).toContainText("The routes could not be found just now. Nothing is lit.");
      await page.keyboard.press("Escape");
      await expect(error).toBeHidden();
      await expect(canvasOf(page)).toBeFocused();
      registerCovered("CANVAS_ACTIONS", "overlay-dismiss-pathfinder-error");
    },
    { snapshots: [LINE], paths: PATHS_CASE, pathsAnswer: { status: 500, body: {} } },
  );
});

// Match strictness and its explanation by keys alone (slice GG4i3; scenario RS16): the form, the item's menu entry and the panel's close,
// over the resolution fixture (`resolutionConduit.ts`), whose snapshot is the reader's own at the case's threshold, as `sync` sends it.
const RESOLUTION_RIGHTS = RESOLUTION_WORLD.answers.rights["analyst"]?.rights ?? [];
const resolutionOptions = { level: "editor" as const, rightsByReader: [RESOLUTION_RIGHTS], rights: RESOLUTION_RIGHTS, resolution: { readers: ["analyst"] } };

test("RS16a: the strictness form by keys alone: Tab to the setting, an arrow to Strict, Tab to the button and Enter", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, resolutionCalls }) => {
      await live(page, base);
      // The section is after the canvas region, so it is further than `tabTo`'s 60 stops.
      const balanced = page.getByRole("radio", { name: "Balanced" });
      for (let i = 0; i < 200 && !(await balanced.evaluate((element) => element === document.activeElement)); i += 1) await page.keyboard.press("Tab");
      await expect(balanced).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(page.getByRole("radio", { name: "Strict" })).toBeChecked();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Change match strictness" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Match strictness is now Strict." })).toContainText("0 groups were shown as one, 1 was split, 3 items were affected.");
      expect(resolutionCalls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([{ threshold: 0.99 }]);
      registerCovered("CANVAS_ACTIONS", "match-strictness-by-keyboard");
    },
    resolutionOptions,
  );
});

/** On the canvas, its first item (Dana Whitlock, in a group shown as one) focused, then the item's menu by `\` and its last entry by End. */
async function explainByMenu(page: Page): Promise<void> {
  await tabTo(page, canvasOf(page));
  await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Dana Whitlock");
  await page.keyboard.press("\\");
  await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "Why are these shown as one?" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#live-explain")).toBeVisible();
  await expect(page.locator("#live-explain-heading")).toBeFocused();
  await expect(page.locator("#live-explain table.live-explain__pairs > tbody > tr")).toHaveCount(2);
}

test("RS16b: Why are these shown as one? from the item's menu by the backslash, End and Enter", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      await explainByMenu(page);
      registerCovered("CANVAS_ACTIONS", "menu-item-explain-cluster");
    },
    resolutionOptions,
  );
});

test("RS16c: the explanation closed by Escape, and by Tab to its Close and Enter, the focus back on the canvas each time", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      await explainByMenu(page);
      await page.keyboard.press("Escape");
      await expect(page.locator("#live-explain")).toBeHidden();
      await expect(canvasOf(page)).toBeFocused();
      await page.keyboard.press("\\");
      await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
      await page.keyboard.press("End");
      await expect(page.getByRole("menuitem", { name: "Why are these shown as one?" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#live-explain-heading")).toBeFocused();
      await tabTo(page, page.locator("#live-explain").getByRole("button", { name: "Close" }));
      await page.keyboard.press("Enter");
      await expect(page.locator("#live-explain")).toBeHidden();
      await expect(canvasOf(page)).toBeFocused();
      registerCovered("CANVAS_ACTIONS", "overlay-dismiss-cluster-explain");
    },
    resolutionOptions,
  );
});

// The manual same-as and split, and a same-as link's menu, by keys alone (slice GG2h3; scenario GW169): two items selected by Space, the
// selection's menu or bar, a link reached by L and its menu by the backslash, the ContextMenu key or Shift+F10, the reason typed and sent
// by Enter, refused when empty, and put away by Escape with nothing sent.
const PAIR_WORLD = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("ra", "Person", { name: "Dana Whitlock" }), nodeOf("rb", "Person", { name: "D. Whitlock" }), nodeOf("rc", "Organisation", { name: "Northgate Supplies" })],
  edges: [{ ...edgeOf("rs", "ra", "rb"), type: "SAME_AS" }, { ...edgeOf("rw", "ra", "rc"), type: "WORKS_FOR" }],
};
const pairRun = (body: (page: Page, server: import("../liveGraphServer.js").LiveServer) => Promise<void>) => async ({ page }: { page: Page }) =>
  withLive(
    assets,
    async (server) => {
      await live(page, server.base);
      await body(page, server);
    },
    { snapshots: [PAIR_WORLD], level: "editor", rights: ["investigate", "resolve_entities"] },
  );
const reasonBox = (page: Page): Locator => page.getByLabel("Why? (required, kept with the change, up to 1,000 characters)");
/** On the canvas at Dana Whitlock, then D. Whitlock added by Space: the two selected. */
async function thePair(page: Page): Promise<void> {
  await tabTo(page, canvasOf(page));
  await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Dana Whitlock");
  await page.keyboard.press("Control+Shift+ArrowRight");
  await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "D. Whitlock");
  await page.keyboard.press(" ");
  await expect(page.locator("#live-graph-selection-count")).toHaveText("2 selected");
}
/** On the canvas at Dana Whitlock, the same-as link reached by L. */
async function theLink(page: Page): Promise<void> {
  await tabTo(page, canvasOf(page));
  await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Dana Whitlock");
  await page.keyboard.press("l");
  await expect(said(page)).toHaveText(/^Same as, from Dana Whitlock to D\. Whitlock/);
}
async function linkMenuByBackslash(page: Page): Promise<void> {
  await theLink(page);
  await page.keyboard.press("\\");
  await expect(page.locator("#live-graph-link-menu").getByRole("menuitem").first()).toBeFocused();
}

// LR1 (Link as the same from the selection's menu) went with the action (C-2309): *Same as…* is the board's.

test("LR2: Mark as not the same from the selection's menu by End and Enter; the reason sent by Tab to the button and Enter", pairRun(async (page, server) => {
  await thePair(page);
  await page.keyboard.press("\\");
  await page.keyboard.press("End");
  for (let i = 0; i < 8 && !(await page.getByRole("menuitem", { name: "Mark as not the same" }).evaluate((e) => e === document.activeElement)); i += 1) await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("menuitem", { name: "Mark as not the same" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.type("Different dates of birth (synthetic)");
  await page.keyboard.press("Tab");
  await expect(page.locator("#live-graph-resolve").getByRole("button", { name: "Mark as not the same" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => server.manualCalls.map((c) => c.route)).toEqual(["split"]);
  registerCovered("CANVAS_ACTIONS", "menu-item-manual-split");
}));

test("LR3: the backslash on a same-as link reached by L opens its menu, focused on its first entry", pairRun(async (page) => {
  await linkMenuByBackslash(page);
  await expect(page.locator("#live-graph-link-menu").getByRole("menuitem")).toHaveText(["Confirm as the same", "Mark as not the same"]);
  registerCovered("LINK_MENU_ACTIONS", "backslash-opens-the-menu-of-a-selected-same-as-link");
}));

test("LR4: the ContextMenu key and Shift+F10 open the same link's menu too", pairRun(async (page) => {
  await theLink(page);
  await page.keyboard.press("ContextMenu");
  await expect(page.locator("#live-graph-link-menu").getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(canvasOf(page)).toBeFocused();
  await expect(page.locator("#live-graph-link-menu")).toBeHidden();
  await page.keyboard.press("Shift+F10");
  await expect(page.locator("#live-graph-link-menu").getByRole("menuitem").first()).toBeFocused();
  registerCovered("LINK_MENU_ACTIONS", "context-menu-key-and-shift-f10-open-a-selected-links-menu");
}));

test("LR5: Confirm as the same by Enter asks why, and Enter sends the reason with the link", pairRun(async (page, server) => {
  await linkMenuByBackslash(page);
  await page.keyboard.press("Enter");
  await expect(reasonBox(page)).toBeFocused();
  await page.keyboard.type("Same passport number (synthetic)");
  await page.keyboard.press("Enter");
  await expect.poll(() => server.manualCalls.map((c) => [c.route, c.body["reason"]])).toEqual([["link", "Same passport number (synthetic)"]]);
  registerCovered("LINK_MENU_ACTIONS", "confirm-asks-why-and-sends-the-reason");
}));

test("LR6: Mark as not the same by ArrowDown and Enter asks why, and Enter sends the reason with the split", pairRun(async (page, server) => {
  await linkMenuByBackslash(page);
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Mark as not the same" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.type("Different dates of birth (synthetic)");
  await page.keyboard.press("Enter");
  await expect.poll(() => server.manualCalls.map((c) => [c.route, c.body["reason"]])).toEqual([["split", "Different dates of birth (synthetic)"]]);
  registerCovered("LINK_MENU_ACTIONS", "mark-not-same-asks-why-and-sends-the-reason");
}));

test("LR7: Enter with no reason says it is needed, keeps the box, and sends nothing", pairRun(async (page, server) => {
  await linkMenuByBackslash(page);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.locator("#live-graph-resolve-problem")).toHaveText("Say why before linking.");
  await expect(reasonBox(page)).toBeFocused();
  expect(server.manualCalls).toEqual([]);
  registerCovered("LINK_MENU_ACTIONS", "reason-is-required-before-confirming");
}));

test("LR8: Escape in the reason box puts it away, sends nothing, and gives the focus back to the canvas", pairRun(async (page, server) => {
  await linkMenuByBackslash(page);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Same passport number (synthetic)");
  await page.keyboard.press("Escape");
  await expect(page.locator("#live-graph-resolve")).toBeHidden();
  await expect(canvasOf(page)).toBeFocused();
  expect(server.manualCalls).toEqual([]);
  registerCovered("LINK_MENU_ACTIONS", "escape-cancels-the-reason-box-and-sends-nothing");
}));

test("LK15: every link-menu action the live page offers was proved by a case above", () => {
  assertAllCovered("LINK_MENU_ACTIONS", OFFERED_LINK_MENU_ACTIONS);
});

test("LK14: every action the live page offers was proved by a case above", () => {
  assertAllCovered("CANVAS_ACTIONS", OFFERED_LIVE_ACTIONS);
  assertAllCovered("MATRIX_ACTIONS", OFFERED_LIVE_MATRIX_ACTIONS);
});
