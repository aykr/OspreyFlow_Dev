// Keyboard-only walkthrough harness — `spec/02_GLASS_FRONTEND.md` §6's
// accessibility floor ("Every canvas action reachable by keyboard"),
// This phase's exit criterion ("Keyboard navigation
// reaches every canvas action"). A small, real graph (not the 50k perf
// fixture — this test is about reachability, not scale) rendered with
// `GlassCanvas` alone, exposing `window.__KEYBOARD__` so
// `keyboard.spec.ts` can observe focus/selection state it has no other
// way to reach, and a real `expand` network call `keyboard.spec.ts`
// intercepts via `page.route` rather than this harness faking it.
import { createRoot } from "react-dom/client";
import { createRef, StrictMode, useEffect, useState } from "react";

import "../../../packages/design/tokens.css";
import { applyHarnessBrand } from "./brandHarness";
import {
  applyTheme,
  createWorkingSet,
  OntologyRegistry,
  bringFactIntoView,
  saveView,
} from "@ospreyflow/glass-shared";
import "../../../packages/design/primitives.css";
import { GlassCanvas, type GlassCanvasHandle } from "../src/canvas/GlassCanvas";
import { SelectionList } from "../src/inspector/SelectionList";
import { createCrossFilterStore } from "../src/crossfilter/store";
import type { AnswerIds } from "../src/questions/AnswerActions";
import { showAnswerOnCanvas } from "../src/questions/showAnswer";
import { QuestionsPanel } from "../src/questions/QuestionsPanel";
import { AskPage } from "../src/questions/AskPage";
import { useAskPage } from "../src/questions/useAskPage";
import { Timeline } from "../src/timeline/Timeline";
import { BatchExpansion } from "../src/workingset/BatchExpansion";
import type { BatchExpansionRequest } from "@ospreyflow/glass-shared";
import { loadLookFaces } from "./lookFaces";
import { ResolutionThresholdControl } from "../src/resolution/ThresholdControl";
import type { OntologySchema, Node, Edge } from "../../../packages/schemas/generated";

declare global {
  interface Window {
    __KEYBOARD__?: {
      /** `?strictness=1`: what the Match strictness control announced, as App's Toast would say it. */
      strictnessSaid?: string;
      focused: string | null;
      selection: string[];
      viewMessagesNodeId: string | null;
      selectedEdge: string | null;
      /** What the canvas said last (*Show all on graph*'s notice, v0.6.0 #5). */
      said?: string;
      /** The last link-menu entry that hands over to the Inspector (ADR-080): which link and what. */
      linkAction: { edgeId: string; action: string } | null;
      /** The view the canvas said the selection was saved as (ADR-144 decision 4). */
      savedView: string | null;
      /** The view the selection was saved as so the model could be asked about it in it (ADR-098,
       * ADR-144 decision 4). */
      askedIn: string | null;
      /** The Document the canvas asked to open to read (ADR-092). */
      openedDocument: string | null;
      /** The node whose menu asked for the Inspector's Picture part (ADR-105 Amendment 1). */
      pictureRequested?: string | null;
      /** An expansion the cap refused, its *Save a smaller view* chosen (spec/00 §4): the figure handed up. */
      savedSmallerView?: { would_be: number; cap: number; subject: string | undefined } | null;
      /** At `?batch=1`, what *Run as a batch job* handed up (ADR-151's slot, case-b's handler). */
      batchRequested?: { nodeId: string; edgeType: string | null; depth: number; would_be: number } | null;
      /** At `?batch=panel`, the view the batch job's panel opened as its result (ADR-151, case-b's). */
      batchViewOpened?: string | null;
    };
    __CANVAS__?: {
      rendererSettings: () => Record<string, unknown> | null;
      /** The reducers' calls since the renderer was made, and the view's size (WS4b-speed Q2). */
      reducerCalls: () => { nodes: number; edges: number; order: number; size: number } | null;
      /** The reducers' dependency the live renderer holds (Sigma's private fields; WS4b-speed Q2). */
      reducerDependencies: () => { nodes: unknown; edges: unknown } | null;
      /** The node Sigma's picking has the pointer on now. */
      pointedNode: () => string | null;
      /** The radius a node is drawn at now, in screen pixels. */
      drawnRadiusOf: (nodeId: string) => number | null;
      /** Which side of a node its label is drawn on now. */
      labelSideOf: (nodeId: string) => "left" | "right" | null;
      /** Chooses a link as the keyboard does (or none), as the Inspector's list and the link walk do. */
      selectLink: (edgeId: string | null) => void;
      linksOnly: (on: boolean) => void;
      viewportPositionOf: (nodeId: string) => { x: number; y: number } | null;
      cameraState: () => { x: number; y: number; ratio: number } | null;
      zoomTo: (ratio: number) => void;
      /** Pans to a node and focuses it (ADR-093). */
      centreOn: (nodeId: string) => void;
      expandFrom: (nodeId: string, depth: number) => void;
      expandNode: (nodeId: string) => void;
      /** The name the canvas draws beside a node now; empty when it draws none. */
      labelOf: (nodeId: string) => string | null;
      /** Whether the canvas draws a link now (ADR-117: a type left out from the legend is not). */
      linkDrawn: (edgeId: string) => boolean | null;
      /** The fill colour stored on a node now, which is what the canvas paints it with. */
      nodeColour: (nodeId: string) => string | null;
      setTheme: (theme: "dark" | "light") => void;
      /** The picture stored on a node now (a data address of its shape and icon), which is what the canvas draws. */
      nodeImage: (nodeId: string) => string | null;
      /** Whether the working set holds this node now (ADR-092: an email put on the canvas). */
      hasNode: (nodeId: string) => boolean;
      /** Land a `reproject` delta, as the server sends when the resolution slider moves: each node
       * named takes the cluster id given. */
      reproject: (clusterIds: Record<string, string>) => void;
      /** Land a `remove` delta for one node, as when another reader's change takes it out. */
      removeNode?: (nodeId: string) => void;
      /** Land a `snapshot` of the working set without one node, as a resync does: the graph is cleared and drawn again. */
      resnapshotWithout?: (nodeId: string) => void;
      /** Gives the mounted canvas another working set holding the same nodes and links, as the Studio's *Preview
       * again* gives it a new `graph` (`NodePreview.tsx`): the canvas keeps its own state and remakes its renderer.
       * The other hooks here still read the first working set. */
      anotherWorkingSet?: () => void;
      /** Land an `add` of a copy of `fromId` under `newId`, as the case's stream does before an answer reaches
       * the canvas; returns the copy's body, to answer a route with. */
      landCopy?: (fromId: string, newId: string) => unknown;
      /** The cluster id the working set holds on a node now (ADR-124: what a manual link's answer
       * moved), or `null` when it holds none. */
      clusterOf: (nodeId: string) => string | null;
    };
    /** How many nodes are folded into Group Nodes now (ADR-066). */
    __GROUPED__?: number;
  }
}

