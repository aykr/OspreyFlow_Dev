// React's own cases for the pipeline editor's pure edits, ported with the module (slice IS4c1): `pipelineGraphEdit.test.ts` and
// `stagingSteps.test.ts` in `apps/workspace/src/ingest/dag/`, word for word but for their imports. A case dropped here, or one
// that differs from React's, is what `tests/glass_trees/test_govuk_pipeline_editing_scenario.py` (PE14) finds.
import { describe, expect, it } from "vitest";

import FIXTURE from "../../../../apps/workspace/keyboard/fixtures/visits_and_contacts_pipeline.json";
import { addExtractAfter, addItem, addLink, addSourceChain, addStagingStep, connectNodes, linkTypesBetween, removeItem, removeNode, removeStagingStep, renameItem, rewireStaging, stepInputs, tablesFor, withStepRecord, writesSomething, type PipelineGraph, type RowTemplate, type StagingKind } from "./pipelineEdit.js";

const CHAIN: PipelineGraph = {
  nodes: [
    { id: "domain", kind: "domain_model", label: "Domain model", config: { pack: "pole" } },
    { id: "source", kind: "source", label: "S", config: {} },
    { id: "profile", kind: "profile", label: "P", config: {} },
    { id: "map", kind: "map", label: "M", config: {} },
    { id: "load", kind: "load", label: "L", config: {} },
  ],
  edges: [
    { source: "domain", target: "source" },
    { source: "source", target: "profile" },
    { source: "profile", target: "map" },
    { source: "map", target: "load" },
  ],
};

describe("addSourceChain", () => {
  it("appends a whole source→profile→map→load branch wired to the domain", () => {
    const grown = addSourceChain(CHAIN, "Subscriber list");
    expect(grown.nodes).toHaveLength(9);
    expect(CHAIN.nodes).toHaveLength(5); // never mutated
    const added = grown.nodes!.filter((n) => !CHAIN.nodes!.some((o) => o.id === n.id));
    expect(added.map((n) => n.kind)).toEqual(["source", "profile", "map", "load"]);
    const ids = grown.nodes!.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    const newSource = added[0]!;
    expect(grown.edges).toContainEqual({ source: "domain", target: newSource.id });
    expect(newSource.label).toBe("Subscriber list");
  });
});

describe("addExtractAfter", () => {
  it("hangs an extract and its own load off a map node", () => {
    const grown = addExtractAfter(CHAIN, "map");
    const added = grown.nodes!.filter((n) => !CHAIN.nodes!.some((o) => o.id === n.id));
    expect(added.map((n) => n.kind)).toEqual(["extract", "load"]);
    expect(grown.edges).toContainEqual({ source: "map", target: added[0]!.id });
    expect(grown.edges).toContainEqual({ source: added[0]!.id, target: added[1]!.id });
  });
});

describe("removeNode", () => {
  it("removes the node and every edge that names it", () => {
    const grown = addExtractAfter(CHAIN, "map");
    const extract = grown.nodes!.find((n) => n.kind === "extract")!;
    const shrunk = removeNode(grown, extract.id);
    expect(shrunk.nodes!.some((n) => n.id === extract.id)).toBe(false);
    expect(shrunk.edges!.some((e) => e.source === extract.id || e.target === extract.id)).toBe(false);
  });
});

describe("connectNodes", () => {
  it("adds one edge and never a duplicate", () => {
    const once = connectNodes(CHAIN, "map", "load");
    expect(once.edges).toHaveLength(CHAIN.edges!.length);
    const grown = addSourceChain(CHAIN, "Second");
    const newMap = grown.nodes!.filter((n) => n.kind === "map").at(-1)!;
    const connected = connectNodes(grown, "source", newMap.id);
    expect(connected.edges).toContainEqual({ source: "source", target: newMap.id });
  });
});

const base = FIXTURE.base as PipelineGraph;
const built = FIXTURE.pipeline as PipelineGraph;
const edgeSet = (g: PipelineGraph) => new Set((g.edges ?? []).map((e) => `${e.source}→${e.target}`));

