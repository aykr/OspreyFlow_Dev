/**
 * The words and the view of one item's documents, the dossier (0.7.5 batch 3, slice DS; the F1 look of 2 December 2026).
 *
 * The page reads one route, `GET /v1/investigations/{case}/nodes/{node}/documents`, built by the security batch's S6 to the shape of
 * `2026-12-02_batch3-dossier-route.diff` (`services/api/dossier.py` `item_documents`; its access test at the route on ArcadeDB and
 * Postgres, `tests/services/api/test_item_documents_route_store.py`). It answers:
 *
 *   { "node": { "id", "label", "entity_type" },
 *     "sources_withheld": bool,           ADR-130 Amendment 2: the item's sources are in data the case does not read; no documents
 *     "documents": [ { "document_id", "title": str | null, "text", "spans": [MessageSpan] } ],
 *     "more": int }                       documents the reader may read that mention the item, beyond those sent (never a silent cut)
 *
 * `MessageSpan` is `services/api/dossier.py`'s: `start` and `end` count code points (Python's string index), `node_id`, `entity_type`,
 * `provenance_state`. The route sends only spans whose item the reader may see, as `dossier.py` does.
 *
 * The page draws, for each document, the sentences that mention the item, with the item's words marked, and a link to read the whole
 * document. A sentence longer than the window either side of the mention is cut, and the cut is said with an ellipsis. A mention a model
 * suggested says so (rule 5). It draws no id, no type code and no provenance word (REQ-058).
 */

export const DOSSIER_PATH = "/cases/dossier";

/** How many characters of a sentence are kept either side of a mention before it is cut. */
export const WINDOW = 160;

export const DOSSIER_WORDS = {
  about: "An item's documents",
  title: (label: string): string => `Documents that mention ${label}`,
  lede: "Each passage is the sentence that mentions it, with its words marked. Open a document to read all of it.",
  noTitle: "A document with no title",
  readWhole: (title: string): string => `Read the whole document: ${title}`,
  suggested: "Suggested by a model, not yet confirmed by a person",
  withheld: (label: string): string => `The documents behind ${label} are in data this case does not read, so none can be shown here.`,
  nothing: (label: string): string => `No document in this case mentions ${label}.`,
  searchNext: "Search the case for other words",
  more: (count: number, label: string): string =>
    count === 1 ? `1 more document mentions ${label} and is not shown here.` : `${count} more documents mention ${label} and are not shown here.`,
  moreNext: "Search the case to find them",
  rightNeeded: (right: string): string => `You need the right ${RIGHT_WORDS[right] ?? right} to see an item's documents.`,
  rightNext: "Ask your administrator for it if your work needs it.",
  rightTitle: "You cannot see this item's documents",
  unreadableTitle: "The documents could not be read",
  unreadable: "The documents could not be read just now.",
  unreadableNext: "Try again in a few minutes.",
  toCase: "Back to the case",
  back: "Back to Home",
} as const;

/** The rights the route can name, in words (`right_required`'s `right` is code). */
const RIGHT_WORDS: Readonly<Record<string, string>> = { investigate: "to investigate" };

export const dossierHref = (caseId: string, nodeId: string): string => `${DOSSIER_PATH}?case=${encodeURIComponent(caseId)}&node=${encodeURIComponent(nodeId)}`;
const documentHref = (caseId: string, documentId: string): string => `/cases/document?case=${encodeURIComponent(caseId)}&document=${encodeURIComponent(documentId)}`;
/** "Back to the case": the case's graph, which every reader of the case may open (the sweep, B8S1). */
export const caseHrefOf = (caseId: string): string => `/cases/graph?case=${encodeURIComponent(caseId)}`;
export const searchHrefOf = (caseId: string): string => `/cases/search?case=${encodeURIComponent(caseId)}`;

export interface PassagePart {
  text: string;
  mark: boolean;
}

export interface Passage {
  parts: PassagePart[];
  suggested: boolean;
}

export interface DossierDocument {
  title: string;
  href: string;
  readWhole: string;
  passages: Passage[];
}

export interface DossierView {
  label: string;
  withheld: boolean;
  documents: DossierDocument[];
  more: number;
}

