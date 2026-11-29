// The suppression mark, and drawn items read-only, on the live graph with scripts on (slice GG2g4; scenario GW90 to GW98; `spec/02` §9.5;
// ADR-143 C15 as the owner's Q8 (a) narrows it): the item's menu offers *Mark for suppression (hides nothing yet)* to a holder of
// `edit_graph` at Editor, the reason box by keyboard with the button off until there are words, Escape writing nothing; the marks read back
// on load, so a marked item offers *Remove suppression mark*; an item drawn on a board is drawn as drawn, offered no editing action, and
// *Edit on board* only to its author (the one reader sent its `board_id`). Against the real page service and forwarder and the fixture.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CANVAS_ACTIONS } from "@ospreyflow/glass-shared";

import { NOT_OFFERED_LIVE_ACTIONS, OFFERED_LIVE_ACTIONS, SUPPRESSION_LIVE_ACTIONS } from "../../modules/graph/liveActions.js";
import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { CASE, READY, drawnNodeOf, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";
import type { LiveServer } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const BOARD = "b-quay-sketch";
const world = (boardId: string) => ({
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf("a", "Person", { family_name: "Hale", given_names: "Rowan" }),
    nodeOf("b", "Vessel", { name: "Morning Star" }),
    drawnNodeOf("f", "Person", { name: "Sketched contact" }, boardId),
  ],
  edges: [{ ...edgeOf("ab", "a", "b"), type: "OWNS" }, { ...edgeOf("af", "a", "f"), type: "CALLED", provenance: { state: "asserted", sources: [], first_seen: "2026-01-01T00:00:00Z", drawn: { provenance_class: "analyst_drawn", item_id: "di-af", asserted_by: "acct-drawer", board_id: boardId, case_id: CASE, label: "Called", grading: { scheme: "5x5x5", parts: ["B", "2", "1"] } } } }],
});

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const label = (page: Page): Locator => page.locator("#live-graph-panel-label");
const markItem = (page: Page): Locator => page.getByRole("menuitem", { name: "Mark for suppression (hides nothing yet)" });
const reasonBox = (page: Page): Locator => page.getByRole("dialog", { name: "Mark this record for suppression (hides nothing yet)" });
const marks = (server: LiveServer) => server.writes.filter((w) => w.path.endsWith("/suppression-mark"));

function run(body: (page: Page, server: LiveServer) => Promise<void>, options: { rights?: string[]; level?: "viewer" | "editor"; boardId?: string; marked?: string[] } = {}) {
  return async ({ page }: { page: Page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        await expect(page.locator(READY)).toHaveCount(1);
        await expect(canvasOf(page)).toHaveAttribute("data-level", options.level ?? "editor");
        await canvasOf(page).focus();
        await expect(label(page)).toHaveText("Hale, Rowan");
        await body(page, server);
      },
      { snapshots: [world(options.boardId ?? "")], level: options.level ?? "editor", rights: options.rights ?? ["investigate", "edit_graph"], world: { around: {}, marked: options.marked ?? [] } },
    );
  };
}

async function openMenu(page: Page): Promise<void> {
  await page.keyboard.press("\\");
  await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
}

async function walkTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 10; i += 1) {
    if ((await label(page).textContent()) === name) return;
    await page.keyboard.press("Control+Shift+ArrowRight");
  }
  throw new Error(`never reached ${name}`);
}

