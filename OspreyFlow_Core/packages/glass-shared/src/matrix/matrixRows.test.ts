// The Matrix view's rows (`02_GLASS_FRONTEND.md` §6, §2 rule 1; GDS remediation plan item A1): the
// working set as the canvas holds it, one row per node and one per link, read from the same
// graphology instance and nothing else.
import { describe, expect, it } from "vitest";

import type { Edge, Node } from "../../../schemas/generated";
import { defaultLabel } from "../canvas/defaultLabel";
import { createWorkingSet } from "../workingset/store";
import {
  PAGE_SIZE,
  entityRows,
  entityRowsOf,
  linkRows,
  linkRowsOf,
  pageContaining,
  pageOf,
  provenanceText,
  sortRows,
} from "./matrixRows";

// Moved with `matrixRows.ts` from the workspace (slice GG2d). The workspace's own fixtures (`apps/workspace/src/testing/fixtures.ts`)
// and its canvas's `nodeLabel` are the workspace's, so the two node and link makers are written here as they are there, and the rows
// are named by the shared default label, the label the workspace's `nodeLabel` falls back to with no choice made.
const nodeLabel = defaultLabel;

function makeNode(id: string, overrides: Partial<Node> = {}): Node {
  return {
    id,
    type: "Person",
    provenance: { state: "asserted", sources: [{ document_id: "doc-1", locator: "p.1", excerpt_hash: "a".repeat(64) }], first_seen: "2026-01-01T00:00:00Z" },
    handling: { classification: "OFFICIAL", handling_code: "P", originator: "unit-1", owning_unit: "unit-1" },
    audit: { created_at: "2026-01-01T00:00:00Z", created_by: "loader-1" },
    ...overrides,
  };
}

function makeEdge(id: string, source: string, target: string, overrides: Partial<Edge> = {}): Edge {
  return {
    id,
    type: "ASSOCIATE_OF",
    source,
    target,
    provenance: { state: "asserted", sources: [{ document_id: "doc-1", locator: "p.1", excerpt_hash: "a".repeat(64) }], first_seen: "2026-01-01T00:00:00Z" },
    handling: { classification: "OFFICIAL", handling_code: "P", originator: "unit-1", owning_unit: "unit-1" },
    audit: { created_at: "2026-01-01T00:00:00Z", created_by: "loader-1" },
    ...overrides,
  };
}

function fixture() {
  const ws = createWorkingSet();
  ws.store.getState().applyDelta({
    seq: 1,
    op: "snapshot",
    withheld: true,
    nodes: [
      makeNode("p1", { properties: { family_name: "OKAFOR", given_names: "Callum" } }),
      makeNode("p2", { properties: { family_name: "ADEYEMI", given_names: "Tola" } }),
      makeNode("p3", {
        properties: { family_name: "BRENNAN" },
        provenance: { state: "inferred", sources: [], first_seen: "2026-01-01T00:00:00Z" },
        handling: { classification: "SECRET", handling_code: "P", originator: "u", owning_unit: "u" },
      }),
      makeNode("e1", { type: "Endpoint", properties: { value_normalised: "+447700900123" } }),
    ],
    edges: [
      makeEdge("l1", "p1", "p2"),
      makeEdge("l2", "p1", "e1", {
        type: "USES",
        provenance: { state: "inferred", sources: [], first_seen: "2026-01-01T00:00:00Z" },
      }),
      makeEdge("l3", "p1", "p3"),
    ],
  });
  return ws;
}

