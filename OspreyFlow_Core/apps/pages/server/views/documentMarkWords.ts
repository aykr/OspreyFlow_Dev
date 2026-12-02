/**
 * The words, and the functions, of marking words in a document as an entity (slice GG3f1; scenario DR's rows DR37 to DR49; the owner's
 * answer D1 (a) of 29 November 2026). Nothing here is a call: the places the words are in a text, the form's post read field by field,
 * and the route's body built from them.
 *
 * **Places are counted as the route counts them.** `DocumentReaderService.designate` checks `view.text[start:end] == text` in Python,
 * which counts code points, not the UTF-16 units a JavaScript string counts; so every place here is counted with `Array.from`, and a
 * character outside the basic plane before the words does not move them (DR38). **A place is found, never taken**: the post's own
 * `start` and `end`, if a hand-made one sends them, are never read (DR41); the server finds the places in its own read of the text,
 * made as the person, each time (DR45).
 */

/** `DESIGNATABLE_TYPES` (`services/api/document_reader.py`): the types an analyst marks words as by hand, in the route's order. */
export const MARK_TYPES = ["Person", "Organisation", "Location", "Endpoint"] as const;
export type MarkType = (typeof MARK_TYPES)[number];
/** `Designation.text`'s limits, counted as Python counts a string (code points). */
export const MAX_WORDS = 500;
/** How many characters of the text are said either side of a place offered. */
const CONTEXT = 40;

/** Each type as the notice of a mark says it (`MARK_WORDS.marked`). */
const MARK_TYPE_NOUNS: Readonly<Record<string, string>> = { Person: "a person", Organisation: "an organisation", Location: "a location", Endpoint: "a phone number or address" };

export const MARK_WORDS = {
  link: "Mark words as an entity",
  title: "Mark words as an entity",
  // REQ-058: "asserted" was the provenance's code; the sentence says what it means.
  lede: "Type or paste the words as they are in the document, and say what they are. They are marked in the document and added to the case as marked by you.",
  wordsLabel: "Words",
  wordsHint: "As they are in the document's text, at most 500 characters.",
  typeLegend: "What the words are",
  // REQ-058: "Endpoint" is the model's name for a phone number, an email address or another way of reaching someone.
  types: { Person: "A person", Organisation: "An organisation", Location: "A location", Endpoint: "A phone number, an email address or another way of reaching someone" },
  find: "Mark the words",
  placesTitle: "Which place in the document?",
  placesLede: (n: number): string => `Those words are in the document ${n} times. Choose the place you mean.`,
  placesLegend: "The place",
  markPlace: "Mark the words here",
  cancel: "Cancel",
  // REQ-044: what a person without the right to extract from files was doing; and the level, said apart from the right.
  rightDoing: "mark words in a document",
  editorOnly: "Only an editor of this case can mark words in its documents. Ask the case's author to make you an editor.",
  rightsUnread: "Your rights could not be read just now, so no form is offered.",
  marked: (type: string): string => `The words are marked as ${MARK_TYPE_NOUNS[type] ?? "an entity"}.`,
  errorTitle: "There is a problem",
  errorPrefix: "Error:",
  enterWords: "Enter the words to mark.",
  tooLong: `The words can be at most ${MAX_WORDS} characters.`,
  chooseType: "Choose what the words are.",
  notInText: "Those words are not in this document.",
  choosePlace: "Choose the place you mean.",
  refused: "The words could not be marked. Nothing was marked.",
  failedTitle: "Nothing was marked",
  failed: "The words could not be marked just now. Nothing was marked. Try again in a few minutes.",
  unreadable: "This document could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  toDocument: "Back to the document",
} as const;

export interface Place {
  /** In code points, as the route counts them. */
  start: number;
  end: number;
  before: string;
  after: string;
}

