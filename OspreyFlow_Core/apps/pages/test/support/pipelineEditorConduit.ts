/**
 * The pipeline editor chain's test world (slice IS4b, the chain's first part; each later part extends this file, and none edits
 * `fakeConduit.ts`): a synthetic pipeline, "Supplier orders", with a step of every kind, the person who holds its case, and the
 * GOV.UK pages service started on the Studio's fake Conduit for the browser cases. The fake refuses what the real routes refuse,
 * in their order (`fakeConduit.ts`'s one-pipeline read: no bearer, then Edit pipelines, then the case, then the pipeline, which
 * another unit's, another dataset's and one that does not exist are all told does not exist). Synthetic throughout (rule 9):
 * suppliers, orders and deliveries.
 */
import { createServer, request as httpRequest } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import type { Assets, Govuk } from "../govuk/helpServer.js";
import { fakeConduit } from "./fakeConduit.js";
import type { CaseRow, FakeConduit, Person } from "./fakeConduit.js";
import { generateSecret } from "./secret.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow, person } from "./studioWorld.js";

export { CASE_ID, DATASET };
export const EDITOR_DATASET_NAME = "Supplier deliveries (synthetic)";
export const PIPELINE_ID = "r-supplier-orders";

export type Node = { id: string; kind: string; label: string; config: Record<string, unknown> };
export const node = (id: string, kind: string, label: string, config: Record<string, unknown> = {}): Node => ({ id, kind, label, config });
export const edge = (source: string, target: string) => ({ source, target });

/** Every kind of step, as the Conduit keeps them: the canonical stages and each staging step, its record its `config`. */
export const STEPS = {
  domain: node("domain", "domain_model", "Domain model", { pack: "pole" }),
  orders: node("orders", "source", "Orders", { connector_profile: "csv", source_location: "orders.csv", source_id: "src-orders" }),
  suppliers: node("suppliers", "source", "Suppliers", { connector_profile: "csv", source_location: "suppliers.csv" }),
  profile: node("profile", "profile", "Profile"),
  join: node("join_suppliers", "join", "Orders with suppliers", {
    left: "orders",
    right: "suppliers",
    left_key: "supplier_code",
    right_key: "code",
    how: "left",
    add: [{ column: "supplier_name", as: "supplier" }, { column: "region" }],
  }),
  filter: node("filter_open", "filter", "Open orders", { input: "join_suppliers", keep: [{ field: "status", equals: "open" }, { field: "supplier", is: "not_null" }] }),
  lookup: node("lookup_depot", "lookup", "Depot names", { input: "filter_open", list: "depots", on: "depot_code", add: [{ column: "depot_name" }] }),
  derive: node("derive_total", "derive", "Order total", { input: "lookup_depot", column: "total", operation: "arithmetic", columns: ["quantity"], settings: { op: "multiply", constant: "4" } }),
  union: node("union_all", "union", "All deliveries", { inputs: ["derive_total", "suppliers"] }),
  dedupe: node("dedupe_orders", "dedupe", "One row an order", { input: "union_all", on: ["order_ref"] }),
  sql: node("sql_late", "sql", "Late deliveries", { inputs: ["dedupe_orders"], select: "SELECT _ref, order_ref FROM dedupe_orders WHERE days_late > 3", summary: "Keeps the deliveries more than three days late." }),
  fuzzy: node("fuzzy_names", "fuzzy_match", "Supplier names", {
    left: "sql_late",
    right: "suppliers",
    compare: [{ left: "supplier", right: "supplier_name", method: "jaro_winkler" }],
    block_on: [{ left: "region", right: "region", method: "exact" }],
    threshold: 0.85,
    add: [{ column: "code" }],
    same_as: { left: "org", right: "org_matched" },
  }),
  map: node("map", "map", "Map"),
  load: node("load", "load", "Load", { dataset_id: DATASET }),
  stranger: node("stranger", "teleport", "Something new", { beam: "up" }),
};

const ORDER = ["domain", "orders", "suppliers", "profile", "join", "filter", "lookup", "derive", "union", "dedupe", "sql", "fuzzy", "map", "load"] as const;

/** "Supplier orders": orders joined with suppliers, filtered, looked up, derived, stacked, deduplicated, then expert steps, Map and load. */
export const ORDERS_GRAPH = {
  nodes: ORDER.map((key) => STEPS[key]),
  edges: [
    edge("domain", "orders"),
    edge("domain", "suppliers"),
    edge("orders", "profile"),
    edge("profile", "join_suppliers"),
    edge("suppliers", "join_suppliers"),
    edge("join_suppliers", "filter_open"),
    edge("filter_open", "lookup_depot"),
    edge("lookup_depot", "derive_total"),
    edge("derive_total", "union_all"),
    edge("suppliers", "union_all"),
    edge("union_all", "dedupe_orders"),
    edge("dedupe_orders", "sql_late"),
    edge("sql_late", "fuzzy_names"),
    edge("suppliers", "fuzzy_names"),
    edge("fuzzy_names", "map"),
    edge("map", "load"),
  ],
};

/** The row template: an Organisation used or created, matched on its code, a Location created, and the link between them. */
export const TEMPLATE = {
  entities: [
    { ref: "org", pole_class: "Organisation", type: "Organisation", match_on: "identifier", on_match: "reference", properties: {} },
    { ref: "depot", pole_class: "Location", type: "Depot", match_on: null, on_match: "create", properties: {} },
  ],
  edges: [{ type: "SUPPLIES", from: "org", to: "depot", properties: {} }],
};

/** One pipeline as `StudioRecipeDraft` serialises it, every required field present. */
export function supplierOrders(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    recipe_id: PIPELINE_ID,
    version: 2,
    status: "draft",
    label: "Supplier orders",
    dataset_id: DATASET,
    owning_unit: "unit-1",
    created_by: "analyst-1",
    created_at: "2026-11-20T10:00:00Z",
    ready_for_profile: true,
    source_location: "orders.csv",
    handling: {},
    legal_basis: "Synthetic basis",
    row_template: TEMPLATE,
    pipeline: ORDERS_GRAPH,
    ...over,
  };
}

export function editorCase(over: Partial<CaseRow> = {}): CaseRow {
  return caseRow({ datasets: [EDITOR_DATASET_NAME], ...over });
}

/** The person who edits pipelines: their case, and "Supplier orders" (or the pipelines given). */
export function editor(over: Partial<Person> = {}): Person {
  // The Studio's rights, with the right to test pipelines, which a graph preview needs (slice PV1).
  return person({ rights: [...ALL_RIGHTS, "verify_pipelines"], cases: [editorCase()], pipelines: [supplierOrders()], ...over });
}

// ------------------------------------------------------------------------------------------------ the editor's own routes (PV1)

