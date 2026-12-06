/**
 * The query builder page's words, and the readers of what the Conduit answers and of what a form posts (slice GG4i1; ADR-030, ADR-121,
 * ADR-032/036/040; ADR-152 decisions 1, 5 and 6; FUNCTIONS row `query-builder`; scenario PQ). Nothing here is a call: a word, or a
 * function from an answer or a form to what the template draws.
 *
 * The pattern logic is the shared package's (`packages/glass-shared/src/patterns/store.ts`, moved from the workspace in this slice): every
 * step the page takes is the panel's own function, and the second-root check is the panel's own `unpinnedSecondaryRoots`, so the page
 * never writes either again (I11). What an item is called is the canvas's default label (`namedLabel`), and the cap's refusal is the
 * canvas's sentence (`capSentence`).
 *
 * Every reader is strict: a body missing a field the page draws or checks, or of another shape, is `undefined`, and the page says it could
 * not be read, never a guess and never a part of a result (rule 2). `CENSUS` names, for each model the page reads, the fields it draws,
 * the fields it only checks and the fields it leaves out; `tests/glass_trees/test_govuk_patterns_scenario.py` holds it to the models and
 * to the scenario's sentences.
 */
import {
  MAX_CONDITIONS,
  MODEL_DEADLINE_WORDS,
  addCondition,
  addEdge,
  addVariableNode,
  capSentence,
  conditionableProperties,
  createEmptyPattern,
  fromPatternQuery,
  namedLabel,
  pinNode,
  removeCondition,
  removeElement,
  toPatternQuery,
  unpinnedSecondaryRoots,
} from "@ospreyflow/glass-shared";
import type { PatternBuilderState, PatternNodeState } from "@ospreyflow/glass-shared";

/** The ontology the shared `conditionableProperties` reads, and the pattern `toPatternQuery` writes and `fromPatternQuery` reads, by the
 * functions' own types: the package's when type-checked whole, `server/types/glassShared.d.ts`'s in the service's build. */
type OntologyShape = Parameters<typeof conditionableProperties>[0];
type WirePatternQuery = ReturnType<typeof toPatternQuery>;
type ReadPatternQuery = Parameters<typeof fromPatternQuery>[0];

