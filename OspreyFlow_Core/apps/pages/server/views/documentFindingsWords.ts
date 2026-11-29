/**
 * A document's findings page's words and functions (slice GG3f2; scenario DR's rows DR50 to DR62). Nothing here is a call. A finding is
 * named as the Ask page names a proposal (`candidateLabel`, the shared package's, "Person · Ada Volkov"); its state in words; who made or
 * reviewed it is never kept (who made it is left out for 0.7.0). Rule 5: an accepted finding is said "Accepted, inferred", never
 * confirmed. *Accept all* sends exactly the ids the page showed as pending (ADR-108 ruling Q1), never a filter.
 */
import { candidateLabel } from "@ospreyflow/glass-shared";
import type { EmailCandidate } from "@ospreyflow/glass-shared";

export const FINDINGS_WORDS = {
  link: "Findings from this document",
  title: "Findings from this document",
  lede: "What the recogniser or the model found in this document. A finding is only a suggestion until a person accepts it.",
  rule5: "An accepted finding is added as inferred, linked to the document, and stays inferred until someone confirms it.",
  caption: "Findings in this document",
  columns: ["Finding", "State", "Review"],
  noFindings: "Nothing has been found in this document yet.",
  states: { pending: "Not yet reviewed", accepted: "Accepted, inferred", rejected: "Rejected" },
  scanHeading: "Look for findings",
  quick: "Quick scan",
  quickHint: "The fast recogniser: names, places, numbers and addresses.",
  deep: "Deep read",
  deepHint: "The language model reads the whole document. This can take a few minutes: press it once.",
  accept: "Accept as inferred",
  reject: "Reject",
  acceptAll: (n: number): string => `Accept all ${n} pending`,
  cannotSee: "You need the right to extract from files to see this document's findings.",
  cannotAct: "You need the right to extract from files, at the Editor level, to do this.",
  rightsUnread: "Your rights could not be read just now, so no findings are shown.",
  listUnread: "This document's findings could not be read just now. Nothing has changed. Try again in a few minutes.",
  done: {
    scanned: "The document was scanned. Its findings are listed below.",
    accepted: "The finding is accepted as inferred.",
    rejected: "The finding is rejected.",
    acceptedAll: (n: number): string => `${n} ${n === 1 ? "finding is" : "findings are"} accepted as inferred.`,
  },
  notPending: "That finding has already been accepted or rejected.",
  refusedItems: "These findings could not be accepted:",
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

/** The list route's answer as the page draws it, in the order sent; `undefined` when it is not the route's. */
export function findingsOf(body: unknown): FindingRow[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: FindingRow[] = [];
  for (const row of body as unknown[]) {
    if (!isObject(row) || !plainId(row["id"]) || typeof row["entity_type"] !== "string" || !isObject(row["properties"]) || !STATES.includes(row["status"] as string)) return undefined;
    const status = row["status"] as FindingState;
    out.push({ id: row["id"] as string, label: candidateLabel(row as unknown as EmailCandidate), state: FINDINGS_WORDS.states[status], pending: status === "pending" });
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
