/**
 * The Ask & Chat page's words and the view it is drawn from (slice GA1a; ADR-152 decisions 5, 6 and 12; FUNCTIONS row `ask-chat`;
 * scenario AC). Nothing here is a call or a right: a word, or a function from what the Conduit answered to what the template draws.
 *
 * A proposal's name and where it came from, and the way a moment is written, are the shared package's (`packages/glass-shared`),
 * imported and never written again here. `apps/pages/scripts/build.mjs` bundles this file with the package, as it does `casesWords.ts`.
 * What was read, who answered, an answer with nothing in it and the conversation's headings are said in the workspace's words
 * (`apps/workspace/src/questions/QuestionsPanel.tsx`, `apps/workspace/src/models/engines.tsx`), which are React files the package does
 * not hold yet: they are written again here, and `tests/glass_trees/test_govuk_ask_scenario.py` holds each to both sources
 * (`WORKSPACE_WORDS`), so a change on either side fails it. The rest are this page's own, among them what it says where the workspace
 * draws no line (an engine, or what was read, not recorded) and the owner's sentence for `unplaced`.
 * **A hosted engine is named as the answer gives it.** The workspace shows the engine's label, which it reads from the list of engines;
 * this page reads the conversation and no other route, so it names a hosted engine as the workspace names one its list does not hold.
 * The local engine's name needs no list: it is the workspace's, in lower case inside the sentence (the owner, 15 November 2026).
 *
 * **The strict reader.** A body is read field by field against the route's models: `QuestionAnswer`, `Citation`, `GraphCitation` and
 * `SearchCitation` (`services/api/questions.py`), `ExtractionCandidateRecord` (`services/api/review.py`) and `ReadSummary`
 * (`packages/schemas/questions.py`). Every field the route sends (`REQUIRED`) must be there, of its type; a body missing one, or with
 * one of another shape, is not a view (`undefined`), said as "could not be read", never as an empty conversation (rule 2).
 * **The field census.** `CENSUS` names, for each model, the fields the page draws and the fields it leaves out; Scenario AC's "Left out,
 * by field name" sentence names the same, and `tests/glass_trees/test_govuk_ask_scenario.py` holds both to the models' own fields.
 * Who asked (`author`, and `author_name`, which the route resolves) is left out for 0.7.0 (the owner, 26 November 2026).
 *
 * The view keeps every answer, citation, proposal and source the Conduit sent, in the order it sent them: nothing here removes, cuts,
 * sorts or counts (decision 5). What a reader may see is the route's to decide (`QuestionsService.history`, rule 3). Plain words,
 * British English.
 */
import { candidateLabel, candidateSource, utcStampOf } from "@ospreyflow/glass-shared";
import type { EmailCandidate } from "@ospreyflow/glass-shared";

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const ASK_WORDS = {
  title: "Ask & Chat",
  lede: "The case's own conversation: each question and the model's answer to it, oldest first. This page only shows them.",
  noQuestions: "Nobody has asked a question in this case yet.",
  askedOn: (when: string): string => `Asked on ${when}`,
  noAnswer: "The model gave no answer.",
  graphFacts: "Graph facts",
  sources: "Sources found in the case",
  engineNotRecorded: "The model that answered was not recorded.",
  localEngine: "this deployment's own model",
  answeredBy: (engine: string, model: string): string => (model === "" ? `Answered by ${engine}` : `Answered by ${engine} (${model})`),
  readNotRecorded: "What was read was not recorded.",
  read: (what: string): string => `Read: ${what}.`,
  readNoDocuments: (what: string): string => `No documents were read: the answer comes from the links and events (read: ${what}).`,
  readWholeCase: (what: string): string => `Read from the whole case: ${what}. ${ASK_WORDS.wholeCaseLine}`,
  wholeCaseLine: "Whole case finds things by their names and words, not by what they mean.",
  countsIncomplete: "The search's counts may be incomplete.",
  onlyFirst: (found: number): string => `Only the first ${found} matches are read; there are more.`,
  drawsOn: "Draws on",
  untitled: "a document with no title",
  proposed: "Proposed by the model",
  proposalNote: "A proposal is the model's suggestion, not a fact. Accepting one adds it to the case as inferred, not as confirmed.",
  states: { pending: "proposed by the model, not yet reviewed", accepted: "accepted", rejected: "rejected" },
  unplaced: (n: number): string => `${n} of the model's claims could not be matched to what it read`,
  unreadable: "This case's Ask & Chat could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  toCase: "Back to the case",
  back: "Back to Home",
} as const;