const COUNT = new Intl.NumberFormat("en-GB");
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** A pattern's limit: the model's default, `PatternQuery.limit` (and the React panel's `toPatternQuery`). At or above it, a run is not sent. */
export const LIMIT = 1000;
/** The most parts a pattern holds: the shared `nextVarName`'s single letters. */
export const MAX_PARTS = 26;
/** The page's own bounds on what is typed (a find's are the route's `MAX_QUERY_CHARS`). */
export const MAX_QUERY = 200;
export const MAX_NAME = 200;
export const MAX_VALUE = 200;
/** What the add's form may carry: the page's form reader takes 32 kB (`app.ts`), and the token and the pattern ride with the ids. */
export const ADD_FORM_BUDGET = 30_000;

const an = (type: string): string => (/^[AEIOU]/i.test(type) ? "an" : "a");
const items = (n: number): string => `${COUNT.format(n)} ${n === 1 ? "item" : "items"}`;

export const PATTERNS_WORDS = {
  title: (name: string): string => `Query builder: ${name}`,
  titleOnly: "Query builder",
  errorPrefix: "Error:",
  lede: "Draw the pattern you are looking for, part by part. It is counted before it runs, and nothing is added to the case's graph until you say so.",
  patternHeading: "The pattern",
  noParts: "The pattern has no parts yet.",
  linksHeading: "Its links",
  partHeading: "Add a part",
  typeLabel: "Type of the part",
  addPart: "Add the part",
  findHeading: "Find an item to pin",
  findLabel: "Words to find",
  find: "Find",
  foundCaption: (q: string): string => `Found by “${q}”`,
  pin: "Pin in the pattern",
  nothingFound: "Nothing found by those words in this case.",
  moreFound: "More match than are listed here. Use more words to find fewer.",
  conditionHeading: "Add a condition",
  propertyLabel: (part: string): string => `Property of part ${part}`,
  valueLabel: (part: string): string => `Value for part ${part}`,
  addCondition: "Add the condition",
  linkHeading: "Link two parts",
  fromLabel: "From part",
  edgeLabel: "Link",
  toLabel: "To part",
  link: "Link them",
  remove: "Remove",
  countHeading: "Count and run",
  count: "Count the matches",
  run: "Run the pattern",
  columns: ["Name", "Type", "Marking"],
  pinned: "pinned",
  noneFound: "None found.",
  addThem: "Add these to the case's graph",
  saveHeading: "Save this pattern",
  nameLabel: "Name for the pattern",
  save: "Save the pattern",
  savedHeading: "Your saved patterns",
  savedColumns: ["Name", "Version", "Saved", "Load"],
  load: "Load",
  noSaved: "You have no saved patterns.",
  startAgain: "Start again",
  toCase: "Back to the case",
  toGraph: "Open the live graph",
  back: "Back to Home",
  problem: "There is a problem",
  // The page's own refusals, said before anything is sent.
  emptyFind: "Enter the words to find.",
  longFind: `The words to find can be at most ${MAX_QUERY} characters long.`,
  emptyValue: "Enter a value for the condition.",
  longValue: `The value can be at most ${MAX_VALUE} characters long.`,
  fullPart: (part: string): string => `Part ${part} already carries ${MAX_CONDITIONS} conditions, the most a part can carry.`,
  tooManyConditions: (part: string, n: number): string => `Part ${part} carries ${n} conditions; a part can carry at most ${MAX_CONDITIONS}. Nothing was sent.`,
  sameParts: "Choose two different parts to link.",
  fullPattern: `A pattern can hold at most ${MAX_PARTS} parts.`,
  noPartsToCount: "Add a part before counting the matches.",
  noPartsToSave: "Add a part before saving the pattern.",
  emptyName: "Enter a name for the pattern.",
  longName: `The name can be at most ${MAX_NAME} characters long.`,
  secondRoot: (part: string): string => `Part ${part} is not linked to the first part. Pin it to a known item, or link it to a part already in the pattern.`,
  // What a count and a run say (the brief's question 11 (a): the route counts items, the pinned primary among them).
  about: (n: number): string => `About ${items(n)}`,
  floor: (n: number): string => `${COUNT.format(n)} or more items`,
  tooMany: (said: string): string => `${said}: too many to show here. Add a condition or pin a part.`,
  job: "This pattern found too many items to show here. Add a condition or pin a part.",
  tooLargeToAdd: "These items are too many to add from this page at once. Add a condition or pin a part, and run the pattern again.",
  // The add's banner (GG2f1's words: what is on the graph, and the answer's `not_shown` as a count, never which).
  allAdded: (n: number): string => `The ${items(n)} are on the case's graph.`,
  someAdded: (shown: number, asked: number, missing: number): string =>
    `${COUNT.format(shown)} of the ${items(asked)} are on the case's graph. ${COUNT.format(missing)} could not be added: ${missing === 1 ? "you may not see it, or it is no longer held." : "you may not see them, or they are no longer held."}`,
  saved: (version: number): string => `Saved as version ${COUNT.format(version)}.`,
  // The cap's refusal: the canvas's sentence (`capSentence`), nothing added in part.
  capTitle: "Too many for the graph",
  nothingAdded: "Nothing has been added.",
  saveSmaller: "Save a smaller view…",
  narrow: "Or add a condition or pin a part, and run the pattern again.",
  editorToAdd: "You need the Editor level on this case to change its graph. Nothing was added.",
  editorToSave: "You need the Editor level on this case to save a pattern. Nothing was saved.",
  failed: "That could not be done just now: nothing has changed. Try again in a few minutes.",
  unreadable: "The query builder could not be read just now. Try again in a few minutes.",
} as const;

/** A part's words: "a Person", "the Endpoint “Harbour supplies desk”, pinned", and each condition after it. */
export function partSaid(part: PatternNodeState): string {
  const what =
    part.pinnedNodeId === null
      ? `${an(part.entityType)} ${part.entityType}`
      : part.pinnedLabel === null
        ? `${an(part.entityType)} ${part.entityType} you cannot see now, pinned`
        : `the ${part.entityType} “${part.pinnedLabel}”, pinned`;
  const conditions = Object.entries(part.where).map(([property, value]) => `${property} is “${value}”`);
  return conditions.length === 0 ? what : `${what}, where ${conditions.join(" and ")}`;
}

/** A condition the route refused (`pattern_condition_refused`), said by its reason for the part and the property it names. */
export function refusalSaid(reason: string, part: string, property: string, type: string): string {
  const of = `Part ${part}: “${property}” of ${an(type)} ${type}`;
  switch (reason) {
    case "sensitive":
      return `${of} is sensitive, so a pattern cannot match on it. Remove the condition.`;
    case "not_indexed":
      return `${of} is not indexed, so a pattern cannot match on it. Remove the condition.`;
    case "unsupported_type":
      return `${of} is not text, so a pattern cannot match one value on it. Remove the condition.`;
    case "unknown_property":
      return `Part ${part}: ${an(type)} ${type} has no property “${property}” to match on. Remove the condition.`;
    default:
      return `Part ${part} has no type this deployment holds, so it cannot carry a condition. Remove the condition.`;
  }
}

/** What the page reads of each model, by field name (PQ20): drawn, checked, or left out. One model to a line. */
export const CENSUS = {
  PatternPreview: { drawn: ["estimated_count", "is_floor"], checked: [], left: [] },
  PatternRunAccepted: { drawn: ["mode", "subgraph"], checked: ["matched_count"], left: ["job_id"] },
  Subgraph: { drawn: ["nodes"], checked: [], left: ["edges"] },
  Node: { drawn: ["type", "properties", "handling"], checked: ["id"], left: ["provenance", "resolution", "audit", "datasets"] },
  SavedPattern: { drawn: ["name", "version", "created_at", "definition"], checked: ["pattern_id"], left: ["id", "owner_id", "dataset_id"] },
  SavedPatternList: { drawn: ["patterns"], checked: [], left: [] },
  AddedByIds: { drawn: ["not_shown"], checked: ["outcome"], left: [] },
  SearchPageResponse: { drawn: ["nodes", "results", "more"], checked: ["query"], left: ["source", "limited", "limited_reason", "total", "counts_exact", "groups", "filters", "page", "page_size"] },
  SearchResult: { drawn: ["node_ids", "type"], checked: [], left: ["match", "passage", "date", "datasets", "is_document"] },
  PatternProposal: { drawn: ["pattern", "explanation", "estimated_count", "is_floor", "engine", "model"], checked: [], left: [] },
  CouldNotExpressBody: { drawn: ["reason"], checked: ["error"], left: ["detail"] },
} as const;

/** The `QUERY_BUILDER_ACTIONS` ids the page offers, each proved by keys alone in `test/govuk/keyboard/patterns.spec.ts` (rule 13). The
 * ask's two are slice GA1f's. */
export const OFFERED_PATTERN_ACTIONS = [
  "palette-add-variable-node",
  "pin-node-from-search",
  "second-root-needs-pinning-announced",
  "delete-focused-pattern-element",
  "run-preview",
  "submit-run",
  "save-pattern",
  "load-saved-pattern",
  "add-condition-to-pattern-node",
  "remove-condition-from-pattern-node",
  "ask-to-search-propose-pattern",
  "restore-the-previous-pattern-after-ask",
] as const;

/** The ids the page does not offer, and why: choosing the ask's engine is a later part's (as GA1b's question 4; the role's default is
 * asked); the panel's fold has no counterpart, since every part of this page is open. */
export const NOT_OFFERED_PATTERN_ACTIONS = {
  "open-a-folded-part-by-keyboard": "no part of this page folds",
  "choose-the-ask-to-search-engine-by-keyboard": "a later part: choosing the engine",
} as const;

// ------------------------------------------------------------------------------------------------ Ask to search (slice GA1f)

/** The most a question holds: `AskToSearchRequest.question`'s `max_length` (`MAX_QUESTION_CHARS`), counted by code point as the route
 * counts. */
export const MAX_QUESTION = 1000;

/** What the ask sends of its request model, and what it leaves out (the scenario's "Sent, by field name" sentence names the same). */
export const ASK_SENT = {
  AskToSearchRequest: { sent: ["question"], left: ["selected_node_ids", "engine"] },
} as const;

/** What the ask says. The question's two refusals are the Ask page's own words (`askWords.ts`), with this route's bound. */
export const ASK_WORDS = {
  heading: "Ask in words",
  label: "Your question",
  hint: `Ask about the case in a sentence, and the model proposes a pattern for it. Nothing runs until you count or run it. At most ${COUNT.format(MAX_QUESTION)} characters.`,
  wait: "The model may take up to 15 minutes to answer. Keep this page open, and press Propose a pattern once.",
  propose: "Propose a pattern",
  explanation: (words: string): string => `In the model's words: “${words}”`,
  counted: (said: string): string => `Counted before anything runs: ${said}.`,
  about: (n: number): string => `about ${items(n)}`,
  atLeast: (n: number): string => `at least ${items(n)}`,
  localEngine: "this deployment's own model",
  someModel: "the model",
  proposedBy: (engine: string, model: string | null): string => `Proposed by ${engine}${model ? `, ${model}` : ""}, from your question. Check it before you run it.`,
  restore: "Restore the previous pattern",
  enterQuestion: "Enter your question",
  tooLong: `Your question must be ${COUNT.format(MAX_QUESTION)} characters or fewer`,
  needRight: "You need the right to ask the model to do this.",
  couldNot: "Could not express the question as a pattern.",
  noProposal: "No proposal came back from the server. Nothing was run, and the pattern is as it was. Try again in a few minutes.",
  undrawable: "The model's proposal could not be drawn here. Nothing was run, and the pattern is as it was.",
  notAsIs: "Your question could not be sent as it is. Nothing was run.",
  deadline: MODEL_DEADLINE_WORDS,
} as const;

/** Each reason of the route's `could_not_express`, in words: the route's own fixed words (`_DETAIL` in `services/api/pattern_ask.py`),
 * which `test_govuk_patterns_scenario.py` holds them to, and the page's own for `condition_refused`, whose route words are the condition
 * check's. Never the model's words. One reason to a line. */
export const COULD_NOT_EXPRESS = {
  model_declined: "The question cannot be put in this case's vocabulary of types, links and properties.",
  no_pattern: "The model proposed no pattern.",
  malformed: "The model's answer was not a pattern the query builder can draw.",
  repeated_variable: "The model's pattern named two nodes with the same variable.",
  unknown_type: "The pattern names a type that is not in this case's vocabulary.",
  unknown_link: "The pattern names a link type that is not in this case's vocabulary.",
  unknown_variable: "The pattern joins a node that it does not draw.",
  link_ends: "The pattern draws a link between types that the link does not join.",
  condition_refused: "The pattern puts a condition on a property that a pattern cannot match on.",
  unresolved_reference: "The question refers to a selected item and none is selected that this case can use.",
  not_runnable: "The pattern joins separate parts with no known node to start from, so the query builder cannot run it.",
} as const;

/** What is wrong with a question before anything is sent: nothing but spaces, or more than the route takes (by code point). */
export function questionProblem(question: string): string | undefined {
  if (question.trim() === "") return ASK_WORDS.enterQuestion;
  if ([...question.trim()].length > MAX_QUESTION) return ASK_WORDS.tooLong;
  return undefined;
}

/** Whether `GET /v1/me/rights` holds `ask_model`, the ask route's right: the form is offered on it alone (the route is Viewer). */
export function asksModel(body: unknown): boolean {
  return isObject(body) && isTexts(body["rights"]) && body["rights"].includes("ask_model");
}

/** The route's typed refusal (`CouldNotExpressBody`), said for its reason; `undefined` for any other body. */
export function couldNotSaid(body: unknown): string | undefined {
  if (!isObject(body) || body["error"] !== "could_not_express") return undefined;
  const reason = body["reason"];
  const words = typeof reason === "string" && Object.prototype.hasOwnProperty.call(COULD_NOT_EXPRESS, reason) ? COULD_NOT_EXPRESS[reason as keyof typeof COULD_NOT_EXPRESS] : undefined;
  return words === undefined ? ASK_WORDS.couldNot : `${ASK_WORDS.couldNot} ${words}`;
}

export interface Proposed {
  state: PatternBuilderState;
  by: string;
  words: string;
  count: string;
}

/** `PatternProposal` read strictly: the pattern as the builder's state (a pinned part not named, never by its id, as GG4i1 draws a part it
 * has not named), who proposed it, its explanation and the count the route made. `undefined` when it is not one the page can draw. */
export function proposalOf(body: unknown): Proposed | undefined {
  if (!isObject(body) || !["pattern", "explanation", "estimated_count", "is_floor", "engine", "model"].every((k) => k in body)) return undefined;
  const { explanation, estimated_count: count, is_floor: floor, engine, model } = body;
  if (!isText(explanation) || !isCount(count) || typeof floor !== "boolean") return undefined;
  if (!(engine === null || isText(engine)) || !(model === null || isText(model))) return undefined;
  const definition = wireDefinition(body["pattern"]);
  if (definition === undefined) return undefined;
  const read = fromPatternQuery(definition);
  // The panel's own label for a pinned part holds its id; the page names a part only by what the reader may see.
  const state = patternOf(JSON.stringify({ ...read, nodes: read.nodes.map((n) => ({ ...n, pinnedLabel: null })) }));
  if (state === undefined || state.nodes.length === 0) return undefined;
  const label = engine === null ? ASK_WORDS.someModel : engine === "local" ? ASK_WORDS.localEngine : engine;
  return {
    state,
    by: ASK_WORDS.proposedBy(label, model),
    words: ASK_WORDS.explanation(explanation),
    count: ASK_WORDS.counted(floor ? ASK_WORDS.atLeast(count) : ASK_WORDS.about(count)),
  };
}

// ------------------------------------------------------------------------------------------------ small readers

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === "string");
const hasExactly = (body: Json, keys: readonly string[]): boolean => Object.keys(body).length === keys.length && keys.every((k) => k in body);
/** A plain value: an id the page may put in an address or a hidden field. */
export const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/") && value.length <= 256;