/** What a person's previews answer (slice PV1), kept beside the person as `publishConduit.ts` keeps its seed. */
export interface PreviewSeed {
  /** The pipeline's own source's bounded sample, row by row (`GET …/map/sample-rows/{i}`): ten at most are read. */
  rows?: Record<string, string>[];
  /** The source's rows are shape-masked for this reader (`MapSampleRow.values_masked`). */
  masked?: boolean;
  /** `POST …/staging-preview`'s answer by step, as the real route gives it; a step not here gets the sample's first ten rows. */
  staging?: Record<string, unknown>;
  /** `POST …/preview-graph`'s `VerifyReport`; or a status and body the route answers instead. */
  graph?: unknown;
  /** Answers planted for one route, whatever the gates say: a failure the page must say (`{ status, body }`). */
  fail?: Partial<Record<"sample" | "staging" | "graph" | "profile" | "handling", { status: number; body: unknown }>>;
  /** `GET …/profile`'s `SourceProfile` (slice IS4m1a): the pipeline's own profile, its columns and their recognised patterns. */
  profile?: unknown;
  /** The pipeline as the Conduit has it saved, when a test wants it to differ from what the page read (an expert step since). */
  saved?: { nodes: unknown[]; edges: unknown[] };
}

const SEEDS = new WeakMap<Person, PreviewSeed>();
export function seedPreview(person: Person, seed: PreviewSeed): Person {
  SEEDS.set(person, seed);
  return person;
}

/** A row of the sample: deliveries, synthetic. */
export const deliveryRow = (n: number): Record<string, string> => ({
  order_ref: `ORD-${1000 + n}`,
  supplier_code: `SUP-${(n % 7) + 1}`,
  quantity: String((n % 5) + 1),
  status: n % 3 === 0 ? "open" : "closed",
});

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

const EXPERT = new Set(["sql", "fuzzy_match"]);
/** The expert steps of a graph, each as its id, kind and settings: what `expert_steps_changed` compares. */
const expertParts = (graph: unknown): string =>
  JSON.stringify(
    ((graph as { nodes?: unknown[] } | null)?.nodes ?? [])
      .map((n) => n as { id?: unknown; kind?: unknown; config?: unknown })
      .filter((n) => EXPERT.has(String(n.kind)))
      .map((n) => [n.id, n.kind, n.config])
      .sort(),
  );

const ROUTE = /^\/v1\/investigations\/([^/]+)\/ingest\/recipes\/([^/]+)\/(staging-preview|preview-graph|profile|map\/handling-preview|map\/sample-rows\/(-?\d+))$/;

/**
 * The editor's own routes, in the real routes' order (`services/api/app.py`): the bearer (401), the route's right (403
 * `right_required`: `edit_pipelines` for the sample and the staging preview, `verify_pipelines` for the graph), the case (404 for
 * one the person does not hold; the graph needs the editor's level, 403 for a viewer), the pipeline (404 alike for none, another
 * unit's and another dataset's), then the route's own refusals: a row past the sample's end (404 `row_index_out_of_range`), and an
 * expert step the saved pipeline does not hold, for a person without `write_sql_transforms` (403 `right_required`). `false` for a
 * request that is not one of them.
 */
function answerEditor(inner: FakeConduit, req: IncomingMessage, body: string, res: ServerResponse): boolean {
  const target = new URL(req.url ?? "/", "http://conduit.test");
  const found = ROUTE.exec(target.pathname);
  const method = req.method ?? "GET";
  if (!found) return false;
  const route = found[3] === "map/handling-preview" ? "handling" : found[3]?.startsWith("map/") ? "sample" : found[3] === "profile" ? "profile" : found[3] === "staging-preview" ? "staging" : "graph";
  if ((route === "sample" || route === "profile") !== (method === "GET")) return false;
  inner.calls.push({ method, url: req.url ?? "", path: target.pathname, query: target.searchParams, headers: req.headers, rawHeaders: req.rawHeaders, body });
  const header = req.headers["authorization"];
  const person = typeof header === "string" && header.startsWith("Bearer ") ? inner.people.get(header.slice(7)) : undefined;
  if (!person) return void send(res, 401, { detail: "Not authenticated" }), true;
  const planted = inner.planted.get(target.pathname);
  if (planted !== undefined && planted !== "dropped") return void send(res, planted.status, planted.body), true;
  const right = route === "graph" ? "verify_pipelines" : "edit_pipelines";
  if (!person.rights.includes(right)) return void send(res, 403, { detail: { error: "right_required", right } }), true;
  const opened = person.cases.find((c) => c.id === decodeURIComponent(found[1] as string));
  if (!opened || (person.casesDenied ?? []).includes(opened.id)) return void send(res, 404, { error: "investigation_not_found" }), true;
  if (route === "graph" && opened.level === "viewer") return void send(res, 403, { detail: "editor access is needed on this case; this account has viewer" }), true;
  const id = decodeURIComponent(found[2] as string);
  const reach = new Set(opened.dataset_ids ?? []);
  const recipe = (person.pipelines ?? []).find(
    (r) => r["recipe_id"] === id && (r["owning_unit"] === undefined || r["owning_unit"] === "unit-1") && (r["dataset_id"] == null || reach.has(String(r["dataset_id"]))),
  );
  if (recipe === undefined || (person.recipesDenied ?? []).includes(id)) return void send(res, 404, { error: "studio_recipe_not_found" }), true;
  const seed = SEEDS.get(person) ?? {};
  const failure = seed.fail?.[route];
  if (failure !== undefined) return void send(res, failure.status, failure.body), true;
  const rows = seed.rows ?? [];
  // The profile's columns are the sample's own, as the real profile reads them (rule 15; batch 1, slice 10 reads their names).
  const profiled = Object.keys(rows[0] ?? {}).map((name) => ({ name, sample_size: rows.length, null_count: 0, distinct_count: rows.length, inferred_type: "string", type_confidence: 1, sample_values: [], pattern_matches: [] }));
  if (route === "profile") return void send(res, 200, seed.profile ?? { rows_sampled: rows.length, sample_is_whole_source: true, values_masked: seed.masked === true, columns: profiled, anomalies: [] }), true;
  if (route === "sample") {
    const at = Number(found[4]);
    if (at < 0 || at >= Math.min(rows.length, 10_000)) return void send(res, 404, { error: "row_index_out_of_range", detail: `row ${at} is past the sample` }), true;
    return void send(res, 200, { row_index: at, values: rows[at], values_masked: seed.masked === true, is_last_row: at === rows.length - 1 }), true;
  }
  let sent: { pipeline?: unknown; step?: unknown };
  try {
    sent = JSON.parse(body) as typeof sent;
  } catch {
    return void send(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] }), true;
  }
  if (route === "graph") return void send(res, 200, seed.graph ?? {}), true;
  if (route === "handling") {
    // `POST …/map/handling-preview` (slice IS4m1b): gated on `ready_for_profile`, then the source's marking with the override over it.
    if (recipe["ready_for_profile"] !== true) return void send(res, 409, { error: "recipe_not_ready_for_profile" }), true;
    const asked = sent as { row_index?: unknown; handling_override?: Record<string, unknown> | null };
    if (typeof asked.row_index !== "number") return void send(res, 422, { detail: [{ type: "missing", loc: ["body", "row_index"], msg: "Field required" }] }), true;
    const handling = { classification: "OFFICIAL", handling_code: "H1", originator: "unit-1", owning_unit: "unit-1", ...((recipe["handling"] as Record<string, unknown>) ?? {}), ...(asked.handling_override ?? {}) };
    return void send(res, 200, { handling, provenance: { state: "asserted", sources: [], first_seen: "2026-11-20T10:00:00Z" } }), true;
  }
  if (typeof sent?.step !== "string" || sent.step === "" || typeof sent.pipeline !== "object" || sent.pipeline === null) {
    return void send(res, 422, { detail: [{ type: "missing", loc: ["body", "step"], msg: "Field required" }] }), true;
  }
  const saved = seed.saved ?? recipe["pipeline"];
  if (expertParts(saved) !== expertParts(sent.pipeline) && !person.rights.includes("write_sql_transforms")) {
    return void send(res, 403, { error: "right_required", right: "write_sql_transforms", problems: ["Only a holder of write_sql_transforms may run an expert step."] }), true;
  }
  const own = seed.staging?.[sent.step];
  if (own !== undefined) return void send(res, 200, own), true;
  const held = sent.pipeline as Graph;
  const problems = gateProblems(held);
  // The real route answers only "no such step" for a step the pipeline it was sent does not hold (`preview_staging`).
  if (!held.nodes?.some((n) => n.id === sent.step && STAGING.has(n.kind))) {
    const none = { step: sent.step, problems: [`the pipeline has no step '${String(sent.step)}' to preview`], columns: [], rows: [], values_masked: false, rows_sampled: 0, counts: [], rejections: [], profile: null };
    return void send(res, 200, none), true;
  }
  const first = rows.slice(0, 10);
  const kindOf = held.nodes?.find((n) => n.id === sent.step)?.kind ?? "";
  // Each step's counts, as `StagingPreview.counts` gives them (rule 15): the fake filters nothing, so every row read is kept.
  const counts = [{ step: sent.step, kind: kindOf, rows_in: first.length, rows_out: first.length, rejected: [] }];
  send(res, 200, { step: sent.step, problems, columns: Object.keys(first[0] ?? {}), rows: first, values_masked: false, rows_sampled: first.length, counts, rejections: [], profile: null });
  return true;
}