/** Each model the page reads: the fields it draws and the fields it leaves out (Scenario AC names the same). */
export const CENSUS = {
  QuestionAnswer: { drawn: ["question", "answer", "citations", "candidates", "unplaced", "created_at", "graph_citations", "engine", "model", "read", "search_citations"], left: ["id", "author", "author_name"] },
  Citation: { drawn: ["title"], left: ["document_id"] },
  ExtractionCandidateRecord: { drawn: ["entity_type", "properties", "confidence", "model", "status"], left: ["id", "document_id", "locator", "excerpt_hash", "handling", "owning_unit", "created_by", "created_at", "reviewed_by", "reviewed_at", "node_id", "dataset_id", "view_id"] },
  GraphCitation: { drawn: ["label", "about"], left: ["number", "node_ids", "link_ids"] },
  SearchCitation: { drawn: ["label", "name", "type", "why"], left: ["number", "node_ids"] },
  ReadSummary: { drawn: ["read_from", "documents", "documents_without_text", "items", "links", "events", "found", "passages", "limited_reason", "counts_exact", "more"], left: ["selected", "first_selected"] },
} as const;

type Model = keyof typeof CENSUS;

// The values each closed field may take: the models' own (`CandidateStatus`, `ReadSummary.read_from`), which
// `tests/glass_trees/test_govuk_ask_scenario.py` holds these lists to.
export const STATUSES = ["pending", "accepted", "rejected"] as const;
export const READ_FROM = ["selection", "graph", "case"] as const;

// ---------------------------------------------------------------------------------------------------- the strict reader

type Check = (value: unknown) => boolean;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText: Check = (value) => typeof value === "string";
const isTexts: Check = (value) => Array.isArray(value) && (value as unknown[]).every(isText);
const isNumber: Check = (value) => typeof value === "number" && Number.isFinite(value);
const isCount: Check = (value) => Number.isInteger(value) && (value as number) >= 0;
const isFlag: Check = (value) => typeof value === "boolean";
/** A moment the page can write: a time `utcStampOf` would draw as given is a body the page does not draw from. */
const isTime: Check = (value) => typeof value === "string" && !Number.isNaN(new Date(value).getTime());
const orNull = (check: Check): Check => (value) => value === null || check(value);
const oneOf = (values: readonly string[]): Check => (value) => values.some((known) => known === value);
const listOf = (check: Check): Check => (value) => Array.isArray(value) && (value as unknown[]).every(check);

/** One record of a model: every field of its census line has its check, so a field with no check cannot be written. */
type Shape<M extends Model> = Record<(typeof CENSUS)[M]["drawn" | "left"][number], Check>;

const shaped = <M extends Model>(shape: Shape<M>): Check => (value) =>
  // No separate presence check: `undefined` (a missing field) is no field's type, so each check refuses it (as `casesWords.ts` found).
  isObject(value) && Object.entries<Check>(shape).every(([field, check]) => check(value[field]));

const isCitation = shaped<"Citation">({ document_id: isText, title: orNull(isText) });
const isCandidate = shaped<"ExtractionCandidateRecord">({
  id: isText, document_id: isText, entity_type: isText, properties: isObject, confidence: isNumber, model: isText, locator: isText,
  excerpt_hash: isText, handling: isObject, status: oneOf(STATUSES), owning_unit: isText, created_by: isText, created_at: isTime,
  reviewed_by: orNull(isText), reviewed_at: orNull(isTime), node_id: orNull(isText), dataset_id: orNull(isText), view_id: orNull(isText),
});
const isGraphCitation = shaped<"GraphCitation">({ number: isCount, label: isText, node_ids: isTexts, link_ids: isTexts, about: isText });
const isSearchCitation = shaped<"SearchCitation">({ number: isCount, label: isText, name: isText, type: isText, why: isText, node_ids: isTexts });
const isRead = shaped<"ReadSummary">({
  read_from: oneOf(READ_FROM), documents: isCount, documents_without_text: isCount, items: isCount, links: isCount, events: isCount,
  selected: isCount, first_selected: orNull(isText), found: isCount, passages: isCount, limited_reason: orNull(isText),
  counts_exact: isFlag, more: isFlag,
});
const isAnswer = shaped<"QuestionAnswer">({
  id: isText, author: isText, author_name: orNull(isText), question: isText, answer: isText, citations: listOf(isCitation),
  candidates: listOf(isCandidate), unplaced: isCount, created_at: isTime, graph_citations: listOf(isGraphCitation), engine: orNull(isText),
  model: orNull(isText), read: orNull(isRead), search_citations: listOf(isSearchCitation),
});

interface Read {
  read_from: (typeof READ_FROM)[number];
  documents: number;
  documents_without_text: number;
  items: number;
  links: number;
  events: number;
  found: number;
  passages: number;
  limited_reason: string | null;
  counts_exact: boolean;
  more: boolean;
}