export const builderHref = (caseId: string): string => `/cases/patterns?case=${encodeURIComponent(caseId)}`;
export const loadHref = (caseId: string, patternId: string): string => `${builderHref(caseId)}&pattern=${encodeURIComponent(patternId)}`;

/** Whether `GET /v1/me/rights` holds `investigate`, the routes' own right; `undefined` when the body is not the route's. */
export function investigates(body: unknown): boolean | undefined {
  if (!isObject(body) || !isTexts(body["rights"])) return undefined;
  return body["rights"].includes("investigate");
}

/** Whether the case is among the reader's cases at Editor or Author (`GET /v1/investigations`); `undefined` when the body is not one. */
export function writesIn(body: unknown, caseId: string): boolean | undefined {
  if (!Array.isArray(body) || !body.every((row) => isObject(row) && isText(row["id"]) && ["viewer", "editor", "author"].includes(row["level"] as string))) return undefined;
  return (body as Json[]).some((row) => row["id"] === caseId && (row["level"] === "editor" || row["level"] === "author"));
}

export interface Ontology {
  types: string[];
  edges: { name: string; label: string }[];
  schema: OntologyShape;
}

/** `GET /v1/ontology`, as the page reads it: the entity types (and each property's name, type, `indexed` and `sensitivity`, for the
 * shared `conditionableProperties`) and the link types with their labels. */
