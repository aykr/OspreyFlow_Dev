/**
 * A step's preview on the GOV.UK tree (slice PV1; ADR-140 decision 14 and Amendment 23; `spec/09_INGEST_STUDIO.md` §1.5, item 9;
 * Scenario PD, rows PD15 to PD26): the drawer's Preview, asked for by `&view=preview`. It writes nothing, and it is never Test.
 *
 * What each thing previews, as React's Preview does (`apps/workspace/src/ingest/dag/NodePreview.tsx`, `StagingDrawer.tsx`):
 *  - **the pipeline's own source, and its profile:** the sample's rows, one read a row (`GET …/map/sample-rows/{i}`), from row 0
 *    until the sample's last row or ten rows (`PREVIEW_ROWS`), whichever comes first. The staging preview cannot take a source's
 *    table (it refuses a step the pipeline does not hold), so these reads are the only way to a source's rows. Another source has
 *    no reads of its own: its rows are previewed in the steps that read it;
 *  - **a staging step:** `POST …/staging-preview` for that step, with the pipeline as the page read it: the rows it gives from the
 *    first ten rows of each source, and the save gate's refusals above the table;
 *  - **a target item, a target link, the map and the load:** `POST …/preview-graph`, Test's dry run, which marks nothing, drawn as
 *    the report's tables (the Test page's own reader, `verifyWords.ts`); it needs the right to test pipelines, so for a person
 *    without it (`GET /v1/me/rights`) the right's words are said and the dry run is never asked for.
 *
 * **Never a bare slice (rule 2).** Every table's caption says how many rows it shows and of what: the first ten rows of the sample,
 * or all of them. A value the Conduit shape-masked is shown as sent and the masking said; nothing is filled in. A refusal is one
 * sentence (rule 3): the Conduit's 403 and 404 for the pipeline, the case or the level are one answer, with no row, count or
 * column. A failure, or an answer that is not a preview, is an alert, never an empty table.
 */
import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import type { Chosen } from "./views/pipelineWords.js";
import { PIPELINES_WORDS } from "./views/pipelinesWords.js";
import { ROW_OUTCOME_WORDS, readReport } from "./views/verifyWords.js";
import type { Report } from "./views/verifyWords.js";

/** The most rows a preview shows (`NodePreview.tsx`'s `PREVIEW_ROWS`). */
export const PREVIEW_ROWS = 10;

export const PREVIEW_WORDS = {
  heading: "Preview",
  notTest: "A preview is not Test: nothing is marked tested and nothing is written.",
  rowHeader: "Row",
  firstRows: (n: number) => `The first ${n} rows of the sample`,
  allRows: (n: number) => (n === 1 ? "The one row of the sample" : `All ${n} rows of the sample`),
  stepRows: (n: number, sampled: number) =>
    `The ${n} ${n === 1 ? "row" : "rows"} this step gives from ${sampled >= PREVIEW_ROWS ? `the first ${sampled}` : `all ${sampled}`} rows of each source`,
  noRows: "The sample has no rows.",
  stepNoRows: "This step gives no rows from the sample.",
  masked: "You are not cleared for this source's marking, so its values are shown shape-masked.",
  withheld: "You may not view every row this step reads, so its preview is withheld.",
  /** `StagingDrawer.tsx`'s heading over the gate's refusals. */
  problems: "What the save gate refuses",
  otherSource: "This source's rows are previewed in the steps that read it.",
  noPreview: "This step has no rows of its own to preview.",
  graphLede: "What the targets would make from the sample, by Test's dry run. It marks nothing.",
  /** `NodePreview.tsx`'s `PREVIEW_ERRORS.right_required`. */
  graphRight: "A graph Preview runs Test's dry run, so it needs the right to test pipelines, which you do not hold.",
  expertRight: "This preview would run an expert step that is not saved, which needs the right to write SQL transforms.",
  refused: "This preview is not available to you: it needs rights you do not hold, or the pipeline is no longer one of this dataset's.",
  unreadable: "The preview could not be read just now. Try again in a few minutes.",
  settings: "Settings",
  ended: PIPELINES_WORDS.ended,
  // The graph preview (slice PV2).
  graphHeading: "The graph the first rows would make",
  graphNeedsScripts: "The graph needs scripts; the tables below show the same rows.",
  graphCanvasLabel: "The graph the first rows would make, drawn: each item and link. The arrow keys move between them, each said.",
  graphNodeSaid: (label: string, type: string) => `${label}: ${type}.`,
  graphLinkSaid: (label: string) => `${label}.`,
  // A transformation's preview (batch 1, slice 11; the design's §5.5).
  goingIn: "The column going in, and the result beside it.",
  kept: (out: number, read: number) => `Kept ${out} of the ${read} ${read === 1 ? "row" : "rows"} it read.`,
} as const;

