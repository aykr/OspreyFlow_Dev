// The live graph's selection on the GOV.UK page, with scripts on (slice GG2g1; scenario GW63 to GW72): Space adds the focused item to the
// selection and takes it out, the selection bar says how many and offers the selection's actions, the menu opens by `\`, the ContextMenu
// key and Shift+F10 alike and offers the same actions in the bar's words, a link reached by L is hidden for this reader by Delete and
// brought back by Show hidden links (nothing sent), and the selection is saved as a view: one `POST …/views` with its items and their
// places, refused on the page above 10,000. Against the real page service and forwarder and the cases fixture's views route.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CANVAS_ACTIONS } from "@ospreyflow/glass-shared";

import { NOT_OFFERED_LIVE_ACTIONS, OFFERED_LIVE_ACTIONS, SELECTION_LIVE_ACTIONS } from "../../modules/graph/liveActions.js";
import { SELECTION_WORDS, saveRequestOf } from "../../modules/graph/liveSelection.js";
import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { CASE, LIVE_PATH, READY, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";
import type { LiveServer } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Twelve items under ids no word could hold by chance: a person, Hale, Rowan, first, linked to the next by OWNS, and a line after. */
const ID = "item-91c2-";
const NAMES = ["Hale, Rowan", "Morning Star", "North quay", "White van", "Night crew", "Lone caller", "Pier office", "Crate one", "Crate two", "Gate camera", "Harbour master", "Tug Sable"];
const TWELVE = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: NAMES.map((name, i) => (i === 0 ? nodeOf(`${ID}0`, "Person", { family_name: "Hale", given_names: "Rowan" }) : nodeOf(`${ID}${i}`, i % 2 ? "Vessel" : "Location", { name }))),
  edges: NAMES.slice(1).map((_, i) => ({ ...edgeOf(`${ID}e${i}`, `${ID}${i}`, `${ID}${i + 1}`), type: i === 0 ? "OWNS" : "SEEN_AT" })),
};

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const bar = (page: Page): Locator => page.locator("#live-graph-selection");

function run(body: (page: Page, server: LiveServer) => Promise<void>, level: "viewer" | "editor" = "editor") {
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
      { snapshots: [TWELVE], level, world: { around: {} } },
    );
  };
}

/** Walks every item with Ctrl+Shift+arrow until the named one has the focus. */
async function walkTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 30; i += 1) {
    if ((await page.locator("#graph").getAttribute("data-selected-name")) === name) return;
    await page.keyboard.press("Control+Shift+ArrowRight");
  }
  throw new Error(`never reached ${name}`);
}