export function ontologyOf(body: unknown): Ontology | undefined {
  if (!isObject(body) || !Array.isArray(body["entity_types"]) || !Array.isArray(body["edge_types"])) return undefined;
  const types = body["entity_types"] as unknown[];
  const edges = body["edge_types"] as unknown[];
  const propertyOk = (p: unknown): boolean => isObject(p) && isText(p["name"]) && isText(p["type"]);
  if (!types.every((t) => isObject(t) && isText(t["name"]) && (t["properties"] === undefined || (Array.isArray(t["properties"]) && (t["properties"] as unknown[]).every(propertyOk))))) return undefined;
  if (!edges.every((e) => isObject(e) && isText(e["name"]) && (e["label"] === undefined || e["label"] === null || typeof e["label"] === "string"))) return undefined;
  return {
    types: (types as Json[]).map((t) => t["name"] as string),
    edges: (edges as Json[]).map((e) => ({ name: e["name"] as string, label: isText(e["label"]) ? e["label"] : (e["name"] as string) })),
    schema: body as unknown as OntologyShape,
  };
}

/** The properties of a type a condition may name: the shared `conditionableProperties`, by name. */
export const conditionable = (ontology: Ontology, type: string): string[] => conditionableProperties(ontology.schema, type).map((p) => p.name);

