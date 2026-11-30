// The pipeline canvas's layout (slice IS4g1): React's own cases for `pipelineLayout`, ported word for word with the module
// (`apps/workspace/src/ingest/dag/PipelineCanvas.test.tsx`, its `describe("pipelineLayout")`), and the owner's drawing.
import { describe, expect, it } from "vitest";

import { canvasLayout, pipelineLayout, type LayoutGraph } from "./pipelineLayout.js";

const CHAIN: LayoutGraph & { nodes: { id: string; kind: string; label: string; config: Record<string, unknown> }[] } = {
  nodes: [
    { id: "domain", kind: "domain_model", label: "Domain model", config: { pack: "pole" } },
    { id: "source", kind: "source", label: "Carrier B phone records", config: { connector_profile: "cell-site-csv", source_location: "uploaded/carrier-b.csv" } },
    { id: "profile", kind: "profile", label: "Profile", config: {} },
    { id: "map", kind: "map", label: "Map", config: {} },
    { id: "load", kind: "load", label: "Load", config: { dataset_id: "ds-1" } },
  ],
  edges: [
    { source: "domain", target: "source" },
    { source: "source", target: "profile" },
    { source: "profile", target: "map" },
    { source: "map", target: "load" },
  ],
};

describe("pipelineLayout", () => {
  it("places each stage one column right of everything that feeds it", () => {
    const placed = Object.fromEntries(pipelineLayout(CHAIN).map((p) => [p.id, p.column]));
    expect(placed).toEqual({ domain: 0, source: 1, profile: 2, map: 3, load: 4 });
  });

  it("gives parallel branches their own rows in one column", () => {
    const branched: LayoutGraph = {
      nodes: [...(CHAIN.nodes ?? []), { id: "source2", kind: "source" }],
      edges: [...(CHAIN.edges ?? []), { source: "domain", target: "source2" }],
    };
    const placed = pipelineLayout(branched);
    const inColumnOne = placed.filter((p) => p.column === 1).map((p) => p.row);
    expect(inColumnOne.sort()).toEqual([0, 1]);
  });
});

// "Supplier orders" as the owner drew it: two sources, a Join, a Filter, two items and the link between them, then the load.
const ORDERS: LayoutGraph = {
  nodes: [
    { id: "domain", kind: "domain_model" },
    { id: "orders", kind: "source" },
    { id: "suppliers", kind: "source" },
    { id: "profile", kind: "profile" },
    { id: "join", kind: "join" },
    { id: "filter", kind: "filter" },
    { id: "map", kind: "map" },
    { id: "load", kind: "load" },
  ],
  edges: [
    { source: "domain", target: "orders" },
    { source: "domain", target: "suppliers" },
    { source: "orders", target: "profile" },
    { source: "profile", target: "join" },
    { source: "suppliers", target: "join" },
    { source: "join", target: "filter" },
    { source: "filter", target: "map" },
    { source: "map", target: "load" },
  ],
};
const TEMPLATE = { entities: [{ ref: "org" }, { ref: "delivery" }], edges: [{ from: "delivery", to: "org" }] };

describe("canvasLayout: the owner's drawing", () => {
  it("draws sources, Join, Filter, items and the link in five columns, then the end box", () => {
    const { boxes, columns } = canvasLayout(ORDERS, TEMPLATE);
    const at = Object.fromEntries(boxes.map((b) => [b.key, b.column]));
    expect(at).toEqual({ "step:orders": 0, "step:suppliers": 0, "step:join": 1, "step:filter": 2, "item:1": 3, "item:2": 3, "link:1": 4, "end:load": 5 });
    expect(columns).toEqual(6);
  });

  it("folds out the domain root, the profile and the map, and runs their lines past them", () => {
    const { boxes, lines } = canvasLayout(ORDERS, TEMPLATE);
    expect(boxes.some((b) => ["domain_model", "profile", "map"].includes(b.nodeKind))).toBe(false);
    expect(lines).toContainEqual({ from: "step:orders", to: "step:join" });
  });

  it("draws the one table every target reads as the line from the last step into each item, and each link from its two items", () => {
    const { lines } = canvasLayout(ORDERS, TEMPLATE);
    expect(lines.filter((l) => l.to.startsWith("item:"))).toEqual([
      { from: "step:filter", to: "item:1" },
      { from: "step:filter", to: "item:2" },
    ]);
    expect(lines.filter((l) => l.to === "link:1").map((l) => l.from).sort()).toEqual(["item:1", "item:2"]);
    expect(lines.filter((l) => l.to === "end:load")).toEqual([{ from: "link:1", to: "end:load" }]);
    // No line is drawn twice.
    expect(new Set(lines.map((l) => `${l.from}>${l.to}`)).size).toBe(lines.length);
  });

  it("with no step, every source is the table; with no target, the last step feeds the end", () => {
    const plain = canvasLayout(CHAIN, null);
    expect(plain.boxes.map((b) => b.key)).toEqual(["step:source", "end:load"]);
    expect(plain.lines).toEqual([{ from: "step:source", to: "end:load" }]);
  });
});