const BASE_SCHEMA: OntologySchema = {
  version: 1,
  entity_types: [
    {
      name: "Person",
      pole_class: "person",
      channel: "indigo",
      shape: "circle",
      icon: "person",
      identifiers: [],
      // What the Labels control (ADR-076) offers for a person in the fixture.
      properties: [
        { name: "family_name", type: "string", indexed: true },
        { name: "given_names", type: "string", indexed: true },
      ],
    },
    // Phase 6a Stage 4 (B6): the only fixture data the "View messages" radial-menu item needs —
    // it is offered on `Endpoint`-type nodes specifically (`GlassCanvas.tsx`'s own condition).
    // ADR-128 Amendment 3: the neutral device drawing is the type's; a PIN account's kind draws a keypad.
    {
      name: "Endpoint",
      pole_class: "object",
      channel: "cyan",
      shape: "hexagon",
      icon: "device",
      icon_by_value: { property: "endpoint_kind", icons: { msisdn: "phone", handle: "keypad", account: "account" } },
      identifiers: [],
    },
  ],
  edge_types: [
    { name: "ASSOCIATE_OF", from: ["Person"], to: ["Person"], directed: false },
    { name: "USES", from: ["Person"], to: ["Endpoint"], directed: true },
    // ADR-105 Amendment 1: a Person may have a picture, so its menu offers Set picture….
    { name: "DEPICTS", from: ["Document"], to: ["Person"], directed: true },
  ],
};

function node(id: string, overrides: Partial<Node> = {}): Node {
  return {
    id,
    type: "Person",
    properties: { family_name: id },
    provenance: {
      state: "asserted",
      sources: [{ document_id: "fixture-doc", locator: "p.1", excerpt_hash: "a".repeat(64) }],
      first_seen: "2026-01-01T00:00:00Z",
    },
    handling: {
      classification: "OFFICIAL",
      handling_code: "P",
      originator: "unit-1",
      owning_unit: "unit-1",
    },
    audit: { created_at: "2026-01-01T00:00:00Z", created_by: "fixture" },
    ...overrides,
  };
}

function edge(id: string, source: string, target: string, type = "ASSOCIATE_OF"): Edge {
  return {
    id,
    type,
    source,
    target,
    provenance: {
      state: "asserted",
      sources: [{ document_id: "fixture-doc", locator: "p.1", excerpt_hash: "a".repeat(64) }],
      first_seen: "2026-01-01T00:00:00Z",
    },
    handling: {
      classification: "OFFICIAL",
      handling_code: "P",
      originator: "unit-1",
      owning_unit: "unit-1",
    },
    audit: { created_at: "2026-01-01T00:00:00Z", created_by: "fixture" },
  };
}