// ------------------------------------------------------------------------------------------------ the pattern a form carries

/** The pattern a form posted back, read strictly: the shared state's shape exactly, each part named once by a single letter, each link
 * between two of its parts. Its types are checked against the ontology by `fitsOntology`. `undefined` for anything else. */
export function patternOf(raw: unknown): PatternBuilderState | undefined {
  if (typeof raw !== "string" || raw.length > 20_000) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isObject(parsed) || !hasExactly(parsed, ["nodes", "edges"]) || !Array.isArray(parsed["nodes"]) || !Array.isArray(parsed["edges"])) return undefined;
  const nodes = parsed["nodes"] as unknown[];
  const edges = parsed["edges"] as unknown[];
  if (nodes.length > MAX_PARTS) return undefined;
  const vars = new Set<string>();
  for (const n of nodes) {
    if (!isObject(n) || !hasExactly(n, ["var", "entityType", "pinnedNodeId", "pinnedLabel", "where"])) return undefined;
    const { var: name, entityType, pinnedNodeId, pinnedLabel, where } = n;
    if (typeof name !== "string" || !/^[a-z]$/.test(name) || vars.has(name) || !isText(entityType)) return undefined;
    if (pinnedNodeId !== null && !plain(pinnedNodeId)) return undefined;
    if (pinnedLabel !== null && (typeof pinnedLabel !== "string" || pinnedLabel === "" || pinnedLabel.length > 500 || pinnedNodeId === null)) return undefined;
    if (!isObject(where) || !Object.entries(where).every(([k, v]) => k !== "" && k.length <= 100 && typeof v === "string" && v !== "" && v.length <= MAX_VALUE)) return undefined;
    vars.add(name);
  }
  for (const e of edges) {
    if (!isObject(e) || !hasExactly(e, ["edgeType", "fromVar", "toVar"])) return undefined;
    if (!isText(e["edgeType"]) || !vars.has(e["fromVar"] as string) || !vars.has(e["toVar"] as string)) return undefined;
  }
  return parsed as unknown as PatternBuilderState;
}

