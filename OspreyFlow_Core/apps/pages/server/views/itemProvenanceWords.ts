/**
 * The words and the view of one item's Provenance page (FC4; the conductor's ruling C-2135; ADR-112 Amendment 15), the prototype's
 * Provenance drawer as a page of its own.
 *
 * The page reads one route, `GET /v1/investigations/{case}/nodes/{node}/provenance` (`services/api/item_provenance.py`
 * `ItemProvenance`; its access tests at the route on ArcadeDB and Postgres, `tests/services/api/test_item_provenance_route_store.py`):
 *
 *   { "node": { "id", "label", "entity_type" },
 *     "state", "stays_inferred", "extracted_by", "extraction_confidence",   rule 5: a model's item stays a suggestion
 *     "first_seen", "last_confirmed", "drawn", "sources_withheld",
 *     "sources_per_item": true,                                            sources are stored per item, not per fact
 *     "facts": [ { "name", "value" } ],
 *     "loaded": { "pipeline", "run_started_at", "run_finished_at" } | null, null alike for no run on record and another unit's pipeline
 *     "cluster": { "members": [ItemRef] } | null,
 *     "in_this_case": [ { "label", "created_at", "change": "added" | "removed" } ],
 *     "other_cases": [ { "name" } ], "other_cases_limited": bool }        names only; a cut said, never counted (rule 2)
 *
 * The page draws no id, no type code and no provenance word (`inferred`, `asserted`): the route's own words for a state are said in
 * plain English. It filters nothing and counts nothing it was not sent (rule 3 is the route's).
 */
import { RIGHT_NEEDED_WORDS } from "./rightNeededWords.js";

export const PROVENANCE_PATH = "/cases/provenance";

/** The page of one item's provenance in one case: from the Inspector's Provenance and the item's menu. */
export const provenanceHref = (caseId: string, nodeId: string): string =>
  `${PROVENANCE_PATH}?case=${encodeURIComponent(caseId)}&node=${encodeURIComponent(nodeId)}`;
/** The way back: the case's graph with this item open in the Inspector. */
export const graphItemHref = (caseId: string, nodeId: string): string => `/cases/graph?case=${encodeURIComponent(caseId)}&node=${encodeURIComponent(nodeId)}`;