interface Span {
  start: number;
  end: number;
  node_id: string;
  provenance_state: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function readSpan(v: unknown): Span | undefined {
  if (!isObject(v)) return undefined;
  const { start, end, node_id, provenance_state } = v;
  if (!isCount(start) || !isCount(end) || !isText(node_id) || !isText(v["entity_type"]) || (provenance_state !== "asserted" && provenance_state !== "inferred")) return undefined;
  return { start, end, node_id, provenance_state };
}

const SENTENCE_END = /[.!?]/;
const BREAK = /\n/;

/** The passages of `chars` that mention the item: each mention's sentence, cut at `WINDOW` either side, merged where they meet. */
export function passagesOf(chars: readonly string[], spans: readonly Span[]): Passage[] {
  const ranges: { from: number; to: number; cutFrom: boolean; cutTo: boolean }[] = [];
  for (const span of spans) {
    // The sentence: back to the start of the line or the space after a full stop, forward to the next full stop or line's end.
    let from = span.start;
    while (from > 0 && !BREAK.test(chars[from - 1] as string) && !(SENTENCE_END.test(chars[from - 2] ?? "") && /\s/.test(chars[from - 1] as string))) from -= 1;
    while (from < span.start && /\s/.test(chars[from] as string)) from += 1;
    let to = span.end;
    while (to < chars.length && !BREAK.test(chars[to] as string) && !SENTENCE_END.test(chars[to - 1] as string)) to += 1;
    let cutFrom = false;
    let cutTo = false;
    if (span.start - from > WINDOW) {
      from = span.start - WINDOW;
      while (from < span.start && !/\s/.test(chars[from - 1] as string)) from += 1;
      cutFrom = true;
    }
    if (to - span.end > WINDOW) {
      to = span.end + WINDOW;
      while (to > span.end && !/\s/.test(chars[to] as string)) to -= 1;
      cutTo = true;
    }
    const last = ranges[ranges.length - 1];
    if (last !== undefined && from <= last.to) {
      if (to > last.to) {
        last.to = to;
        last.cutTo = cutTo;
      }
    } else {
      ranges.push({ from, to, cutFrom, cutTo });
    }
  }
  return ranges.map((range) => {
    const parts: PassagePart[] = [];
    let at = range.from;
    let suggested = false;
    const inside = spans.filter((s) => s.start >= range.from && s.end <= range.to);
    for (const span of inside) {
      if (span.start < at) continue;
      if (span.start > at) parts.push({ text: chars.slice(at, span.start).join(""), mark: false });
      parts.push({ text: chars.slice(span.start, span.end).join(""), mark: true });
      if (span.provenance_state === "inferred") suggested = true;
      at = span.end;
    }
    if (at < range.to) parts.push({ text: chars.slice(at, range.to).join(""), mark: false });
    const first = parts[0];
    const end = parts[parts.length - 1];
    if (range.cutFrom && first !== undefined) parts.unshift({ text: "…", mark: false });
    if (range.cutTo && end !== undefined) parts.push({ text: "…", mark: false });
    return { parts, suggested };
  });
}

/** The route's answer as the page's view, read strictly; `undefined` when the body is not the shape above. */
export function dossierView(caseId: string, body: unknown): DossierView | undefined {
  if (!isObject(body)) return undefined;
  const { node, sources_withheld, documents, more } = body;
  if (!isObject(node) || !isText(node["id"]) || !isText(node["label"]) || !isText(node["entity_type"])) return undefined;
  if (typeof sources_withheld !== "boolean" || !Array.isArray(documents) || !isCount(more)) return undefined;
  const nodeId = node["id"];
  const drawn: DossierDocument[] = [];
  for (const doc of documents as unknown[]) {
    if (!isObject(doc) || !isText(doc["document_id"]) || !isText(doc["text"]) || !(doc["title"] === null || isText(doc["title"])) || !Array.isArray(doc["spans"])) return undefined;
    const spans: Span[] = [];
    for (const raw of doc["spans"] as unknown[]) {
      const span = readSpan(raw);
      if (span === undefined) return undefined;
      spans.push(span);
    }
    const chars = Array.from(doc["text"]);
    const own = spans
      .filter((s) => s.node_id === nodeId && s.start < s.end && s.end <= chars.length)
      .sort((a, b) => a.start - b.start);
    const title = doc["title"] === null || doc["title"].trim() === "" ? DOSSIER_WORDS.noTitle : doc["title"];
    drawn.push({ title, href: documentHref(caseId, doc["document_id"]), readWhole: DOSSIER_WORDS.readWhole(title), passages: passagesOf(chars, own) });
  }
  return { label: node["label"], withheld: sources_withheld, documents: drawn, more };
}

/** The right a `403` names (`{"detail": {"error": "right_required", "right": …}}`); `undefined` for any other 403. */
export function rightRequired(body: unknown): string | undefined {
  if (!isObject(body) || !isObject(body["detail"])) return undefined;
  const detail = body["detail"];
  return detail["error"] === "right_required" && isText(detail["right"]) ? detail["right"] : undefined;
}