/** `NodePreview.tsx`'s `PREVIEW_ERRORS`: a refusal the routes name by a code, in the screen's words. */
const PREVIEW_ERRORS: Record<string, string> = {
  recipe_not_ready_for_profile: "Choose this pipeline's source first: there is nothing to preview yet.",
  row_template_missing: "Map has nothing saved yet, so there is no graph to preview. Open the map editor and save it.",
  connector_not_available: "This source's connector has no reader yet, so it cannot be previewed.",
  source_unreadable: "The source could not be read. Check it is still where the source says.",
  source_handling_incomplete: "This source's marking is incomplete, so it cannot be previewed.",
  ontology_violation: "The map does not match the domain model. Open the map editor and check the element named.",
};

export interface PreviewTable {
  caption: string;
  columns: string[];
  rows: { n: number; cells: string[] }[];
}

export type PreviewView =
  | { kind: "table"; table: PreviewTable | null; empty: string; problems: string[]; masked: boolean; kept?: string | null; note?: string | null }
  | { kind: "graph"; report: Report; drawing: PreviewGraph; rows: { caption: string; rows: string[][] } | null }
  | { kind: "words"; words: string; alert: boolean };

const words = (text: string, alert = false): PreviewView => ({ kind: "words", words: text, alert });
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isTextRecord = (value: unknown): value is Record<string, string> => isObject(value) && Object.values(value).every((v) => typeof v === "string");

interface Answer {
  status: number;
  json: unknown;
}
async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Answer> {
  try {
    const reply = await conduit(call);
    return { status: reply.status, json: reply.json };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return { status: 0, json: undefined };
    throw error;
  }
}

/** A refusal or a failure in words: a code the screen names, the expert right, one sentence for any other 403 or 404, else an alert. */
function refusal(answer: Answer): PreviewView {
  const said = isObject(answer.json) ? answer.json : {};
  const detail = isObject(said["detail"]) ? said["detail"] : {};
  const code = typeof said["error"] === "string" ? said["error"] : typeof detail["error"] === "string" ? detail["error"] : undefined;
  if (answer.status === 403 && code === "right_required" && (said["right"] ?? detail["right"]) === "write_sql_transforms") return words(PREVIEW_WORDS.expertRight);
  if (answer.status === 409 && code !== undefined && Object.hasOwn(PREVIEW_ERRORS, code)) return words(PREVIEW_ERRORS[code] as string);
  if (answer.status === 403 || answer.status === 404) return words(PREVIEW_WORDS.refused);
  if (answer.status === 401) return words(PREVIEW_WORDS.ended, true);
  return words(PREVIEW_WORDS.unreadable, true);
}

function tableOf(caption: string, columns: string[], rows: Record<string, string>[]): PreviewTable {
  return { caption, columns, rows: rows.map((row, at) => ({ n: at + 1, cells: columns.map((c) => row[c] ?? "") })) };
}