// ------------------------------------------------------------------------------------------------ the definition (IS4d)

/** The definition as the fake writes it: JSON, which is YAML, so `yaml.safe_load` would read it as the real route's text. */
export const definitionOf = (graph: unknown): string => `${JSON.stringify(graph, null, 2)}\n`;

const DEFINITION = /^\/v1\/investigations\/([^/]+)\/ingest\/recipes\/([^/]+)\/pipeline\/yaml$/;
const EXPERT_RIGHT_WORDS =
  "This change adds, edits or removes an expert step (a SQL transform or a fuzzy match), which needs the right to write SQL transforms (write_sql_transforms), granted by an administrator. The pipeline's other steps can be edited without it.";

/** Kahn's algorithm, as `pipeline_rule_violations` runs it: whether the lines leave a cycle. */
function hasCycle(nodes: { id: string }[], edges: { source: string; target: string }[]): boolean {
  const into = new Map(nodes.map((n) => [n.id, 0]));
  for (const e of edges) into.set(e.target, (into.get(e.target) ?? 0) + 1);
  const ready = [...into].filter(([, n]) => n === 0).map(([id]) => id);
  let seen = 0;
  while (ready.length > 0) {
    const id = ready.pop() as string;
    seen += 1;
    for (const e of edges.filter((x) => x.source === id)) {
      const left = (into.get(e.target) ?? 0) - 1;
      into.set(e.target, left);
      if (left === 0) ready.push(e.target);
    }
  }
  return seen < into.size;
}

/**
 * `GET` and `PUT …/pipeline/yaml`, in the real routes' order (`services/api/app.py`): the bearer (401), Edit pipelines (403
 * `right_required`); for the save, a composite case (409 `composite_read_only`, the route's own dependency); the case (404; the save
 * needs the editor's level, 403 for a viewer); the pipeline (404 alike for none, another unit's and another dataset's); then the
 * save's own: the text read (422 `pipeline_invalid`), an expert step changed without `write_sql_transforms` (403), the gate (422,
 * a cycle), and the store's draft-only rule (409 `studio_recipe_not_a_draft`). A save that passes replaces the stored pipeline.
 */