/** What `isAnswer` has proved of an answer, in the fields the page draws. */
interface Answer {
  question: string;
  answer: string;
  citations: { title: string | null }[];
  candidates: EmailCandidate[];
  unplaced: number;
  created_at: string;
  graph_citations: { label: string; about: string }[];
  engine: string | null;
  model: string | null;
  read: Read | null;
  search_citations: { label: string; name: string; type: string; why: string }[];
}

// ---------------------------------------------------------------------------------------------------- the view

/** "a", "a and b", "a, b and c". */
const listed = (parts: string[]): string =>
  parts.reduce((said, part, i) => (i === 0 ? part : `${said}${i === parts.length - 1 ? " and " : ", "}${part}`), "");

const withoutText = (read: Read): string =>
  read.documents_without_text > 0 ? `; ${counted(read.documents_without_text, "document has", "documents have")} no text to read` : "";

/** What an answer read, in the workspace's words: under *Whole case* what the search found, by how each is read; otherwise the
 * documents, the other items, the links and the events counted on them. */
function readWords(read: Read): string {
  if (read.read_from === "case") {
    const parts: string[] = [];
    if (read.documents > 0) parts.push(`${counted(read.documents, "document", "documents")} whole`);
    if (read.passages > 0) parts.push(`${counted(read.passages, "document", "documents")} by the passage found`);
    if (read.items > 0) parts.push(counted(read.items, "other record", "other records"));
    return `${counted(read.found, "match", "matches")} found in the case: ${listed(parts.length ? parts : ["nothing to read"])}${withoutText(read)}`;
  }
  const parts = [counted(read.documents, "document", "documents"), counted(read.items, "item", "items"), counted(read.links, "link", "links")];
  if (read.events > 0) parts.push(counted(read.events, "event", "events"));
  return `${listed(parts)}${withoutText(read)}`;
}

/** The lines that say what was read: and under *Whole case* what limits the reading, each said once (rule 2). */
function readLines(read: Read | null): string[] {
  if (read === null) return [ASK_WORDS.readNotRecorded];
  if (read.read_from !== "case") {
    return [read.documents === 0 ? ASK_WORDS.readNoDocuments(readWords(read)) : ASK_WORDS.read(readWords(read))];
  }
  const lines = [ASK_WORDS.readWholeCase(readWords(read))];
  if (read.limited_reason) lines.push(read.limited_reason);
  if (!read.counts_exact) lines.push(ASK_WORDS.countsIncomplete);
  if (read.more) lines.push(ASK_WORDS.onlyFirst(read.found));
  return lines;
}

/** Which engine and model answered. An answer kept before engines were recorded says so, whatever model name it holds. */
function engineWords(engine: string | null, model: string | null): string {
  if (!engine) return ASK_WORDS.engineNotRecorded;
  return ASK_WORDS.answeredBy(engine === "local" ? ASK_WORDS.localEngine : engine, model ?? "");
}

export interface Entry {
  question: string;
  asked: string;
  /** The answer's own lines, kept as lines. */
  answer: string[];
  facts: { label: string; about: string }[];
  sources: { label: string; name: string; type: string; why: string }[];
  engine: string;
  read: string[];
  citations: string[];
  /** Each as the model's proposal with its state in words: never among the answer's facts (rule 5). */
  proposals: { named: string; state: string }[];
  unplaced: string | undefined;
}

export type AskView = { kind: "none" } | { kind: "conversation"; entries: Entry[] };

function entryOf(answer: Answer): Entry {
  return {
    question: answer.question,
    asked: ASK_WORDS.askedOn(utcStampOf(answer.created_at)),
    answer: (answer.answer === "" ? ASK_WORDS.noAnswer : answer.answer).split("\n"),
    facts: answer.graph_citations.map((fact) => ({ label: fact.label, about: fact.about })),
    sources: answer.search_citations.map((source) => ({ label: source.label, name: source.name, type: source.type, why: source.why })),
    engine: engineWords(answer.engine, answer.model),
    read: readLines(answer.read),
    citations: answer.citations.map((citation) => (citation.title?.trim() ? citation.title : ASK_WORDS.untitled)),
    proposals: answer.candidates.map((candidate) => ({
      named: `${candidateLabel(candidate)} · ${candidateSource(candidate)}`,
      state: ASK_WORDS.states[candidate.status],
    })),
    unplaced: answer.unplaced > 0 ? ASK_WORDS.unplaced(answer.unplaced) : undefined,
  };
}

/** The page's view of `GET /v1/investigations/{id}/questions`, every answer in the order sent (oldest first), or `undefined` when the
 * body is not the route's (said as a failure). */
export function askView(body: unknown): AskView | undefined {
  if (!Array.isArray(body) || !(body as unknown[]).every(isAnswer)) return undefined;
  if (body.length === 0) return { kind: "none" };
  return { kind: "conversation", entries: (body as unknown as Answer[]).map(entryOf) };
}
