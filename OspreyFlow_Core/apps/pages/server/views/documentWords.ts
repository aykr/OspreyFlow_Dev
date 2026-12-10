/**
 * The reader page's words and the view it is drawn from (slice GG3b; ADR-152 decisions 5, 6 and 12; FUNCTIONS row `documents`;
 * scenario DR). Nothing here is a call or a right: a word, or a function from what the Conduit answered to what the template draws.
 *
 * **The strict reader.** A body is read field by field against the route's models: `DocumentReaderView`
 * (`services/api/document_reader.py`) and `MessageSpan` (`services/api/dossier.py`). Every field the route sends (`REQUIRED`; FastAPI
 * sends a field's default too) must be there, of its type; a body missing one, or with one of another shape, is not a view
 * (`undefined`), said as "could not be read", never as an empty text or an empty table (rule 2). So are spans out of the route's
 * order (`get_document_view` sorts them by their start), which the real route never sends.
 * **A span whose place is not in the text** (it ends past the text, or where it starts or before) is one the real route can send: the
 * designation route checks the words with a Python slice, which accepts an end past the text, and a second extraction replaces the
 * kept text under spans accepted from the first. Such a span is not marked in the text (a mark from it would mark other words, or
 * none), and it is not dropped either (rule 2): its row in the table says, in words, that its words are not in the text as it is now,
 * and a sentence above the text says that some marked words are not marked in it. The rest of the document is drawn as sent.
 * **The field census.** `CENSUS` names, for each model, the fields the page draws and the fields it leaves out; Scenario DR's "Left out,
 * by field name" sentence names the same, and `tests/glass_trees/test_govuk_document_scenario.py` holds both to the models' own fields.
 *
 * **Places are characters as the Conduit counts them.** A span's `start` and `end` are Python string indices: code points, where a
 * JavaScript string counts UTF-16 units, so a character outside the basic plane (an emoji) would move every later mark by one. The text
 * is read as its code points (`Array.from`) and every place is counted in them.
 *
 * **The marks.** Each span is one row of the table, in the order sent, its own words (rule 5: "Proposed by a model, not yet confirmed"
 * for an inferred span, never drawn as confirmed). In the text, spans that overlap are one marked passage over both, so no word is
 * drawn twice and none is lost; spans that only touch stay two. Nothing here removes, cuts, sorts or counts a span (decision 5; rule 3
 * stays with the Conduit: the route already leaves out a span whose node the reader may not see). Plain words, British English.
 *
 * **The file** is chosen by `media_kind` when `has_file` is true (the owner's ruling 6 (a)): a picture is an `<img>`, a film a
 * `<video controls>`, any other file a link, never shown. Its address is the page service's own `/v1` forwarder's path for the file, so
 * it is the same origin and carries the person's bearer there; the browser's load of it is a second read the Conduit audits itself.
 */
import { typeWords } from "./entityTypeWords.js";

export const DOCUMENT_WORDS = {
  about: "A document",
  untitled: "A document with no title",
  sentOn: (iso: string): string => `Sent on ${moment(iso)}`,
  fileHeading: "The document's file",
  /** A picture's alt: the owner's condition for 0.7.5 (10 December 2026). With the file store hung the picture is a broken image and its alt
   * is all a person gets, so it names the document it belongs to (its title, as the heading says it), never a file name, a reference or an id. */
  picture: (title: string | undefined): string => (title === undefined ? "A picture from a document with no title" : `A picture from the document “${title}”`),
  film: "A film from the document",
  openFile: "Open the document's file",
  textHeading: "The document's text",
  truncated: "This is the start of the message: the rest was not loaded.",
  noText: "This document has no text to show.",
  marksHeading: "Words marked in it",
  caption: "Words marked in the document's text",
  columns: ["Words", "Type", "How it was marked"],
  noMarks: "No words are marked in this document.",
  notInText: "Not in the text as it is now",
  someNotPlaced: "Some marked words are not in the text as it is now, so they are not marked in it. The table below says which.",
  provenance: {
    asserted: "Marked by a person",
    inferred: "Proposed by a model, not yet confirmed",
    unresolved: "From a single source, not yet corroborated",
  },
  unreadable: "This document could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  toCase: "Back to the case",
  back: "Back to Home",
  // REQ-044: what a person without the right to investigate was doing.
  rightDoing: "read a case's documents",
} as const;