test.describe("the live graph's selection", () => {
  test("GW63: Space on two focused items in turn selects both; the bar says 2 selected; Space again takes one out", run(async (page) => {
    // Focusing the canvas selects its first item; Space takes it out, and in again.
    await page.keyboard.press("Space");
    await expect(bar(page)).toBeHidden();
    await page.keyboard.press("Space");
    await expect(page.locator("#live-graph-selection-count")).toHaveText("1 selected");
    await walkTo(page, "North quay");
    await page.keyboard.press("Space");
    await expect(page.locator("#live-graph-selection-count")).toHaveText("2 selected");
    await expect(canvasOf(page)).toHaveAttribute("data-selected", "2");
    await page.keyboard.press("Space");
    await expect(page.locator("#live-graph-selection-count")).toHaveText("1 selected");
  }));

  test("GW64: Ctrl and an arrow key cycle the selection's items only", run(async (page) => {
    await walkTo(page, "North quay");
    await page.keyboard.press("Space");
    await walkTo(page, "Crate two");
    await page.keyboard.press("Space");
    const seen: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press("Control+ArrowRight");
      seen.push((await page.locator("#graph").getAttribute("data-selected-name")) ?? "");
    }
    expect(new Set(seen)).toEqual(new Set(["Hale, Rowan", "North quay", "Crate two"]));
  }));

  test("GW65: the menu opens by the backslash, the ContextMenu key and Shift+F10 alike, on its first entry; Home, End and the arrows move", run(async (page) => {
    const menu = page.getByRole("menu");
    const texts: string[][] = [];
    for (const key of ["\\", "ContextMenu", "Shift+F10"]) {
      await page.keyboard.press(key);
      await expect(menu).toBeVisible();
      await expect(menu.getByRole("menuitem").first()).toBeFocused();
      texts.push(await menu.getByRole("menuitem").allInnerTexts());
      await page.keyboard.press("End");
      await expect(menu.getByRole("menuitem").last()).toBeFocused();
      await page.keyboard.press("Home");
      await expect(menu.getByRole("menuitem").first()).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(menu.getByRole("menuitem").nth(1)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(canvasOf(page)).toBeFocused();
    }
    expect(texts[1]).toEqual(texts[0]);
    expect(texts[2]).toEqual(texts[0]);
  }));

  test("GW66: with two selected the menu is the selection's: headed 2 selected, its actions the bar's, in the bar's words and order", run(async (page) => {
    await walkTo(page, "North quay");
    await page.keyboard.press("Space");
    const barSays = await bar(page).getByRole("button").allInnerTexts();
    // FC2 (R97): How are these connected? with 2 to 25 chosen, to a holder of the right to investigate (this reader holds it).
    expect(barSays).toEqual([SELECTION_WORDS.linksAmong, SELECTION_WORDS.connectChosen, SELECTION_WORDS.saveView, SELECTION_WORDS.remove, SELECTION_WORDS.clear]);
    await page.keyboard.press("\\");
    await expect(page.locator("#live-graph-menu-heading")).toHaveText("2 selected");
    expect(await page.getByRole("menu").getByRole("menuitem").allInnerTexts()).toEqual(barSays);
  }));

  test("GW67: one item selected: the selection's actions first, then its link types, those with none folded into one line opened in place", run(async (page) => {
    await page.keyboard.press("\\");
    const items = page.getByRole("menu").getByRole("menuitem");
    await expect(items.first()).toHaveText(SELECTION_WORDS.expand);
    const folded = page.getByRole("menuitem", { name: /types with no links$/ });
    await expect(folded).toBeVisible();
    await folded.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: /^Expand by .* \(0\)$/ }).first()).toBeFocused();
  }));

  test("GW68: a link reached by L, Delete: hidden for this reader alone, nothing sent; Show hidden links brings it back", run(async (page, server) => {
    const links = await canvasOf(page).getAttribute("data-drawn-links");
    await page.keyboard.press("l");
    await expect(page.locator("#live-graph-announce")).toContainText("Owns, from Hale, Rowan to Morning Star");
    await page.keyboard.press("Delete");
    await expect(canvasOf(page)).toHaveAttribute("data-hidden-links", "1");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-links", links as string);
    const show = page.getByRole("button", { name: "Show hidden links" });
    await expect(show).toBeVisible();
    await show.focus();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-hidden-links", "0");
    await expect(show).toBeHidden();
    expect(server.writes.filter((w) => w.method !== "GET" && w.path !== "/v1/analytics/first-seen").map((w) => w.path)).toEqual([]); // the first-seen read is a read (GRAPH2 review)
    // Nothing about the case or its graph is written (the sign-in's own report to the Conduit aside).
    expect(server.caseCalls.filter((c) => c.method !== "GET" && c.url.startsWith("/v1/investigations")).map((c) => c.url)).toEqual([]);
  }));

  test("GW69: Save as a view with twelve selected: one POST …/views with the twelve items and their places; the sentence and a link to it", run(async (page, server) => {
    for (let i = 1; i < 12; i += 1) {
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Space");
    }
    await expect(page.locator("#live-graph-selection-count")).toHaveText("12 selected");
    await bar(page).getByRole("button", { name: SELECTION_WORDS.saveView }).focus();
    await page.keyboard.press("Enter");
    const name = page.getByLabel("Name of the view");
    await expect(name).toBeFocused();
    await expect(name).toHaveValue("Selection of 12 nodes");
    await page.keyboard.press("Enter");
    await expect(page.locator("#live-graph-save-status")).toContainText("Saved as a view: Selection of 12 nodes");
    const posted = server.caseCalls.filter((c) => c.method === "POST" && c.url === `/v1/investigations/${CASE}/views`);
    expect(posted).toHaveLength(1);
    const body = JSON.parse(posted[0]!.body) as { name: string; node_ids: string[]; layout: Record<string, { x: number; y: number }> };
    expect(body.name).toBe("Selection of 12 nodes");
    expect([...body.node_ids].sort()).toEqual(TWELVE.nodes.map((n) => n.id).sort());
    expect(Object.keys(body.layout).sort()).toEqual([...body.node_ids].sort());
    for (const at of Object.values(body.layout)) expect(Object.keys(at).sort()).toEqual(["x", "y"]);
    await expect(page.getByRole("link", { name: "Open the view" })).toHaveAttribute("href", new RegExp(`^/cases/views\\?case=${CASE}&view=v-made-1$`));
  }));

  test("GW69: the menu's Save as a view saves the selection too, with only what is selected", run(async (page, server) => {
    await walkTo(page, "Crate one");
    await page.keyboard.press("Space");
    await page.keyboard.press("Shift+F10");
    await page.getByRole("menuitem", { name: SELECTION_WORDS.saveView }).focus();
    await page.keyboard.press("Enter");
    await page.getByLabel("Name of the view").fill("Two of them");
    await page.keyboard.press("Enter");
    await expect(page.locator("#live-graph-save-status")).toContainText("Saved as a view: Two of them");
    const posted = server.caseCalls.filter((c) => c.method === "POST" && c.url === `/v1/investigations/${CASE}/views`);
    expect(posted).toHaveLength(1);
    expect((JSON.parse(posted[0]!.body) as { node_ids: string[] }).node_ids.sort()).toEqual([`${ID}0`, `${ID}7`]);
  }));

  test("GW70: 10,001 selected is refused on the page with the figure, and nothing is sent; 10,000 is sent whole", () => {
    const ids = Array.from({ length: 10_001 }, (_, i) => `n${i}`);
    const place = (): { x: number; y: number } => ({ x: 1, y: 2 });
    const over = saveRequestOf("Big", ids, place);
    expect(over).toEqual({ refused: "You have 10,001 selected; a view holds at most 10,000. Select 10,000 or fewer. Nothing was saved." });
    const whole = saveRequestOf("Big", ids.slice(0, 10_000), place);
    expect("body" in whole && whole.body.node_ids).toHaveLength(10_000);
  });

  test("GW71: no internal id in the bar, the menu, the save form or the live regions", run(async (page) => {
    await walkTo(page, "North quay");
    await page.keyboard.press("Space");
    await page.keyboard.press("\\");
    const said = [await bar(page).innerText(), await page.locator("#live-graph-menu").innerText(), await page.locator("#live-graph-announce").innerText()].join("\n");
    await page.keyboard.press("Escape");
    await bar(page).getByRole("button", { name: SELECTION_WORDS.saveView }).focus();
    await page.keyboard.press("Enter");
    const form = await page.locator("#live-graph-save").innerText();
    expect(`${said}\n${form}`).not.toContain(ID);
  }));

  test("GW72: a Viewer may save a view (the views route is Viewer) but is offered no Expand and no Show links", run(async (page) => {
    await walkTo(page, "North quay");
    await page.keyboard.press("Space");
    expect(await bar(page).getByRole("button").allInnerTexts()).toEqual([SELECTION_WORDS.connectChosen, SELECTION_WORDS.saveView, SELECTION_WORDS.clear]);
  }, "viewer"));

  test("GW73: the selection's ten ids are offered on the page, each proved by keys alone in the keyboard folder, none left in the not-offered list", () => {
    expect(SELECTION_LIVE_ACTIONS).toHaveLength(10);
    for (const id of SELECTION_LIVE_ACTIONS) {
      expect(CANVAS_ACTIONS as readonly string[]).toContain(id);
      expect(OFFERED_LIVE_ACTIONS as readonly string[]).toContain(id);
      expect(Object.keys(NOT_OFFERED_LIVE_ACTIONS)).not.toContain(id);
    }
  });

  // FE5 (R97): How are these connected? from the case's search opens the graph with what was chosen in the address. Those on the graph are
  // selected on arrival, the first focused, and the page says how many of them are not; focusing the canvas keeps the choice, and Ctrl and
  // an arrow key walk it by keyboard alone.
  test("CN7: arriving from the search with three chosen, two on the graph: both selected, the third said, the choice kept on focus and walked by Ctrl+arrow", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base, `${LIVE_PATH}&choose=${ID}2&choose=missing-item&choose=${ID}8`);
        await expect(page.locator(READY)).toHaveCount(1);
        await expect(page.locator("#live-graph-selection-count")).toHaveText("2 selected");
        await expect(page.locator("#live-graph-announce")).toHaveText("2 chosen from your search. 1 of them is not on the graph.");
        await canvasOf(page).focus();
        await expect(page.locator("#live-graph-selection-count")).toHaveText("2 selected");
        await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "North quay");
        await page.keyboard.press("Control+ArrowRight");
        await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Crate two");
        await page.keyboard.press("Control+ArrowRight");
        await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "North quay");
      },
      { snapshots: [TWELVE], level: "editor", world: { around: {} } },
    );
  });
});