const canvasHandle = createRef<GlassCanvasHandle>();
window.__CANVAS__ = {
  rendererSettings: () => canvasHandle.current?.rendererSettings() ?? null,
  reducerCalls: () => canvasHandle.current?.reducerCalls() ?? null,
  reducerDependencies: () => canvasHandle.current?.reducerDependencies() ?? null,
  labelSideOf: (id) => canvasHandle.current?.labelSideOf(id) ?? null,
  pointedNode: () => canvasHandle.current?.pointedNode() ?? null,
  drawnRadiusOf: (id) => canvasHandle.current?.drawnRadiusOf(id) ?? null,
  selectLink: (id) => canvasHandle.current?.selectLink(id),
  linksOnly: (on) => canvasHandle.current?.linksOnly(on),
  viewportPositionOf: (id) => canvasHandle.current?.viewportPositionOf(id) ?? null,
  cameraState: () => canvasHandle.current?.cameraState() ?? null,
  zoomTo: (ratio) => canvasHandle.current?.zoomTo(ratio),
  centreOn: (id) => canvasHandle.current?.centreOn(id),
  expandFrom: (id, depth) => canvasHandle.current?.expandFrom(id, depth),
  expandNode: (id) => canvasHandle.current?.expandNode(id),
  labelOf: (id) => canvasHandle.current?.labelOf(id) ?? null,
  linkDrawn: (id) => canvasHandle.current?.linkDrawn(id) ?? null,
  nodeColour: (id) => (workingSet.graph.hasNode(id) ? (workingSet.graph.getNodeAttribute(id, "color") as string) : null),
  setTheme: (theme) => applyTheme(theme),
  nodeImage: (id) => (workingSet.graph.hasNode(id) ? (workingSet.graph.getNodeAttribute(id, "image") as string) : null),
  hasNode: (id) => workingSet.graph.hasNode(id),
  removeNode: (id) =>
    workingSet.store.getState().applyDelta({ seq: workingSet.store.getState().seq + 1, op: "remove", node_ids: [id] }),
  landCopy: (fromId, newId) => {
    const node = { ...workingSet.graph.getNodeAttribute(fromId, "data"), id: newId };
    workingSet.store.getState().applyDelta({ seq: workingSet.store.getState().seq + 1, op: "add", nodes: [node], edges: [] });
    return node;
  },
  resnapshotWithout: (id) => {
    const graph = workingSet.graph;
    const nodes = graph.filterNodes((n) => n !== id).map((n) => graph.getNodeAttribute(n, "data"));
    const edges = graph.filterEdges((_, __, source, target) => source !== id && target !== id).map((e) => graph.getEdgeAttribute(e, "data"));
    workingSet.store.getState().applyDelta({ seq: workingSet.store.getState().seq + 1, op: "snapshot", nodes, edges });
  },
  reproject: (clusterIds) =>
    workingSet.store.getState().applyDelta({
      seq: workingSet.store.getState().seq + 1,
      op: "reproject",
      reason: "keyboard fixture",
      affected_cluster_ids: clusterIds,
    }),
  clusterOf: (id) =>
    workingSet.graph.hasNode(id)
      ? (workingSet.graph.getNodeAttribute(id, "data").resolution?.cluster_id ?? null)
      : null,
};

window.__KEYBOARD__ = {
  focused: null,
  selection: [],
  viewMessagesNodeId: null,
  selectedEdge: null,
  linkAction: null,
  savedView: null,
  askedIn: null,
  openedDocument: null,
};

// `?fixture=same-as` is the link menu's fixture (ADR-080); every other fixture leaves `SAME_AS` out
// of the schema, so the node menu's items — and the Tab counts the walkthroughs rely on — stay put.
const wantsSameAs = new URLSearchParams(window.location.search).get("fixture") === "same-as";
const sameOrigin = new URLSearchParams(window.location.search).get("api") === "same-origin";
// `?fixture=link-style` is how links are drawn by basis (ADR-081): five pairs of people, each pair
// joined by one link of a type that is drawn a different way.
const wantsLinkStyle = new URLSearchParams(window.location.search).get("fixture") === "link-style";
/** `?last-change=…`: the toolbar's note, as App passes it (ADR-115 E6). */
const lastChange = new URLSearchParams(window.location.search).get("last-change");
const LINK_STYLE_TYPES: OntologySchema["edge_types"] = [
  { name: "KNOWS", from: ["Person"], to: ["Person"], directed: false, basis: "direct" },
  { name: "OWNS", from: ["Person"], to: ["Person"], directed: true, basis: "direct" },
  { name: "LIKELY_KNOWS", from: ["Person"], to: ["Person"], directed: false, basis: "probabilistic", colour: "jade" },
  { name: "LIKELY_OWNS", from: ["Person"], to: ["Person"], directed: true, basis: "probabilistic" },
  { name: "KNOWS_WELL", from: ["Person"], to: ["Person"], directed: false, basis: "direct", thickness: 5, colour: "rose" },
];
const SCHEMA: OntologySchema = wantsSameAs
  ? {
      ...BASE_SCHEMA,
      edge_types: [
        ...BASE_SCHEMA.edge_types,
        { name: "SAME_AS", from: ["Person"], to: ["Person"], directed: false },
      ],
    }
  : wantsLinkStyle
    ? { ...BASE_SCHEMA, edge_types: [...BASE_SCHEMA.edge_types, ...LINK_STYLE_TYPES] }
    : new URLSearchParams(window.location.search).get("fixture") === "emails"
      ? {
          // ADR-094: an address can hold content, so its menu offers Add files held by this….
          ...BASE_SCHEMA,
          edge_types: [
            ...BASE_SCHEMA.edge_types,
            { name: "HOLDS", from: ["Endpoint"], to: ["Document"], directed: true, basis: "direct" },
          ],
        }
      : BASE_SCHEMA;