/** Every place the words are in the text, in its order, each with the words either side (cut at a space, with an ellipsis). */
export function placesIn(text: string, words: string): Place[] {
  const points = Array.from(text);
  const want = Array.from(words);
  const out: Place[] = [];
  if (want.length === 0) return out;
  for (let i = 0; i + want.length <= points.length; i += 1) {
    let same = true;
    for (let k = 0; k < want.length && same; k += 1) same = points[i + k] === want[k];
    if (!same) continue;
    const from = Math.max(0, i - CONTEXT);
    const to = Math.min(points.length, i + want.length + CONTEXT);
    let before = points.slice(from, i).join("");
    let after = points.slice(i + want.length, to).join("");
    if (from > 0) before = `…${before.replace(/^\S*\s/, "")}`;
    if (to < points.length) after = `${after.replace(/\s\S*$/, "")}…`;
    out.push({ start: i, end: i + want.length, before: before.replace(/\s+/g, " "), after: after.replace(/\s+/g, " ") });
  }
  return out;
}

export type MarkAction = "mark" | "mark-place";

export interface MarkPost {
  action: MarkAction;
  words: string;
  type: string;
  /** The place chosen, by its number among the places found (1 first), on the places page's post. */
  place: number | undefined;
}

/** The form's fields; `start` and `end` are read by nothing (a hand-made post's own places are never taken: DR41). */
const FIELDS = new Set(["_csrf", "action", "words", "type", "place", "start", "end"]);

/** A mark form's post, read field by field; `undefined` when it is none of the page's forms (the 404 page, nothing asked). */
export function markPostOf(body: unknown): MarkPost | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const fields = body as Record<string, unknown>;
  if (fields["action"] !== "mark" && fields["action"] !== "mark-place") return undefined;
  for (const [key, value] of Object.entries(fields)) if (!FIELDS.has(key) || typeof value !== "string") return undefined;
  const place = fields["place"];
  if (fields["action"] === "mark-place" && place !== undefined && !/^[1-9]\d{0,5}$/.test(place as string)) return undefined;
  return {
    action: fields["action"] as MarkAction,
    words: (fields["words"] as string | undefined) ?? "",
    type: (fields["type"] as string | undefined) ?? "",
    place: place === undefined ? undefined : Number(place),
  };
}

export interface MarkProblem {
  text: string;
  field: "mark-words" | "mark-type" | "mark-place";
}

/** What is wrong with the words and the type before the text is read; empty when they may go on. */
export function markProblems(post: MarkPost): MarkProblem[] {
  const out: MarkProblem[] = [];
  const length = Array.from(post.words).length;
  if (post.words.trim() === "") out.push({ text: MARK_WORDS.enterWords, field: "mark-words" });
  else if (length > MAX_WORDS) out.push({ text: MARK_WORDS.tooLong, field: "mark-words" });
  if (!MARK_TYPES.some((t) => t === post.type)) out.push({ text: MARK_WORDS.chooseType, field: "mark-type" });
  return out;
}

/** The route's body: exactly the four fields, the place the server found. */
export const designationOf = (post: MarkPost, place: Place): Record<string, unknown> => ({ entity_type: post.type, text: post.words, start: place.start, end: place.end });

/** Whether `GET /v1/me/rights` holds `extract_files`; `undefined` when the body is not the route's. */
export function mayExtract(body: unknown): boolean | undefined {
  const rights = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["rights"] : undefined;
  return Array.isArray(rights) && rights.every((r) => typeof r === "string") ? (rights as string[]).includes("extract_files") : undefined;
}

/** Whether the reader's level on the case (from `GET /v1/investigations`) is Editor or above; `undefined` when the body is not one. */
export function editsCase(body: unknown, caseId: string): boolean | undefined {
  if (!Array.isArray(body)) return undefined;
  const row = (body as Record<string, unknown>[]).find((r) => typeof r === "object" && r !== null && r["id"] === caseId);
  return row === undefined ? false : row["level"] === "editor" || row["level"] === "author";
}

/** The route's refusal sentence (`designation_refused`'s `detail`), as given; `undefined` for any other body. */
export function refusalSentence(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const { error, detail } = body as Record<string, unknown>;
  return error === "designation_refused" && typeof detail === "string" && detail !== "" ? detail : undefined;
}
