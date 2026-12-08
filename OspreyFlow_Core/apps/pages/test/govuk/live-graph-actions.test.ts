/**
 * The live graph page's read-only actions and its live Matrix (slice GG2e2; ADR-139 decision 6; ADR-152 decisions 3 and 6; scenario GW,
 * rows GW15 to GW26, written first). `tests/glass_trees/test_govuk_live_graph_scenario.py` holds those rows and this file in step.
 *
 * The module's parts run here as they are: the Matrix over a working-set store fed by deltas (`modules/graph/liveMatrix.ts`), the legend
 * and the link step (`modules/graph/liveActions.ts`), and the sort's calls (`modules/graph/sortClient.ts`) over a fixture forwarder that
 * refuses as the two routes do (403 without the right to investigate, the case's 404, rarity's `limit_exceeded`). The keys in a browser are
 * `keyboard/live-graph.spec.ts`'s.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";
import { CANVAS_ACTIONS, MATRIX_ACTIONS, createWorkingSet } from "@ospreyflow/glass-shared";

import { LIVE_ACTION_WORDS, NOT_OFFERED_LIVE_ACTIONS, OFFERED_LIVE_ACTIONS, READ_ONLY_LIVE_ACTIONS, OFFERED_LIVE_MATRIX_ACTIONS, legendOf, linkStep, linkSaid, nodeSaid } from "../../modules/graph/liveActions.js";
import { matrixOf, selectionOf, sortController } from "../../modules/graph/liveMatrix.js";
import { askSort } from "../../modules/graph/sortClient.js";
import { CSRF_REFUSED } from "../../server/csrf.js";
import { SIGNED_OUT_WORDS } from "../../server/v1.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const at = "2026-01-01T00:00:00Z";
const node = (id: string, type = "Person", properties: Record<string, unknown> = { name: `Item ${id}` }) => ({
  id, type, properties,
  provenance: { state: "asserted" as const, sources: [], first_seen: at },
  handling: { classification: "OFFICIAL", handling_code: "P", originator: "u", owning_unit: "u" },
  audit: { created_at: at, created_by: "loader" },
});
const edge = (id: string, source: string, target: string, type = "KNOWS") => ({
  id, type, source, target,
  provenance: { state: "asserted" as const, sources: [], first_seen: at },
  handling: { classification: "OFFICIAL", handling_code: "P", originator: "u", owning_unit: "u" },
  audit: { created_at: at, created_by: "loader" },
});
function storeOf(nodes: ReturnType<typeof node>[], edges: ReturnType<typeof edge>[]) {
  const ws = createWorkingSet();
  ws.store.getState().applyDelta({ seq: 1, op: "snapshot", withheld: false, nodes, edges } as never);
  return ws;
}
const forty = () => Array.from({ length: 40 }, (_, i) => node(`n${String(i).padStart(2, "0")}`));
const chain = (n: number) => Array.from({ length: n - 1 }, (_, i) => edge(`e${i}`, `n${String(i).padStart(2, "0")}`, `n${String(i + 1).padStart(2, "0")}`));

// ------------------------------------------------------------------------------------------------ the fixture forwarder

interface Asked {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** The forwarder's two routes as they answer and refuse: a reader without `investigate` 403, a case gone 404, rarity past its cap. */
function forwarder(options: { right?: boolean; caseGone?: boolean; rarityCap?: number; strengths?: Record<string, number>; scores?: Record<string, number> } = {}) {
  const asked: Asked[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>));
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    asked.push({ url, method: init.method ?? "GET", headers, body });
    const json = (status: number, value: unknown) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
    if (headers["X-CSRF-Token"] !== "csrf-of-the-page") return json(403, { detail: "The anti-forgery check failed." });
    if (options.right === false) return json(403, { detail: { error: "right_required", right: "investigate" } });
    if (options.caseGone) return json(404, { error: "investigation_not_found" });
    if (url.endsWith("/connection-strength")) {
      const ids = (body as { edge_ids: string[] }).edge_ids;
      // A link not in the working set is left out (`connection_strength.py`): only the ones the fixture knows answer.
      const links = ids.filter((id) => options.strengths?.[id] !== undefined).map((id) => ({ edge_id: id, edge_type: "KNOWS", base_weight: 1, strength: options.strengths?.[id] }));
      return json(200, { links, legend: {} });
    }
    if (url.endsWith("/rarity")) {
      const pairs = (body as { pairs: [string, string][] }).pairs;
      if (options.rarityCap !== undefined && pairs.length > options.rarityCap) return json(409, { detail: { error: "limit_exceeded", cap_kind: "pairs", cap: options.rarityCap, would_be: pairs.length } });
      return json(200, { scope: "case", node_values: {}, pairs: pairs.map(([a, b]) => ({ a, b, score: options.scores?.[`${a}|${b}`] ?? null, dataset: null })) });
    }
    return json(404, { detail: "Not Found" });
  }) as typeof fetch;
  return asked;
}

