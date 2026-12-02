/**
 * A document's findings page's words and functions (slice GG3f2; scenario DR's rows DR50 to DR62). Nothing here is a call. A finding is
 * named by its name and its type in words, "Ada Volkov (Person)" (0.7.5 batch 3, slice D3, REQ-058: the shared package's
 * `candidateLabel`, "Person · Ada Volkov", put the type's code first, `msisdn` among them); its state in words; who made or reviewed it
 * is never kept (who made it is left out for 0.7.0). Rule 5: an accepted finding is said "Accepted, not yet confirmed", never
 * confirmed. *Accept all* sends exactly the ids the page showed as pending (ADR-108 ruling Q1), never a filter. A finding the route
 * would not accept is named, with why in the page's own words, never the route's (REQ-058: "a rejected row is shown readably").
 */
import { typeWords } from "./entityTypeWords.js";

export const FINDINGS_WORDS = {
  link: "Findings from this document",
  title: "Findings from this document",
  // REQ-058: no tool named, and no provenance code: "inferred" is said as what it means.
  lede: "What a quick scan or a deep read found in this document. A finding is only a suggestion until a person accepts it.",
  rule5: "An accepted finding is added to the case, linked to the document, and stays not yet confirmed until someone confirms it.",
  caption: "Findings in this document",
  columns: ["Finding", "State", "Review"],
  noFindings: "Nothing has been found in this document yet.",
  // REQ-040: the next step, to the scan's forms.
  noFindingsNext: "Look for findings",
  states: { pending: "Not yet reviewed", accepted: "Accepted, not yet confirmed", rejected: "Rejected" },
  scanHeading: "Look for findings",
  quick: "Quick scan",
  quickHint: "Finds names, places, numbers and addresses quickly.",
  deep: "Deep read",
  deepHint: "Reads the whole document closely. This can take a few minutes: press it once.",
  // REQ-073: Accept and Reject are the same kind of control, each named for a screen reader with the finding it is for.
  accept: "Accept",
  reject: "Reject",
  acceptOne: (label: string): string => `Accept ${label}`,
  rejectOne: (label: string): string => `Reject ${label}`,
  acceptAll: (n: number): string => `Accept all ${n} not yet reviewed`,
  // REQ-044: what a person without the right to extract from files was doing; the level said apart from it.
  rightDoing: "see and review a document's findings",
  cannotAct: "Only an editor of this case can review its findings. Ask the case's author to make you an editor.",
  rightsUnread: "Your rights could not be read just now, so no findings are shown.",
  listUnread: "This document's findings could not be read just now. Nothing has changed. Try again in a few minutes.",
  done: {
    scanned: "The document was scanned. Its findings are listed below.",
    accepted: "The finding is accepted. It is not yet confirmed.",
    rejected: "The finding is rejected.",
    acceptedAll: (n: number): string => `${n} ${n === 1 ? "finding is" : "findings are"} accepted. They are not yet confirmed.`,
  },
  notPending: "That finding has already been accepted or rejected.",
  notPendingTodo: "Someone else may have reviewed it first. Its state now is in the list below.",
  refusedItems: "These findings could not be accepted:",
  // A finding the route would not accept, in the page's words (REQ-058), by the route's own sentence for it.
  refusal: {
    gone: "it has already been reviewed, or you may not review it.",
    decided: "it has already been accepted or rejected.",
    elsewhere: "it is not a finding of this document.",
    other: "it could not be accepted.",
  },
  refusedOne: (label: string, why: string): string => `${label}: ${why}`,
  aFinding: "A finding",
  noName: "No name",
  bannerTitle: "Success",
  errorTitle: "There is a problem",
  failedTitle: "Nothing was changed",
  failed: "The findings could not be changed just now. Nothing was changed. Try again in a few minutes.",
  unreadable: "This document could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  toDocument: "Back to the document",
} as const;

export type FindingState = keyof typeof FINDINGS_WORDS.states;
const STATES: readonly string[] = ["pending", "accepted", "rejected"];