/** Every part's type and every link's type is one the ontology holds. */
export const fitsOntology = (state: PatternBuilderState, ontology: Ontology): boolean =>
  state.nodes.every((n) => ontology.types.includes(n.entityType)) && state.edges.every((e) => ontology.edges.some((t) => t.name === e.edgeType));

/** What stops a count, a run or a save before anything is sent: no part, a part of more than three conditions, and (for a count or a
 * run) each part the compiler could not reach, by the shared `unpinnedSecondaryRoots`. Each in the page's words. */
export function sendProblems(state: PatternBuilderState, compiles: boolean): string[] {
  if (state.nodes.length === 0) return [compiles ? PATTERNS_WORDS.noPartsToCount : PATTERNS_WORDS.noPartsToSave];
  const full = state.nodes.filter((n) => Object.keys(n.where).length > MAX_CONDITIONS);
  if (full.length > 0) return full.map((n) => PATTERNS_WORDS.tooManyConditions(n.var, Object.keys(n.where).length));
  return compiles ? unpinnedSecondaryRoots(state).map((n) => PATTERNS_WORDS.secondRoot(n.var)) : [];
}

export const wireOf = (state: PatternBuilderState): WirePatternQuery => toPatternQuery(state, LIMIT);

/** The one-part pattern that names a pinned part on a load: the part alone, pinned, as the reader may see it. */
export const pinnedAlone = (part: PatternNodeState): WirePatternQuery => ({ nodes: [{ var: part.var, entity_type: part.entityType, node_id: part.pinnedNodeId }], edges: [], limit: LIMIT });

/** The steps, each the shared logic's own function. */
export const STEPS = { createEmptyPattern, addVariableNode, pinNode, addEdge, removeElement, addCondition, removeCondition };

// ------------------------------------------------------------------------------------------------ the routes' answers

/** `PatternPreview` read strictly. */
export function previewOf(body: unknown): { count: number; floor: boolean } | undefined {
  if (!isObject(body) || !isCount(body["estimated_count"]) || typeof body["is_floor"] !== "boolean") return undefined;
  return { count: body["estimated_count"], floor: body["is_floor"] };
}

/** What a count says, and whether a run may follow: never at or above the pattern's limit. */
export function countSaid(preview: { count: number; floor: boolean }): { said: string; runnable: boolean } {
  const said = preview.floor ? PATTERNS_WORDS.floor(preview.count) : PATTERNS_WORDS.about(preview.count);
  const runnable = !preview.floor && preview.count < LIMIT;
  return { said: runnable ? said : PATTERNS_WORDS.tooMany(said), runnable };
}

export interface Item {
  id: string;
  name: string;
  type: string;
  marking: string;
  pinned: boolean;
}

/** What the page calls an item: the canvas's default label, never its id (the saved view page's words when it has no name). */
export function labelOf(type: string, properties: Json): string {
  return namedLabel({ type, properties } as unknown as Parameters<typeof namedLabel>[0]) ?? `${an(type) === "an" ? "An" : "A"} ${type} with no name`;
}