// `?questions=1` puts the Questions panel beside the real canvas, wired as `App.tsx` wires it: a
// chosen `[G-n]` goes to the canvas through `bringFactIntoView` (ADR-129, rule 13), so
// `questions.spec.ts` proves the selection on the real canvas, not on a recording fake.
const wantsQuestions = new URLSearchParams(window.location.search).get("questions") === "1";
// `?questions=page`: the panel inside Ask & Chat's real page over the canvas, by App's own hook (ADR-145 Amendment 18):
// a marker leaves the page, brings its fact into view on the real canvas and puts focus on it.
// `?questions=drawer`: the same in Ask & Chat's drawer beside the canvas (ADR-145 Amendment 20): a marker or Show all
// keeps the drawer (the orchestrator's ruling R1), focus on the canvas; Escape from the canvas closes it.
const askForm = new URLSearchParams(window.location.search).get("questions");
const wantsAskPage = askForm === "page" || askForm === "drawer";

const workingSet = createWorkingSet();
const ontology = new OntologyRegistry(SCHEMA);

// A chain n0—n1—n2—n3: `graph.nodes()[0]` (Tab's keyboard entry point) is
// deterministically "n0", and it has exactly one neighbour ("n1"), so the
// arrow-walk assertion has one unambiguous correct answer.
//
// `n2`/`n3` additionally share a `resolution.cluster_id` (Phase 6a Stage 3) — the only fixture
// data needed for the radial menu's "Explain cluster" item to appear at all; it does not depend
// on a `SAME_AS`/`NOT_SAME_AS` edge existing, since `keyboard.spec.ts` mocks the `explain` network
// call rather than exercising a real backend, the same way the existing Enter/Space tests mock
// `expand`/`resolution/link`.
// `n4` is an `Endpoint`, reachable by walking one hop past `n3` (`USES`) — the only fixture data
// the "View messages" item needs to actually be reachable by keyboard, not merely present.
const nodes = [
  node("n0"),
  node("n1"),
  node("n2", { resolution: { cluster_id: "n2" } }),
  node("n3", { resolution: { cluster_id: "n2" } }),
  // ADR-128 Decision 4: a PIN account (`handle`), so it is drawn with the keypad, not the type's drawing.
  node("n4", { type: "Endpoint", properties: { value_normalised: "n4", endpoint_kind: "handle" } }),
  // **`n5` is deliberately disconnected — it has no edge to anything, ever.** Round 12d: every
  // other node here is on one chain, so arrow-walk (which follows `graph.neighbors`) can reach
  // all of them, and a walkthrough over this fixture could not tell whether the canvas had a
  // keyboard route to a *non-adjacent* node or merely to an adjacent one. It did not — which is
  // why `Explain cluster` and `Find paths to`, both gated on a two-node selection, were
  // mouse-only in practice for the case that actually matters: two entities found by identifier,
  // which is how an analyst reaches them and which leaves them unconnected until something is
  // expanded. `n5` is the fixture datum that makes that reachable-or-not question answerable.
  // Has given names, so a person's default label ("n5, Zed") differs from the one chosen in the
  // Labels control's keyboard case (ADR-076); every other fixture person has only a family name.
  node("n5", { properties: { family_name: "n5", given_names: "Zed" } }),
];
const edges = [
  edge("e0", "n0", "n1"),
  edge("e1", "n1", "n2"),
  edge("e2", "n2", "n3"),
  edge("e3", "n3", "n4", "USES"),
];
// `?fixture=communities` swaps the chain for two groups of five people, each a hub (`a0`, `b0`)
// with four others round it, joined by one link (a0—b0): what Communities (ADR-066) has to find,
// fold and open. A group is a wheel rather than every-person-to-every-person on purpose: a fully
// linked group of five is pulled into one point by the organic layout, which makes a test of where
// things are drawn meaningless.
const wantsCommunities = new URLSearchParams(window.location.search).get("fixture") === "communities";
if (wantsCommunities) {
  nodes.length = 0;
  edges.length = 0;
  for (const prefix of ["a", "b"]) {
    for (let i = 0; i < 5; i++) nodes.push(node(`${prefix}${i}`));
    for (let i = 1; i < 5; i++) edges.push(edge(`${prefix}0-${prefix}${i}`, `${prefix}0`, `${prefix}${i}`));
    for (let i = 1; i < 5; i++) {
      const next = i === 4 ? 1 : i + 1;
      edges.push(edge(`${prefix}${i}-${prefix}${next}`, `${prefix}${i}`, `${prefix}${next}`));
    }
  }
  edges.push(edge("bridge", "a0", "b0"));
}
// `?fixture=same-as` swaps the chain for three people the engine has matched as one (s0—s1—s2, both
// links SAME_AS, one cluster `s0`) and a fourth, `p0`, tied to s2 by an ordinary link: a same-as link
// to fold, and a link of another type to change.
if (wantsSameAs) {
  nodes.length = 0;
  edges.length = 0;
  for (const id of ["s0", "s1", "s2"]) nodes.push(node(id, { resolution: { cluster_id: "s0" } }));
  nodes.push(node("p0"));
  edges.push(edge("sa0", "s0", "s1", "SAME_AS"));
  edges.push(edge("sa1", "s1", "s2", "SAME_AS"));
  edges.push(edge("ln0", "s2", "p0"));
}
// `?fixture=emails` is ADR-092's: two email addresses, shaped as the Enron loader writes them
// (`endpoint_kind: "email"`), joined by one `COMMUNICATED_WITH` link `em0` that stands for two emails.
const wantsEmails = new URLSearchParams(window.location.search).get("fixture") === "emails";
if (wantsEmails) {
  nodes.length = 0;
  edges.length = 0;
  for (const id of ["ea", "eb"]) {
    nodes.push(
      node(id, {
        type: "Endpoint",
        properties: { value_raw: `${id}@enron.com`, value_normalised: `${id}@enron.com`, endpoint_kind: "email" },
      }),
    );
  }
  edges.push({ ...edge("em0", "ea", "eb", "COMMUNICATED_WITH"), occurrences: 2 });
  // One email already on the canvas as a Document (ADR-092), linked to its sender.
  nodes.push(node("email:ev-1", { type: "Document", properties: { title: "Dabhol" } }));
  edges.push(edge("email:ev-1:mentions:ea", "ea", "email:ev-1", "MENTIONED_IN"));
}
if (wantsLinkStyle) {
  nodes.length = 0;
  edges.length = 0;
  // One pair for each way a link is drawn; each pair is a link `<kind>-link` between `<kind>-a` and `<kind>-b`.
  // `marked` is a link of a Direct type (KNOWS) that carries its own probabilistic basis (ADR-081
  // step B): the link, not its type, decides that it is dotted.
  // ADR-097 step 2: `inferred` and `unresolved` are links of a Direct type whose provenance says so
  // (dashed, dotted); `light` and `heavy` differ only in weight.
  const kinds: Array<[string, string, "probabilistic" | undefined, Partial<Edge>?]> = [
    ["solid", "KNOWS", undefined],
    ["arrow", "OWNS", undefined],
    ["dotted", "LIKELY_KNOWS", undefined],
    ["dotted-arrow", "LIKELY_OWNS", undefined],
    ["thick", "KNOWS_WELL", undefined],
    ["marked", "KNOWS", "probabilistic"],
    ["inferred", "KNOWS", undefined, { provenance: { state: "inferred", sources: [], first_seen: "2026-01-01T00:00:00Z" } }],
    ["unresolved", "KNOWS", undefined, { provenance: { state: "unresolved", sources: [], first_seen: "2026-01-01T00:00:00Z" } }],
    ["light", "KNOWS", undefined, { weight: 0.05 }],
    ["heavy", "KNOWS", undefined, { weight: 0.95 }],
  ];
  // `&kind=dotted` loads that pair alone, which the canvas then fits to the whole screen, so its link is
  // long enough to read pixel by pixel.
  const only = new URLSearchParams(window.location.search).get("kind");
  for (const [kind, type, basis, extra] of kinds) {
    if (only && only !== kind) continue;
    nodes.push(node(`${kind}-a`), node(`${kind}-b`));
    const link = { ...edge(`${kind}-link`, `${kind}-a`, `${kind}-b`, type), ...extra };
    edges.push(basis ? { ...link, basis } : link);
  }
}
// `?fixture=large` (WS4b-speed, D282 Q4) is a view past ADR-119's size, which the canvas draws zoomed out as links
// between communities: 2,100 people in a ring, each linked to the next five (10,500 links, every degree 10), and a
// `hub` linked to eleven leaves `leaf0`..`leaf10` (degree 11, so the one node labelled at the structure band, which
// labels a large view's nodes of degree over 10 only). Link picking follows it (`canvas-link-picking.spec.ts`).
if (new URLSearchParams(window.location.search).get("fixture") === "large") {
  nodes.length = 0;
  edges.length = 0;
  const ring = 2100;
  for (let i = 0; i < ring; i++) nodes.push(node(`r${i}`));
  for (let i = 0; i < ring; i++) for (let k = 1; k <= 5; k++) edges.push(edge(`r${i}-${k}`, `r${i}`, `r${(i + k) % ring}`));
  nodes.push(node("hub"));
  for (let i = 0; i <= 10; i++) {
    nodes.push(node(`leaf${i}`));
    edges.push(edge(`hub-${i}`, "hub", `leaf${i}`));
  }
}
workingSet.store.getState().applyDelta({ seq: 1, op: "snapshot", nodes, edges });