/** The pipeline's own source: its sample's rows, one read each, from row 0 to the last or the tenth. */
async function sampleOf(conduit: Conduit, base: string[]): Promise<PreviewView> {
  const rows: Record<string, string>[] = [];
  let masked = false;
  let whole = false;
  for (let at = 0; at < PREVIEW_ROWS; at += 1) {
    const answer = await ask(conduit, { path: v1(...base, "map", "sample-rows", String(at)) });
    const said = isObject(answer.json) ? answer.json : {};
    // The sample's end, past its last row: what the rows already read are, and never a failure.
    if (answer.status === 404 && said["error"] === "row_index_out_of_range") {
      whole = true;
      break;
    }
    if (answer.status !== 200) return refusal(answer);
    if (said["row_index"] !== at || !isTextRecord(said["values"]) || typeof said["is_last_row"] !== "boolean" || typeof said["values_masked"] !== "boolean") {
      return words(PREVIEW_WORDS.unreadable, true);
    }
    rows.push(said["values"]);
    masked ||= said["values_masked"];
    if (said["is_last_row"]) {
      whole = true;
      break;
    }
  }
  if (rows.length === 0) return { kind: "table", table: null, empty: PREVIEW_WORDS.noRows, problems: [], masked };
  const caption = whole ? PREVIEW_WORDS.allRows(rows.length) : PREVIEW_WORDS.firstRows(rows.length);
  return { kind: "table", table: tableOf(caption, Object.keys(rows[0] as Record<string, string>), rows), empty: "", problems: [], masked };
}

/**
 * The columns a transformation's preview shows (batch 1, slice 11): a Derive's columns going in and its result, a Lookup's column
 * it matches on and what it adds; null for every other step, which shows every column it gives. Only columns the step gives.
 */
function focusOf(config: Record<string, unknown>, kind: string, given: readonly string[]): string[] | null {
  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  let wanted: string[] = [];
  if (kind === "derive") wanted = [...strings(config["columns"]), ...(typeof config["column"] === "string" ? [config["column"]] : [])];
  else if (kind === "lookup") {
    const added = (Array.isArray(config["add"]) ? config["add"] : []).filter(isObject).map((a) => (typeof a["as"] === "string" && a["as"] !== "" ? a["as"] : a["column"])).filter((x): x is string => typeof x === "string");
    wanted = [...(typeof config["on"] === "string" ? [config["on"]] : []), ...added];
  } else return null;
  const shown = wanted.filter((c, i) => given.includes(c) && wanted.indexOf(c) === i);
  return shown.length > 0 ? shown : null;
}

