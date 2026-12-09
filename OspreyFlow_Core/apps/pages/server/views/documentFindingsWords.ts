/**
 * A document's findings page's words and functions (slice GG3f2; FC10, R94 and the conductor's C-0529; scenario DR's rows DR50 to DR65).
 * Nothing here is a call. A finding is a **suggestion**, never data: it becomes data only by being placed on a board, where it starts as
 * Added with the document as its evidence (rule 5: nothing here accepts or confirms). It is named by its name, its type said in words
 * apart from it ("Person", never `msisdn`: 0.7.5 batch 3, slice D3, REQ-058), the words it was found in quoted from the document's own
 * kept text by its locator, in code points as the route counts them (the document read once, for the whole table), its state in words, and
 * for a person who placed or dismissed it, that person's name (never an account id: rule 7). There is no Accept and no Accept all: the
 * Conduit has closed both routes, and a post of either is no form this page drew.
 */
import { typeWords } from "./entityTypeWords.js";

export const FINDINGS_WORDS = {
  link: "Findings from this document",
  title: "Findings from this document",
  // REQ-058: no tool named, and no provenance code.
  lede: "What a quick scan or a deep read found in this document. A finding is only a suggestion: place it on the board to add it to this case, with this document as its evidence. It then goes through Added, Verified and Merged like everything else.",
  note: "Nothing found here is added to the case until a person places it on a board.",
  caption: "What the read found",
  columns: ["Finding", "What it may be", "Where in the document", "State", "Action"],
  noFindings: "Nothing has been found in this document yet.",
  // REQ-040: the next step, to the scan's forms.
  noFindingsNext: "Look for findings",
  states: {
    suggestion: "Suggestion",
    inDataset: "Already in the dataset",
    accepted: "Accepted, not yet confirmed",
  },
  onBoard: (by: string | undefined): string => (by === undefined ? "On the board" : `On the board, by ${by}`),
  dismissed: (by: string | undefined, why: string | undefined): string => `Dismissed${by === undefined ? "" : ` by ${by}`}${why === undefined ? "" : `: ${why}`}`,
  noQuote: "Not shown",
  scanHeading: "Look for findings",
  quick: "Quick scan",
  quickHint: "Finds names, places, numbers and addresses quickly.",
  deep: "Deep read",
  deepHint: "Reads the whole document closely. This can take a few minutes: press it once.",
  // REQ-073: each action is named for a screen reader with the finding it is for (a hidden part of the link's words).
  place: "Place on the board",
  dismiss: "Dismiss",
  show: "Show on the board",
  // The place form.
  placeTitle: (name: string): string => `Place ${name} on the board`,
  placeLede: "It goes on the board you choose as Added, with this document as its evidence. Choose the board, how it is marked and how it is graded: none is chosen for you.",
  boardLegend: "Which of your boards",
  noBoards: "You have no board of your own in this case yet. Start a board, then place the finding on it.",
  toBoards: "Go to the case's boards",
  needsBoard: "Choose one of your boards",
  // The dismiss form.
  dismissTitle: (name: string): string => `Dismiss ${name}`,
  dismissLede: "A dismissed finding is kept, saying who dismissed it and why. Nothing is added to the case.",
  reasonLabel: "Why are you dismissing it? (optional)",
  reasonHint: "At most 500 characters.",
  reasonTooLong: "The reason can be at most 500 characters",
  cancel: "Cancel",
  // REQ-044: what a person without the right was doing; the level said apart from it.
  rightDoing: "see and review a document's findings",
  rightDoingPlace: "place a document's finding on a board",
  cannotAct: "Only an editor of this case can review its findings. Ask the case's author to make you an editor.",
  rightsUnread: "Your rights could not be read just now, so no findings are shown.",
  listUnread: "This document's findings could not be read just now. Nothing has changed. Try again in a few minutes.",
  boardsUnread: "Your boards could not be read just now. Nothing has changed. Try again in a few minutes.",
  done: {
    scanned: "The document was scanned. Its findings are listed below.",
    placed: (name: string): string => `${name} is on the board as Added, with this document as its evidence.`,
    dismissed: (name: string): string => `${name} is dismissed.`,
  },
  notPending: "That finding has already been placed or dismissed.",
  notPendingTodo: "Someone else may have decided it first. Its state now is in the list below.",
  // The owner's ruling of 9 December: a finding already in the dataset offers no action, its forms by address included.
  inDatasetTaken: "That finding is already in the dataset.",
  inDatasetTodo: "There is nothing to place or dismiss. It is in the list below.",
  aFinding: "The finding",
  noName: "No name",
  bannerTitle: "Success",
  errorTitle: "There is a problem",
  errorPrefix: "Error:",
  failedTitle: "Nothing was changed",
  failed: "The findings could not be changed just now. Nothing was changed. Try again in a few minutes.",
  unreadable: "This document could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  toDocument: "Back to the document",
  toFindings: "Back to the findings",
} as const;