/** Each model the page reads: the fields it draws and the fields it leaves out (Scenario DR names the same). */
export const CENSUS = {
  DocumentReaderView: { drawn: ["title", "text", "truncated", "spans", "sent_at", "media_kind", "has_file"], left: ["document_id", "sender_id", "recipient_id", "edge_id", "event_id"] },
  MessageSpan: { drawn: ["start", "end", "entity_type", "provenance_state"], left: ["node_id"] },
} as const;

type Model = keyof typeof CENSUS;

/** Every field each model sends: the strict reader asks for each one (no field of either is `exclude=True`; the scenario test holds that). */
export const REQUIRED = Object.fromEntries(Object.entries(CENSUS).map(([model, { drawn, left }]) => [model, [...drawn, ...left]])) as Record<Model, string[]>;

// The values a span's provenance may take: the model's own (`ProvenanceState`, `packages/schemas/domain.py`), which
// `tests/glass_trees/test_govuk_document_scenario.py` holds this list to, so a state added to the model fails that test first.
export const PROVENANCE_STATES = ["asserted", "inferred", "unresolved"] as const;

type Provenance = (typeof PROVENANCE_STATES)[number];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * A moment as the Conduit sends it, as a date. `EventRecord.occurred_at` is a plain `datetime`, which Pydantic writes with no offset
 * when it has none ("2026-03-03T14:05:00"), and JavaScript reads such a time as the server's local time; the Conduit's times are UTC,
 * so a time with no offset is read as UTC. A time with an offset, or a date with no time, is read as written.
 */
function dateOf(iso: string): Date {
  return new Date(/T\d\d:\d\d/.test(iso) && !/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(iso) ? `${iso}Z` : iso);
}