function buildByEdits(): PipelineGraph {
  let graph = base;
  let after: string | null = "visit_bookings";
  for (const step of (built.nodes ?? []).filter((n) => ["lookup", "join", "derive"].includes(n.kind))) {
    const added = addStagingStep(graph, step.kind as StagingKind, after);
    // The drawer names the step and sets its record; ids are the recipe's own here.
    graph = {
      nodes: (added.graph.nodes ?? []).map((n) => (n.id === added.id ? { ...n, id: step.id } : n)),
      edges: (added.graph.edges ?? []).map((e) => ({
        source: e.source === added.id ? step.id : e.source,
        target: e.target === added.id ? step.id : e.target,
      })),
    };
    graph = withStepRecord(graph, step.id, step.config ?? {}, step.label);
    after = step.id;
  }
  return graph;
}

describe("staging steps as pipeline nodes", () => {
  it("builds by the Glass's own edits the pipeline the server builds", () => {
    const graph = buildByEdits();
    expect(edgeSet(graph)).toEqual(edgeSet(built));
    const steps = (g: PipelineGraph) => (g.nodes ?? []).filter((n) => !["domain_model", "source", "map", "load"].includes(n.kind));
    expect(steps(graph)).toEqual(steps(built));
  });

  it("reads a step's tables from its record", () => {
    const join = (built.nodes ?? []).find((n) => n.id === "with_owner")!;
    expect(stepInputs(join)).toEqual(["with_establishment", "number_owners"]);
  });

  it("offers a step only tables not fed by it", () => {
    expect(tablesFor(built, "with_establishment").sort()).toEqual(["number_owners", "visit_bookings"]);
    expect(tablesFor(built, "titled").sort()).toEqual(["number_owners", "visit_bookings", "with_establishment", "with_owner"]);
  });

  it("names a new step by its kind, lower case, as a recipe's step id must be", () => {
    const { graph, id } = addStagingStep(built, "lookup", "titled");
    expect(id).toBe("lookup");
    expect(addStagingStep(graph, "lookup", id).id).toBe("lookup_2");
    expect(edgeSet(graph)).toContain("lookup→map");
    expect(edgeSet(graph)).not.toContain("titled→map");
  });

  it("gives Map back its source when the last step goes", () => {
    let graph = built;
    for (const id of ["titled", "with_owner", "with_establishment"]) graph = removeStagingStep(graph, id);
    expect(edgeSet(graph)).toContain("visit_bookings→map");
    expect(edgeSet(rewireStaging(graph))).toEqual(edgeSet(graph));
  });
});

// The targets' edits (slice IS4c3), and React's `edgeTypesForEndpoints` rule, ported as `linkTypesBetween`.
describe("targets: items and links of the row template", () => {
  const EDGES = [
    { name: "SUPPLIES", from: ["Organisation"], to: ["Depot"] },
    { name: "MENTIONED_IN", from: ["*"], to: ["Document"] },
    { name: "SAME_AS", from: ["*"], to: ["*"], system: true },
    { name: "HELD_BY", from: ["Organisation"], to: ["Depot"], system: true },
    { name: "LIKELY_SAME", from: ["Organisation"], to: ["Depot"], basis: "probabilistic" as const },
  ];
  it("offers only the link types the ontology allows between two types, never a system or probabilistic one", () => {
    expect(linkTypesBetween(EDGES, "Organisation", "Depot").map((t) => t.name)).toEqual(["SUPPLIES"]);
    expect(linkTypesBetween(EDGES, "Depot", "Document").map((t) => t.name)).toEqual(["MENTIONED_IN"]);
    expect(linkTypesBetween(EDGES, "Depot", "Organisation")).toEqual([]);
  });
  it("mints a ref from the type, adds an item with no choice made for the person, and carries links' ends on a rename", () => {
    let t: RowTemplate = { entities: [], edges: [] };
    expect(writesSomething(t)).toBe(false);
    const org = addItem(t, "Organisation", "organisation");
    expect(org.ref).toBe("organisation");
    expect(org.template.entities[0]?.on_match).toBeUndefined();
    const depot = addItem(org.template, "Depot", "location");
    t = addLink(depot.template, "SUPPLIES", org.ref, depot.ref);
    expect(writesSomething(t)).toBe(true);
    expect(addItem(t, "Organisation", "organisation").ref).toBe("organisation_2");
    expect(renameItem(t, "organisation", "depot")).toBeNull();
    const renamed = renameItem(t, "organisation", "supplier") as RowTemplate;
    expect(renamed.edges[0]).toMatchObject({ from: "supplier", to: "depot" });
    expect(removeItem(renamed, "supplier")).toEqual({ entities: [renamed.entities[1]], edges: [] });
  });
});