describe("the Matrix view's entity rows", () => {
  it("has one row per node in the working set, named as the canvas names it", () => {
    const ws = fixture();
    const rows = entityRows(ws.graph, nodeLabel);
    expect(rows.map((r) => r.id).sort()).toEqual(["e1", "p1", "p2", "p3"]);
    for (const row of rows) {
      expect(row.name).toBe(nodeLabel(ws.graph.getNodeAttribute(row.id, "data")));
    }
    expect(rows.find((r) => r.id === "p1")?.name).toBe("OKAFOR, Callum");
  });

  it("gives each its type, its own marking, its provenance and its links in view", () => {
    const rows = entityRows(fixture().graph, nodeLabel);
    const okafor = rows.find((r) => r.id === "p1")!;
    expect(okafor).toMatchObject({ type: "Person", marking: "OFFICIAL", provenance: "asserted", links: 3 });
    const brennan = rows.find((r) => r.id === "p3")!;
    expect(brennan).toMatchObject({ marking: "SECRET", provenance: "inferred", links: 1 });
  });

  it("says inferred in words, never only by a stroke (rule 5)", () => {
    expect(provenanceText("inferred")).toBe("Inferred");
    expect(provenanceText("asserted")).toBe("Asserted");
    expect(provenanceText("unresolved")).toBe("Unresolved");
  });

  it("marks a node the cross-filter dims, and keeps it (§2 rule 2: filters dim, they do not remove)", () => {
    const rows = entityRows(fixture().graph, nodeLabel, new Set(["p2"]));
    expect(rows).toHaveLength(4);
    expect(rows.find((r) => r.id === "p2")?.dimmed).toBe(true);
    expect(rows.find((r) => r.id === "p1")?.dimmed).toBe(false);
  });

  it("never shows a node the working set does not hold: removed, it is gone from the rows", () => {
    const ws = fixture();
    ws.store.getState().applyDelta({ seq: 2, op: "remove", node_ids: ["p3"] });
    const rows = entityRows(ws.graph, nodeLabel);
    expect(rows.map((r) => r.id)).not.toContain("p3");
    // Its link went with it, and the count of links in view says so.
    expect(rows.find((r) => r.id === "p1")?.links).toBe(2);
    expect(linkRows(ws.graph, [], nodeLabel).map((r) => r.id)).not.toContain("l3");
  });

  it("carries no number about what is withheld: a row is only what the reader's view holds", () => {
    const ws = fixture();
    expect(ws.store.getState().withheld).toBe(true);
    const rows = entityRows(ws.graph, nodeLabel);
    expect(rows).toHaveLength(ws.graph.order);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(["dimmed", "id", "links", "marking", "name", "provenance", "type"]);
    }
  });
});

describe("the Matrix view's link rows", () => {
  it("has one row per link, read by its type's label and its ends' names", () => {
    const rows = linkRows(fixture().graph, [{ name: "USES", label: "Uses" }], nodeLabel);
    expect(rows).toHaveLength(3);
    const uses = rows.find((r) => r.id === "l2")!;
    expect(uses).toMatchObject({
      type: "Uses",
      from: "OKAFOR, Callum",
      fromId: "p1",
      to: "+447700900123",
      toId: "e1",
      provenance: "inferred",
      marking: "OFFICIAL",
      dimmed: false,
    });
    expect(rows.find((r) => r.id === "l1")?.type).toBe("Associate of");
  });

  it("marks a link the cross-filter dims", () => {
    const rows = linkRows(fixture().graph, [], nodeLabel, new Set(["l1"]));
    expect(rows.find((r) => r.id === "l1")?.dimmed).toBe(true);
  });
});

describe("sorting and paging", () => {
  it("sorts by a column either way, numbers as numbers, names as a person reads them", () => {
    const rows = entityRows(fixture().graph, nodeLabel);
    expect(sortRows(rows, "name", "ascending").map((r) => r.id)).toEqual(["e1", "p2", "p3", "p1"]);
    expect(sortRows(rows, "name", "descending").map((r) => r.id)).toEqual(["p1", "p3", "p2", "e1"]);
    expect(sortRows(rows, "links", "descending")[0]?.id).toBe("p1");
    // Ties keep a fixed order (by name), so a re-sort never shuffles rows.
    expect(sortRows(rows, "links", "ascending").map((r) => r.id)).toEqual(["e1", "p2", "p3", "p1"]);
  });

  it("pages a long view and says which rows are shown — never a silent cut (rule 2)", () => {
    const rows = Array.from({ length: 250 }, (_, i) => ({ id: `n${i}` }));
    const first = pageOf(rows, 0);
    expect(PAGE_SIZE).toBe(100);
    expect(first).toMatchObject({ page: 0, pages: 3, first: 1, last: 100, total: 250 });
    expect(first.rows).toHaveLength(100);
    const last = pageOf(rows, 2);
    expect(last).toMatchObject({ first: 201, last: 250, total: 250 });
    expect(last.rows).toHaveLength(50);
    // Every row is on exactly one page.
    const seen = [0, 1, 2].flatMap((p) => pageOf(rows, p).rows.map((r) => r.id));
    expect(new Set(seen).size).toBe(250);
    // A page past the end shows the last one.
    expect(pageOf(rows, 9).page).toBe(2);
    expect(pageOf([], 0)).toMatchObject({ page: 0, pages: 1, first: 0, last: 0, total: 0 });
  });

  it("finds the page a row is on, so a selection made on the canvas is shown", () => {
    const rows = Array.from({ length: 250 }, (_, i) => ({ id: `n${i}` }));
    expect(pageContaining(rows, "n0")).toBe(0);
    expect(pageContaining(rows, "n150")).toBe(1);
    expect(pageContaining(rows, "missing")).toBeNull();
  });
});