await applyHarnessBrand();

const container = document.getElementById("root");
if (!container) throw new Error("#root not found");
// v0.6.1 glass-rows A (ADR-145 Amendment 19 decision 5): `?strictness=1` hands the canvas toolbar the real
// Match strictness control after Layout, as App does, its threshold read and set at the address the spec
// routes. `?width=1131` lays the canvas out that wide, so the toolbar's own width decides its words.
const wantsStrictness = new URLSearchParams(window.location.search).get("strictness") === "1";
const wantsWidth = Number(new URLSearchParams(window.location.search).get("width") ?? "");
if (wantsWidth > 0) {
  container.style.width = `${wantsWidth}px`;
  // Widths are measured in the product's own faces, as `src/main.tsx` loads them.
  await import("../src/design/fonts");
  // The look's own faces, never left to blank the page (`lookFaces.ts`).
  await loadLookFaces(["400", "600"]);
}

// `?fixture=lit` is ADR-128's (B3, select what is lit): the chain above with the real timeline under
// it, so a keyboard walkthrough can set a window by Set exact dates, run Select what is lit, and
// save what it selected as a view, as App does. The timeline's own reads are answered by the spec.
const wantsLit = new URLSearchParams(window.location.search).get("fixture") === "lit";
// `?lens=1`: the canvas showing an opened view (ADR-144 Amendment 2, a read-only lens), as App draws it.
const wantsLens = new URLSearchParams(window.location.search).get("lens") === "1";
const litStore = createCrossFilterStore("http://keyboard-test.invalid", "unused", "keyboard-fixture");

