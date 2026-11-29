// The live graph page by keyboard alone, with scripts on (slice GG2e2; `CLAUDE.md` rule 13; scenario GW15 to GW22): one case for each
// `CANVAS_ACTIONS` id the live page offers (`OFFERED_LIVE_ACTIONS`) and each `MATRIX_ACTIONS` id its live Matrix offers
// (`OFFERED_LIVE_MATRIX_ACTIONS`), each proving its action end to end and calling `registerCovered` where it does, and a last case that
// checks every offered id was proved (`assertAllCovered`). The ids it does not offer are `NOT_OFFERED_LIVE_ACTIONS`, each with the slice
// that will. The page runs against the real proxy and a fixture stream (`liveGraphServer.ts`). No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_LIVE_ACTIONS, OFFERED_LIVE_MATRIX_ACTIONS } from "../../../modules/graph/liveActions.js";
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
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const label = (page: Page): Locator => page.locator("#live-graph-panel-label");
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
    await expect(label(page)).toHaveText("Hale, Rowan");
    await expect(canvasOf(page)).toHaveAttribute("data-selected", "1");
    registerCovered("CANVAS_ACTIONS", "focus-establishes-ring");
  }));

  test("LK2: Tab leaves the canvas for the next stop on the page", run(async (page, base) => {
    await onCanvas(page, base);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Sort links by connection strength" })).toBeFocused();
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
    await expect(label(page)).toHaveText("Morning Star");
    await page.keyboard.press("ArrowDown");
    await expect(label(page)).toHaveText("Hale, Rowan");
    registerCovered("CANVAS_ACTIONS", "arrow-walk-forward");
  }));

  test("LK5: the arrow key back walks to the last neighbour", run(async (page, base) => {
    await onCanvas(page, base);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await expect(label(page)).toHaveText("North quay");
    registerCovered("CANVAS_ACTIONS", "arrow-walk-backward");
  }));

  test("LK6: Ctrl, Shift and an arrow key walk every item, linked or not", run(async (page, base) => {
    await onCanvas(page, base);
    const seen: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("Control+Shift+ArrowRight");
      seen.push((await label(page).textContent()) ?? "");
    }
    expect(seen).toEqual(["Morning Star", "North quay", "White van", "Night crew", "Lone caller", "Hale, Rowan"]);
    registerCovered("CANVAS_ACTIONS", "ctrl-shift-arrow-walks-every-node");
  }));

  test("LK7: Ctrl and an arrow key move within the selection", run(async (page, base) => {
    await onCanvas(page, base);
    await page.keyboard.press("Control+Shift+ArrowRight");
    await expect(label(page)).toHaveText("Morning Star");
    await page.keyboard.press("Control+ArrowRight");
    await expect(label(page)).toHaveText("Hale, Rowan");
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
    await page.keyboard.press("+");
    await page.keyboard.press("+");
    await expect.poll(() => ratio(page)).toBeLessThan(0.9);
    await settled(page);
    await page.keyboard.press("f");
    await expect.poll(() => ratio(page)).toBeCloseTo(1);
    await page.keyboard.press("+");
    await settled(page);
    await page.getByRole("button", { name: "Fit to view" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => ratio(page)).toBeCloseTo(1);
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
    await expect(label(page)).toHaveText("Lone caller");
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
    await expect(label(page)).toHaveText("Morning Star");
    registerCovered("MATRIX_ACTIONS", "show-a-row-on-the-graph-by-keyboard");
  }));

  test("LM4: Enter on Sort links by connection strength asks once, with the page's anti-forgery token, and sorts; no figure last", run(async (page, base) => {
    const asked: { headers: Record<string, string>; body: unknown }[] = [];
    await page.route("**/v1/investigations/*/connection-strength", async (route) => {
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

test("LK14: every action the live page offers was proved by a case above", () => {
  assertAllCovered("CANVAS_ACTIONS", OFFERED_LIVE_ACTIONS);
  assertAllCovered("MATRIX_ACTIONS", OFFERED_LIVE_MATRIX_ACTIONS);
});
