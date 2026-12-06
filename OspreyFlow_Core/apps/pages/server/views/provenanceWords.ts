/**
 * Load data's provenance report: its words and its strict readers (FC15; the prototype of 5 December 2026, `provrep`). The report is
 * the Conduit's `GET /v1/datasets/{id}/provenance` (items by source, counted by the graph as the reader; the period's runs) and the
 * promotions route's own list (`GET /v1/datasets/{id}/promotions`), of which the submissions decided in the period are drawn. Each
 * answer is read whole or not at all (rule 2): an answer not of its shape is said as unread, never drawn as part of a report.
 */
import { STATUS_WORDS, addsInWords } from "./promotionsWords.js";
import type { PromotionStatus } from "./promotionsWords.js";

export type Period = "7d" | "30d" | "all";
export const PERIODS: readonly Period[] = ["30d", "7d", "all"];
export const isPeriod = (value: unknown): value is Period => value === "7d" || value === "30d" || value === "all";

export const PROVENANCE_WORDS = {
  title: "Load data · Provenance report",
  lede: "Where a dataset's items came from, what changed them, and who. For data engineers and administrators. To see one item's provenance, open it on a case's graph.",
  periodLegend: "Period",
  periods: { "30d": "Last 30 days", "7d": "Last 7 days", all: "Since the dataset was made" } as Record<Period, string>,
  show: "Show",
  download: "Download the report (CSV)",
  sourcesCaption: "Where the items come from",
  sourcesHead: ["Source", "Items", "Share", "Last loaded"],
  kinds: { merged: "Merged from cases", other: "Other loads", none: "Drawn or typed, not loaded" } as Record<"merged" | "other" | "none", string>,
  notYet: "Not yet",
  noItems: "Nothing in this dataset is yours to read yet.",
  submissionsCaption: "What changed through submitted data",
  submissionsSaid: (n: number): string =>
    n === 0 ? "No submission reached a decision in the period." : `${n} ${n === 1 ? "submission" : "submissions"} reached a decision in the period.`,
  submissionsHead: ["What", "From case", "Added by", "Verified by", "Outcome"],
  submissionsRefused:
    "The submissions are not available to you: they need the right to review promotions, or the dataset is not one of yours. The rest of the report is.",
  submissionsUnread: "The submissions could not be read just now. The rest of the report is shown. Try again in a few minutes.",
  runsCaption: "Pipeline runs",
  runsHead: ["Result", "Pipeline", "When", "Added", "Matched", "Links added", "Links updated", "Rows withdrawn", "Started by"],
  /** FC15 part 2 (the owner's ruling (a) of 6 December 2026): what the two counts are, and that withdrawn is not deleted. */
  runsNote:
    "Links updated are links already there that a run added to. Rows withdrawn are rows a full refresh no longer found: their timeline events are taken back, and their items stay until their load is reverted. A run from before these two were kept says Not recorded.",
  notRecorded: "Not recorded",
  // FC15 part 1, One item (B1's route answer of 6 December 2026, 08:20; ADR-110 Amendment 21: a load writes no field of an item).
  oneCaption: "One item",
  findLabel: "Name or number",
  findButton: "Show its provenance",
  noMatch: (text: string): string => `No item in this dataset matches “${text}”.`,
  severalMatch: "More than one item matches. Choose one:",
  historyCaption: (label: string, type: string): string => `The history of ${label} (${type})`,
  historyHead: ["Revision", "When", "What happened", "Through", "By", "Fields corrected"],
  events: {
    added: "Created by a load",
    matched: "Matched by a load",
    links_updated: "A link of it updated by a load",
    withdrawn: "Its row withdrawn by a full refresh (the item stays until its load is reverted)",
    changed: "Corrected",
    merged_from_case: "Merged from a case",
    hand_added: "Added by hand",
  } as Record<string, string>,
  anotherLoad: "Another load",
  historyWithheld: "Some of this item's history is above what you may see, and is not shown.",
  noItem: "That item is not in this dataset, or you may not see it.",
  historyUnread: "The item's history could not be read just now. Try again in a few minutes.",
  noRuns: "No run of a pipeline of yours in the period.",
  withheld: "Withheld",
  outcomes: {
    succeeded: "Loaded", failed: "Failed", running: "Running", refused: "Refused", blocked: "Blocked", skipped: "Skipped", missed: "Missed",
  } as Record<string, string>,
  triggers: {
    schedule: "The schedule", manual: "Run now", watch: "A folder watch", release: "A release", source_refresh: "A source refresh",
    external: "An outside orchestrator", dataset_load: "Load the dataset",
  } as Record<string, string>,
  what: "The provenance report",
  unreadable: "The provenance report could not be read just now. Try again in a few minutes.",
} as const;