/** A `Node` as the page draws it: its id (checked, for the hidden field alone), its label, its type and its marking. */
function itemOf(node: unknown): Omit<Item, "pinned"> | undefined {
  if (!isObject(node) || !plain(node["id"]) || !isText(node["type"]) || !isObject(node["properties"]) || !isObject(node["handling"]) || !isText(node["handling"]["classification"])) return undefined;
  return { id: node["id"], name: labelOf(node["type"], node["properties"]), type: node["type"], marking: node["handling"]["classification"] };
}

/** `PatternRunAccepted` read strictly: a job, or every item a sync run sent, in its order (its count must be theirs). */
export function runOf(body: unknown, pinned: readonly string[]): { kind: "job" } | { kind: "items"; items: Item[] } | undefined {
  if (!isObject(body) || !("mode" in body) || !("subgraph" in body) || !("matched_count" in body)) return undefined;
  if (body["mode"] === "job") return { kind: "job" };
  if (body["mode"] !== "sync") return undefined;
  const subgraph = body["subgraph"];
  if (!isObject(subgraph) || !Array.isArray(subgraph["nodes"]) || !Array.isArray(subgraph["edges"])) return undefined;
  const read = (subgraph["nodes"] as unknown[]).map(itemOf);
  if (read.some((i) => i === undefined) || body["matched_count"] !== read.length) return undefined;
  return { kind: "items", items: (read as Omit<Item, "pinned">[]).map((i) => ({ ...i, pinned: pinned.includes(i.id) })) };
}

/** The table's caption: "4 items: 3 found and the pinned Endpoint"; `undefined` when nothing but the pinned came back (None found). */
export function resultCaption(found: readonly Item[]): string | undefined {
  const pinned = found.filter((i) => i.pinned);
  const others = found.length - pinned.length;
  if (others === 0) return undefined;
  if (pinned.length === 0) return `${items(found.length)} found`;
  const and = pinned.length === 1 ? `the pinned ${(pinned[0] as Item).type}` : `${COUNT.format(pinned.length)} pinned items`;
  return `${items(found.length)}: ${COUNT.format(others)} found and ${and}`;
}

/** A find's answer (`SearchPageResponse`) read strictly: each result's first record, by its label and type, in the route's order. */
export function foundOf(body: unknown, query: string): { items: Omit<Item, "pinned">[]; more: boolean } | undefined {
  if (!isObject(body) || body["query"] !== query || typeof body["more"] !== "boolean" || !Array.isArray(body["nodes"]) || !Array.isArray(body["results"])) return undefined;
  const nodes = new Map<string, Omit<Item, "pinned">>();
  for (const node of body["nodes"] as unknown[]) {
    const item = itemOf(node);
    if (item === undefined) return undefined;
    nodes.set(item.id, item);
  }
  const found: Omit<Item, "pinned">[] = [];
  for (const result of body["results"] as unknown[]) {
    if (!isObject(result) || !isTexts(result["node_ids"]) || result["node_ids"].length === 0 || !isText(result["type"])) return undefined;
    const item = nodes.get(result["node_ids"][0] as string);
    if (item === undefined || item.type !== result["type"]) return undefined;
    found.push(item);
  }
  return { items: found, more: body["more"] };
}

export interface SavedRow {
  name: string;
  version: number;
  saved: string;
  href: string;
}

const savedPatternOk = (row: unknown): row is Json =>
  isObject(row) && plain(row["pattern_id"]) && typeof row["name"] === "string" && isCount(row["version"]) && (row["version"] as number) >= 1 && isText(row["created_at"]) && !Number.isNaN(Date.parse(row["created_at"] as string)) && wireDefinition(row["definition"]) !== undefined;

/** `SavedPatternList` read strictly: each of the reader's patterns, latest version, in the route's order. */
export function savedRowsOf(body: unknown, caseId: string): SavedRow[] | undefined {
  if (!isObject(body) || !Array.isArray(body["patterns"]) || !(body["patterns"] as unknown[]).every(savedPatternOk)) return undefined;
  return (body["patterns"] as Json[]).map((row) => ({
    name: row["name"] as string,
    version: row["version"] as number,
    saved: DAY.format(new Date(row["created_at"] as string)),
    href: loadHref(caseId, row["pattern_id"] as string),
  }));
}

