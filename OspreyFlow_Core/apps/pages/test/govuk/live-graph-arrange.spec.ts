// Arranging the live graph on the GOV.UK page, with scripts on (slice GG2g2; scenario GW74 to GW81): a drag and Shift with the arrows move
// items for this reader alone (nothing sent: GG2g question 3 (a)), the layouts are chosen from the Layout menu and leave the settled items
// where they are on a later expansion, Show previous positions and Grid each toggle, and an Editor removes the selection (one `DELETE
// …/nodes` with exactly its ids, the result drawn from the stream's frame) or clears the graph, asked first. A drawn item is never
// removed (GG2g4's rule, here first). Against the real page service and forwarder and the fixture that refuses as the routes do.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CANVAS_ACTIONS } from "@ospreyflow/glass-shared";

import { ARRANGE_LIVE_ACTIONS, NOT_OFFERED_LIVE_ACTIONS, OFFERED_LIVE_ACTIONS } from "../../modules/graph/liveActions.js";
import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { CASE, READY, drawnNodeOf, edgeOf, moreTool, nodeOf, openLive, openMore, withLive } from "./liveGraphServer.js";
import type { LiveServer } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const SIX = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf("a", "Person", { family_name: "Hale", given_names: "Rowan" }),
    nodeOf("b", "Vessel", { name: "Morning Star" }),
    nodeOf("c", "Location", { name: "North quay" }),
    nodeOf("d", "Vehicle", { name: "White van" }),
    nodeOf("e", "Organisation", { name: "Night crew" }),
    drawnNodeOf("f", "Person", { name: "Sketched contact" }),
  ],
  edges: [
    { ...edgeOf("ab", "a", "b"), type: "OWNS" },
    { ...edgeOf("bc", "b", "c"), type: "MOORED_AT" },
    { ...edgeOf("dc", "d", "c"), type: "SEEN_AT" },
    { ...edgeOf("de", "d", "e"), type: "OWNS" },
    { ...edgeOf("af", "a", "f"), type: "CALLED" },
  ],
};

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const bar = (page: Page): Locator => page.locator("#live-graph-selection");
const layoutOf = async (page: Page): Promise<string[]> => ((await canvasOf(page).getAttribute("data-layout")) ?? "").split(";");
// The first-seen read (GG3h, GG3i) is a read the page makes on its first draw, not a write: it is left out here (GRAPH2 review).
const writesOf = (server: LiveServer) => server.writes.filter((w) => w.method !== "GET" && !w.path.endsWith("/expand/preview") && w.path !== "/v1/analytics/first-seen");

function run(body: (page: Page, server: LiveServer) => Promise<void>, level: "viewer" | "editor" = "editor", world = { around: { a: { OWNS: 2 } } }) {
  return async ({ page }: { page: Page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        await expect(page.locator(READY)).toHaveCount(1);
        await expect(canvasOf(page)).toHaveAttribute("data-level", level);
        await canvasOf(page).focus();
        await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale, Rowan");
        await body(page, server);
      },
      { snapshots: [SIX], level, world },
    );
  };
}

async function walkTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    if ((await page.locator("#graph").getAttribute("data-selected-name")) === name) return;
    await page.keyboard.press("Control+Shift+ArrowRight");
  }
  throw new Error(`never reached ${name}`);
}