function answerDefinition(inner: FakeConduit, req: IncomingMessage, body: string, res: ServerResponse): boolean {
  const target = new URL(req.url ?? "/", "http://conduit.test");
  const found = DEFINITION.exec(target.pathname);
  const method = req.method ?? "GET";
  if (!found || (method !== "GET" && method !== "PUT")) return false;
  inner.calls.push({ method, url: req.url ?? "", path: target.pathname, query: target.searchParams, headers: req.headers, rawHeaders: req.rawHeaders, body });
  const header = req.headers["authorization"];
  const person = typeof header === "string" && header.startsWith("Bearer ") ? inner.people.get(header.slice(7)) : undefined;
  if (!person) return void send(res, 401, { detail: "Not authenticated" }), true;
  const planted = inner.planted.get(target.pathname);
  if (planted !== undefined && planted !== "dropped" && method === "GET") return void send(res, planted.status, planted.body), true;
  if (!person.rights.includes("edit_pipelines")) return void send(res, 403, { detail: { error: "right_required", right: "edit_pipelines" } }), true;
  if (method === "PUT" && person.datasetKind === "composite") {
    return void send(res, 409, { error: "composite_read_only", detail: "This case reads a composite dataset, which is read-only: nothing is loaded into it." }), true;
  }
  const opened = person.cases.find((c) => c.id === decodeURIComponent(found[1] as string));
  if (!opened || (person.casesDenied ?? []).includes(opened.id)) return void send(res, 404, { error: "investigation_not_found" }), true;
  if (method === "PUT" && opened.level === "viewer") return void send(res, 403, { detail: "editor access is needed on this case; this account has viewer" }), true;
  const id = decodeURIComponent(found[2] as string);
  const reach = new Set(opened.dataset_ids ?? []);
  const recipe = (person.pipelines ?? []).find(
    (r) => r["recipe_id"] === id && (r["owning_unit"] === undefined || r["owning_unit"] === "unit-1") && (r["dataset_id"] == null || reach.has(String(r["dataset_id"]))),
  );
  if (recipe === undefined || (person.recipesDenied ?? []).includes(id)) return void send(res, 404, { error: "studio_recipe_not_found" }), true;
  if (method === "GET") return void send(res, 200, { text: definitionOf(recipe["pipeline"]) }), true;
  let sent: unknown;
  try {
    sent = JSON.parse(body);
  } catch {
    return void send(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] }), true;
  }
  const keys = typeof sent === "object" && sent !== null ? Object.keys(sent) : [];
  const text = (sent as { text?: unknown } | null)?.text;
  if (keys.length !== 1 || typeof text !== "string") return void send(res, 422, { detail: [{ type: "extra_forbidden", loc: ["body"], msg: "the body is {text} alone" }] }), true;
  let graph: { nodes?: unknown; edges?: unknown };
  try {
    graph = JSON.parse(text) as typeof graph;
  } catch {
    return void send(res, 422, { error: "pipeline_invalid", problems: ["the YAML cannot be read (line 1): expected a pipeline"] }), true;
  }
  if (typeof graph !== "object" || graph === null || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    return void send(res, 422, { error: "pipeline_invalid", problems: ["the YAML is not a pipeline: it holds nodes and edges"] }), true;
  }
  if (expertParts(recipe["pipeline"]) !== expertParts(graph) && !person.rights.includes("write_sql_transforms")) {
    return void send(res, 403, { error: "right_required", right: "write_sql_transforms", problems: [EXPERT_RIGHT_WORDS] }), true;
  }
  if (hasCycle(graph.nodes as { id: string }[], graph.edges as { source: string; target: string }[])) {
    return void send(res, 422, { error: "pipeline_invalid", problems: ["the pipeline holds a cycle; data must flow one way"] }), true;
  }
  if (recipe["status"] !== "draft") return void send(res, 409, { error: "studio_recipe_not_a_draft" }), true;
  recipe["pipeline"] = graph;
  send(res, 200, recipe);
  return true;
}

// ------------------------------------------------------------------------------------------------ editing by form (IS4c1)

/** The dataset's registered sources (`GET /v1/datasets/{id}/sources`), as `SourceTable` gives them: synthetic files. */
export const SOURCES = [
  { id: "src-deliveries", dataset_id: DATASET, connection_id: "files", name: "Deliveries", location: "deliveries.csv", connector_profile: "csv", handling: {}, legal_basis: null },
  { id: "src-suppliers", dataset_id: DATASET, connection_id: "files", name: "Suppliers", location: "suppliers.csv", connector_profile: "csv", handling: {}, legal_basis: null },
];
/** The lists a Lookup may read (`GET /v1/datasets/{id}/reference-lists/offered`). */
export const OFFERED = [{ id: "list-depots", name: "Depots", kind: "reference", version: 1, deployment_wide: false }];

/** An empty draft: the domain root alone, as a pipeline begins. */
export const EMPTY_GRAPH = { nodes: [{ id: "domain", kind: "domain_model", label: "Domain model", config: { pack: "pole" } }], edges: [] };

const STAGING = new Set(["lookup", "join", "filter", "derive", "union", "dedupe", "sql", "fuzzy_match"]);
type GraphNode = { id: string; kind: string; label: string; config?: Record<string, unknown> };
type Graph = { nodes: GraphNode[]; edges: { source: string; target: string }[] };

/**
 * The gate's refusals the fake models, in the real gate's words (`services/ingest/pipeline.py`, the staging catalogue): no domain
 * root, or two; a cycle; a source no step reads while there are steps; a step's record half set (the schema's own minimums).
 */
export function gateProblems(graph: Graph): string[] {
  const problems: string[] = [];
  const roots = graph.nodes.filter((n) => n.kind === "domain_model").length;
  if (roots !== 1) problems.push(`the pipeline needs exactly one domain model; it has ${roots}`);
  if (hasCycle(graph.nodes, graph.edges)) problems.push("the pipeline holds a cycle; data must flow one way");
  const steps = graph.nodes.filter((n) => STAGING.has(n.kind));
  const read = new Set(steps.flatMap((s) => [s.config?.["input"], s.config?.["left"], s.config?.["right"], ...((s.config?.["inputs"] as unknown[]) ?? [])]));
  if (steps.length > 0) for (const source of graph.nodes.filter((n) => n.kind === "source")) if (!read.has(source.id)) problems.push(`source '${source.label}' is read by no step`);
  for (const step of steps) {
    const c = step.config ?? {};
    const missing = (key: string): boolean => c[key] === undefined || c[key] === "" || (Array.isArray(c[key]) && (c[key] as unknown[]).length === 0);
    const need: Record<string, string[]> = {
      lookup: ["input", "list", "on", "add"],
      filter: ["input", "keep"],
      derive: ["input", "column", "columns"],
      dedupe: ["input", "on"],
      join: ["left", "right", "left_key", "right_key"],
      sql: ["inputs", "select", "summary"],
      fuzzy_match: ["left", "right", "compare", "threshold"],
    };
    // A fuzzy match is the last step: Map reads it (`staging_catalogue`).
    if (step.kind === "fuzzy_match" && read.has(step.id)) problems.push(`the fuzzy match '${step.label}' must be the pipeline's last step: Map reads it`);
    if (step.kind === "union" && (!Array.isArray(c["inputs"]) || (c["inputs"] as unknown[]).length < 2)) problems.push(`step '${step.label}': a union stacks two or more tables`);
    for (const key of need[step.kind] ?? []) if (missing(key)) problems.push(`step '${step.label}': ${key} is not set`);
  }
  return problems;
}

/**
 * `PUT …/pipeline`, `GET /v1/datasets/{id}/sources` and `GET /v1/datasets/{id}/reference-lists/offered`, in the real routes'
 * order. The save: the bearer, Edit pipelines, a composite case (409), the case (404; the editor's level, 403 for a viewer), the
 * pipeline (404 alike), then the body read as a graph (422), the expert right (403), the gate (422 `pipeline_invalid`, every
 * problem) and draft-only (409); a save that passes replaces the stored pipeline. The two lists: the bearer, their right
 * (`add_ingest_files` for the sources, `edit_pipelines` for the lists), then the dataset (404 for one none of the person's cases
 * reads, alike with one that does not exist).
 */
