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
import { MODEL_DEADLINE_MS, MODEL_DEADLINE_WORDS, answerIds, answerViewName, candidateLabel, candidateSource, rightName, utcStampOf } from "@ospreyflow/glass-shared";
import type { AnswerIds, EmailCandidate } from "@ospreyflow/glass-shared";

import { ADD_WORDS } from "./batchWords.js";

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const COUNT = new Intl.NumberFormat("en-GB");

/** Every answer's label, with the AI mark (0.7.5 batch 8; the owner's ruling R50 F), and the line under it. Exported for the graph page,
 * which says the same of an answer it shows. */
export const suggestedByAi = "Suggested by AI";
export const checkAgainstCase = "Check it against the case before you rely on it.";

/** Batch 8 (R50 B, F): Ask beside the graph, on the graph page. */
export const ASK_BESIDE_WORDS = {
  heading: "Ask AI about this case",
  says: "Answers are suggested by AI. Check them against the case before you rely on them.",
  latest: "The latest answer",
  /** FC3 (C-2108): before the answer's Try links, each a question for the Analyse panel's tool. */
  try: "Try:",
  nobody: "Nobody has asked a question in this case yet.",
  unread: "The case's conversation could not be read just now. Nothing has changed. Try again in a few minutes.",
  whole: "The whole conversation, on the Ask page",
  show: "Show on the graph",
  askButton: "Ask",
  // PV-ASK (the owner, 6 December): where the question's form is not offered, why, in words; never nothing.
  mayUnread: "Whether you may ask questions here could not be read just now, so the question box is not shown. Nothing has changed. Try again in a few minutes.",
  modelUnread: "Whether an AI model is set up for this case could not be read just now, so the question box is not shown. Try again in a few minutes.",
  noModel: "No AI model is set up that may read this case, so a question cannot be answered here yet. An administrator sets one up in Settings, under Models.",
} as const;

export const ASK_WORDS = {
  title: "Ask & Chat",
  suggested: suggestedByAi,
  checkIt: checkAgainstCase,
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
  // An accepted proposal is inferred, never confirmed (rule 5; slice GA1c): its state says so.
  states: { pending: "proposed by the model, not yet reviewed", accepted: "accepted, inferred", rejected: "rejected" },
  unplaced: (n: number): string => `${n} of the model's claims could not be matched to what it read`,
  unreadable: "This case's Ask & Chat could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  toCase: "Back to the case",
  back: "Back to Home",
} as const;

