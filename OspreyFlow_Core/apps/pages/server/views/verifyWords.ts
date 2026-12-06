/**
 * Verify's words and the plain logic they read from (slice IS5g1; scenario VF), re-expressed from the React Test screen
 * (`apps/workspace/src/ingest/verify/VerifyScreen.tsx`, `WouldRaisePanel.tsx`) for the GOV.UK tree's page, as tables in the graph's place
 * (the graph is IS5g2's). Nothing here is a page or a call. The report's `nodes` and `edges` are read only by `graphOf`, for the graph
 * module's data block (slice IS5g2): never into the tables or the page's words.
 */
import { namedLabel } from "@ospreyflow/glass-shared";

import { MODULE_WORDS, SAVED_VIEW_WORDS } from "./savedViewWords.js";

export interface Report {
  rowsRead: number;
  rowsDeduplicated: number;
  rowsAlreadyLoaded: number;
  wholeSource: boolean;
  masked: boolean;
  entities: { type: string; created: number; referenced: number }[];
  edges: { type: string; created: number }[];
  rejections: { reason: string; count: number; samples: string[] }[];
  wouldRaise: string[];
  notJudged: string[];
  judged: number;
  /** Batch 1, slice 12: each item of the first rows read, found, created or held, with its matched value (null: matched on nothing). */
  rowOutcomes: { row: number; item: string; outcome: "found" | "created" | "held"; value: string | null; madeByRow: number | null }[];
  /** How many rows they cover, of `rowsRead`; 0 for a report that tells no row. */
  outcomeRows: number;
}

/** The row-by-row words (slice 12; the design's §5.5). */
export const ROW_OUTCOME_WORDS = {
  caption: (shown: number, read: number) => `Row by row: the first ${shown} of the ${read} rows read`,
  columns: ["Row", "Matched on", "What the load would do"],
  found: "Found: the store already holds it",
  created: "Would be created",
  // An item an earlier row of the same sample would create: the store does not hold it, so never "found" (the 1b review, M1).
  madeBy: (row: number) => `Would be created by row ${row} of this sample, and used here`,
  held: "Held: it is set to use it only, and it is not found",
  nothing: "Matched on nothing",
} as const;

const count = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

const ON_HIT_WORDS: Record<string, string> = { alert: "would load with an alert", hold: "would hold its rows for review" };

/** The report read whole, or `undefined`. Its graph (`nodes`, `edges`) is left out on purpose. */
export function readReport(value: unknown): Report | undefined {
  const r = value as Record<string, unknown> | undefined;
  if (typeof r !== "object" || r === null || !isCount(r["rows_read"]) || !isCount(r["rows_deduplicated"]) || typeof r["sample_is_whole_source"] !== "boolean") return undefined;
  const entities = Object.entries((r["entities_by_type"] ?? {}) as Record<string, Record<string, unknown>>).map(([type, c]) => ({ type, created: count(c?.["created"]), referenced: count(c?.["referenced"]) }));
  const edges = Object.entries((r["edges_by_type"] ?? {}) as Record<string, Record<string, unknown>>).map(([type, c]) => ({ type, created: count(c?.["created"]) }));
  const rejections = (Array.isArray(r["rejections"]) ? (r["rejections"] as Record<string, unknown>[]) : []).map((g) => ({
    reason: String(g?.["reason"] ?? ""),
    count: count(g?.["count"]),
    samples: (Array.isArray(g?.["samples"]) ? (g["samples"] as Record<string, unknown>[]) : []).map((s) => `row ${count(s?.["row_index"]) + 1}: ${String(s?.["sample"] ?? "")}`),
  }));
  const wouldRaise = (Array.isArray(r["would_raise"]) ? (r["would_raise"] as Record<string, unknown>[]) : []).map(
    (w) => `${String(w?.["rule_name"] ?? "")} · ${String(w?.["severity"] ?? "")} severity · ${String(w?.["entity_name"] ?? "")} (${String(w?.["entity_type"] ?? "")}) ${ON_HIT_WORDS[String(w?.["on_hit"])] ?? ""}`.trimEnd(),
  );
  const notJudged = (Array.isArray(r["checks_not_judged"]) ? (r["checks_not_judged"] as Record<string, unknown>[]) : []).map((n) => `${String(n?.["rule_name"] ?? "")}: ${String(n?.["why"] ?? "")}`);
  return {
    rowsRead: r["rows_read"],
    rowsDeduplicated: r["rows_deduplicated"],
    rowsAlreadyLoaded: count(r["rows_already_loaded"]),
    wholeSource: r["sample_is_whole_source"],
    masked: r["values_masked"] === true,
    entities,
    edges,
    rejections,
    wouldRaise,
    notJudged,
    judged: count(r["checks_judged"]),
    rowOutcomes: (Array.isArray(r["row_outcomes"]) ? (r["row_outcomes"] as Record<string, unknown>[]) : [])
      .filter((o) => isCount(o?.["row_index"]) && typeof o?.["item"] === "string" && ["found", "created", "held"].includes(String(o?.["outcome"])))
      .map((o) => ({ row: (o["row_index"] as number) + 1, item: o["item"] as string, outcome: o["outcome"] as "found" | "created" | "held", value: typeof o["value"] === "string" ? o["value"] : null, madeByRow: o["outcome"] === "created" && isCount(o["made_by_row"]) ? o["made_by_row"] + 1 : null })),
    outcomeRows: count(r["row_outcome_rows"]),
  };
}