/** A reason the route takes: at most this many characters, counted as it counts them (`DismissBody.reason`, code points). */
export const MAX_REASON = 500;

const STATUSES: readonly string[] = ["pending", "placed", "rejected", "accepted"];

/** What a finding is to the page: a suggestion (not in the dataset, or already in it), placed, dismissed, or a historic accepted row. */
export type FindingKind = "suggestion" | "known" | "placed" | "dismissed" | "accepted";

export interface FindingRow {
  /** Never drawn as words: only in a form's value and a link's address. */
  id: string;
  name: string;
  type: string;
  /** The finding's own words in the document's text, or `undefined` when they cannot be quoted from this reader's text. */
  quote: string | undefined;
  kind: FindingKind;
  /** The state in words, with who and why where the route says. */
  state: string;
  /** The board a placed finding is on, for the link; never drawn as words. */
  board: string | undefined;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
export const plainId = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const said = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value : undefined);

/** A finding's name: the properties `candidateLabel` reads, in its order. */
export function findingName(p: Record<string, unknown>): string {
  const parts = [p["family_name"], p["given_names"], p["name"], p["title"], p["value_normalised"], p["value"]].filter((v): v is string => typeof v === "string" && v.trim() !== "");
  return parts.length > 0 ? parts.join(", ") : FINDINGS_WORDS.noName;
}

/** The finding's own words, from its locator (`char span a-b`, in code points) in the text this reader is sent, whitespace made single as
 * the route makes it; `undefined` when the locator is not that or the words are not in the text (a text cut short, or none). */
export function quoteOf(documentText: string, locator: string): string | undefined {
  const at = /^char span (\d+)-(\d+)$/.exec(locator);
  if (at === null) return undefined;
  const from = Number(at[1]);
  const to = Number(at[2]);
  const points = Array.from(documentText);
  if (!(to > from) || to > points.length) return undefined;
  const words = points.slice(from, to).join("").split(/\s+/).filter((w) => w !== "").join(" ");
  return words === "" ? undefined : words;
}