// `?judged=n1:2,n2:1` gives those nodes that many judgements, for the count drawn beside a node
// (ADR-070).
// `?degrees=n0:0,n1:1` marks those nodes with their degree from From (ADR-116), as Find connections does.
const degrees = new Map<string, number>(
  (new URLSearchParams(window.location.search).get("degrees") ?? "")
    .split(",")
    .filter(Boolean)
    .map((pair) => {
      const [id = "", degree = "0"] = pair.split(":");
      return [id, Number(degree)] as [string, number];
    }),
);
const judged = new Map<string, number>(
  (new URLSearchParams(window.location.search).get("judged") ?? "")
    .split(",")
    .filter(Boolean)
    .map((pair) => {
      const [id = "", count = "0"] = pair.split(":");
      return [id, Number(count)] as [string, number];
    }),
);

// `?batch=panel` (ADR-151, case-b's): *Run as a batch job* opens the real batch job's panel, as the App does
// (`App.tsx`'s onRunExpansionAsBatch), against the address the test routes (`keyboard/canvas-expand-cap.spec.ts`).
// The App's own hold on it, to its case and person and away from an open view, is proved in jsdom
// (`workingset/useBatchExpansion.test.ts`, `App.batchExpand.test.tsx`).
const wantsBatch = new URLSearchParams(window.location.search).get("batch");
let showBatchPanel: (request: BatchExpansionRequest) => void = () => undefined;
function HarnessBatchPanel() {
  const [asked, setAsked] = useState<{ request: BatchExpansionRequest; n: number } | null>(null);
  useEffect(() => {
    showBatchPanel = (request) => setAsked((current) => ({ request, n: (current?.n ?? 0) + 1 }));
  }, []);
  if (!asked) return null;
  return (
    <BatchExpansion
      key={asked.n}
      request={asked.request}
      apiBaseUrl="http://keyboard-test.invalid"
      bearerToken="unused"
      investigationId="keyboard-fixture"
      pollMs={100}
      onOpenView={async (viewId) => {
        window.__KEYBOARD__!.batchViewOpened = viewId;
        return null;
      }}
      onClose={() => setAsked(null)}
    />
  );
}