/** Each model the page reads: the fields it draws and the fields it leaves out (Scenario AC names the same). */
export const CENSUS = {
  // An answer's `id` is drawn only as its actions' hidden value (slice GA1e), never as words; its markers' `node_ids` and `link_ids` are never
  // on the Ask page: the server half reads them again after a post (`answerNamed`). Beside the graph (FC3, C-2108), a cited item's id is in
  // a Try link's address alone, as the Analyse panel's own form carries its items' ids: never in words (rule 7).
  QuestionAnswer: { drawn: ["question", "answer", "citations", "candidates", "unplaced", "created_at", "graph_citations", "engine", "model", "read", "search_citations", "id"], left: ["author", "author_name"] },
  Citation: { drawn: ["title"], left: ["document_id"] },
  ExtractionCandidateRecord: { drawn: ["id", "entity_type", "properties", "confidence", "model", "status"], left: ["document_id", "locator", "excerpt_hash", "handling", "owning_unit", "created_by", "created_at", "reviewed_by", "reviewed_at", "node_id", "dataset_id", "view_id"] },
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

/** What `isAnswer` has proved of an answer, in the fields the page draws, and the markers' ids its actions are worked out from (slice
 * GA1e), which are never drawn. */
interface Answer {
  id: string;
  question: string;
  answer: string;
  citations: { title: string | null }[];
  candidates: EmailCandidate[];
  unplaced: number;
  created_at: string;
  graph_citations: { label: string; about: string; node_ids: string[]; link_ids: string[] }[];
  engine: string | null;
  model: string | null;
  read: Read | null;
  search_citations: { label: string; name: string; type: string; why: string; node_ids: string[] }[];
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
  /** Each with its place in the answer (`g1`, `s1`: slice A3) and whether it stands for any item, so its link is drawn only where it acts. */
  facts: { label: string; about: string; code: string; acts: boolean }[];
  sources: { label: string; name: string; type: string; why: string; code: string; acts: boolean }[];
  engine: string;
  read: string[];
  citations: string[];
  /** Each as the model's proposal with its state in words: never among the answer's facts (rule 5). */
  /** `id` only as a review form's hidden value, never as words (slice GA1c); `pending` decides whether the forms are drawn. */
  proposals: { named: string; state: string; id: string; pending: boolean }[];
  /** Whether any proposal is still pending: what a review does is then said once, above them (slice GA1c). */
  reviewable: boolean;
  unplaced: string | undefined;
  /** What the answer's actions are drawn with (slice GA1e), when its markers stand for any item: its own id, only as their hidden value;
   * whether it has a node to save; the view's name offered; and its question, said for a screen reader. Never an item's id (rule 7). */
  items: { id: string; save: boolean; name: string; forQuestion: string } | undefined;
}

export type AskView = { kind: "none" } | { kind: "conversation"; entries: Entry[] };

function entryOf(answer: Answer): Entry {
  return {
    question: answer.question,
    asked: ASK_WORDS.askedOn(utcStampOf(answer.created_at)),
    answer: (answer.answer === "" ? ASK_WORDS.noAnswer : answer.answer).split("\n"),
    facts: answer.graph_citations.map((fact, i) => ({ label: fact.label, about: fact.about, code: `g${i + 1}`, acts: fact.node_ids.length + fact.link_ids.length > 0 })),
    sources: answer.search_citations.map((source, i) => ({ label: source.label, name: source.name, type: source.type, why: source.why, code: `s${i + 1}`, acts: source.node_ids.length > 0 })),
    engine: engineWords(answer.engine, answer.model),
    read: readLines(answer.read),
    citations: answer.citations.map((citation) => (citation.title?.trim() ? citation.title : ASK_WORDS.untitled)),
    proposals: answer.candidates.map((candidate) => ({
      named: `${candidateLabel(candidate)} · ${candidateSource(candidate)}`,
      state: ASK_WORDS.states[candidate.status],
      id: candidate.id,
      pending: candidate.status === "pending",
    })),
    unplaced: answer.unplaced > 0 ? ASK_WORDS.unplaced(answer.unplaced) : undefined,
    reviewable: answer.candidates.some((candidate) => candidate.status === "pending"),
    items: itemsOf(answer, answerIds(answer)),
  };
}

/** An answer's actions, or none when its markers stand for no item (slice GA1e; as the workspace's `AnswerActions` draws them). */
function itemsOf(answer: Answer, ids: AnswerIds): Entry["items"] {
  if (ids.nodeIds.length === 0 && ids.linkIds.length === 0) return undefined;
  return { id: answer.id, save: ids.nodeIds.length > 0, name: answerViewName(answer.question), forQuestion: ACTION_WORDS.forQuestion(answer.question) };
}

/** The page's view of `GET /v1/investigations/{id}/questions`, every answer in the order sent (oldest first), or `undefined` when the
 * body is not the route's (said as a failure). */
export function askView(body: unknown): AskView | undefined {
  if (!Array.isArray(body) || !(body as unknown[]).every(isAnswer)) return undefined;
  if (body.length === 0) return { kind: "none" };
  return { kind: "conversation", entries: (body as unknown as Answer[]).map(entryOf) };
}

// ---------------------------------------------------------------------------------------------------- asking (slice GA1b)

/**
 * Asking a question, scripts off (slice GA1b; scenario AC's rows AC19 to AC33). What will be read and who would answer are said in the
 * workspace's words (`QuestionsPanel.tsx`), written again here as the conversation's are and held to it by the scenario test; the
 * deadline's sentence is the shared package's (`MODEL_DEADLINE_WORDS`), imported. The rest are this page's own: the form's, the error
 * summary's (the GOV.UK pattern's own "There is a problem"), and what the page says when a post does not get an answer.
 */
/** Who gives a right (REQ-044). */
const ADMINISTRATOR = "Ask an administrator to give it to you.";

/**
 * A refusal for want of a right (slice A2; REQ-044, the F1 look's finding 3). The routes check the right before the case's gate
 * (`require_right`), so the route's 403 `right_required` is the same for any case, one that does not exist included: naming the right
 * reveals nothing of the case. Each page says what was refused, the right by its name (never its code: REQ-058) and who gives it.
 */
export type RefusedFor = "read" | "ask" | "show" | "save" | "review";
export const RIGHT_WORDS: Record<RefusedFor, { title: string; toDo: string; nothing: string }> = {
  read: { title: "You cannot read this case's conversation", toDo: "read a case's conversation with the model", nothing: "" },
  ask: { title: "You cannot ask questions in this case", toDo: "ask the model a question", nothing: " Nothing was sent to the model." },
  show: { title: "You cannot change this case's graph", toDo: "put an answer's items on a case's graph", nothing: " Nothing was added." },
  save: { title: "You cannot save views in this case", toDo: "save a view", nothing: " Nothing was saved." },
  review: { title: "You cannot review the model's proposals in this case", toDo: "review the model's proposals", nothing: " Nothing was changed." },
};
export const needsRightWords = (name: string, refused: RefusedFor): { happened: string; todo: string } => ({
  happened: `You need the right “${name}” to ${RIGHT_WORDS[refused].toDo}.${RIGHT_WORDS[refused].nothing}`,
  todo: ADMINISTRATOR,
});

/** The right a 403 names (`{"detail": {"error": "right_required", "right": "<right>"}}`), in words; `undefined` for any other answer. */
export function rightRequired(body: unknown): string | undefined {
  if (!isObject(body) || !isObject(body["detail"])) return undefined;
  const detail = body["detail"];
  return detail["error"] === "right_required" && isText(detail["right"]) && detail["right"] !== "" ? rightName(detail["right"] as string) : undefined;
}

export const ASK_FORM_WORDS = {
  heading: "Ask a question",
  about: "About: the whole case, searched with your question's words",
  label: "Your question",
  // Slice A1 (REQ-034): the hint is what is needed on every use; how the question is read is in the help.
  hint: "At most 2,000 characters.",
  wait: "The model may take up to 15 minutes to answer. Keep this page open, and press Ask once.",
  // Slice A1 (REQ-034): the help beside the form, a details component, folded until opened (natively, with no script).
  help: "Help with asking a question",
  howItReads: "The model reads what the case's search finds for your question's words.",
  checkSays: "Check what will be read shows what your question would read and which model would answer it, without asking it: nothing is sent to the model.",
  check: "Check what will be read",
  ask: "Ask",
  willReadHeading: "What will be read",
  willRead: (what: string): string => `Will read: ${what}`,
  noDocumentWhole: "No document will be read whole: the answer will come from what the search found.",
  willBeAnsweredBy: (label: string, model: string | null): string => `Will be answered by ${label}${model ? ` (${model})` : ""}`,
  noEngine: "No engine may answer this question.",
  cannotAnswer: (label: string, reason: string): string => `${label}: ${reason}`,
  problem: "There is a problem",
  errorPrefix: "Error:",
  enterQuestion: "Enter your question",
  tooLong: "Your question must be 2,000 characters or fewer",
  notAskedAsIs: "Your question could not be asked as it is. Nothing was sent to the model.",
  offerUnread: "Whether you may ask a question in this case could not be read just now. Try again in a few minutes.",
  // Slice A2 (REQ-044): what the form needs when it is not offered: the right by the name the Admin console gives it (`rightName`, the
  // shared package's), and who gives it; or the case's level, which the case's Authors give.
  needsRight: (name: string): string => `To ask a question you need the right “${name}”. ${ADMINISTRATOR}`,
  needsLevel: "To ask a question you need the Editor's or the Author's level on this case. An Author of the case can give it to you.",
  cannot: "You cannot ask questions in this case",
  cannotLede: "Asking the model a question needs the right to ask the model and the Editor's or the Author's level on the case.",
  notAskedTitle: "Your question may not have been asked",
  notAsked: "No answer came back from the server, so your question may or may not have been asked. Look at the case's conversation before you ask it again.",
  checkFailedTitle: "What will be read could not be checked",
  checkFailed: "What your question would read could not be checked just now. Nothing was sent to the model. Try again in a few minutes.",
  deadlineTitle: "No answer yet",
  deadline: MODEL_DEADLINE_WORDS,
  toConversation: "Go to the case's conversation",
} as const;

/** What a post sends of each request model, and what it leaves out (Scenario AC's "Sent and read" sentence names the same). */
// `view_id` is sent in a saved view's conversation alone (slice GA1d), never on the case's own page.
export const SENT = {
  AskRequest: { sent: ["question", "read_from", "view_id"], left: ["selected_node_ids", "selected_link_ids", "window", "engine"] },
  WillReadRequest: { sent: ["question", "read_from", "view_id"], left: ["selected_node_ids", "selected_link_ids", "window", "engine"] },
} as const;

/** Each model of the will-read's answer: the fields the page draws and the fields it leaves out. */
export const WILL_CENSUS = {
  WillRead: { drawn: ["read", "engine_label", "model", "unusable", "refused"], left: ["engine"] },
  UnusableEngine: { drawn: ["label", "reason"], left: ["name"] },
} as const;

/** The whole case, always: a GOV.UK reader cannot see a working set, so could not know what the graph would read (the brief's (a)). */
export const READ_FROM_CASE = "case";
/** The ask's own bound: the shared package's 16 minutes, the Conduit's longest bound (900 seconds) and a minute over. */
export const ASK_DEADLINE_MS: number = MODEL_DEADLINE_MS;
const MAX_QUESTION_CHARS = 2000;
/** The right the routes ask, and the levels that may ask (`InvestigationEditorDep`). */
export const ASK_MODEL = "ask_model";
const ASKING_LEVELS: readonly string[] = ["editor", "author"];
const LEVELS: readonly string[] = ["viewer", "editor", "author"];

/** A post's body: the question and the whole case, and in a saved view its id (slice GA1d: of the whole case's search, only what the
 * view holds is read), and nothing else of the form (never its anti-forgery token). Asked beside the graph (`back=graph`, the case's own
 * conversation), Everything on the graph instead (PV-ASK, the conductor's 12:13 of 6 December; spec 08 GA1b): there the reader sees
 * what it reads, and the whole case's search, which takes the question whole, finds no item by a question's words. */
export const askBody = (question: string, viewId?: string, back?: string): { question: string; read_from: string; view_id?: string } =>
  viewId !== undefined ? { question, read_from: READ_FROM_CASE, view_id: viewId } : { question, read_from: back === "graph" ? READ_FROM_GRAPH : READ_FROM_CASE };

/** *Everything on the graph*: what the case's graph holds (`ReadFrom`, `packages/schemas/questions.py`). */
export const READ_FROM_GRAPH = "graph";

/**
 * A saved view's own conversation (slice GA1d; ADR-144 decision 4; scenario AC's rows AC46 to AC57): what the page says in place of the
 * case's words when a view is named. The private sentence holds the workspace's words ("private to you until you share it",
 * `QuestionsPanel.tsx`), which `tests/glass_trees/test_govuk_ask_scenario.py` holds to it; the rest are this page's own.
 */
export const VIEW_WORDS = {
  readsOnly: (name: string): string => `Asked in the view “${name}”: the model reads only this view's documents.`,
  lede: "The view's own conversation: each question and the model's answer to it, oldest first. This page only shows them, and the case's own conversation is not among them.",
  noQuestions: "Nobody has asked a question in this view yet.",
  privateView: "This view is private to you until you share it.",
  about: "About: what this view holds, searched with your question's words",
  howItReads: "The model reads what the case's search finds for your question's words, of what this view holds.",
  unreadable: "This view's Ask & Chat could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  toConversation: "Go to the view's conversation",
  notAsked: "No answer came back from the server, so your question may or may not have been asked. Look at the view's conversation before you ask it again.",
  notMade: "No answer came back from the server, so the review may or may not have been made. Look at the view's conversation before you try again.",
} as const;

/** A view's id the routes take: at most 64 characters (`Query(max_length=64)`, `ScopeRequest.view_id`). A longer one is no view's,
 * and the page asks nothing for it, as for an id holding a slash. */
export const MAX_VIEW_ID = 64;

/**
 * Whether the form is offered: `GET /v1/me/rights` holds `ask_model`, and the case is among the reader's cases at Editor or Author
 * (`GET /v1/investigations`, as the case's page reads the level). `undefined` when either body is not the route's: no form, and said.
 * Words only: the routes refuse a post all the same.
 */
export function mayAsk(rights: unknown, cases: unknown, caseId: string): boolean | undefined {
  return offers(rights, cases, caseId)?.ask;
}

/** The right the review routes ask (slice GA1c). */
export const EXTRACT_FILES = "extract_files";

/**
 * What the page offers (slices GA1b and GA1c): asking needs `ask_model`, reviewing a proposal `extract_files`, and each the case at
 * Editor or Author (`GET /v1/investigations`, as the case's page reads the level). `undefined` when either body is not the route's:
 * nothing is offered, and it is said. Words only: the routes refuse a post all the same.
 */
export function offers(rights: unknown, cases: unknown, caseId: string): { ask: boolean; askNeeds: string[]; review: boolean; show: boolean; save: boolean } | undefined {
  if (!isObject(rights) || !isTexts(rights["rights"])) return undefined;
  if (!Array.isArray(cases) || !(cases as unknown[]).every((row) => isObject(row) && isText(row["id"]) && oneOf(LEVELS)(row["level"]))) return undefined;
  const held = rights["rights"] as string[];
  const level = (cases as Record<string, unknown>[]).some((row) => row["id"] === caseId && ASKING_LEVELS.includes(row["level"] as string));
  const anyLevel = (cases as Record<string, unknown>[]).some((row) => row["id"] === caseId);
  // Slice A2 (REQ-044): when the form is not offered, what it needs, the right first (an administrator gives it), then the level.
  const askNeeds = [...(held.includes(ASK_MODEL) ? [] : [ASK_FORM_WORDS.needsRight(rightName(ASK_MODEL))]), ...(level ? [] : [ASK_FORM_WORDS.needsLevel])];
  // Slice GA1e, as the routes are: *Show all on graph* adds to the case's graph (`investigate` at Editor or Author, `InvestigationEditorDep`);
  // *Save as a view* saves a view private to its maker (`investigate`, the Viewer's gate).
  return { ask: level && held.includes(ASK_MODEL), askNeeds, review: level && held.includes(EXTRACT_FILES), show: level && held.includes(INVESTIGATE), save: anyLevel && held.includes(INVESTIGATE) };
}

/** The right both of an answer's writes ask (slice GA1e). */
export const INVESTIGATE = "investigate";

export type AskAction = "check" | "ask";
export type ReviewAction = "accept" | "reject";

/** The question's form as posted: exactly `question` and `action` (and the anti-forgery token, checked before), each once; `undefined`
 * for anything else, which is not this page's form. */
/** A review's form as posted (slice GA1c): exactly `action` (`accept` or `reject`), `candidate` and `answer` (the answer's position,
 * 1 to 9,999, for the way back to it), each once; `undefined` for anything else. Whether the candidate is a plain value is the page's
 * own check (`plain`). */
export function reviewFields(posted: unknown): { action: ReviewAction; candidate: string; answer: number } | undefined {
  if (!isObject(posted)) return undefined;
  const { action, candidate, answer, ...rest } = posted;
  if (Object.keys(rest).some((key) => key !== "_csrf")) return undefined;
  if ((action !== "accept" && action !== "reject") || typeof candidate !== "string" || typeof answer !== "string" || !/^[1-9][0-9]{0,3}$/.test(answer)) return undefined;
  return { action, candidate, answer: Number(answer) };
}

/** What reviewing says (slice GA1c): what each button does before it is pressed, never "confirm" of an accept (rule 5). */
export const REVIEW_WORDS = {
  acceptSays: "Accept as inferred: it is added to the case marked as the model's, until a person confirms it.",
  rejectSays: "Reject: nothing is added.",
  accept: "Accept as inferred",
  reject: "Reject",
  accepted: "Accepted, inferred: the proposal is in the case, marked as the model's, until a person confirms it.",
  rejected: "Rejected: nothing was added to the case.",
  already: "Someone has already reviewed this proposal",
  cannot: "You cannot review the model's proposals in this case",
  cannotLede: "Reviewing the model's proposals needs the right to add files and extract from them, and the Editor's or the Author's level on the case.",
  notMadeTitle: "Your review may not have been made",
  notMade: "No answer came back from the server, so the review may or may not have been made. Look at the case's conversation before you try again.",
} as const;

// ---------------------------------------------------------------------------------------------------- an answer's actions (slice GA1e)

/**
 * *Show all on graph* and *Save as a view* under an answer (slice GA1e; v0.6.0 #5 and ADR-145 Amendment 17 as the workspace built them;
 * scenario AC's rows AC59 to AC72). The two actions' names, the group's and the saved sentence are the workspace's (`AnswerActions.tsx`,
 * `App.tsx`), held to them by the scenario test; the cap's refusal and the Editor's level are the add-by-list page's (`batchWords.ts`), and
 * the cap's own sentence the shared package's (`capSentence`, through `capOf`). The rest are this page's own.
 */
export const ACTION_WORDS = {
  items: "This answer's items",
  showAll: "Show all on graph",
  saveAsView: "Save as a view",
  viewName: "View name",
  forQuestion: (question: string): string => ` for “${question}”`,
  put: (n: number): string => `${COUNT.format(n)} ${n === 1 ? "item" : "items"} put on the case's graph.`,
  notShown: (n: number): string => `${COUNT.format(n)} could not be shown.`,
  capTitle: ADD_WORDS.capTitle,
  nothingAdded: ADD_WORDS.nothingAdded,
  keepsAll: "Save as a view keeps them all: a saved view is not drawn on the graph, so the graph's limit does not apply to it.",
  saveSmaller: ADD_WORDS.saveSmaller,
  editorNeeded: ADD_WORDS.editorNeeded,
  cannotAddTitle: "You cannot change this case's graph",
  cannotSaveTitle: "You cannot save views in this case",
  notAddedTitle: "This answer's items may not have been put on the graph",
  notAdded: "No answer came back from the server, so this answer's items may or may not have been put on the case's graph. Look at the live graph before you try again.",
  toGraph: "Go to the live graph",
  notAddedAsIs: "This answer's items could not be put on the case's graph as they are. Nothing was added.",
  saved: (name: string): string => `Saved as a view: ${name}.`,
  open: "Open the view",
  tooManyToSave: (n: number): string => `This answer stands for ${COUNT.format(n)} items; a view can hold at most 10,000. Nothing was saved.`,
  enterName: "Enter a name for the view",
  longName: "The name must be 200 characters or fewer",
  notSavedTitle: "The view may not have been saved",
  notSaved: "No answer came back from the server, so the view may or may not have been saved. Look at the case's saved views before you try again.",
  toViews: "Go to the case's saved views",
  cannotSave: "You cannot save views in this case. Nothing was saved.",
  notSavedAsIs: "The view could not be saved as it is. Nothing was saved.",
} as const;

/**
 * A marker chosen in an answer (slice A3; REQ-004, REQ-025, REQ-028, REQ-032, REQ-070). Each graph fact and each record the search found,
 * under an answer whose items the reader may put on the graph, is a link to the page's own address with the answer's id and the marker's
 * place in it (`g1`, `s2`), never an item's id (rule 7). The page it opens says what the marker stands for and what showing it would
 * change, before anything changes (a link is a GET); *Show on the graph* adds that marker's items alone, and the live graph's message says
 * which marker and how many items were put on it.
 */
export const MARKER_WORDS = {
  heading: (label: string): string => `What ${label} stands for`,
  willChange: (label: string): string =>
    `Show on the graph adds what ${label} stands for to the case's graph, which everyone working on this case shares. Anything already on it stays as it is, and nothing is taken off.`,
  show: "Show on the graph",
  showFor: (label: string): string => `Show ${label} on the graph`,
  close: "Close",
  closeFor: (label: string): string => `Close what ${label} stands for`,
  /** The live graph's message after a marker's items are put on it: the marker, what it stands for, and how many. */
  put: (link: string, n: number): string => `${link}: ${ACTION_WORDS.put(n)}`,
};

/** A marker's place in its answer, as the address and the form carry it: `g` for a graph fact, `s` for a record the search found, then its
 * position from 1. */
export const MARKER_CODE = /^[gs][1-9][0-9]{0,3}$/;

/** The marker of that place in the answer of that id, as the route sent it (read with the strict reader): the answer's position, the
 * marker's words (its label, what it stands for, and the two as its link says them) and its items; `null` when the answer is not in this
 * reader's conversation, the marker is not in it, or it stands for no item; `undefined` when the body is not the route's. */
export function markerNamed(body: unknown, answerId: string, code: string): { at: number; label: string; says: string; link: string; ids: AnswerIds } | null | undefined {
  if (!Array.isArray(body) || !(body as unknown[]).every(isAnswer)) return undefined;
  if (!MARKER_CODE.test(code)) return null;
  // The marker's place, read from its code (a letter, then its position from 1): nothing of the answer is cut or skipped to find it.
  const place = Number(code.substring(1)) - 1;
  const fromGraph = code.startsWith("g");
  let at = 0;
  for (const answer of body as Answer[]) {
    at += 1;
    if (answer.id === answerId) {
      if (fromGraph) {
        const fact = answer.graph_citations[place];
        if (fact === undefined || fact.node_ids.length + fact.link_ids.length === 0) return null;
        const says = fact.about === "" ? fact.label : fact.about;
        return { at, label: fact.label, says, link: factWords(fact), ids: { nodeIds: [...new Set(fact.node_ids)], linkIds: [...new Set(fact.link_ids)] } };
      }
      const source = answer.search_citations[place];
      if (source === undefined || source.node_ids.length === 0) return null;
      return { at, label: source.label, says: source.name, link: `${source.label} ${source.name}`, ids: { nodeIds: [...new Set(source.node_ids)], linkIds: [] } };
    }
  }
  return null;
}

/** A graph fact's words, as the page draws it and as its link says it: its label, then what it is about. */
const factWords = (fact: { label: string; about: string }): string => (fact.about === "" ? fact.label : `${fact.label} ${fact.about}`);

/** What each of the two writes sends of its request model, and what it leaves out (Scenario AC's "Sent, by field name" sentence names the
 * same, and the scenario test holds both to the models' fields). */
export const ACTION_SENT = {
  AddByIdsRequest: { sent: ["node_ids", "link_ids"], left: [] },
  CaseViewInput: { sent: ["name", "node_ids"], left: ["filter", "layout", "threshold", "window"] },
} as const;

/** The view's name offered for an answer: the shared package's, as the workspace offers it. */
export const answerName = (question: string): string => answerViewName(question);

/** A saved view holds at most 10,000 chosen nodes, and its name 1 to 200 characters (`CaseViewInput`), counted by code point. */
export const MAX_VIEW_NODES = 10_000;
export const MAX_VIEW_NAME = 200;

export type ActionKind = "show" | "save";

/** An action's form as posted: exactly `action` (`show`, or `save` with its `name`) and `answer_id`, each once (and the anti-forgery
 * token, checked before); `undefined` for anything else. Whether the answer's id is a plain value is the page's own check (`plain`). */
export function actionFields(posted: unknown): { action: ActionKind; answerId: string; name?: string; marker?: string } | undefined {
  if (!isObject(posted)) return undefined;
  const { action, answer_id: answerId, name, marker, ...rest } = posted;
  if (Object.keys(rest).some((key) => key !== "_csrf") || typeof answerId !== "string") return undefined;
  // Slice A3: *Show on the graph* for one marker carries its place in the answer, `marker`, and nothing else of it.
  if (action === "show" && marker !== undefined) return name === undefined && typeof marker === "string" && MARKER_CODE.test(marker) ? { action, answerId, marker } : undefined;
  if (marker !== undefined) return undefined;
  if (action === "show") return name === undefined ? { action, answerId } : undefined;
  if (action === "save") return typeof name === "string" ? { action, answerId, name } : undefined;
  return undefined;
}

/** The answer of that id in the conversation as the route sent it (read with the strict reader): its position, its question and its
 * items as the shared package works them out; `null` when it is not in this reader's conversation; `undefined` when the body is not the
 * route's. */
export function answerNamed(body: unknown, answerId: string): { at: number; question: string; ids: AnswerIds } | null | undefined {
  if (!Array.isArray(body) || !(body as unknown[]).every(isAnswer)) return undefined;
  let at = 0;
  for (const answer of body as Answer[]) {
    at += 1;
    if (answer.id === answerId) return { at, question: answer.question, ids: answerIds(answer) };
  }
  return null;
}

/** What is wrong with a view's name before anything is sent: spaces at either end are taken off, as the workspace's form takes them. */
export function viewNameProblem(name: string): string | undefined {
  const trimmed = name.trim();
  if (trimmed === "") return ACTION_WORDS.enterName;
  if ([...trimmed].length > MAX_VIEW_NAME) return ACTION_WORDS.longName;
  return undefined;
}

/** `AddedByIds` read strictly: how many of the ids asked for are not on the graph after the add; `undefined` when it is not one. */
export function notShownOf(body: unknown): number | undefined {
  if (!isObject(body) || !isObject(body["outcome"]) || !isObject(body["outcome"]["delta"]) || !isCount(body["not_shown"])) return undefined;
  return body["not_shown"] as number;
}

export function askFields(posted: unknown): { question: string; action: AskAction; back?: "graph" } | undefined {
  if (!isObject(posted)) return undefined;
  const { question, action, back, ...rest } = posted;
  if (Object.keys(rest).some((key) => key !== "_csrf")) return undefined;
  if (typeof question !== "string" || (action !== "check" && action !== "ask")) return undefined;
  // Batch 8 (R50 B): the form beside the graph says so, `back=graph`, and nothing else; anything else in `back` is not this form.
  if (back !== undefined && back !== "graph") return undefined;
  return back === "graph" ? { question, action, back } : { question, action };
}

export interface Problem {
  /** The field it is about, when it is about one. */
  href?: string;
  text: string;
}

/** What is wrong with a question before anything is sent, counted as the Conduit counts it (by code point). */
export function questionProblems(question: string): Problem[] {
  // Spaces alone are no question: the route would take them, and ask the model nothing (stricter than the route; nothing is sent).
  if (question.trim() === "") return [{ href: "#question", text: ASK_FORM_WORDS.enterQuestion }];
  if ([...question].length > MAX_QUESTION_CHARS) return [{ href: "#question", text: ASK_FORM_WORDS.tooLong }];
  return [];
}

/** A refusal said in the Conduit's own words, which are written for people (ADR-135 Amendment 13 (a)): a body naming an `error` with
 * its `detail` in words. `undefined` for any other body. */
export function conduitWords(body: unknown): string | undefined {
  if (!isObject(body) || !isText(body["error"]) || !isText(body["detail"])) return undefined;
  const words = (body["detail"] as string).trim();
  return words === "" ? undefined : words;
}

const isUnusable = shapedAs({ name: isText, label: isText, reason: isText });
const isWillRead = shapedAs({ read: isRead, engine: orNull(isText), engine_label: orNull(isText), model: orNull(isText), unusable: listOf(isUnusable), refused: orNull(isText) });

/** A record whose every field has its check: as `shaped`, for the will-read's two models (`WILL_CENSUS`). */
function shapedAs(shape: Record<string, Check>): Check {
  return (value) => isObject(value) && Object.entries(shape).every(([field, check]) => check(value[field]));
}

/** What the will-read said, in the workspace's words, each a line; `undefined` when the body is not the route's. */
export function willReadLines(body: unknown): string[] | undefined {
  if (!isWillRead(body)) return undefined;
  const will = body as { read: Read; engine_label: string | null; model: string | null; unusable: { label: string; reason: string }[]; refused: string | null };
  const lines = [ASK_FORM_WORDS.willRead(readWords(will.read))];
  if (will.read.limited_reason) lines.push(will.read.limited_reason);
  if (!will.read.counts_exact) lines.push(ASK_WORDS.countsIncomplete);
  if (will.read.more) lines.push(ASK_WORDS.onlyFirst(will.read.found));
  if (will.read.documents === 0) lines.push(ASK_FORM_WORDS.noDocumentWhole);
  lines.push(will.engine_label !== null ? ASK_FORM_WORDS.willBeAnsweredBy(will.engine_label, will.model) : (will.refused ?? ASK_FORM_WORDS.noEngine));
  for (const engine of will.unusable) lines.push(ASK_FORM_WORDS.cannotAnswer(engine.label, engine.reason));
  return lines;
}