test.describe("the suppression mark and drawn items", () => {
  test("GW90: Mark for suppression by keyboard: the reason box, its button off until there are words, one POST with the trimmed reason", run(async (page, server) => {
    await openMenu(page);
    await markItem(page).focus();
    await page.keyboard.press("Enter");
    await expect(reasonBox(page)).toBeVisible();
    const reason = page.getByLabel("Why should it be suppressed? (required, kept with the mark)");
    await expect(reason).toBeFocused();
    const button = reasonBox(page).getByRole("button", { name: "Mark for suppression" });
    await expect(button).toBeDisabled();
    await page.keyboard.type("   ");
    await expect(button).toBeDisabled();
    await page.keyboard.type("Duplicate of a record from the quay ledger.  ");
    await expect(button).toBeEnabled();
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(reasonBox(page)).toBeHidden();
    await expect.poll(() => marks(server).map((w) => [w.method, w.path, w.body])).toEqual([["POST", `/v1/investigations/${CASE}/nodes/a/suppression-mark`, { investigation_id: CASE, reason: "Duplicate of a record from the quay ledger." }]]);
  }));

  test("GW91: Escape in the reason box sends nothing", run(async (page, server) => {
    await openMenu(page);
    await markItem(page).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.type("Not sure yet");
    await page.keyboard.press("Escape");
    await expect(reasonBox(page)).toBeHidden();
    await expect(canvasOf(page)).toBeFocused();
    expect(marks(server)).toEqual([]);
  }));

  test("GW92: a mark read back on load: the menu offers Remove suppression mark, never the mark again; one DELETE removes it", run(async (page, server) => {
    await openMenu(page);
    await expect(markItem(page)).toHaveCount(0);
    const remove = page.getByRole("menuitem", { name: "Remove suppression mark" });
    await remove.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => marks(server).map((w) => w.method)).toEqual(["DELETE"]);
    await canvasOf(page).focus();
    await openMenu(page);
    await expect(markItem(page)).toHaveCount(1);
  }, { marked: ["a"] }));

  test("GW92: while the marks cannot be read, the menu offers no mark, so one is never put over a reason already given (GRAPH1 review)", async ({ page }) => {
    await page.route(/\/suppression-marks(\?|$)/, (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "unavailable" }) }));
    await run(async (p, server) => {
      await openMenu(p);
      await expect(p.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
      await expect(markItem(p)).toHaveCount(0);
      await expect(p.getByRole("menuitem", { name: "Remove suppression mark" })).toHaveCount(0);
      expect(marks(server)).toEqual([]);
    }, { marked: ["a"] })({ page });
  });

  test("GW93: a reader without edit_graph is not offered the mark, and a mark posted by hand is the route's 403", run(async (page) => {
    await openMenu(page);
    await expect(markItem(page)).toHaveCount(0);
    const status = await page.evaluate(async (caseId) => {
      const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
      return (await fetch(`/v1/investigations/${caseId}/nodes/a/suppression-mark`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify({ investigation_id: caseId, reason: "x" }) })).status;
    }, CASE);
    expect(status).toBe(403);
  }, { rights: ["investigate"] }));

  test("GW94: the route's 404 node_not_found is said as That item is no longer on the graph.", run(async (page, server) => {
    server.world.markGone = true;
    await openMenu(page);
    await markItem(page).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.type("Seen twice");
    await reasonBox(page).getByRole("button", { name: "Mark for suppression" }).click();
    await expect(page.locator("#live-graph-notice")).toHaveText("That item is no longer on the graph.");
  }));

  test("GW95: a drawn item and link are drawn as drawn, and the drawn item is offered no editing action", run(async (page) => {
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-as-drawn", "2");
    await walkTo(page, "Sketched contact");
    await openMenu(page);
    const items = await page.getByRole("menu").getByRole("menuitem").allInnerTexts();
    for (const editing of ["Mark for suppression (hides nothing yet)", "Remove from view", "Expand"]) expect(items).not.toContain(editing);
  }));

  test("GW95: a drawn item that arrives in a later frame is drawn as drawn too (GRAPH1 review)", run(async (page, server) => {
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-as-drawn", "2");
    server.push({ op: "add", nodes: [drawnNodeOf("g", "Person", { name: "Second sketch" })], edges: [] });
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "4");
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-as-drawn", "3");
  }));

  test("GW96: Edit on board, for the drawn item's author, links to the board on the case's boards page", run(async (page) => {
    await walkTo(page, "Sketched contact");
    await expect(page.locator("#live-graph-panel-drawn")).toContainText("Drawn on a board");
    await expect(page.getByRole("link", { name: "Edit on board" })).toHaveAttribute("href", `/cases/boards?case=${CASE}&board=${BOARD}`);
  }, { boardId: BOARD }));

  test("GW97: another reader of the same item: Drawn on a board, no link, and no board id anywhere in the page", run(async (page) => {
    await walkTo(page, "Sketched contact");
    await expect(page.locator("#live-graph-panel-drawn")).toHaveText("Drawn on a board");
    await expect(page.getByRole("link", { name: "Edit on board" })).toHaveCount(0);
    expect(await page.content()).not.toContain(BOARD);
  }));

  test("GW98: the mark's id is offered on the page and proved by keys alone in the keyboard folder", () => {
    expect([...SUPPRESSION_LIVE_ACTIONS]).toEqual(["menu-item-mark-for-suppression"]);
    for (const id of SUPPRESSION_LIVE_ACTIONS) {
      expect(CANVAS_ACTIONS as readonly string[]).toContain(id);
      expect(OFFERED_LIVE_ACTIONS as readonly string[]).toContain(id);
      expect(Object.keys(NOT_OFFERED_LIVE_ACTIONS)).not.toContain(id);
    }
  });
});