/** React's `ERROR_MESSAGES`: a refusal the Test names by its code, in the screen's words. */
const ERROR_MESSAGES: Record<string, string> = {
  recipe_not_ready_for_profile: "This source isn't ready for Test yet — go back to Connect and answer the location, handling marking and legal basis.",
  row_template_missing: "This source has no mapping yet — go to Map and save a row template before verifying.",
  connector_not_available: "This source's connector has no reader yet, so it can't be verified.",
  source_unreadable: "The source couldn't be read — check it's still at the location Connect recorded.",
  source_handling_incomplete: "This source's handling marking is incomplete — go back to Connect.",
  ontology_violation: "This pipeline doesn't match the active ontology — open it in Map and check the affected element's type and properties.",
};

export function refusalOfTest(json: unknown): string | null {
  const said = json as { error?: unknown; detail?: unknown; problems?: unknown; message?: unknown } | undefined;
  if (typeof said?.error === "string" && ERROR_MESSAGES[said.error] !== undefined) return ERROR_MESSAGES[said.error] as string;
  // A refusal the route names by a code of its own: its words, as React's `causeOf` reads them (`detail`, then `problems`, then
  // `message`); a refusal with no code (the right, the case, the recipe) is not one.
  if (typeof said?.error !== "string") return null;
  if (typeof said.detail === "string" && said.detail.trim() !== "") return said.detail;
  if (Array.isArray(said.problems) && said.problems.length > 0 && said.problems.every((p) => typeof p === "string")) return (said.problems as string[]).join(" ");
  if (typeof said.message === "string" && said.message.trim() !== "") return said.message;
  return null;
}

export const VERIFY_WORDS = {
  title: "Load data · Test",
  heading: "Test",
  intro:
    "A dry run over the profiled sample. Nothing is written, but an entity set to reference an existing one is looked up in the live graph, at your own clearance. Nothing is deployed until Test passes.",
  again: "Running the test again (or reloading this page after it) runs it once more; that is harmless.",
  run: "Run the test",
  choose: "Choose a pipeline to test:",
  noPipelines: "No pipeline loads into this dataset yet.",
  noDataset: "No dataset is open, so there are no pipelines to show.",
  rowsRead: (n: number, whole: boolean) => `${n} row(s) read${whole ? " — the whole source." : " — the source has more rows than were verified."}`,
  deduplicated: (n: number) => `${n} deduplicated`,
  alreadyLoaded: (n: number) => `${n} ${n === 1 ? "row" : "rows"} already loaded into this dataset, would be skipped`,
  masked:
    "You aren't cleared for this source's handling marking, so every value this run would create is shown shape-masked — a referenced existing node's own values are unaffected, since your clearance already governs whether you can see it at all.",
  entities: "Entities",
  entityColumns: ["Entity type", "Would create", "Would reference"],
  edges: "Edges",
  edgeColumns: ["Edge type", "Would create"],
  rejections: "Rejected rows, by cause",
  rejectionColumns: ["Cause", "Rows", "Samples"],
  alertsHeading: "Alerts this sample would raise",
  noRule: "No rule checks this pipeline's loads. Attach rules in Load rules.",
  judged: (n: number) => `${n} check(s) judged the rows you may read in full, as they would at the load. Nothing was raised, held or written.`,
  noneRaised: "The sample would raise no alert.",
  notJudged: "Checks a dry run cannot judge",
  testWhat: "Testing this pipeline",
  readWhat: "Reading this pipeline",
  failed: "The test",
  back: "Back to the pipelines",
  testLink: "Test this pipeline",
  // Slice IS5g2: Verify's graph, drawn read-only by the graph module above the tables (`modules/graph/studio-verify.page.ts`).
  graphHeading: "The graph this sample would make",
  graphNeedsScripts: "The graph needs scripts; the tables below show the same sample.",
  graphTooLarge: "This sample's graph is larger than this page draws, so it is not drawn; the tables below show the same sample.",
  canvasLabel: "The graph this sample would make",
  canvasHelp:
    "Tab to the graph to start at its first item. Arrow keys follow a link; Ctrl, Shift and an arrow key walks every item. Plus and minus zoom, and F fits the graph to the view.",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  fit: "Fit to view",
} as const;