function answerEditing(inner: FakeConduit, req: IncomingMessage, body: string, res: ServerResponse): boolean {
  const target = new URL(req.url ?? "/", "http://conduit.test");
  const method = req.method ?? "GET";
  const save = /^\/v1\/investigations\/([^/]+)\/ingest\/recipes\/([^/]+)\/pipeline$/.exec(target.pathname);
  const listing = /^\/v1\/datasets\/([^/]+)\/(sources|reference-lists\/offered)$/.exec(target.pathname);
  if (!(save && method === "PUT") && !(listing && method === "GET")) return false;
  inner.calls.push({ method, url: req.url ?? "", path: target.pathname, query: target.searchParams, headers: req.headers, rawHeaders: req.rawHeaders, body });
  const header = req.headers["authorization"];
  const person = typeof header === "string" && header.startsWith("Bearer ") ? inner.people.get(header.slice(7)) : undefined;
  if (!person) return void send(res, 401, { detail: "Not authenticated" }), true;
  const planted = inner.planted.get(target.pathname);
  if (planted !== undefined && planted !== "dropped") return void send(res, planted.status, planted.body), true;
  if (listing) {
    const right = listing[2] === "sources" ? "add_ingest_files" : "edit_pipelines";
    if (!person.rights.includes(right)) return void send(res, 403, { detail: { error: "right_required", right } }), true;
    const dataset = decodeURIComponent(listing[1] as string);
    if (!person.cases.some((c) => c.dataset_ids?.includes(dataset))) return void send(res, 404, { detail: "Not Found" }), true;
    return void send(res, 200, listing[2] === "sources" ? SOURCES : OFFERED), true;
  }
  const found = save as RegExpExecArray;
  if (!person.rights.includes("edit_pipelines")) return void send(res, 403, { detail: { error: "right_required", right: "edit_pipelines" } }), true;
  if (person.datasetKind === "composite") return void send(res, 409, { error: "composite_read_only", detail: "This case reads a composite dataset, which is read-only: nothing is loaded into it." }), true;
  const opened = person.cases.find((c) => c.id === decodeURIComponent(found[1] as string));
  if (!opened || (person.casesDenied ?? []).includes(opened.id)) return void send(res, 404, { error: "investigation_not_found" }), true;
  if (opened.level === "viewer") return void send(res, 403, { detail: "editor access is needed on this case; this account has viewer" }), true;
  const id = decodeURIComponent(found[2] as string);
  const reach = new Set(opened.dataset_ids ?? []);
  const recipe = (person.pipelines ?? []).find(
    (r) => r["recipe_id"] === id && (r["owning_unit"] === undefined || r["owning_unit"] === "unit-1") && (r["dataset_id"] == null || reach.has(String(r["dataset_id"]))),
  );
  if (recipe === undefined) return void send(res, 404, { error: "studio_recipe_not_found" }), true;
  let graph: Graph;
  try {
    graph = JSON.parse(body) as Graph;
  } catch {
    return void send(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] }), true;
  }
  if (!Array.isArray(graph?.nodes) || !Array.isArray(graph?.edges)) return void send(res, 422, { detail: [{ type: "missing", loc: ["body", "nodes"], msg: "Field required" }] }), true;
  if (expertParts(recipe["pipeline"]) !== expertParts(graph) && !person.rights.includes("write_sql_transforms")) {
    return void send(res, 403, { error: "right_required", right: "write_sql_transforms", problems: [EXPERT_RIGHT_WORDS] }), true;
  }
  const problems = gateProblems(graph);
  if (problems.length > 0) return void send(res, 422, { error: "pipeline_invalid", problems }), true;
  if (recipe["status"] !== "draft") return void send(res, 409, { error: "studio_recipe_not_a_draft" }), true;
  recipe["pipeline"] = graph;
  send(res, 200, recipe);
  return true;
}

// ------------------------------------------------------------------------------------------------ targets (IS4c3)

/** A synthetic ontology (`GET /v1/ontology`, `OntologySchema`): an Organisation, a Depot and a Delivery, and the links between. */
export const ONTOLOGY = {
  version: 3,
  entity_types: [
    { name: "Organisation", pole_class: "organisation", channel: "c1", shape: "square", identifiers: ["company_number"], properties: [{ name: "name", type: "string", indexed: true }, { name: "notes", type: "string", indexed: false }] },
    { name: "Depot", pole_class: "location", channel: "c2", shape: "circle", identifiers: ["depot_code"], properties: [{ name: "town", type: "string", indexed: false }] },
    {
      name: "Delivery",
      pole_class: "event",
      channel: "c3",
      shape: "diamond",
      identifiers: ["delivery_ref"],
      // Slice IS4m1a: what the Map step binds.
      properties: [
        { name: "delivered_at", type: "datetime", indexed: false },
        { name: "grid_ref", type: "string", indexed: false },
        { name: "driver_family_name", type: "string", indexed: false },
        { name: "msisdn", type: "string", indexed: false },
      ],
    },
    { name: "Document", pole_class: "object", channel: "c5", shape: "square", identifiers: ["doc_ref"], properties: [{ name: "object_ref", type: "string", indexed: false }, { name: "title", type: "string", indexed: false }] },
    { name: "Parcel", pole_class: "object", channel: "c4", shape: "triangle", identifiers: [], properties: [] },
  ],
  edge_types: [
    { name: "SUPPLIES", from: ["Organisation"], to: ["Depot"], directed: true },
    { name: "SUPPLIED_BY", from: ["Delivery"], to: ["Organisation"], directed: true },
    { name: "LIKELY_SAME_SUPPLIER", from: ["Delivery"], to: ["Organisation"], directed: false, basis: "probabilistic" },
    // Two link types between one pair (slice IS4g2c): a link drawn on the canvas between a Delivery and a Depot leaves the type to choose.
    { name: "DELIVERED_TO", from: ["Delivery"], to: ["Depot"], directed: true },
    { name: "COLLECTED_FROM", from: ["Delivery"], to: ["Depot"], directed: true },
    { name: "SAME_AS", from: ["*"], to: ["*"], directed: false, system: true },
    // A system type with a name of its own, so that a test of "no system type" is not passed by the SAME_AS name alone.
    { name: "RESOLVED_INTO", from: ["Delivery"], to: ["Organisation"], directed: true, system: true },
    { name: "NOT_SAME_AS", from: ["*"], to: ["*"], directed: false, system: true },
  ],
};

/** The classifications from least to most restrictive, as the fake's one handling scheme ranks them. */
const RANK = ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"];