export interface SourceRow {
  kind: "pipeline" | "merged" | "other" | "none";
  name: string | null;
  items: number;
  lastLoaded: string | null;
}

export interface RunRow {
  pipeline: string;
  trigger: string;
  startedAt: string;
  outcome: string;
  withheld: boolean;
  added: number | null;
  matched: number | null;
  links: number | null;
  /** FC15 part 2: `null` for a run recorded before the ledger kept them, or one that did not finish. */
  updated: number | null;
  withdrawn: number | null;
}

export interface Report {
  period: Period;
  since: string | null;
  total: number;
  sources: SourceRow[];
  runs: RunRow[];
}

export interface Submission {
  what: string;
  caseName: string;
  addedBy: string;
  verifiedBy: string;
  outcome: string;
}

const isText = (v: unknown): v is string => typeof v === "string";
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const orNull = <T>(v: unknown, ok: (x: unknown) => x is T): T | null | undefined => (v === null || v === undefined ? null : ok(v) ? v : undefined);

/** FC4's events a load writes: never with fields (ADR-110 Amendment 21, point 5). */
const LOAD_EVENTS = new Set(["added", "matched", "links_updated", "withdrawn"]);
const ITEM_EVENTS = new Set([...LOAD_EVENTS, "changed", "merged_from_case", "hand_added"]);

export interface HistoryEntry {
  revision: number;
  at: string;
  event: string;
  pipeline: string | null;
  caseName: string | null;
  by: string | null;
  fields: string[];
}

export interface ItemHistory {
  item: { id: string; label: string; type: string };
  entries: HistoryEntry[];
  withheld: boolean;
}

/** FC4's answer (B1's shape of 08:20), whole or not at all, its entries in revision order. A load's entry with fields, an event the page
 * does not know, or a `withheld` that is not a yes or no is unreadable, never guessed. */
export function readItemHistory(raw: unknown): ItemHistory | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  const item = (r["item"] ?? {}) as Record<string, unknown>;
  if (!isText(item["id"]) || !isText(item["label"]) || !isText(item["entity_type"]) || !Array.isArray(r["history"]) || typeof r["withheld"] !== "boolean") return undefined;
  const entries: HistoryEntry[] = [];
  for (const each of r["history"] as unknown[]) {
    const e = (each ?? {}) as Record<string, unknown>;
    const event = e["event"];
    if (!isCount(e["revision"]) || !isText(e["at"]) || !isText(event) || !ITEM_EVENTS.has(event)) return undefined;
    const pipeline = orNull(e["pipeline"], isText);
    const caseName = orNull(e["case"], isText);
    const by = orNull(e["by"], isText);
    if (pipeline === undefined || caseName === undefined || by === undefined) return undefined;
    const fields = e["fields"] ?? [];
    if (!Array.isArray(fields) || !fields.every(isText)) return undefined;
    if (LOAD_EVENTS.has(event) && fields.length > 0) return undefined;
    entries.push({ revision: e["revision"] as number, at: e["at"] as string, event, pipeline, caseName, by, fields: fields as string[] });
  }
  entries.sort((a, b) => a.revision - b.revision);
  return { item: { id: item["id"] as string, label: item["label"] as string, type: item["entity_type"] as string }, entries, withheld: r["withheld"] as boolean };
}