// ------------------------------------------------------------------------------------------------ the cases

describe("the live graph's read-only actions and live Matrix (scenario GW, GG2e2)", () => {
  it("GW15: the offered actions are CANVAS_ACTIONS ids, read-only; the legend folds, leaves out a type and moves; L steps through the focused item's links", () => {
    // GG2e2's own thirteen stay read-only; the writes the page offers since are GG2f1a's (`EXPANSION_LIVE_ACTIONS`).
    expect(READ_ONLY_LIVE_ACTIONS.length).toBe(13);
    for (const id of OFFERED_LIVE_ACTIONS) expect(CANVAS_ACTIONS as readonly string[], id).toContain(id);
    for (const write of ["enter-expand", "menu-item-manual-split", "delete-hides-selected-link", "space-toggle-ring-membership"]) expect(READ_ONLY_LIVE_ACTIONS as readonly string[]).not.toContain(write);
    let legend = legendOf(["OWNS", "KNOWS", "KNOWS"]);
    expect(legend.types).toEqual([{ type: "KNOWS", label: "Knows", shown: true, count: 2 }, { type: "OWNS", label: "Owns", shown: true, count: 1 }]);
    legend = legend.fold();
    expect(legend.folded).toBe(true);
    legend = legend.toggle("KNOWS");
    expect(legend.hidden()).toEqual(["KNOWS"]);
    expect(legend.position).toBe("top-right");
    expect(legend.move().position).toBe("bottom-right");
    expect(legend.move().move().move().move().position).toBe("top-right");
    const edges = [edge("e1", "a", "b"), edge("e2", "c", "a", "OWNS"), edge("e3", "b", "c")];
    expect(linkStep(edges, "a", null)).toBe("e1");
    expect(linkStep(edges, "a", "e1")).toBe("e2");
    expect(linkStep(edges, "a", "e2")).toBe("e1");
    expect(linkStep(edges, "z", null)).toBeNull();
  });

  it("GW16: the keyboard spec proves each offered id once and checks them all; each id not offered names its slice", () => {
    const spec = read(PAGES_DIR, "test", "govuk", "keyboard", "live-graph.spec.ts");
    for (const id of OFFERED_LIVE_ACTIONS) expect(spec.match(new RegExp(`registerCovered\\("CANVAS_ACTIONS", "${id}"\\)`, "g")), id).toHaveLength(1);
    for (const id of OFFERED_LIVE_MATRIX_ACTIONS) expect(spec.match(new RegExp(`registerCovered\\("MATRIX_ACTIONS", "${id}"\\)`, "g")), id).toHaveLength(1);
    expect(spec).toContain('assertAllCovered("CANVAS_ACTIONS", OFFERED_LIVE_ACTIONS)');
    expect(spec).toContain('assertAllCovered("MATRIX_ACTIONS", OFFERED_LIVE_MATRIX_ACTIONS)');
    // Every canvas id is offered here or named with the slice that will offer it; nothing is left unaccounted for.
    expect([...OFFERED_LIVE_ACTIONS, ...Object.keys(NOT_OFFERED_LIVE_ACTIONS)].sort()).toEqual([...CANVAS_ACTIONS].sort());
    for (const slice of Object.values(NOT_OFFERED_LIVE_ACTIONS)) expect(slice).toMatch(/^(GG2f1|GG2f2|GG2g[1-4]|GG3d1|GG4i2|GG4i3|unowned)$/); // `unowned` in place of `later` from GG2h2: I7a's table takes it
    expect(OFFERED_LIVE_MATRIX_ACTIONS).toEqual(["selection-carried-to-the-canvas", "canvas-selection-carried-to-the-matrix", "show-a-row-on-the-graph-by-keyboard", "sort-links-by-strength-and-rarity-by-keyboard"]);
    for (const id of OFFERED_LIVE_MATRIX_ACTIONS) expect(MATRIX_ACTIONS as readonly string[]).toContain(id);
  });

  it("GW17: a selected item is said by its label and type, a link by its type's label and its ends' labels; never an id", () => {
    const named = node("n-secret-id", "Vessel", { name: "Morning Star" });
    const nameless = node("n-nameless", "Organisation", {});
    expect(nodeSaid(named, 2, LIVE_ACTION_WORDS)).toBe("Morning Star, Vessel, 2 links");
    expect(nodeSaid(nameless, 1, LIVE_ACTION_WORDS)).toBe("An Organisation with no name, Organisation, 1 link");
    expect(linkSaid(edge("e-secret", "a", "b", "OWNS"), "Hale, Rowan", "Morning Star")).toBe("Owns, from Hale, Rowan to Morning Star");
    for (const said of [nodeSaid(named, 2, LIVE_ACTION_WORDS), nodeSaid(nameless, 1, LIVE_ACTION_WORDS)]) expect(said).not.toMatch(/n-secret-id|n-nameless/);
  });

  it("GW18: the live Matrix: 40 items, then a delta adding 3, and the Matrix holds 43, from the store, with no request", () => {
    const asked = forwarder();
    const ws = storeOf(forty(), chain(40));
    expect(matrixOf(ws.graph).entities.total).toBe(40);
    ws.store.getState().applyDelta({ seq: 2, op: "add", nodes: [node("x1"), node("x2"), node("x3")], edges: [edge("ex", "n00", "x1")] } as never);
    const after = matrixOf(ws.graph);
    expect(after.entities.total).toBe(43);
    expect(after.links.total).toBe(40);
    expect(after.entities.caption).toBe("Items in this view, 43. Sorted by name, A to Z. Rows 1 to 43 of 43.");
    expect(asked).toEqual([]);
  });

  it("B2M2: the live matrix keeps internal and tool names off the screen (REQ-058), in the saved view's words", () => {
    const m = matrixOf(storeOf(forty(), []).graph);
    expect(m.entities.headers).toEqual(["Name", "Type", "Marking", "Source", "Links in view"]);
    expect(m.entities.caption).toMatch(/^Items in this view, 40\./);
    expect(m.entities.rows.map((r) => r.cells[3])).toContain("Recorded");
    expect(JSON.stringify(m)).not.toMatch(/Asserted|Provenance|Entities/);
  });

  it("GW19: two readers' stores, two Matrices: each holds only its own rows and no count beyond them", () => {
    const a = matrixOf(storeOf(forty(), []).graph);
    const b = matrixOf(storeOf([node("c1"), node("c2"), node("c3")], []).graph);
    expect(a.entities.total).toBe(40);
    expect(b.entities.total).toBe(3);
    expect(b.entities.rows.map((r) => r.cells[0])).toEqual(["Item c1", "Item c2", "Item c3"]);
  });

  it("GW20: the selection is carried by the item, both ways, through a delta that moves the rows", () => {
    const ws = storeOf([node("b", "Person", { name: "Bravo" }), node("c", "Person", { name: "Charlie" })], []);
    const selection = selectionOf();
    const before = matrixOf(ws.graph);
    selection.fromRow(before.entities.rows[1]!.id, false);
    expect(selection.ids()).toEqual(["c"]);
    // A new item sorts first: every row moves down one, and the selection stays on Charlie.
    ws.store.getState().applyDelta({ seq: 2, op: "add", nodes: [node("a", "Person", { name: "Alpha" })], edges: [] } as never);
    const after = matrixOf(ws.graph);
    expect(after.entities.rows.filter((r) => selection.has(r.id)).map((r) => r.cells[0])).toEqual(["Charlie"]);
    // From the canvas: the items selected there select their rows.
    selection.fromCanvas(["a", "b"]);
    expect(after.entities.rows.filter((r) => selection.has(r.id)).map((r) => r.cells[0])).toEqual(["Alpha", "Bravo"]);
    selection.fromRow("c", true);
    expect(selection.ids().sort()).toEqual(["a", "b", "c"]);
  });

  it("GW21: show a row on the graph names the row's own item for the canvas to focus", () => {
    const ws = storeOf([node("b", "Person", { name: "Bravo" }), node("a", "Person", { name: "Alpha" })], []);
    const rows = matrixOf(ws.graph).entities.rows;
    expect(rows.map((r) => [r.cells[0], r.id])).toEqual([["Alpha", "a"], ["Bravo", "b"]]);
  });

  it("GW22: the strength sort: one POST naming the drawn links, with the page's anti-forgery token and no credential; no figure sorts last and says so", async () => {
    const asked = forwarder({ strengths: { e0: 0.2, e1: 0.9 } });
    const ws = storeOf(forty().slice(0, 4), chain(4));
    const answer = await askSort("strength", "c-harbour", ws.graph, { csrf: "csrf-of-the-page" });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ url: "/v1/investigations/c-harbour/connection-strength", method: "POST", body: { edge_ids: ["e0", "e1", "e2"] } });
    expect(asked[0]!.headers["X-CSRF-Token"]).toBe("csrf-of-the-page");
    expect(Object.keys(asked[0]!.headers).map((h) => h.toLowerCase())).not.toContain("authorization");
    expect(answer).toEqual({ values: { strength: { e0: 0.2, e1: 0.9 } } });
    const sorted = matrixOf(ws.graph, { linkSort: "strength", linkOrder: "descending" }, "values" in answer ? answer.values : {});
    expect(sorted.links.rows.map((r) => r.cells.at(-1))).toEqual(["0.9", "0.2", "No figure"]);
    const ascending = matrixOf(ws.graph, { linkSort: "strength", linkOrder: "ascending" }, "values" in answer ? answer.values : {});
    expect(ascending.links.rows.map((r) => r.cells.at(-1))).toEqual(["0.2", "0.9", "No figure"]);
  });

  it("GW23: the sort refused (403) or the case gone (404) is said in words and takes the sort away; the Matrix stays", async () => {
    const ws = storeOf(forty().slice(0, 3), chain(3));
    forwarder({ right: false });
    expect(await askSort("strength", "c-harbour", ws.graph, { csrf: "csrf-of-the-page" })).toEqual({ refused: LIVE_ACTION_WORDS.sortRefused });
    forwarder({ caseGone: true });
    expect(await askSort("rarity", "c-harbour", ws.graph, { csrf: "csrf-of-the-page" })).toEqual({ refused: LIVE_ACTION_WORDS.caseGone });
    expect(matrixOf(ws.graph).links.total).toBe(2);
  });

  it("GW23: the page service's own refusals (an anti-forgery check failed, a session ended) are said in its words, never as a missing right (GRAPH1 review)", async () => {
    const ws = storeOf(forty().slice(0, 3), chain(3));
    const answering = (status: number, detail: string) => {
      globalThis.fetch = (async () => new Response(JSON.stringify({ detail }), { status, headers: { "Content-Type": "application/json" } })) as typeof fetch;
    };
    answering(403, CSRF_REFUSED);
    expect(await askSort("strength", "c-harbour", ws.graph, { csrf: "csrf-of-the-page" })).toEqual({ refused: CSRF_REFUSED });
    answering(401, SIGNED_OUT_WORDS);
    expect(await askSort("rarity", "c-harbour", ws.graph, { csrf: "csrf-of-the-page" })).toEqual({ refused: SIGNED_OUT_WORDS });
  });

  it("GW24: rarity past its cap says the route's words, and gives no rarity at all", async () => {
    forwarder({ rarityCap: 1 });
    const ws = storeOf(forty().slice(0, 4), chain(4));
    const answer = await askSort("rarity", "c-harbour", ws.graph, { csrf: "csrf-of-the-page" });
    expect(answer).toEqual({ refused: "There are too many pairs in this view to work out rarity; narrow the view or save a smaller one first." });
  });

  it("GW25: a sort asked, then three deltas: one call; a link that arrives after has no figure until the sort is asked again", async () => {
    const asked = forwarder({ strengths: { e0: 0.5, e1: 0.4 } });
    const ws = storeOf(forty().slice(0, 3), chain(3));
    const sorts = sortController("c-harbour", { csrf: "csrf-of-the-page" });
    await sorts.ask("strength", ws.graph);
    for (let seq = 2; seq <= 4; seq += 1) ws.store.getState().applyDelta({ seq, op: "add", nodes: [node(`late${seq}`)], edges: [edge(`late-e${seq}`, "n00", `late${seq}`)] } as never);
    expect(asked).toHaveLength(1);
    const rows = matrixOf(ws.graph, { linkSort: "strength", linkOrder: "descending" }, sorts.values()).links.rows;
    expect(rows.filter((r) => r.cells.at(-1) === "No figure")).toHaveLength(3);
    await sorts.ask("strength", ws.graph);
    expect(asked).toHaveLength(2);
  });

  it("GW26: the registry's comment names the pointer's gestures as exempt, and keyboard zoom as registered", () => {
    const registry = read(CORE, "packages", "glass-shared", "src", "keyboard", "actionRegistry.ts");
    expect(registry).not.toContain("Pan, zoom and lasso are deliberately absent");
    expect(registry).toContain("Panning, zooming and lassoing with the pointer are deliberately absent");
    expect(registry).toContain("zoom by keyboard is registered (`zoom-in-and-out-by-keyboard`)");
  });
});