/** The list route's answer (`DocumentFinding`) as the page draws it, in the order sent; `undefined` when it is not the route's. */
export function findingsOf(body: unknown, documentText: string | undefined): FindingRow[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: FindingRow[] = [];
  for (const row of body as unknown[]) {
    if (!isObject(row) || !plainId(row["id"]) || typeof row["entity_type"] !== "string" || !isObject(row["properties"]) || !STATUSES.includes(row["status"] as string)) return undefined;
    if (typeof row["locator"] !== "string") return undefined;
    for (const key of ["reviewed_by_name", "placed_board_id", "review_reason"]) if (row[key] !== undefined && row[key] !== null && typeof row[key] !== "string") return undefined;
    if (row["in_dataset"] !== undefined && row["in_dataset"] !== null && typeof row["in_dataset"] !== "boolean") return undefined;
    const status = row["status"] as string;
    const by = said(row["reviewed_by_name"]);
    const board = plainId(row["placed_board_id"]) ? row["placed_board_id"] : undefined;
    let kind: FindingKind;
    let state: string;
    if (status === "placed") [kind, state] = ["placed", FINDINGS_WORDS.onBoard(by)];
    else if (status === "rejected") [kind, state] = ["dismissed", FINDINGS_WORDS.dismissed(by, said(row["review_reason"]))];
    else if (status === "accepted") [kind, state] = ["accepted", FINDINGS_WORDS.states.accepted];
    else if (row["in_dataset"] === true) [kind, state] = ["known", FINDINGS_WORDS.states.inDataset];
    else [kind, state] = ["suggestion", FINDINGS_WORDS.states.suggestion];
    out.push({
      id: row["id"] as string,
      name: findingName(row["properties"] as Record<string, unknown>),
      type: typeWords(row["entity_type"] as string),
      quote: documentText === undefined ? undefined : quoteOf(documentText, row["locator"] as string),
      kind,
      state,
      board,
    });
  }
  return out;
}

export const FINDINGS_ACTIONS = ["findings-quick", "findings-deep", "findings-place", "findings-dismiss"] as const;
export type FindingsAction = (typeof FINDINGS_ACTIONS)[number];

/** The fields a form may carry, by action: any other is a form this page did not draw. */
const FIELDS: Record<FindingsAction, readonly string[]> = {
  "findings-quick": [],
  "findings-deep": [],
  "findings-place": ["candidate", "board", "marking", "grade.source", "grade.intelligence", "grade.handling", "scheme"],
  "findings-dismiss": ["candidate", "reason"],
};

export interface FindingsPost {
  action: FindingsAction;
  /** The finding a place or a dismissal is for. */
  candidate: string | undefined;
  /** The other fields, as typed or chosen: an empty one is one not chosen. */
  fields: Record<string, string>;
}

/** A findings form's post, field by field; `undefined` when it is none of the page's (a field it was not given, one twice, no finding). */
export function findingsPostOf(body: unknown): FindingsPost | undefined {
  if (!isObject(body)) return undefined;
  const action = body["action"];
  const which = FINDINGS_ACTIONS.find((a) => a === action);
  if (which === undefined) return undefined;
  const allowed = ["_csrf", "action", ...FIELDS[which]];
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!allowed.includes(key) || typeof value !== "string") return undefined;
    if (key !== "_csrf" && key !== "action") fields[key] = value;
  }
  const candidate = fields["candidate"];
  delete fields["candidate"];
  if ((which === "findings-place" || which === "findings-dismiss") && !plainId(candidate)) return undefined;
  return { action: which, candidate, fields };
}

/** Whether `GET /v1/me/rights` holds `right`; `undefined` when it is not the route's. */
export function holdsRight(body: unknown, right: string): boolean | undefined {
  const rights = isObject(body) ? body["rights"] : undefined;
  return Array.isArray(rights) && rights.every((r) => typeof r === "string") ? (rights as string[]).includes(right) : undefined;
}
export const mayExtractFiles = (body: unknown): boolean | undefined => holdsRight(body, "extract_files");

/** The reader's level on the case is Editor or above (from `GET /v1/investigations`); `undefined` when it is not the route's. */
export function editorOf(body: unknown, caseId: string): boolean | undefined {
  if (!Array.isArray(body)) return undefined;
  const row = (body as unknown[]).find((r) => isObject(r) && r["id"] === caseId) as Record<string, unknown> | undefined;
  return row === undefined ? false : row["level"] === "editor" || row["level"] === "author";
}

/** The text of the document as the reader route sends it to this person; `undefined` when it is not that. */
export function readerTextOf(body: unknown): string | undefined {
  return isObject(body) && typeof body["text"] === "string" ? body["text"] : undefined;
}

/** How many characters a reason is, as the route counts them (code points). */
export const reasonLength = (reason: string): number => Array.from(reason).length;