// ADR-139 decision 6: the link table sorts by connection strength and by its ends' rarity; a link
// not worked out sorts below every one that is, either way round from the bottom.
describe("ADR-139's strength and rarity columns", () => {
  const rows = [
    { id: "l1", from: "A", strength: 0.4, rarity: 2.1 },
    { id: "l2", from: "B", strength: 0.9, rarity: null },
    { id: "l3", from: "C", strength: null, rarity: 0.3 },
  ];

  it("sorts by strength, most first, with an unknown strength last", () => {
    expect(sortRows(rows, "strength", "descending").map((r) => r.id)).toEqual(["l2", "l1", "l3"]);
    expect(sortRows(rows, "strength", "ascending").map((r) => r.id)).toEqual(["l3", "l1", "l2"]);
  });

  it("carries each link's strength and rarity from what was worked out, and null for the rest", () => {
    const { graph, store } = createWorkingSet();
    store.getState().applyDelta({
      seq: 1,
      op: "snapshot",
      nodes: [makeNode("p1"), makeNode("p2"), makeNode("p3")],
      edges: [makeEdge("ab", "p1", "p2"), makeEdge("bc", "p2", "p3")],
    });
    const found = linkRows(graph, [], nodeLabel, new Set(), { strength: { ab: 0.62 }, rarity: { bc: 1.8 } });
    const byId = Object.fromEntries(found.map((r) => [r.id, [r.strength, r.rarity]]));
    expect(byId).toEqual({ ab: [0.62, null], bc: [null, 1.8] });
  });

  it("sorts by rarity, rarest first", () => {
    expect(sortRows(rows, "rarity", "descending").map((r) => r.id)).toEqual(["l1", "l3", "l2"]);
  });
});

// Slice GG2d: the saved view page builds its rows from the view's own lists. One row shape for both, so the lists give the graph's rows.
describe("rows from lists are the graph's rows", () => {
  it("gives the same entities and links, in the same order, as the working set's graph of the same nodes and links", () => {
    const ws = fixture();
    const nodes = ws.graph.mapNodes((_id, attributes) => attributes.data);
    const edges = ws.graph.mapEdges((_id, attributes) => attributes.data);
    expect(entityRowsOf(nodes, edges, nodeLabel)).toEqual(entityRows(ws.graph, nodeLabel));
    expect(linkRowsOf(nodes, edges, [{ name: "USES", label: "Uses" }], nodeLabel)).toEqual(linkRows(ws.graph, [{ name: "USES", label: "Uses" }], nodeLabel));
    // A self-linked node counts the link once, as the graph does; a link with an end not held is neither counted nor a row.
    const self = makeEdge("self", "p1", "p1");
    const stray = makeEdge("stray", "p1", "missing");
    expect(entityRowsOf(nodes, [...edges, self, stray], nodeLabel).find((r) => r.id === "p1")?.links).toBe(
      (entityRows(ws.graph, nodeLabel).find((r) => r.id === "p1")?.links ?? 0) + 1,
    );
    expect(linkRowsOf(nodes, [stray], [], nodeLabel)).toEqual([]);
  });
});