/** A staging step: the staging preview of that step, with the pipeline as the page read it. */
async function stagingOf(conduit: Conduit, base: string[], pipeline: unknown, step: string): Promise<PreviewView> {
  const answer = await ask(conduit, { method: "POST", path: v1(...base, "staging-preview"), json: { pipeline, step } });
  if (answer.status !== 200) return refusal(answer);
  const p = answer.json;
  if (
    !isObject(p) ||
    p["step"] !== step ||
    !Array.isArray(p["problems"]) ||
    !p["problems"].every((x) => typeof x === "string") ||
    !Array.isArray(p["columns"]) ||
    !p["columns"].every((x) => typeof x === "string") ||
    !Array.isArray(p["rows"]) ||
    !p["rows"].every(isTextRecord) ||
    typeof p["rows_sampled"] !== "number"
  ) {
    return words(PREVIEW_WORDS.unreadable, true);
  }
  const problems = p["problems"] as string[];
  const rows = p["rows"] as Record<string, string>[];
  if (p["values_masked"] === true && rows.length === 0) return { kind: "table", table: null, empty: PREVIEW_WORDS.withheld, problems, masked: false };
  if (rows.length === 0) return { kind: "table", table: null, empty: PREVIEW_WORDS.stepNoRows, problems, masked: false };
  // Never more than the preview shows, and the caption says what they are of.
  const shown = rows.slice(0, PREVIEW_ROWS);
  const caption = PREVIEW_WORDS.stepRows(shown.length, p["rows_sampled"]);
  // Slice 11: a Derive's or a Lookup's columns going in beside its result; a Filter's rows kept of those it read, by the Conduit's
  // own counts (`StagingStepCount`), never guessed from the rows shown.
  const node = (isObject(pipeline) && Array.isArray(pipeline["nodes"]) ? (pipeline["nodes"] as unknown[]) : []).filter(isObject).find((n) => n["id"] === step);
  const kind = typeof node?.["kind"] === "string" ? node["kind"] : "";
  const focus = focusOf(isObject(node?.["config"]) ? node["config"] : {}, kind, p["columns"] as string[]);
  const count = (Array.isArray(p["counts"]) ? p["counts"] : []).filter(isObject).find((c) => c["step"] === step);
  const kept = (kind === "filter" || kind === "dedupe") && typeof count?.["rows_in"] === "number" && typeof count["rows_out"] === "number" ? PREVIEW_WORDS.kept(count["rows_out"], count["rows_in"]) : null;
  return {
    kind: "table",
    table: tableOf(caption, focus ?? (p["columns"] as string[]), shown),
    empty: "",
    problems,
    masked: p["values_masked"] === true,
    kept,
    note: focus === null ? null : PREVIEW_WORDS.goingIn,
  };
}

/** What the targets would make: the dry run's report, for a holder of the right to test pipelines. */
/**
 * The graph preview's data (slice PV2): the dry run's own nodes and links, **type by type no more than its tables count** and none of
 * a type they do not list, so nothing is drawn that the tables do not count; each re-keyed (`n1`, `e1`, …) and labelled by its type and
 * its place among its type's ("Organisation 1"), so no identifier of a node reaches the page. A link is kept only between two kept nodes.
 */
export interface PreviewGraph {
  page: "preview-graph";
  nodes: { id: string; type: string; label: string; said: string }[];
  edges: { id: string; source: string; target: string; type: string; label: string; said: string }[];
}
export function previewGraphOf(body: unknown, report: Report): PreviewGraph {
  const raw = isObject(body) ? body : {};
  const allowed = new Map(report.entities.map((e) => [e.type, e.created + e.referenced]));
  const allowedLinks = new Map(report.edges.map((e) => [e.type, e.created]));
  const kept = new Map<string, { id: string; label: string }>();
  const seen = new Map<string, number>();
  const nodes: PreviewGraph["nodes"] = [];
  for (const n of (Array.isArray(raw["nodes"]) ? raw["nodes"] : []).filter(isObject)) {
    const type = typeof n["type"] === "string" ? n["type"] : "";
    const of = seen.get(type) ?? 0;
    if (typeof n["id"] !== "string" || of >= (allowed.get(type) ?? 0)) continue;
    seen.set(type, of + 1);
    const id = `n${nodes.length + 1}`;
    const label = `${type} ${of + 1}`;
    kept.set(n["id"], { id, label });
    nodes.push({ id, type, label, said: PREVIEW_WORDS.graphNodeSaid(label, type) });
  }
  const seenLinks = new Map<string, number>();
  const edges: PreviewGraph["edges"] = [];
  for (const e of (Array.isArray(raw["edges"]) ? raw["edges"] : []).filter(isObject)) {
    const type = typeof e["type"] === "string" ? e["type"] : "";
    const from = kept.get(String(e["source"]));
    const to = kept.get(String(e["target"]));
    const of = seenLinks.get(type) ?? 0;
    if (from === undefined || to === undefined || of >= (allowedLinks.get(type) ?? 0)) continue;
    seenLinks.set(type, of + 1);
    const label = `${type}: ${from.label} to ${to.label}`;
    edges.push({ id: `e${edges.length + 1}`, source: from.id, target: to.id, type, label, said: PREVIEW_WORDS.graphLinkSaid(label) });
  }
  return { page: "preview-graph", nodes, edges };
}