/** `GET /v1/ingest/transforms`, as the real catalogue gives it (`knowledge_adapters.REGISTRY`, `ARITY`, `STRUCTURED_PARTS`). */
export const TRANSFORMS = [
  { name: "msisdn", arity: 1, parts: [] },
  { name: "imei", arity: 1, parts: [] },
  { name: "imsi", arity: 1, parts: [] },
  { name: "email", arity: 1, parts: [] },
  { name: "datetime", arity: 1, parts: [] },
  { name: "person_name", arity: 1, parts: ["family", "given"] },
  { name: "address", arity: 1, parts: ["lines", "postcode", "gazetteer_id"] },
  { name: "iban", arity: 1, parts: [] },
  { name: "card", arity: 1, parts: [] },
  { name: "coordinate_lon", arity: 2, parts: [] },
  { name: "coordinate_lat", arity: 2, parts: [] },
  { name: "geometry_ref", arity: 2, parts: [] },
  { name: "polygon_ref", arity: 8, parts: [] },
  { name: "grid_ref", arity: 3, parts: [] },
  { name: "postcode", arity: 1, parts: [] },
  { name: "account_ref", arity: 1, parts: [] },
  { name: "split", arity: 1, parts: [] },
];

type Item = { ref: string; type: string; on_match?: string; match_on?: string | null; properties?: Record<string, unknown> };

/** The rules `check_recipe_rules` applies at a Map save that the fake models, in their words (`services/ingest/recipe_rules.py`). */
export function templateProblems(template: { entities?: Item[]; edges?: { type: string; from: string; to: string }[] }, ontology: typeof ONTOLOGY = ONTOLOGY): string[] {
  const problems: string[] = [];
  const types = new Map(ontology.entity_types.map((t) => [t.name, t]));
  const items = new Map((template.entities ?? []).map((e) => [e.ref, e]));
  for (const e of template.entities ?? []) {
    const def = types.get(e.type);
    if (def === undefined) {
      problems.push(`item '${e.ref}': ${e.type} is not a type of the domain model`);
      continue;
    }
    if (e.on_match === "reference_only" && !e.match_on) {
      problems.push(`${e.type} is used only if it is found, so it needs a field to be found by: choose the identifier or indexed property of ${e.type} it is matched on (item '${e.ref}').`);
      continue;
    }
    if ((e.on_match === "reference" || e.on_match === "reference_only") && e.match_on) {
      const findable = new Set([...def.identifiers, ...def.properties.filter((p) => p.indexed).map((p) => p.name)]);
      if (!findable.has(e.match_on)) problems.push(`${e.type} cannot be found by ${e.match_on}: match on an identifier or an indexed property (item '${e.ref}')`);
    }
  }
  // SE9e: a Document's file is the engine's alone (`services/ingest/recipe_rules.py`, `document_file_problems`), in its words.
  for (const e of template.entities ?? []) {
    if (e.type !== "Document") continue;
    for (const name of ["object_ref", "media_kind"]) {
      if (name in (e.properties ?? {})) problems.push(`'${e.ref}' is a Document, whose '${name}' the engine alone sets, for its own text or a file it stores: a pipeline cannot set it, from a column or as a fixed value.`);
    }
  }
  for (const l of template.edges ?? []) {
    const from = items.get(l.from);
    const to = items.get(l.to);
    const def = ontology.edge_types.find((t) => t.name === l.type);
    if (from === undefined || to === undefined) problems.push(`link ${l.type}: it joins an item the template does not hold`);
    else if (def === undefined || def.system || !(def.from.includes(from.type) || def.from[0] === "*") || !(def.to.includes(to.type) || def.to[0] === "*")) {
      problems.push(`a ${l.type} link may not join ${from.type} to ${to.type}`);
    }
  }
  return problems;
}

/** The deployment's ontology with `dataset`'s own types added, as the Conduit composes it (B1). */
function ontologyOf(person: Person, dataset: string): typeof ONTOLOGY {
  const own = person.ownTypes?.[dataset];
  if (own === undefined) return ONTOLOGY;
  return { ...ONTOLOGY, entity_types: [...ONTOLOGY.entity_types, ...(own.entity_types as typeof ONTOLOGY.entity_types)], edge_types: [...ONTOLOGY.edge_types, ...(own.edge_types as typeof ONTOLOGY.edge_types)] };
}

/**
 * `GET /v1/ontology` (any signed-in person: the bearer alone), and `PUT …/row-template` in the real route's order: the bearer,
 * Edit pipelines, a composite case (409), the case (404; the editor's level, 403 for a viewer), the pipeline (404 alike), a draft
 * not ready to map (409 `recipe_not_ready_for_profile`), then the recipe rules (422 `recipe_rule`, every problem) and draft-only.
 */