export interface FindingRow {
  id: string;
  label: string;
  state: string;
  pending: boolean;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const plainId = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");

/** A finding as the page names it: its name (the properties `candidateLabel` reads, in its order), then its type in words. */
export function findingLabel(type: string, p: Record<string, unknown>): string {
  const parts = [p["family_name"], p["given_names"], p["name"], p["title"], p["value_normalised"], p["value"]].filter((v): v is string => typeof v === "string" && v.trim() !== "");
  return `${parts.length > 0 ? parts.join(", ") : FINDINGS_WORDS.noName} (${typeWords(type)})`;
}

/** Why the route would not accept a finding, in the page's words, from the route's own sentence (`document_content.py`'s). */
export function refusalWhy(words: string): string {
  if (words.startsWith("no such pending finding")) return FINDINGS_WORDS.refusal.gone;
  if (words.startsWith("already decided")) return FINDINGS_WORDS.refusal.decided;
  if (words.startsWith("not a finding of this document")) return FINDINGS_WORDS.refusal.elsewhere;
  return FINDINGS_WORDS.refusal.other;
}

/** The list route's answer as the page draws it, in the order sent; `undefined` when it is not the route's. */
export function findingsOf(body: unknown): FindingRow[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: FindingRow[] = [];
  for (const row of body as unknown[]) {
    if (!isObject(row) || !plainId(row["id"]) || typeof row["entity_type"] !== "string" || !isObject(row["properties"]) || !STATES.includes(row["status"] as string)) return undefined;
    const status = row["status"] as FindingState;
    out.push({ id: row["id"] as string, label: findingLabel(row["entity_type"] as string, row["properties"] as Record<string, unknown>), state: FINDINGS_WORDS.states[status], pending: status === "pending" });
  }
  return out;
}

export const FINDINGS_ACTIONS = ["findings-quick", "findings-deep", "findings-accept", "findings-reject", "findings-accept-all"] as const;
export type FindingsAction = (typeof FINDINGS_ACTIONS)[number];

export interface FindingsPost {
  action: FindingsAction;
  /** One finding, for accept and reject; every pending one shown, for accept all. */
  candidates: string[];
}

/** A findings form's post, field by field; `undefined` when it is none of the page's. */
export function findingsPostOf(body: unknown): FindingsPost | undefined {
  if (!isObject(body)) return undefined;
  const action = body["action"];
  if (!FINDINGS_ACTIONS.some((a) => a === action)) return undefined;
  for (const key of Object.keys(body)) if (!["_csrf", "action", "candidate"].includes(key)) return undefined;
  const raw = body["candidate"];
  const candidates = raw === undefined ? [] : typeof raw === "string" ? [raw] : raw;
  if (!Array.isArray(candidates) || !candidates.every(plainId)) return undefined;
  const which = action as FindingsAction;
  if ((which === "findings-accept" || which === "findings-reject") && candidates.length !== 1) return undefined;
  if (which === "findings-accept-all" && candidates.length < 2) return undefined;
  if ((which === "findings-quick" || which === "findings-deep") && candidates.length !== 0) return undefined;
  return { action: which, candidates: candidates as string[] };
}

/** Whether `GET /v1/me/rights` holds `extract_files`; `undefined` when it is not the route's. */
export function mayExtractFiles(body: unknown): boolean | undefined {
  const rights = isObject(body) ? body["rights"] : undefined;
  return Array.isArray(rights) && rights.every((r) => typeof r === "string") ? (rights as string[]).includes("extract_files") : undefined;
}

/** The reader's level on the case is Editor or above (from `GET /v1/investigations`); `undefined` when it is not the route's. */
export function editorOf(body: unknown, caseId: string): boolean | undefined {
  if (!Array.isArray(body)) return undefined;
  const row = (body as unknown[]).find((r) => isObject(r) && r["id"] === caseId) as Record<string, unknown> | undefined;
  return row === undefined ? false : row["level"] === "editor" || row["level"] === "author";
}

/** A bulk accept's answer (`DocumentBulkAcceptResult`): how many were accepted and each refusal's words; `undefined` when not the route's. */
export function bulkOf(body: unknown): { accepted: number; refusals: { id: string; words: string }[] } | undefined {
  if (!isObject(body) || !Array.isArray(body["accepted"]) || !Array.isArray(body["refusals"])) return undefined;
  const refusals: { id: string; words: string }[] = [];
  for (const r of body["refusals"] as unknown[]) {
    if (!isObject(r) || typeof r["candidate_id"] !== "string" || typeof r["words"] !== "string") return undefined;
    refusals.push({ id: r["candidate_id"] as string, words: r["words"] as string });
  }
  return { accepted: (body["accepted"] as unknown[]).length, refusals };
}