test.describe("arranging the live graph", () => {
  test("GW74: a drag moves the item, and Shift with an arrow moves the selection; nothing is sent", run(async (page, server) => {
    const before = await layoutOf(page);
    await page.keyboard.press("Shift+ArrowRight");
    await expect.poll(async () => (await layoutOf(page))[0]).not.toBe(before[0]);
    expect((await layoutOf(page)).slice(1)).toEqual(before.slice(1));
    // A drag with the pointer, from the focused item's place on the screen.
    const at = ((await canvasOf(page).getAttribute("data-focused-screen")) ?? "0,0").split(",").map(Number);
    const box = (await canvasOf(page).boundingBox())!;
    // The scatter puts these six close together, so the item under the pointer may be another than the focused one: the drag moves
    // whichever item it starts on, and the drawing's places change.
    const moved = (await layoutOf(page)).join(";");
    await page.mouse.move(box.x + at[0]!, box.y + at[1]!);
    await page.mouse.down();
    await page.mouse.move(box.x + at[0]! + 60, box.y + at[1]! + 40, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await layoutOf(page)).join(";")).not.toBe(moved);
    expect(writesOf(server)).toEqual([]);
    expect(server.caseCalls.filter((c) => c.method !== "GET" && c.url.startsWith("/v1/investigations"))).toEqual([]);
  }));

  test("GW75: Show previous positions appears after a layout moves items and toggles by keyboard and pointer; Grid toggles both ways", run(async (page) => {
    // Both are under the toolbar's More (the owner's look at 17:08, item 4), opened before each is used; choosing one closes it.
    const previous = moreTool(page, "previous-positions");
    await openMore(page);
    await expect(previous).toBeHidden();
    await page.getByRole("combobox", { name: "Layout" }).selectOption("circular");
    await openMore(page);
    await expect(previous).toBeVisible();
    await expect(previous).toHaveText("Show previous positions");
    await expect(previous).toHaveAttribute("aria-pressed", "false");
    await previous.focus();
    await page.keyboard.press("Enter");
    await expect(previous).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("list", { name: "Previous positions" }).getByRole("listitem")).toContainText(["Where Hale, Rowan was"]);
    await openMore(page);
    await previous.click();
    await expect(previous).toHaveAttribute("aria-pressed", "false");
    const grid = moreTool(page, "grid");
    await expect(grid).toHaveAttribute("aria-pressed", "true");
    await openMore(page);
    await grid.focus();
    await page.keyboard.press("Enter");
    await expect(grid).toHaveAttribute("aria-pressed", "false");
    await expect(canvasOf(page)).toHaveClass(/network-canvas--no-grid/);
    await openMore(page);
    await grid.click();
    await expect(grid).toHaveAttribute("aria-pressed", "true");
    await expect(canvasOf(page)).not.toHaveClass(/network-canvas--no-grid/);
  }));

  test("GW76: each layout by keyboard from the Layout menu; a later expansion leaves the settled items where the layout put them", run(async (page) => {
    const menu = page.getByRole("combobox", { name: "Layout" });
    await menu.focus();
    const seen = new Set<string>();
    for (const mode of ["circular", "hierarchical", "tree", "group"]) {
      await menu.selectOption(mode);
      await expect(canvasOf(page)).toHaveAttribute("data-layout-mode", mode);
      seen.add((await layoutOf(page)).join(";"));
    }
    expect(seen.size).toBe(4);
    const settled = await layoutOf(page);
    await canvasOf(page).focus();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "8");
    await page.waitForTimeout(300);
    expect((await layoutOf(page)).slice(0, 6)).toEqual(settled.slice(0, 6));
  }));

  test("GW77: Remove from the case (Editor; FC1, R96): one DELETE …/nodes with exactly the selected ids; the items go when the stream's frame says", run(async (page, server) => {
    await walkTo(page, "North quay");
    await page.keyboard.press("Space");
    await bar(page).getByRole("button", { name: "Remove from the case" }).focus();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "4");
    const removed = writesOf(server).filter((w) => w.path === `/v1/investigations/${CASE}/nodes`);
    expect(removed.map((w) => w.method)).toEqual(["DELETE"]);
    expect(((removed[0]!.body as { node_ids: string[] }).node_ids).sort()).toEqual(["a", "c"]);
  }));

  test("GW78: Clear the graph asks first; Escape sends nothing; Enter on Clear all sends every item once, the drawn item left", run(async (page, server) => {
    const clear = moreTool(page, "clear-graph");
    await openMore(page);
    await expect(clear).toHaveText("Clear the graph");
    await clear.focus();
    await page.keyboard.press("Enter");
    const ask = page.getByRole("alertdialog", { name: "Clear the graph" });
    await expect(ask).toContainText("This takes them off the case's graph for everyone in the case. Nothing is deleted from the data.");
    await page.keyboard.press("Escape");
    await expect(ask).toBeHidden();
    // More closed when Clear the graph was chosen, so the focus goes back to More.
    await expect(page.locator("details.live-graph__more summary")).toBeFocused();
    expect(writesOf(server)).toEqual([]);
    await openMore(page);
    await clear.focus();
    await page.keyboard.press("Enter");
    await expect(ask.getByRole("button", { name: "Clear all 5" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "1");
    const sent = writesOf(server);
    expect(sent).toHaveLength(1);
    expect(((sent[0]!.body as { node_ids: string[] }).node_ids).sort()).toEqual(["a", "b", "c", "d", "e"]);
  }));

  test("GW79: a Viewer is offered neither Remove from the case nor Clear the graph; a hand-made DELETE is the route's 403", run(async (page) => {
    // Hidden with More open, so it is not offered at all (not merely folded).
    await openMore(page);
    await expect(moreTool(page, "clear-graph")).toBeHidden();
    await expect(moreTool(page, "grid")).toBeVisible();
    expect(await bar(page).getByRole("button").allInnerTexts()).not.toContain("Remove from the case");
    const status = await page.evaluate(async (caseId) => {
      const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
      return (await fetch(`/v1/investigations/${caseId}/nodes`, { method: "DELETE", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify({ node_ids: ["a"] }) })).status;
    }, CASE);
    expect(status).toBe(403);
  }, "viewer"));

  test("GW80: a drawn item in the selection is never removed: Remove from the case sends the rest; a drawn item alone is offered no Remove", run(async (page, server) => {
    await walkTo(page, "Sketched contact");
    await page.keyboard.press("Space");
    await bar(page).getByRole("button", { name: "Remove from the case" }).focus();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "5");
    expect(writesOf(server).map((w) => ({ method: w.method, path: w.path, body: w.body }))).toEqual([{ method: "DELETE", path: `/v1/investigations/${CASE}/nodes`, body: { node_ids: ["a"] } }]);
    await canvasOf(page).focus();
    await walkTo(page, "Sketched contact");
    await bar(page).getByRole("button").first().waitFor();
    expect(await bar(page).getByRole("button").allInnerTexts()).not.toContain("Remove from the case");
  }));

  test("GW81: the arranging ids are offered on the page, each proved by keys alone in the keyboard folder, none left in the not-offered list", () => {
    for (const id of ARRANGE_LIVE_ACTIONS) {
      expect(CANVAS_ACTIONS as readonly string[]).toContain(id);
      expect(OFFERED_LIVE_ACTIONS as readonly string[]).toContain(id);
      expect(Object.keys(NOT_OFFERED_LIVE_ACTIONS)).not.toContain(id);
    }
    expect([...ARRANGE_LIVE_ACTIONS].sort()).toEqual(["clear-view-by-keyboard", "delete-removes-selected-nodes", "grid-toggles-by-keyboard", "layout-menu-chooses-force-directed-tree", "layout-menu-chooses-layout", "move-the-selection-with-shift-and-arrows", "open-and-close-the-toolbars-more-by-keyboard", "show-previous-positions-by-keyboard"]);
  });
});