function answerTargets(inner: FakeConduit, req: IncomingMessage, body: string, res: ServerResponse): boolean {
  const target = new URL(req.url ?? "/", "http://conduit.test");
  const method = req.method ?? "GET";
  if (target.pathname === "/v1/ingest/transforms" && method === "GET") {
    inner.calls.push({ method, url: req.url ?? "", path: target.pathname, query: target.searchParams, headers: req.headers, rawHeaders: req.rawHeaders, body });
    const header = req.headers["authorization"];
    if (!(typeof header === "string" && header.startsWith("Bearer ") && inner.people.has(header.slice(7)))) return void send(res, 401, { detail: "Not authenticated" }), true;
    const planted = inner.planted.get(target.pathname);
    if (planted !== undefined && planted !== "dropped") return void send(res, planted.status, planted.body), true;
    return void send(res, 200, TRANSFORMS), true;
  }
  const save = /^\/v1\/investigations\/([^/]+)\/ingest\/recipes\/([^/]+)\/row-template$/.exec(target.pathname);
  const own = /^\/v1\/datasets\/([^/]+)\/ontology$/.exec(target.pathname);
  if (!(target.pathname === "/v1/ontology" && method === "GET") && !(own && method === "GET") && !(save && method === "PUT")) return false;
  inner.calls.push({ method, url: req.url ?? "", path: target.pathname, query: target.searchParams, headers: req.headers, rawHeaders: req.rawHeaders, body });
  const header = req.headers["authorization"];
  const person = typeof header === "string" && header.startsWith("Bearer ") ? inner.people.get(header.slice(7)) : undefined;
  if (!person) return void send(res, 401, { detail: "Not authenticated" }), true;
  const planted = inner.planted.get(target.pathname);
  if (planted !== undefined && planted !== "dropped") return void send(res, planted.status, planted.body), true;
  if (own) {
    // The real route's order (B1): the bearer, Edit pipelines, then the dataset's own gate (404 as for none, for a dataset none
    // of the person's cases reads, or one denied them).
    const dataset = decodeURIComponent(own[1] as string);
    if (!person.rights.includes("edit_pipelines")) return void send(res, 403, { detail: { error: "right_required", right: "edit_pipelines" } }), true;
    const reads = person.cases.some((c) => (c.dataset_ids ?? []).includes(dataset)) && !(person.datasetsDenied ?? []).includes(dataset);
    if (!reads) return void send(res, 404, { detail: "Not Found" }), true;
    return void send(res, 200, ontologyOf(person, dataset)), true;
  }
  if (!save) return void send(res, 200, ONTOLOGY), true;
  if (!person.rights.includes("edit_pipelines")) return void send(res, 403, { detail: { error: "right_required", right: "edit_pipelines" } }), true;
  if (person.datasetKind === "composite") return void send(res, 409, { error: "composite_read_only", detail: "This case reads a composite dataset, which is read-only: nothing is loaded into it." }), true;
  const opened = person.cases.find((c) => c.id === decodeURIComponent(save[1] as string));
  if (!opened || (person.casesDenied ?? []).includes(opened.id)) return void send(res, 404, { error: "investigation_not_found" }), true;
  if (opened.level === "viewer") return void send(res, 403, { detail: "editor access is needed on this case; this account has viewer" }), true;
  const id = decodeURIComponent(save[2] as string);
  const reach = new Set(opened.dataset_ids ?? []);
  const recipe = (person.pipelines ?? []).find(
    (r) => r["recipe_id"] === id && (r["owning_unit"] === undefined || r["owning_unit"] === "unit-1") && (r["dataset_id"] == null || reach.has(String(r["dataset_id"]))),
  );
  if (recipe === undefined) return void send(res, 404, { error: "studio_recipe_not_found" }), true;
  if (recipe["ready_for_profile"] !== true) return void send(res, 409, { error: "recipe_not_ready_for_profile" }), true;
  let sent: { row_template?: { entities?: Item[]; edges?: { type: string; from: string; to: string }[] }; unmapped_fields?: unknown };
  try {
    sent = JSON.parse(body) as typeof sent;
  } catch {
    return void send(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] }), true;
  }
  if (typeof sent?.row_template !== "object" || sent.row_template === null || !Array.isArray(sent.row_template.entities)) {
    return void send(res, 422, { detail: [{ type: "missing", loc: ["body", "row_template"], msg: "Field required" }] }), true;
  }
  // The recipe's own dataset's ontology (B1): its own types are checked as the core's are.
  const problems = templateProblems(sent.row_template, ontologyOf(person, String(recipe["dataset_id"] ?? DATASET)));
  if (problems.length > 0) return void send(res, 422, { error: "recipe_rule", problems }), true;
  // `validate_handling_tightens` (`services/api/studio_map.py`): an element's override may tighten the source's marking, never
  // loosen it (422 `handling_loosened`, its words in `detail`).
  const baseline = String((recipe["handling"] as Record<string, unknown> | undefined)?.["classification"] ?? "OFFICIAL");
  for (const element of [...(sent.row_template.entities ?? []), ...(sent.row_template.edges ?? [])] as { handling?: { classification?: unknown } | null }[]) {
    const classification = element.handling?.classification;
    if (typeof classification === "string" && RANK.indexOf(classification) < RANK.indexOf(baseline)) {
      return void send(res, 422, { error: "handling_loosened", detail: `handling override classification '${classification}' is less restrictive than the source's own '${baseline}' — an override may tighten a source's marking, never loosen it` }), true;
    }
  }
  if (recipe["status"] !== "draft") return void send(res, 409, { error: "studio_recipe_not_a_draft" }), true;
  recipe["row_template"] = sent.row_template;
  recipe["unmapped_fields"] = Array.isArray(sent.unmapped_fields) ? sent.unmapped_fields : [];
  send(res, 200, recipe);
  return true;
}

// ------------------------------------------------------------------------------------------------ the expert steps (IS4h)

/** The sandbox gate's words for one SQL step that the fake models (`studio_staging.sql_check`): one SELECT, no file, its `_ref`. */
export function sqlProblems(step: { label?: string; config?: Record<string, unknown> }): string[] {
  const select = typeof step.config?.["select"] === "string" ? (step.config["select"] as string) : "";
  const label = step.label ?? "SQL";
  const problems: string[] = [];
  if (!/^\s*select\b/i.test(select) || select.includes(";")) problems.push(`the SQL step '${label}' is not one SELECT`);
  if (/\bread_(csv|parquet|json)\b/i.test(select)) problems.push(`the SQL step '${label}' reads a file: it reads only the tables it names`);
  if (!/\b_ref\b/.test(select)) problems.push(`the SQL step '${label}' does not carry _ref: each row it gives must name the input rows it came from`);
  return problems;
}

/**
 * `POST …/sql-check`, in the real route's order: the bearer, `write_sql_transforms` (403 `right_required`, the route's own
 * dependency, before the case), the case (404; the editor's level, 403 for a viewer), the pipeline (404 alike), then the gate's
 * words for that one step of the pipeline sent. Nothing is saved and nothing runs over a row.
 */
function answerExpert(inner: FakeConduit, req: IncomingMessage, body: string, res: ServerResponse): boolean {
  const target = new URL(req.url ?? "/", "http://conduit.test");
  const found = /^\/v1\/investigations\/([^/]+)\/ingest\/recipes\/([^/]+)\/sql-check$/.exec(target.pathname);
  if (!found || req.method !== "POST") return false;
  inner.calls.push({ method: "POST", url: req.url ?? "", path: target.pathname, query: target.searchParams, headers: req.headers, rawHeaders: req.rawHeaders, body });
  const header = req.headers["authorization"];
  const person = typeof header === "string" && header.startsWith("Bearer ") ? inner.people.get(header.slice(7)) : undefined;
  if (!person) return void send(res, 401, { detail: "Not authenticated" }), true;
  if (!person.rights.includes("write_sql_transforms")) return void send(res, 403, { detail: { error: "right_required", right: "write_sql_transforms" } }), true;
  const opened = person.cases.find((c) => c.id === decodeURIComponent(found[1] as string));
  if (!opened) return void send(res, 404, { error: "investigation_not_found" }), true;
  if (opened.level === "viewer") return void send(res, 403, { detail: "editor access is needed on this case; this account has viewer" }), true;
  const recipe = (person.pipelines ?? []).find((r) => r["recipe_id"] === decodeURIComponent(found[2] as string));
  if (recipe === undefined) return void send(res, 404, { error: "studio_recipe_not_found" }), true;
  let sent: { pipeline?: Graph; step?: string };
  try {
    sent = JSON.parse(body) as typeof sent;
  } catch {
    return void send(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] }), true;
  }
  const step = sent.pipeline?.nodes?.find((n) => n.id === sent.step && n.kind === "sql");
  return void send(res, 200, { step: sent.step, problems: step === undefined ? [`the pipeline has no SQL step '${String(sent.step)}'`] : sqlProblems(step) }), true;
}

// ------------------------------------------------------------------------------------------------ Test, Deploy and Load now (IS4e)

/** Planted answers for the editor's three actions: the run's refusal (`source_above_clearance`, say), by route. */
const ACTION_FAULTS = new WeakMap<Person, Partial<Record<"verify" | "publish" | "run", { status: number; body: unknown }>>>();
export function refuseAction(person: Person, faults: Partial<Record<"verify" | "publish" | "run", { status: number; body: unknown }>>): Person {
  ACTION_FAULTS.set(person, faults);
  return person;
}