// ADR-093: the Inspector's selected list, wired to the canvas as App wires it.
function HarnessSelectionList() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    selectionListeners.add(setIds);
    return () => {
      selectionListeners.delete(setIds);
    };
  }, []);
  return (
    <SelectionList
      nodes={ids.filter((id) => workingSet.graph.hasNode(id)).map((id) => workingSet.graph.getNodeAttribute(id, "data"))}
      onCentre={(id) => canvasHandle.current?.centreOn(id)}
      onRemove={(id) => canvasHandle.current?.deselect(id)}
    />
  );
}
const selectionListeners = new Set<(ids: string[]) => void>();

// `?strict=1`: under React's StrictMode, as `src/main.tsx` mounts the App, so each effect runs, is
// cleaned up and runs again on mount, as in every dev build (the live tier's, DEMO_GUIDE.md §3.6's).
const Mount = new URLSearchParams(window.location.search).get("strict") === "1" ? StrictMode : "div";
const root = createRoot(container);
// The working set the canvas draws: the one above, until `anotherWorkingSet` hands it another.
let drawn = workingSet;
window.__CANVAS__.anotherWorkingSet = () => {
  drawn = createWorkingSet();
  drawn.store.getState().applyDelta({ seq: 1, op: "snapshot", nodes, edges });
  draw();
};
const draw = () => root.render(
  <Mount {...(Mount === "div" ? { style: { display: "contents" } } : {})}>
    <GlassCanvas
      lastChange={lastChange}
      toolbarAfterLayout={
        wantsStrictness ? (
          <ResolutionThresholdControl
            apiBaseUrl="http://keyboard-test.invalid"
            bearerToken="unused"
            investigationId="keyboard-fixture"
            store={workingSet.store}
            onChangeSummary={(said) => {
              window.__KEYBOARD__!.strictnessSaid = said;
            }}
          />
        ) : undefined
      }
      ref={canvasHandle}
      judgementCounts={judged}
      degreeMarks={degrees}
      graph={drawn.graph}
      store={drawn.store}
      ontology={ontology}
      edgeTypes={SCHEMA.edge_types}
      entityTypes={SCHEMA.entity_types}
      investigationId="keyboard-fixture"
      // `?api=same-origin` is the shape the deployed image builds with (`VITE_API_BASE_URL=""`,
      // nginx proxying `/v1`): an empty address meaning this origin, not a missing one.
      apiBaseUrl={sameOrigin ? "" : "http://keyboard-test.invalid"}
      bearerToken="unused"
      onFocusChange={(nodeId) => {
        window.__KEYBOARD__!.focused = nodeId;
      }}
      onSetPicture={(nodeId) => {
        window.__KEYBOARD__!.pictureRequested = nodeId;
      }}
      onSaveSmallerView={(refused, subject) => {
        window.__KEYBOARD__!.savedSmallerView = { would_be: refused.would_be, cap: refused.cap, subject };
      }}
      onRunExpansionAsBatch={
        wantsBatch === "1" || wantsBatch === "panel"
          ? (request) => {
              const { nodeId, edgeType, depth, refused } = request;
              window.__KEYBOARD__!.batchRequested = { nodeId, edgeType, depth, would_be: refused.would_be };
              if (wantsBatch === "panel") showBatchPanel(request);
            }
          : undefined
      }
      onSelectionChange={(ids) => {
        window.__KEYBOARD__!.selection = ids;
        for (const listener of selectionListeners) listener(ids);
      }}
      onEdgeSelect={(edge) => {
        window.__KEYBOARD__!.selectedEdge = edge ? edge.id : null;
      }}
      getEventsWindow={() =>
        wantsLit
          ? litStore.store.getState().window
          : wantsEmails
            ? { validFrom: "2001-05-01T00:00:00Z", validTo: "2001-05-31T00:00:00Z" }
            : null
      }
      onOpenDocument={(nodeId) => {
        window.__KEYBOARD__!.openedDocument = nodeId;
      }}
      onLinkAction={(edge, action) => {
        window.__KEYBOARD__!.linkAction = { edgeId: edge.id, action };
      }}
      onViewMessages={(nodeId) => {
        window.__KEYBOARD__!.viewMessagesNodeId = nodeId;
      }}
      lens={wantsLens}
      onViewSaved={(view) => {
        window.__KEYBOARD__!.savedView = view.id;
      }}
      onAskInView={(view) => {
        window.__KEYBOARD__!.askedIn = view.id;
      }}
      onGroupedCountChange={(count) => {
        window.__GROUPED__ = count;
      }}
    />
    {/* The Tab-trap fix's own proof needs a real next tab-stop after the canvas — nothing here
        before Phase 7 Stage 4, since the canvas's own onKeyDown used to intercept every Tab
        press regardless. */}
    <button id="after-canvas" data-harness-only="">After canvas</button>
    {wantsLit && (
      <div style={{ width: 900, height: 260 }}>
        <Timeline
          apiBaseUrl="http://keyboard-test.invalid"
          bearerToken="unused"
          investigationScope="keyboard-fixture"
          crossFilterStore={litStore}
          getNodeIds={() => workingSet.graph.nodes()}
          getEdgeIds={() => workingSet.graph.edges()}
          onSelectLit={() => {
            const { window, cells } = litStore.store.getState();
            if (window) void canvasHandle.current?.selectLit(window, cells);
          }}
        />
      </div>
    )}
    <HarnessSelectionList />
    {wantsBatch === "panel" && <HarnessBatchPanel />}
    {wantsAskPage && <AskPageOverCanvas />}
    {wantsQuestions && (
      <QuestionsPanel
        apiBaseUrl="http://keyboard-test.invalid"
        bearerToken="unused"
        investigationId="keyboard-fixture"
        onDelta={() => undefined}
        selection={{ nodeIds: [], linkIds: [] }}
        onSelectFacts={(citation) => {
          if (canvasHandle.current) bringFactIntoView(canvasHandle.current, citation);
        }}
        // v0.6.0 #5, as `App.tsx` wires them: the answer's items on the real canvas by id, and saved as a view.
        onShowAll={(ids) => void showAllOnCanvas(ids)}
        onSaveAsView={async (ids, name) => {
          const saved = await saveView("http://keyboard-test.invalid", "unused", "keyboard-fixture", { name, nodeIds: ids.nodeIds });
          return saved.ok ? null : saved.message;
        }}
      />
    )}
  </Mount>,
);
draw();

