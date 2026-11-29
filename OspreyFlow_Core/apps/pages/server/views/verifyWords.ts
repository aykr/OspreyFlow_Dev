/**
 * Verify's words and the plain logic they read from (slice IS5g1; scenario VF), re-expressed from the React Test screen
 * (`apps/workspace/src/ingest/verify/VerifyScreen.tsx`, `WouldRaisePanel.tsx`) for the GOV.UK tree's page, as tables in the graph's place
 * (the graph is IS5g2's). Nothing here is a page or a call. The report's `nodes` and `edges` are never read here: they are the graph's.
 */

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
}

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
  title: "Ingest Studio · Test",
  heading: "Test",
  intro:
    "A dry run over the profiled sample. Nothing is written, but an entity set to reference an existing one is looked up in the live graph, at your own clearance. Nothing is deployed until Test passes.",
  again: "Running the test again (or reloading this page after it) runs it once more; that is harmless.",
  run: "Run the test",
  choose: "Choose a pipeline to test:",
  noPipelines: "No pipeline loads into this dataset yet.",
  noDataset: "This case loads into no dataset, so it has no pipelines.",
  rowsRead: (n: number, whole: boolean) => `${n} row(s) read${whole ? " — the whole source." : " — the source has more rows than were verified."}`,
  deduplicated: (n: number) => `${n} deduplicated`,
  alreadyLoaded: (n: number) => `${n} ${n === 1 ? "row" : "rows"} already loaded into this case, would be skipped`,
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
} as const;