/** A dry run's report (`VerifyReport`), as the Test page reads it. */
export const VERIFIED = {
  rows_read: 10,
  rows_deduplicated: 0,
  sample_is_whole_source: false,
  values_masked: false,
  entities_by_type: { Organisation: { created: 3, referenced: 2 } },
  edges_by_type: { SUPPLIES: { created: 4 } },
  rejections: [],
  nodes: [],
  edges: [],
  would_raise: [],
  checks_not_judged: [],
  checks_judged: 0,
};

/**
 * `POST …/verify`, `…/publish` and `…/run`, in the real routes' order: the bearer; the route's right (`verify_pipelines`,
 * `publish_pipelines`, `run_pipelines`); a composite case (409, for Deploy and Run); the case (404; the editor's level, 403 for a
 * viewer); the pipeline (404 alike); then the route's own: Test refuses a pipeline with no template (422 `recipe_not_mapped`) and
 * marks the draft verified; Deploy refuses anything but a draft (409) and an unverified draft (409 `studio_recipe_not_verified`),
 * then deploys it; Run refuses anything but a deployed pipeline (409 `recipe_not_runnable`), then answers a run's report.
 */
function answerActions(inner: FakeConduit, req: IncomingMessage, body: string, res: ServerResponse): boolean {
  const target = new URL(req.url ?? "/", "http://conduit.test");
  const found = /^\/v1\/investigations\/([^/]+)\/ingest\/recipes\/([^/]+)\/(verify|publish|run)$/.exec(target.pathname);
  if (!found || req.method !== "POST") return false;
  const header = req.headers["authorization"];
  const person = typeof header === "string" && header.startsWith("Bearer ") ? inner.people.get(header.slice(7)) : undefined;
  // Only a person this fake keeps pipelines for is answered here; any other is the Studio fake's (IS5e1's and IS5g1's seeds).
  if (person !== undefined && (person.pipelines ?? []).length === 0) return false;
  inner.calls.push({ method: "POST", url: req.url ?? "", path: target.pathname, query: target.searchParams, headers: req.headers, rawHeaders: req.rawHeaders, body });
  if (!person) return void send(res, 401, { detail: "Not authenticated" }), true;
  const route = found[3] as "verify" | "publish" | "run";
  const right = route === "verify" ? "verify_pipelines" : route === "publish" ? "publish_pipelines" : "run_pipelines";
  if (!person.rights.includes(right)) return void send(res, 403, { detail: { error: "right_required", right } }), true;
  if (route !== "verify" && person.datasetKind === "composite") return void send(res, 409, { error: "composite_read_only", detail: "This case reads a composite dataset, which is read-only: nothing is loaded into it." }), true;
  const opened = person.cases.find((c) => c.id === decodeURIComponent(found[1] as string));
  if (!opened || (person.casesDenied ?? []).includes(opened.id)) return void send(res, 404, { error: "investigation_not_found" }), true;
  if (opened.level === "viewer") return void send(res, 403, { detail: "editor access is needed on this case; this account has viewer" }), true;
  const id = decodeURIComponent(found[2] as string);
  const reach = new Set(opened.dataset_ids ?? []);
  const recipe = (person.pipelines ?? []).find(
    (r) => r["recipe_id"] === id && (r["owning_unit"] === undefined || r["owning_unit"] === "unit-1") && (r["dataset_id"] == null || reach.has(String(r["dataset_id"]))),
  );
  if (recipe === undefined) return void send(res, 404, { error: "studio_recipe_not_found" }), true;
  const fault = ACTION_FAULTS.get(person)?.[route];
  if (fault !== undefined) return void send(res, fault.status, fault.body), true;
  if (route === "verify") {
    if (recipe["row_template"] == null) return void send(res, 422, { error: "recipe_not_mapped" }), true;
    recipe["verified_at"] = "2026-11-29T12:00:00Z";
    return void send(res, 200, VERIFIED), true;
  }
  if (route === "publish") {
    if (recipe["status"] !== "draft") return void send(res, 409, { error: "studio_recipe_not_a_draft" }), true;
    if (!recipe["verified_at"]) return void send(res, 409, { error: "studio_recipe_not_verified", detail: "Test this pipeline first: a pipeline is deployed once Test has passed." }), true;
    recipe["status"] = "published";
    return void send(res, 200, recipe), true;
  }
  if (recipe["status"] !== "published") return void send(res, 409, { error: "recipe_not_runnable", detail: `pipeline '${id}' is '${String(recipe["status"])}', not published — only a published pipeline can be run` }), true;
  return void send(res, 200, { load_id: "load-0001", withheld: false, rows_read: 10, nodes_created: 3, nodes_referenced: 2, edges_created: 4, rows_held: 0, rejections: [], rule_notes: [] }), true;
}

/**
 * The Studio's fake Conduit with the editor's own routes before it: a front server that answers them, logging each call in the
 * same `calls` as the fake, and passes every other request on to `fakeConduit` unchanged.
 */
export async function editorConduit(people: Person[]): Promise<FakeConduit> {
  const inner = await fakeConduit(people);
  const upstream = new URL(inner.url);
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      if (answerEditor(inner, req, body.toString("utf8"), res) || answerDefinition(inner, req, body.toString("utf8"), res) || answerEditing(inner, req, body.toString("utf8"), res) || answerTargets(inner, req, body.toString("utf8"), res) || answerExpert(inner, req, body.toString("utf8"), res) || answerActions(inner, req, body.toString("utf8"), res)) return;
      const onward = httpRequest(
        { host: upstream.hostname, port: upstream.port, method: req.method, path: req.url, headers: req.headers },
        (answer) => {
          res.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(res);
        },
      );
      onward.on("error", () => res.destroy());
      onward.end(body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const stopInner = inner.stop;
  return Object.assign(inner, {
    url: `http://127.0.0.1:${port}`,
    stop: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await stopInner();
    },
  });
}

/** The GOV.UK pages service on the fake Conduit, for the browser cases: `editor()` signed in, on a free port. */
export async function startEditorService(assets: Assets, me: Person = editor()): Promise<Govuk & { me: Person }> {
  // The person itself, not a copy: a preview's seed is kept by the person (`seedPreview`).
  const token = me.token;
  const conduit = await editorConduit([me]);
  const said: string[] = [];
  const io = { log: () => undefined, error: (message: string) => void said.push(message), exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://pages.example.org",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-editor-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error(`the pages server did not start: ${said.join(" ")}`);
  return {
    me,
    base: `http://127.0.0.1:${running.port}`,
    stop: async () => {
      await running.stop();
      await conduit.stop();
    },
  };
}