/**
 * The size the graph is drawn up to: GG2a's measured gate (`packages/glass-shared/src/perf/fixture.ts`, 50,000 nodes and 250,000 links;
 * `spec/02_GLASS_FRONTEND.md` §5, rule 10). A sample's graph past either figure is not drawn at all, never in part (rule 2).
 * `test/govuk/studio-verify-graph.test.ts` (VF18) holds these to the package's own figures.
 */
export const GRAPH_LIMIT = { nodes: 50_000, edges: 250_000 } as const;

/** The read-only canvas actions Verify's graph offers, each a `CANVAS_ACTIONS` id: the saved view's but the selection's walk. */
export const VERIFY_OFFERED_ACTIONS = ["zoom-in-and-out-by-keyboard", "fit-to-view-by-keyboard", "focus-establishes-ring", "tab-leaves-the-canvas", "ctrl-shift-arrow-walks-every-node", "arrow-walk-forward", "arrow-walk-backward", "focused-node-is-announced"] as const;

/** What the graph module draws: each node's local id, type and label, and each link's local id and ends (`mountGraph`'s shape). */
export interface SampleGraph {
  nodes: { id: string; type: string; label: string }[];
  edges: { id: string; source: string; target: string }[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

/**
 * The report's graph for the module, from the Test's answer: only what the tables count (a node of a type `entities_by_type` names, a
 * link of a type `edges_by_type` names whose two ends are such nodes), in the report's order, each given a local id (`n1`, `e1`, ...) so
 * no node or link id is in the page. A node is labelled as the canvas labels it (the shared package's `namedLabel`, the saved view's), or
 * said by its type where it has no name. `undefined` when there is nothing to draw or the report's graph is not the model's;
 * `{ tooLarge: true }` past `GRAPH_LIMIT`, so nothing is drawn in part.
 */
export function graphOf(value: unknown): SampleGraph | { tooLarge: true } | undefined {
  if (!isObject(value) || !Array.isArray(value["nodes"]) || !Array.isArray(value["edges"])) return undefined;
  const entityTypes = new Set(Object.keys(isObject(value["entities_by_type"]) ? value["entities_by_type"] : {}));
  const edgeTypes = new Set(Object.keys(isObject(value["edges_by_type"]) ? value["edges_by_type"] : {}));
  const local = new Map<string, string>();
  const nodes: SampleGraph["nodes"] = [];
  for (const node of value["nodes"] as unknown[]) {
    if (!isObject(node) || !isText(node["id"]) || !isText(node["type"])) return undefined;
    if (!entityTypes.has(node["type"]) || local.has(node["id"])) continue;
    const id = "n" + String(nodes.length + 1);
    local.set(node["id"], id);
    const properties = isObject(node["properties"]) ? node["properties"] : {};
    nodes.push({ id, type: node["type"], label: namedLabel({ type: node["type"], properties } as unknown as Parameters<typeof namedLabel>[0]) ?? SAVED_VIEW_WORDS.unnamed(node["type"]) });
  }
  const edges: SampleGraph["edges"] = [];
  for (const edge of value["edges"] as unknown[]) {
    if (!isObject(edge) || !isText(edge["id"]) || !isText(edge["type"]) || !isText(edge["source"]) || !isText(edge["target"])) return undefined;
    const source = local.get(edge["source"]);
    const target = local.get(edge["target"]);
    if (!edgeTypes.has(edge["type"]) || source === undefined || target === undefined) continue;
    edges.push({ id: "e" + String(edges.length + 1), source, target });
  }
  if (nodes.length > GRAPH_LIMIT.nodes || edges.length > GRAPH_LIMIT.edges) return { tooLarge: true };
  return nodes.length === 0 ? undefined : { nodes, edges };
}

/** The words the graph module reads from the page's data block (decision 1: a module's words come from the page). */
export const VERIFY_GRAPH_WORDS = { canvasLabel: VERIFY_WORDS.canvasLabel, link: MODULE_WORDS.link, links: MODULE_WORDS.links } as const;