export const ITEM_PROVENANCE_WORDS = {
  about: "An item's provenance",
  title: (label: string): string => `Provenance: ${label}`,
  facts: "Where each fact comes from",
  fact: "Fact",
  value: "Value",
  source: "Source",
  ownSources: "The item's own sources",
  perItem: "Sources are kept for the whole item, not for each fact, so every fact here comes from the item's own sources.",
  noFacts: "No facts are recorded for this item.",
  withheld: "The item's sources are in data this case does not read, so none of them is named here.",
  reached: "How it reached the data",
  loadedBy: "Loaded by",
  run: "Run",
  firstSeen: "First seen",
  confirmed: "Confirmed by a person",
  matched: "Matched",
  sameAs: (names: readonly string[]): string => `Same as ${names.join(", ")}`,
  recorded: "Recorded",
  suggestedSource: "Suggested by a model",
  drawnSource: "Drawn by a person",
  suggested: (model: string | null, confidence: number | null): string => {
    const said = [model, confidence === null ? null : `${Math.round(confidence * 100)}% sure`].filter((part): part is string => part !== null);
    return `Suggested by a model${said.length ? ` (${said.join(", ")})` : ""}. It stays a suggestion until a person confirms it.`;
  },
  notLoaded: "How this item was loaded isn't shown to you.",
  inThisCase: "In this case",
  added: (label: string, date: string): string => `Added to the case's graph: ${label}, ${date}`,
  removed: (label: string, date: string): string => `Taken off the case's graph: ${label}, ${date}`,
  noSteps: "No step in this case's history put this item on its graph or took it off.",
  dossiers: "In dossiers",
  dossiersNotBuilt: "Which dossiers cite this item is not built yet.",
  other: "In your other cases",
  otherLede: "Your other cases that hold this item:",
  otherCut: "Only the first cases are shown here.",
  otherNone: "None of your other cases holds this item.",
  closing: "You see what your clearance and codes allow. Nothing here hints at items you can't see.",
  toGraph: "Back to the case's graph",
  rightTitle: "You cannot see this item's provenance",
  rightNeeded: (right: string): string =>
    right === "investigate" ? "You need the right to investigate cases to see where an item comes from." : RIGHT_NEEDED_WORDS.happened(right, "see where an item comes from"),
  rightNext: RIGHT_NEEDED_WORDS.todo,
  goneTitle: "This item could not be found",
  gone: "This item could not be found in this case, or you cannot see it.",
  goneNext: "Go back to the case's graph and choose the item again.",
  unreadableTitle: "The item's provenance could not be read",
  unreadable: "The item's provenance could not be read just now.",
  unreadableNext: "Try again in a few minutes.",
} as const;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A date and time the route sends, read; `undefined` for anything that is not one. */
function instant(value: unknown): Date | undefined {
  if (typeof value !== "string") return undefined;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? undefined : at;
}
const dayOf = (at: Date): string => `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
const timeOf = (at: Date): string => `${String(at.getUTCHours()).padStart(2, "0")}:${String(at.getUTCMinutes()).padStart(2, "0")}`;

/** A run's times: "2 March 2026, 06:00 to 06:05 UTC"; across midnight, each with its day; with no end, when it started. */
export function runWords(started: Date, finished: Date | undefined): string {
  if (finished === undefined) return `${dayOf(started)}, from ${timeOf(started)} UTC`;
  if (dayOf(started) === dayOf(finished)) return `${dayOf(started)}, ${timeOf(started)} to ${timeOf(finished)} UTC`;
  return `${dayOf(started)}, ${timeOf(started)} UTC to ${dayOf(finished)}, ${timeOf(finished)} UTC`;
}

/** A fact's name as said: `operator` reads "Operator", `date_of_birth` "Date of birth". */
const factName = (name: string): string => {
  const words = name.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const factValue = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(factValue).join(", ");
  return JSON.stringify(value);
};

export interface ProvenanceRow {
  term: string;
  value: string;
}

export interface ItemProvenanceView {
  label: string;
  facts: { name: string; value: string }[];
  withheld: boolean;
  reached: ProvenanceRow[];
  suggested?: string;
  notLoaded: boolean;
  steps: string[];
  others: string[];
  othersCut: boolean;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";

/** The route's answer as the page's view, read strictly; `undefined` when the body is not the shape above. */
export function itemProvenanceView(body: unknown): ItemProvenanceView | undefined {
  if (!isObject(body)) return undefined;
  const { node, state, stays_inferred, extracted_by, extraction_confidence, drawn, sources_withheld, facts, loaded, cluster, in_this_case, other_cases, other_cases_limited } = body;
  if (!isObject(node) || !isText(node["label"])) return undefined;
  if ((state !== "asserted" && state !== "inferred") || typeof stays_inferred !== "boolean" || typeof drawn !== "boolean" || typeof sources_withheld !== "boolean") return undefined;
  if (!(extracted_by === null || isText(extracted_by)) || !(extraction_confidence === null || typeof extraction_confidence === "number")) return undefined;
  const firstSeen = instant(body["first_seen"]);
  const confirmed = body["last_confirmed"] === null ? null : instant(body["last_confirmed"]);
  if (firstSeen === undefined || confirmed === undefined) return undefined;
  if (!Array.isArray(facts) || !Array.isArray(in_this_case) || !Array.isArray(other_cases) || typeof other_cases_limited !== "boolean") return undefined;

  const factRows: { name: string; value: string }[] = [];
  for (const fact of facts as unknown[]) {
    if (!isObject(fact) || !isText(fact["name"])) return undefined;
    factRows.push({ name: factName(fact["name"]), value: factValue(fact["value"]) });
  }

  const W = ITEM_PROVENANCE_WORDS;
  const source = stays_inferred ? W.suggestedSource : drawn ? W.drawnSource : W.recorded;
  const reached: ProvenanceRow[] = [{ term: W.source, value: source }];
  if (loaded !== null) {
    if (!isObject(loaded) || !(loaded["pipeline"] === null || isText(loaded["pipeline"]))) return undefined;
    const started = loaded["run_started_at"] === null ? null : instant(loaded["run_started_at"]);
    const finished = loaded["run_finished_at"] === null ? null : instant(loaded["run_finished_at"]);
    if (started === undefined || finished === undefined) return undefined;
    if (isText(loaded["pipeline"])) reached.push({ term: W.loadedBy, value: loaded["pipeline"] });
    if (started !== null) reached.push({ term: W.run, value: runWords(started, finished ?? undefined) });
  }
  reached.push({ term: W.firstSeen, value: dayOf(firstSeen) });
  if (confirmed !== null && !stays_inferred) reached.push({ term: W.confirmed, value: dayOf(confirmed) });
  if (cluster !== null) {
    if (!isObject(cluster) || !Array.isArray(cluster["members"])) return undefined;
    const names: string[] = [];
    for (const member of cluster["members"] as unknown[]) {
      if (!isObject(member) || !isText(member["label"])) return undefined;
      names.push(member["label"]);
    }
    if (names.length > 0) reached.push({ term: W.matched, value: W.sameAs(names) });
  }

  const steps: string[] = [];
  for (const step of in_this_case as unknown[]) {
    if (!isObject(step) || !isText(step["label"])) return undefined;
    const at = instant(step["created_at"]);
    if (at === undefined || (step["change"] !== "added" && step["change"] !== "removed")) return undefined;
    steps.push((step["change"] === "added" ? W.added : W.removed)(step["label"], dayOf(at)));
  }
  const others: string[] = [];
  for (const other of other_cases as unknown[]) {
    if (!isObject(other) || !isText(other["name"])) return undefined;
    others.push(other["name"]);
  }

  return {
    label: node["label"],
    facts: factRows,
    withheld: sources_withheld,
    reached,
    ...(stays_inferred ? { suggested: W.suggested(extracted_by, extraction_confidence) } : {}),
    // An item drawn by a person was never loaded, so nothing of its loading is withheld (the review of the page, S2).
    notLoaded: loaded === null && !drawn,
    steps,
    others,
    othersCut: other_cases_limited,
  };
}