/** *Show all on graph*, as `App.tsx`'s `showAnswerOnGraph` draws it through `questions/showAnswer.ts`. */
function showAllOnCanvas(ids: AnswerIds) {
  return showAnswerOnCanvas({ apiBaseUrl: "http://keyboard-test.invalid", bearerToken: "unused", investigationId: "keyboard-fixture" }, ids, () =>
    canvasHandle.current
      ? {
          applyDelta: (delta) => workingSet.store.getState().applyDelta(delta),
          hasNode: (id) => workingSet.graph.hasNode(id),
          highlightNodes: (nodeIds) => canvasHandle.current?.highlightNodes(nodeIds),
          centreOn: (nodeId) => canvasHandle.current?.centreOn(nodeId),
          say: (words) => (window.__KEYBOARD__!.said = words),
        }
      : null,
  );
}

function AskPageOverCanvas() {
  // Open as the page (ADR-145 Amendment 20: the drawer expanded) or the drawer, by App's own hook.
  const ask = useAskPage(false, { leave: () => undefined }, askForm === "drawer" ? "drawer" : "page");
  if (!ask.open) return null;
  return (
    // The page fills the window over the canvas; the drawer places itself at its right, the canvas in reach.
    <div style={ask.expanded ? { position: "fixed", inset: 0 } : undefined}>
      <AskPage form={ask.expanded ? "page" : "drawer"} backLabel="Graph" onBack={ask.back} onDismiss={ask.dismiss} onExpand={ask.expand} onCollapse={ask.collapse}>
        <QuestionsPanel
          apiBaseUrl="http://keyboard-test.invalid"
          bearerToken="unused"
          investigationId="keyboard-fixture"
          onDelta={() => undefined}
          selection={{ nodeIds: [], linkIds: [] }}
          // As `App.tsx`'s: the page left (the drawer kept), the fact brought into view, focus on the canvas.
          onSelectFacts={(citation) =>
            ask.showOnGraph(() => {
              if (canvasHandle.current) bringFactIntoView(canvasHandle.current, citation);
            })
          }
          // As `App.tsx`'s `showAnswerOnGraph`: the page left, the items shown on the canvas, focus there.
          onShowAll={(ids) => ask.showOnGraph(() => void showAllOnCanvas(ids))}
        />
      </AskPage>
    </div>
  );
}

// a11y/every-harness.spec.ts (ADR-078 Amendment 1): the canvas's menu open, by the keyboard's own route — the
// canvas focused (n0 selected), then `\` on one node, or ArrowRight and Space first for two.
const wantsMenu = new URLSearchParams(window.location.search).get("menu");
if (wantsMenu === "node" || wantsMenu === "two") {
  const press = (target: HTMLElement, key: string) =>
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  const open = () => {
    const canvas = document.querySelector<HTMLElement>("[role='application'][aria-label='Network canvas']");
    if (!canvas) return void window.setTimeout(open, 50);
    canvas.focus();
    // One key per task, as a person presses them, so each is heard after the last one's render.
    const keys = wantsMenu === "two" ? ["ArrowRight", " ", "\\"] : ["\\"];
    keys.forEach((key, i) => window.setTimeout(() => press(canvas, key), 150 * (i + 1)));
  };
  open();
}