/** A moment as the reader says it: "3 March 2026 at 14:05 UTC". Written by hand, not by Intl, so it is the same on every engine. */
function moment(iso: string): string {
  const at = dateOf(iso);
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()] ?? ""} ${at.getUTCFullYear()} at ${two(at.getUTCHours())}:${two(at.getUTCMinutes())} UTC`;
}

/** A run of the text: its lines (a line break is drawn as one), and whether it is a marked passage. */
export interface Piece {
  marked: boolean;
  lines: string[];
}

export interface MarkRow {
  /** The span's words, as lines; `undefined` for a span whose place is not in the text. */
  lines: string[] | undefined;
  type: string;
  how: string;
}

export type FileView = { kind: "picture" | "film" | "link"; src: string; alt?: string } | undefined;

export interface DocumentView {
  kind: "document";
  title: string;
  sent: string | undefined;
  file: FileView;
  truncated: boolean;
  /** Some span's place is not in the text: said above it. */
  someNotPlaced: boolean;
  pieces: Piece[];
  rows: MarkRow[];
  caseHref: string;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isTextOrNull = (value: unknown): value is string | null => value === null || isText(value);
const isPlace = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isProvenance = (value: unknown): value is Provenance => PROVENANCE_STATES.some((state) => state === value);
/** A moment the page can say: a time that does not parse is a body the page does not draw from. */
const isTimeOrNull = (value: unknown): value is string | null => value === null || (isText(value) && !Number.isNaN(dateOf(value).getTime()));

// No separate presence check: each field is checked for its type below, and `undefined` is no field's type (the optional ones are a
// value or `null`), so a missing field is refused by the same check as a wrong one, as GR1a's reader found (rule 15).

interface ReadSpan {
  start: number;
  end: number;
  entity_type: string;
  provenance_state: Provenance;
}

/** One span, read strictly; `undefined` when it is not one. */
function spanOf(body: unknown): ReadSpan | undefined {
  if (!isObject(body)) return undefined;
  const { start, end, node_id, entity_type, provenance_state } = body;
  if (!isPlace(start) || !isPlace(end) || !isText(node_id) || !isText(entity_type) || !isProvenance(provenance_state)) return undefined;
  return { start, end, entity_type, provenance_state };
}

/** The words from `from` up to `to` (code points), as lines. */
function linesOf(chars: readonly string[], from: number, to: number): string[] {
  const lines: string[] = [""];
  for (let at = from; at < to; at += 1) {
    const char = chars[at] as string;
    if (char === "\n") lines.push("");
    else lines[lines.length - 1] += char;
  }
  return lines;
}

/** The address of the page of a document of a case: one page with both in its query (a page's path is a plain path: `pages.ts`). */
export const documentHref = (caseId: string, documentId: string): string => `/cases/document?case=${encodeURIComponent(caseId)}&document=${encodeURIComponent(documentId)}`;
/** The page service's own forwarder's path for the document's file (`GET /v1/investigations/{id}/documents/{document_id}/file`). */
export const fileHref = (caseId: string, documentId: string): string =>
  `/v1/investigations/${encodeURIComponent(caseId)}/documents/${encodeURIComponent(documentId)}/file`;
/** GR1a's page of the case. */
export const caseHref = (caseId: string): string => `/cases?case=${encodeURIComponent(caseId)}`;

/**
 * The page's view of `GET .../documents/{documentId}/reader`'s answer, for the case and the document of the address; `undefined` when
 * the body is not the route's, or holds a span the page cannot place (said as could not be read).
 */
export function documentView(caseId: string, documentId: string, body: unknown): DocumentView | undefined {
  if (!isObject(body)) return undefined;
  const { document_id, title, text, truncated, spans, sent_at, sender_id, recipient_id, edge_id, event_id, media_kind, has_file } = body;
  if (!isText(document_id) || !isTextOrNull(title) || !isText(text) || typeof truncated !== "boolean" || !Array.isArray(spans)) return undefined;
  if (!isTimeOrNull(sent_at) || !isTextOrNull(sender_id) || !isTextOrNull(recipient_id) || !isTextOrNull(edge_id) || !isTextOrNull(event_id)) return undefined;
  if (!isTextOrNull(media_kind) || typeof has_file !== "boolean") return undefined;

  const chars = Array.from(text);
  const read: ReadSpan[] = [];
  let lastStart = 0;
  for (const item of spans as unknown[]) {
    const one = spanOf(item);
    // Not a span, or out of the route's order: the body is not the route's.
    if (one === undefined || one.start < lastStart) return undefined;
    lastStart = one.start;
    read.push(one);
  }

  // A span is placed when its words are in the text: it starts before it ends, and ends within the text.
  const placed = (one: ReadSpan): boolean => one.start < one.end && one.end <= chars.length;
  // The marked passages: overlapping spans joined, touching ones kept apart, in the order of the text.
  const passages: { start: number; end: number }[] = [];
  // (A span not placed marks nothing in the text; it keeps its row in the table.)
  for (const one of read) {
    if (placed(one)) {
      const last = passages[passages.length - 1];
      if (last !== undefined && one.start < last.end) last.end = Math.max(last.end, one.end);
      else passages.push({ start: one.start, end: one.end });
    }
  }
  const pieces: Piece[] = [];
  let cursor = 0;
  for (const passage of passages) {
    if (passage.start > cursor) pieces.push({ marked: false, lines: linesOf(chars, cursor, passage.start) });
    pieces.push({ marked: true, lines: linesOf(chars, passage.start, passage.end) });
    cursor = passage.end;
  }
  if (cursor < chars.length) pieces.push({ marked: false, lines: linesOf(chars, cursor, chars.length) });

  const src = fileHref(caseId, documentId);
  const named = title === null || title.trim() === "" ? undefined : title;
  const file: FileView = !has_file ? undefined : media_kind === "image" ? { kind: "picture", src, alt: DOCUMENT_WORDS.picture(named) } :media_kind === "video" ? { kind: "film", src } : { kind: "link", src };
  return {
    kind: "document",
    // An empty title is no title: a heading with no words is no heading.
    title: title === null || title.trim() === "" ? DOCUMENT_WORDS.untitled : title,
    sent: sent_at === null ? undefined : DOCUMENT_WORDS.sentOn(sent_at),
    file,
    truncated,
    someNotPlaced: read.some((one) => !placed(one)),
    pieces,
    rows: read.map((one) => ({ lines: placed(one) ? linesOf(chars, one.start, one.end) : undefined, type: typeWords(one.entity_type), how: DOCUMENT_WORDS.provenance[one.provenance_state] })),
    caseHref: caseHref(caseId),
  };
}

// ------------------------------------------------------------------------------------------------ adding a file (slice GG3e)

/**
 * Adding a file to the case (slice GG3e; Scenario DR, rows DR21 to DR36; the owner's word of 29 November 2026: every proposal (a)).
 * One file a post, with its marking and its legal basis, no holder. The markings offered are the scheme's at or below the reader's own
 * clearance, in the scheme's order, none chosen; `handling_code` is not offered (the route's default, as the React form). The legal basis
 * is required and free text, with no limit of the page's own. Each refusal of the route is said here in plain words, above the form,
 * with the marking and the legal basis kept; where the route's own words are for a person (a name refused, a file too large), they are
 * said as sent.
 */
export const ADD_WORDS = {
  title: "Add a file to the case",
  /** Before the title when the form is drawn again with a problem (GOV.UK's pattern). */
  errorPrefix: "Error:",
  /** The case page's link to the form. */
  link: "Add a file",
  intro: "Add one file at a time. It is kept as a document of the case, which you can then read.",
  markingLegend: "Its marking",
  markingHint: "The markings you may read yourself.",
  legalLabel: "Legal basis",
  legalHint: "The power or consent the file is held under",
  fileLabel: "The file",
  fileHint: "An image, a film or a .txt file.",
  send: "Add the file",
  added: "The file was added to the case.",
  problemTitle: "There is a problem",
  needMarking: "Choose the file's marking",
  needLegal: "Say the power or consent the file is held under",
  needFile: "Choose a file",
  kind: "Add an image, a film or a .txt file",
  marking: "You may not use that marking: choose one at or below your own clearance.",
  ceiling: "That marking is above the highest marking this deployment holds.",
  composite: "This case reads a combined dataset: files are not added to it.",
  drawn: "This case reads a drawn dataset: files are not added to it.",
  limit:
    "The case's working set is full, so the file was not added. Save what you need as a case view, narrow what is in it with a filter, or move the work to a batch, then try again.",
  notWritable: "The file could not be kept. Try again later.",
  nothingAdded: "The file could not be added just now. Nothing was added. Try again in a few minutes.",
  noMarkings: "None of this deployment's markings is one you may use, so no file can be added here.",
  stalled: "The file stopped arriving, so nothing was added. Go back and send it again.",
  unreadable: "The form could not be drawn just now. Nothing has changed. Try again in a few minutes.",
  // REQ-044: what a person without the right to extract from files was doing.
  rightDoing: "add a file to a case",
} as const;

/** The right the route asks for (`Right.EXTRACT_FILES`) and the levels that may add a file (the route's Editor gate). */
export const ADD_RIGHT = "extract_files";
const ADDING_LEVELS = ["editor", "author"];

/** The address of the form, for a case. */
export const addHref = (caseId: string): string => `/cases/document?case=${encodeURIComponent(caseId)}&add=1`;
/** Where the form is posted. */
export const addAction = (caseId: string): string => `/cases/document?case=${encodeURIComponent(caseId)}`;

/** Whether `GET /v1/me/rights` holds the right to add a file; `undefined` when the body is not the route's. */
export function mayAddFiles(body: unknown): boolean | undefined {
  if (!isObject(body) || !Array.isArray(body["rights"]) || !(body["rights"] as unknown[]).every(isText)) return undefined;
  return (body["rights"] as string[]).includes(ADD_RIGHT);
}

/** Whether the reader's level on the case, in `GET /v1/investigations`'s list, may add a file; `undefined` when the body is not a list of
 * rows each with an id and a level. A case not in the list is one the reader holds no level on. */
export function levelAdds(body: unknown, caseId: string): boolean | undefined {
  if (!Array.isArray(body)) return undefined;
  let adds = false;
  for (const row of body as unknown[]) {
    if (!isObject(row) || !isText(row["id"]) || !isText(row["level"])) return undefined;
    if (row["id"] === caseId) adds = ADDING_LEVELS.includes(row["level"]);
  }
  return adds;
}

/** The markings offered: the scheme's (`GET /v1/handling-scheme`'s `classification`, lowest first) up to and with the reader's own
 * clearance (`GET /v1/me`'s `clearance`), in the scheme's order. None when the clearance is not one the scheme knows (default-deny, as the
 * scheme's own `clears`). `undefined` when either body is not the route's. */
export function markingsOffered(scheme: unknown, me: unknown): string[] | undefined {
  if (!isObject(scheme) || !Array.isArray(scheme["classification"]) || !(scheme["classification"] as unknown[]).every(isText)) return undefined;
  if (!isObject(me) || !isText(me["clearance"])) return undefined;
  const order = scheme["classification"] as string[];
  const at = order.indexOf(me["clearance"]);
  const offered: string[] = [];
  for (let i = 0; i <= at; i += 1) offered.push(order[i] as string);
  return offered;
}

export interface AddProblem {
  text: string;
  href: string;
}

export interface AddFormView {
  kind: "add";
  action: string;
  markings: { value: string; id: string; checked: boolean }[];
  legal: string;
  problems: AddProblem[];
  /** Each problem at its own field, by the field's id (REQ-008): the first problem for a field is said there. */
  errors: Record<string, string>;
  caseHref: string;
}

/** The form's view: the markings offered (the one kept checked, if any), the legal basis kept, the problems above it. */
export function addFormView(caseId: string, offered: readonly string[], kept: { classification?: string; legal?: string }, problems: AddProblem[]): AddFormView {
  return {
    kind: "add",
    action: addAction(caseId),
    markings: offered.map((value, i) => ({ value, id: `marking-${i + 1}`, checked: value === kept.classification })),
    legal: kept.legal ?? "",
    problems,
    errors: problems.reduce<Record<string, string>>((at, p) => ({ [p.href.replace(/^#/, "")]: p.text, ...at }), {}),
    // Add a file is answered on the level and the add right alone: "Back to the case" opens the case's graph, which every reader of
    // the case may open, not About this case, which needs the right to investigate (the R54 fixes' review, N3).
    caseHref: `/cases/graph?case=${encodeURIComponent(caseId)}`,
  };
}

/** The problems with the form's own fields, before anything is sent: each linked to its field. */
export function fieldProblems(fields: URLSearchParams, filename: string): AddProblem[] {
  const problems: AddProblem[] = [];
  if ((fields.get("classification") ?? "") === "") problems.push({ text: ADD_WORDS.needMarking, href: "#marking" });
  if ((fields.get("legal_basis") ?? "").trim() === "") problems.push({ text: ADD_WORDS.needLegal, href: "#legal-basis" });
  if (filename === "") problems.push({ text: ADD_WORDS.needFile, href: "#file-to-add" });
  return problems;
}

/** The words for a refusal of the route, from its status and body: `undefined` for an answer that is no refusal of the file (a failure,
 * said as nothing added). The route's own `detail` is said only where it is written for a person and names no marking. */
export function refusalOf(status: number, body: unknown): AddProblem | undefined {
  const error = isObject(body) && isText(body["error"]) ? body["error"] : undefined;
  const detail = isObject(body) && isText(body["detail"]) ? body["detail"] : undefined;
  const at = (text: string, href = "#file-to-add"): AddProblem => ({ text, href });
  if (status === 409) {
    if (error === "composite_read_only") return at(ADD_WORDS.composite);
    if (error === "drawn_not_loaded") return at(ADD_WORDS.drawn);
    if (error === "limit_exceeded") return at(ADD_WORDS.limit);
    return error === undefined && detail !== undefined ? at(detail) : undefined;
  }
  if (status === 413) return at(detail ?? ADD_WORDS.nothingAdded);
  if (status === 400) return detail === undefined ? undefined : at(detail);
  if (status === 415) return at(ADD_WORDS.kind);
  if (status === 422 && error === "above_the_deployments_highest_marking") return at(ADD_WORDS.ceiling, "#marking");
  // The service's two refusals share a code: a kind it cannot show ("… is not a kind of file the reader can show …"), or a marking the
  // uploader could not read themselves (`services/api/document_content.py`).
  if (status === 422 && error === "upload_refused") return detail?.includes("is not a kind of file the reader can show") ? at(ADD_WORDS.kind) : at(ADD_WORDS.marking, "#marking");
  if (status === 503) return at(ADD_WORDS.notWritable);
  return undefined;
}

/** The new document's id from `DocumentUploadResult`, read strictly; `undefined` when the body is not one. */
export function addedId(body: unknown): string | undefined {
  return isObject(body) && isText(body["document_id"]) && body["document_id"] !== "" && isObject(body["delta"]) ? body["document_id"] : undefined;
}