/**
 * A saved pattern's definition (`PatternQuery`) read strictly, in the shape the shared `fromPatternQuery` takes. A part may be named by a
 * word, as the drawn pattern a sentence rule saves names its parts `subject` and `other` (`rule_sentences.py`; the S4 review's M4, where
 * *Show the drawn pattern* found every such pattern unreadable): the builder names parts by a single letter, so each is named again by
 * letter in the order drawn, and its edges with it. Each edge names two of the pattern's own parts; the names are distinct.
 */
function wireDefinition(definition: unknown): ReadPatternQuery | undefined {
  if (!isObject(definition) || !Array.isArray(definition["nodes"]) || !Array.isArray(definition["edges"])) return undefined;
  const nodes = definition["nodes"] as unknown[];
  const nodesOk = nodes.every(
    (n) => isObject(n) && typeof n["var"] === "string" && /^[a-z][a-z0-9_]{0,31}$/.test(n["var"]) && isText(n["entity_type"]) && (n["node_id"] === null || n["node_id"] === undefined || plain(n["node_id"])) && (n["where"] === undefined || (isObject(n["where"]) && Object.values(n["where"]).every((v) => typeof v === "string"))),
  );
  if (!nodesOk || nodes.length > MAX_PARTS) return undefined;
  const letterOf = new Map((nodes as Json[]).map((n, at) => [n["var"] as string, String.fromCharCode(97 + at)]));
  if (letterOf.size !== nodes.length) return undefined;
  const edges = definition["edges"] as unknown[];
  const edgesOk = edges.every((e) => isObject(e) && isText(e["edge_type"]) && letterOf.has(e["from_var"] as string) && letterOf.has(e["to_var"] as string));
  if (!edgesOk) return undefined;
  return {
    ...(definition as unknown as ReadPatternQuery),
    nodes: (nodes as Json[]).map((n) => ({ ...n, var: letterOf.get(n["var"] as string) })),
    edges: (edges as Json[]).map((e) => ({ ...e, from_var: letterOf.get(e["from_var"] as string), to_var: letterOf.get(e["to_var"] as string) })),
  } as unknown as ReadPatternQuery;
}

/** One `SavedPattern` read strictly: the pattern asked for, drawn as the builder's state (its pinned parts not yet named). */
export function savedOf(body: unknown, patternId: string | undefined): { patternId: string; version: number; state: PatternBuilderState } | undefined {
  if (!savedPatternOk(body) || (patternId !== undefined && body["pattern_id"] !== patternId)) return undefined;
  const state = fromPatternQuery(wireDefinition(body["definition"]) as unknown as ReadPatternQuery);
  // `fromPatternQuery` names a pinned part by its type and id (the panel's own shape); the page names it by a read, never by its id.
  return { patternId: body["pattern_id"] as string, version: body["version"] as number, state: { ...state, nodes: state.nodes.map((n) => ({ ...n, pinnedLabel: null })) } };
}

/** `AddedByIds` read strictly: how many of the ids asked for are not on the graph after it. */
export function notShownOf(body: unknown): number | undefined {
  if (!isObject(body) || !isObject(body["outcome"]) || !isObject(body["outcome"]["delta"]) || !isCount(body["not_shown"])) return undefined;
  return body["not_shown"];
}

/** The cap's refusal, when the body is one: the canvas's sentence. */
export function capOf(body: unknown): string | undefined {
  if (!isObject(body) || body["error"] !== "limit_exceeded" || !isCount(body["cap"]) || !isCount(body["would_be"])) return undefined;
  return capSentence({ cap_kind: typeof body["cap_kind"] === "string" ? body["cap_kind"] : undefined, cap: body["cap"], would_be: body["would_be"] });
}

/** A condition the route refused, when the body is one and names a part and a property of this pattern. */
export function conditionRefusedOf(body: unknown, state: PatternBuilderState): string | undefined {
  if (!isObject(body) || body["error"] !== "pattern_condition_refused" || !isText(body["var"]) || !isText(body["property"]) || !isText(body["reason"])) return undefined;
  const part = state.nodes.find((n) => n.var === body["var"]);
  if (part === undefined || !(body["property"] in part.where)) return undefined;
  return refusalSaid(body["reason"], part.var, body["property"], part.entityType);
}

export const emptyPattern = createEmptyPattern;
