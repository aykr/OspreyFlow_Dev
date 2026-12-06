/**
 * The batch expansion's page and the add-by-list page: their words, and the readers of what the Conduit answers (slice GG2f2; ADR-151;
 * ADR-128 decision 1; ADR-152 decisions 1, 5 and 6; FUNCTIONS rows `working-set-batch` and `working-set-add`; scenario GW). Nothing here
 * is a call: a word, or a function from an answer to what the template draws.
 *
 * A job's `words` are ADR-151's, "always a whole sentence" (`packages/schemas/batch_expansion.py`), and are said as given; the page adds
 * only "Nothing was saved." to a refusal whose words do not already say it, and never an exception's text. The add-by-list counts are
 * said by the shared `countSentence`, exactly as the workspace says them.
 */
import { capSentence, countSentence } from "@ospreyflow/glass-shared";
import type { IdentifierCounts } from "@ospreyflow/glass-shared";

const COUNT = new Intl.NumberFormat("en-GB");

export const BATCH_WORDS = {
  title: "Batch expansion",
  lede: "A batch expansion runs on the server and saves what it finds as a view of this case, private to you. Nothing is added to the live graph.",
  closing: "Closing this page does not stop the job. While it runs, asking for a batch expansion in this case again follows it.",
  checkAgain: "Check again",
  open: "Open the view",
  holds: (nodes: number, links: number): string => `The view holds ${COUNT.format(nodes)} ${nodes === 1 ? "item" : "items"} and ${COUNT.format(links)} ${links === 1 ? "link" : "links"}.`,
  nothingSaved: "Nothing was saved.",
  again: "Start it again",
  // The start form's own refusals, said by the page (the route's words are never an exception's text).
  nameLabel: "Name for the view (optional)",
  nameTooLong: (typed: number): string => `The name is ${COUNT.format(typed)} characters long; it can be at most 200. Nothing was started.`,
  startFixed: "Start the batch job",
  editorNeeded: "You cannot run a batch job in this case: it needs the Editor level, since its result is saved as a view of the case. No job was started.",
  notStarted: "The batch job could not be started just now. No job was started. Try again in a few minutes.",
  unreadable: "This batch job could not be read just now. Try again in a few minutes.",
  toGraph: "Back to the live graph",
  back: "Back to Home",
} as const;

export const ADD_WORDS = {
  // A refusal page has no case name to give: its title is then the page's own, never one that ends at its colon (GRAPH1 review).
  title: (name: string): string => (name === "" ? "Add many to the graph" : `Add many to the graph: ${name}`),
  lede: "Paste prison numbers, National Insurance numbers, phone numbers or account references, one to a line or separated by commas. They are counted first, and nothing is added until you say so.",
  notRead: "A name or a record id finds nothing here: to add a person by name, search this case.",
  label: "Identifiers",
  hint: "At most 5,000 at once.",
  withLinks: "Also add the links among them and the rest of the graph",
  count: "Count them",
  addThem: (records: number): string => `Add ${COUNT.format(records)} to the graph`,
  nothingToAdd: "None of these can be added, so there is nothing to add.",
  startAgain: "Start again with another list",
  tooMany: (n: number): string => `You pasted ${COUNT.format(n)} identifiers; at most 5,000 can be added at once. Nothing was added.`,
  empty: "Paste at least one identifier.",
  // The cap's refusal, the canvas's own sentence (`capSentence`): nothing is added in part.
  capTitle: "Too many for the graph",
  nothingAdded: "Nothing has been added.",
  saveSmaller: "Save a smaller view…",
  fewer: "Add fewer at once",
  editorNeeded: "You need the Editor level on this case to change its graph. Nothing was added.",
  rightNeeded: "Adding items to the graph needs the right to investigate, which your account does not hold. Ask an administrator to give it to you. Nothing was added.",
  failed: "The list could not be counted or added just now. Nothing was added. Try again in a few minutes.",
  unreadable: "This case could not be read just now. Nothing is shown. Try again in a few minutes.",
  toGraph: "Back to the live graph",
  back: "Back to Home",
} as const;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

const STATES = ["queued", "running", "done", "refused", "failed"] as const;
export type BatchState = (typeof STATES)[number];
/** `BatchExpansion`'s fields (`packages/schemas/batch_expansion.py`, `extra="forbid"`): a body missing a required one is not a job. */
const REQUIRED = ["id", "state", "words"] as const;
const FIELDS = ["id", "state", "words", "view", "nodes", "links", "refusal"];

export interface Job {
  id: string;
  state: BatchState;
  words: string;
  /** Done and still there: the saved view's id, for the link alone (never said). */
  viewId: string | undefined;
  nodes: number | undefined;
  links: number | undefined;
}

/** The job as the route sent it, read strictly; `undefined` when the body is not one (a missing field, a state it does not name). */
export function jobOf(jobId: string, body: unknown): Job | undefined {
  if (!isObject(body) || !REQUIRED.every((field) => field in body) || !Object.keys(body).every((key) => FIELDS.includes(key))) return undefined;
  const { id, state, words, view, nodes, links } = body;
  if (id !== jobId || !STATES.includes(state as BatchState) || !isText(words)) return undefined;
  const viewId = isObject(view) && isText(view["id"]) ? view["id"] : undefined;
  return { id, state: state as BatchState, words, viewId, nodes: isCount(nodes) ? nodes : undefined, links: isCount(links) ? links : undefined };
}

export const isFinal = (state: BatchState): boolean => state === "done" || state === "refused" || state === "failed";

/** A refusal's words, and "Nothing was saved." where they do not already say it. */
export function refusedSaid(words: string): string {
  return /nothing was saved/i.test(words) ? words : `${words} ${BATCH_WORDS.nothingSaved}`;
}

/** The identifiers in what was pasted, split at a line break or a comma as `split_identifiers` first splits them, each tidied, empty
 * pieces dropped. The route may split a piece further at its spaces, so this is the fewest it can read: a list this counts as more than
 * 5,000 is certainly refused, and one it counts at or under is never refused by the page. */
export function piecesOf(pasted: string): string[] {
  return pasted
    .split(/[,\r\n]+/)
    .map((piece) => piece.trim().replace(/^["']+|["']+$/g, "").trim())
    .filter((piece) => piece !== "");
}

/** `IdentifierCounts` read strictly; `undefined` when the body does not carry them. */
export function countsOf(body: unknown): IdentifierCounts | undefined {
  const counts = isObject(body) ? body["counts"] : undefined;
  if (!isObject(counts) || !["read", "found", "matched_nothing", "repeated"].every((field) => isCount(counts[field]))) return undefined;
  return counts as unknown as IdentifierCounts;
}

export const countsSaid = (counts: IdentifierCounts): string => countSentence(counts);

/** The records an add would put on the graph: `records` where the route sends it, else `found`. */
export const recordsOf = (counts: IdentifierCounts): number => (counts.records !== undefined && counts.records > 0 ? counts.records : counts.found);

/** The cap's refusal, when the body is one. */
export function capOf(body: unknown): string | undefined {
  if (!isObject(body) || body["error"] !== "limit_exceeded" || !isCount(body["cap"]) || !isCount(body["would_be"])) return undefined;
  return capSentence({ cap_kind: typeof body["cap_kind"] === "string" ? body["cap_kind"] : undefined, cap: body["cap"], would_be: body["would_be"] });
}