/** `DatasetProvenance`, whole or not at all. */
export function readReport(raw: unknown): Report | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  if (!isPeriod(r["period"]) || !isCount(r["total_items"]) || !Array.isArray(r["sources"]) || !Array.isArray(r["runs"])) return undefined;
  const since = orNull(r["since"], isText);
  if (since === undefined) return undefined;
  const sources: SourceRow[] = [];
  for (const s of r["sources"] as unknown[]) {
    const o = (s ?? {}) as Record<string, unknown>;
    const kind = o["kind"];
    const name = orNull(o["name"], isText);
    const last = orNull(o["last_loaded"], isText);
    if ((kind !== "pipeline" && kind !== "merged" && kind !== "other" && kind !== "none") || !isCount(o["items"]) || name === undefined || last === undefined) return undefined;
    if (kind === "pipeline" && name === null) return undefined;
    sources.push({ kind, name, items: o["items"] as number, lastLoaded: last });
  }
  const runs: RunRow[] = [];
  for (const each of r["runs"] as unknown[]) {
    const o = (each ?? {}) as Record<string, unknown>;
    const run = (o["run"] ?? {}) as Record<string, unknown>;
    if (!isText(o["pipeline"]) || !isText(run["trigger"]) || !isText(run["started_at"]) || !isText(run["outcome"])) return undefined;
    const counts = [run["nodes_created"], run["nodes_referenced"], run["edges_created"], run["links_merged"], run["rows_withdrawn"]].map((v) => orNull(v, isCount));
    if (counts.some((c) => c === undefined)) return undefined;
    runs.push({
      pipeline: o["pipeline"], trigger: run["trigger"], startedAt: run["started_at"], outcome: run["outcome"], withheld: run["withheld"] === true,
      added: counts[0] as number | null, matched: counts[1] as number | null, links: counts[2] as number | null,
      updated: counts[3] as number | null, withdrawn: counts[4] as number | null,
    });  // prettier-ignore
  }
  return { period: r["period"], since, total: r["total_items"], sources, runs };
}

/** The promotions route's list, of which the submissions decided since `since` (or ever), whole or not at all. */
export function readSubmissions(raw: unknown, since: string | null): Submission[] | undefined {
  const list = (raw as { promotions?: unknown } | null | undefined)?.promotions;
  if (!Array.isArray(list)) return undefined;
  const out: Submission[] = [];
  for (const each of list as unknown[]) {
    const p = (each ?? {}) as Record<string, unknown>;
    const status = p["status"];
    if (!isText(status) || !Object.hasOwn(STATUS_WORDS, status) || !isCount(p["nodes"]) || !isCount(p["links"]) || !isText(p["proposed_by_name"])) return undefined;
    const reviewedAt = orNull(p["reviewed_at"], isText);
    const reviewer = orNull(p["reviewed_by_name"], isText);
    const caseName = orNull(p["case_name"], isText);
    if (reviewedAt === undefined || reviewer === undefined || caseName === undefined) return undefined;
    if (status === "awaiting_review" || reviewedAt === null) continue;
    if (since !== null && Date.parse(reviewedAt) < Date.parse(since)) continue;
    out.push({
      what: addsInWords({ nodes: p["nodes"] as number, links: p["links"] as number }),
      caseName: caseName ?? "",
      addedBy: p["proposed_by_name"] as string,
      verifiedBy: reviewer ?? "—",
      outcome: STATUS_WORDS[status as PromotionStatus],
    });
  }
  return out;
}

/** A source's share of the dataset's readable items, a whole per cent. */
export const shareOf = (items: number, total: number): string => `${total === 0 ? 0 : Math.round((items * 100) / total)}%`;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** A time in words, in UTC: "6 December 2026, 04:00 UTC". */
export function whenWords(iso: string | null): string {
  if (iso === null) return PROVENANCE_WORDS.notYet;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return PROVENANCE_WORDS.notYet;
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hh}:${mm} UTC`;
}

export const sourceName = (s: SourceRow): string => (s.kind === "pipeline" ? (s.name ?? "") : PROVENANCE_WORDS.kinds[s.kind]);

/** One CSV cell: quoted where it must be, and never read by a spreadsheet as a formula (a leading `=`, `+`, `-` or `@` is quoted
 * after a `'`). */
export function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