/** The graph preview's data block (decision 1), written so no `<` can end the element. */
export const previewGraphData = (graph: PreviewGraph): string => JSON.stringify(graph).replace(/</g, "\\u003c");

/** The item's own rows, row by row (batch 1, slice 12): its matched value and what the load would do; null when none is told. */
function rowsOf(report: Report, item: string | null): { caption: string; rows: string[][] } | null {
  const told = report.rowOutcomes.filter((o) => item === null || o.item === item);
  if (told.length === 0 || report.outcomeRows === 0) return null;
  return {
    caption: ROW_OUTCOME_WORDS.caption(report.outcomeRows, report.rowsRead),
    rows: told.map((o) => [String(o.row), o.value ?? ROW_OUTCOME_WORDS.nothing, o.madeByRow !== null ? ROW_OUTCOME_WORDS.madeBy(o.madeByRow) : ROW_OUTCOME_WORDS[o.outcome]]),
  };
}

async function graphOf(conduit: Conduit, base: string[], item: string | null = null): Promise<PreviewView> {
  const rights = await ask(conduit, { path: v1("me", "rights") });
  const held = isObject(rights.json) && Array.isArray(rights.json["rights"]) ? (rights.json["rights"] as unknown[]) : undefined;
  if (rights.status !== 200 || held === undefined) return words(PREVIEW_WORDS.unreadable, true);
  if (!held.includes("verify_pipelines")) return words(PREVIEW_WORDS.graphRight);
  const answer = await ask(conduit, { method: "POST", path: v1(...base, "preview-graph"), json: {} });
  if (answer.status !== 200) return refusal(answer);
  const report = readReport(answer.json);
  return report === undefined ? words(PREVIEW_WORDS.unreadable, true) : { kind: "graph", report, drawing: previewGraphOf(answer.json, report), rows: item === null ? null : rowsOf(report, item) };
}

const STAGING = new Set(["lookup", "join", "filter", "derive", "union", "dedupe", "sql", "fuzzy_match"]);
const GRAPH = new Set(["map", "load"]);

/** The preview of the chosen step, item or link of a pipeline the page has read whole (`body`). */
export async function previewOf(conduit: Conduit, at: { datasetId: string; pipelineId: string }, body: Record<string, unknown>, chosen: Chosen): Promise<PreviewView> {
  const base = ["datasets", at.datasetId, "ingest", "recipes", at.pipelineId];
  if (chosen.at === "item") {
    // The item's own rows (slice 12): its ref in the row template, by its place there.
    const template = isObject(body["row_template"]) ? body["row_template"] : {};
    const entities = (Array.isArray(template["entities"]) ? template["entities"] : []).filter(isObject);
    const ref = entities[chosen.n - 1]?.["ref"];
    return graphOf(conduit, base, typeof ref === "string" ? ref : null);
  }
  if (chosen.at !== "step") return graphOf(conduit, base);
  const graph = isObject(body["pipeline"]) ? body["pipeline"] : {};
  const nodes = (Array.isArray(graph["nodes"]) ? graph["nodes"] : []).filter(isObject);
  const node = nodes.find((n) => n["id"] === chosen.id);
  const kind = typeof node?.["kind"] === "string" ? node["kind"] : "";
  if (STAGING.has(kind)) return stagingOf(conduit, base, graph, chosen.id);
  if (GRAPH.has(kind)) return graphOf(conduit, base);
  if (kind === "source" || kind === "profile") {
    // The pipeline's own source is its first; its profile is that source's. Another source has no reads of its own.
    const first = nodes.find((n) => n["kind"] === "source");
    return kind === "profile" || first?.["id"] === chosen.id ? sampleOf(conduit, base) : words(PREVIEW_WORDS.otherSource);
  }
  return words(PREVIEW_WORDS.noPreview);
}
