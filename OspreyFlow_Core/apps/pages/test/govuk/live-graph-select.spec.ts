// The live graph's selection on the GOV.UK page, with scripts on (slice GG2g1; scenario GW63 to GW72): Space adds the focused item to the
// selection and takes it out, the selection bar says how many and offers the selection's actions, the menu opens by `\`, the ContextMenu
// key and Shift+F10 alike and offers the same actions in the bar's words, a link reached by L is hidden for this reader by Delete and
// brought back by Show hidden links (nothing sent). FC1 (R96; the conductor's ruling C-0154): a case has no saved views, so the bar offers no
// Save as a view and nothing on the graph asks `POST …/views`; Remove from the case takes items off the case, never the dataset. Against
// the real page service and forwarder.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CANVAS_ACTIONS } from "@ospreyflow/glass-shared";

import { NOT_OFFERED_LIVE_ACTIONS, OFFERED_LIVE_ACTIONS, SELECTION_LIVE_ACTIONS } from "../../modules/graph/liveActions.js";
import { SELECTION_WORDS } from "../../modules/graph/liveSelection.js";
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
    // 0.7.5 N2: How are these connected? is in the bar's More; Clear reads "Clear (Esc)". The bar's buttons, More open, are the menu's items.
    await bar(page).locator("summary", { hasText: "More" }).click();
    const barSays = (await bar(page).getByRole("button").allInnerTexts()).map((t) => t.replace(" (Esc)", ""));
    // FC2 (R97): How are these connected? with 2 to 25 chosen, to a holder of the right to investigate (this reader holds it).
    // FC1 (R96, C-0154): no Save as a view; Remove from the case, the prototype's words.
    expect(barSays).toEqual(["Show links", "How are these connected?", "Remove from the case", "Clear"]);
    await page.keyboard.press("Escape");
    await canvasOf(page).focus();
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

  test("GW69: FC1 (R96, C-0154): with twelve selected the bar offers Remove from the case and no Save as a view; no save form on the page; nothing the selection offers sends POST …/views (the over-cap form's is held for the owner, C-0154 Q2)", run(async (page, server) => {
    for (let i = 1; i < 12; i += 1) {
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Space");
    }
    await expect(page.locator("#live-graph-selection-count")).toHaveText("12 selected");
    const barSays = await bar(page).getByRole("button").allInnerTexts();
    expect(barSays).toContain("Remove from the case");
    expect(barSays).not.toContain("Save as a view");
    await expect(page.locator("#live-graph-save")).toHaveCount(0);
    expect(await page.content()).not.toMatch(/Save as a view|Name of the view|Open the view/);
    expect([...server.writes.map((w) => w.path), ...server.caseCalls.filter((c) => c.method === "POST").map((c) => c.url)].filter((path) => /\/views(\/|\?|$)/.test(path))).toEqual([]);
    expect("saveView" in SELECTION_WORDS).toBe(false);
  }));

  test("GW70: FC1 (R96, C-0154): the selection's menu offers Remove from the case, in the bar's words, and no Save as a view", run(async (page) => {
    await walkTo(page, "Crate one");
    await page.keyboard.press("Space");
    await page.keyboard.press("Shift+F10");
    const items = await page.getByRole("menu").getByRole("menuitem").allInnerTexts();
    expect(items).toContain("Remove from the case");
    expect(items).not.toContain("Save as a view");
  }));

  test("GW71: no internal id in the bar, the menu or the live regions", run(async (page) => {
    await walkTo(page, "North quay");
    await page.keyboard.press("Space");
    await page.keyboard.press("\\");
    const said = [await bar(page).innerText(), await page.locator("#live-graph-menu").innerText(), await page.locator("#live-graph-announce").innerText()].join("\n");
    expect(said).not.toContain(ID);
  }));

  test("GW72: a Viewer is offered no Expand, no Show links and no Remove from the case, only what changes nothing", run(async (page) => {
    await walkTo(page, "North quay");
    await page.keyboard.press("Space");
    await bar(page).locator("summary", { hasText: "More" }).click();
    expect(await bar(page).getByRole("button").allInnerTexts()).toEqual(["How are these connected?", "Clear (Esc)"]);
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
