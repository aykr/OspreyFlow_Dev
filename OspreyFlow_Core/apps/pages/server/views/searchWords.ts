/**
 * The case search page's words and the views it is drawn from (slice GG3a; ADR-152 decisions 5, 6 and 12; ADR-149; FUNCTIONS row
 * `search`; scenario SP). Nothing here is a call or a right: a word, or a function from what was asked and what the Conduit answered to
 * what the template draws.
 *
 * A typology's name for an alert is the shared package's (`packages/glass-shared/src/alerts/names.ts`), imported and never written
 * again here. `apps/pages/scripts/build.mjs` bundles this file with the package, as it does `casesWords.ts`.
 *
 * **The strict reader.** The body is read field by field against `SearchPageResponse` and its models (`packages/schemas/search.py`) and
 * `Node` (`packages/schemas/domain.py`). Every field the route sends (`REQUIRED`) must be there, of its type, and every record a result
 * names must be among `nodes`; anything else is not a view (`undefined`), said as "could not be read", never as no results (rule 2).
 * A `Node`'s `provenance`, `handling`, `resolution` and `audit` are not drawn, so only their being there is checked.
 * **The field census.** `CENSUS` names, for each model, the fields the page uses to draw and the fields it leaves out; Scenario SP's
 * "Left out, by field name" sentence names the same, and `tests/glass_trees/test_govuk_search_scenario.py` holds both to the models.
 *
 * The views keep every result, group and dataset the Conduit sent, in the order it sent them, and every count is the Conduit's: nothing
 * here removes, cuts, sorts or counts a result (decision 5; rule 3 stays with the Conduit and its adapters). A record's identifier is
 * used to find its node and is never drawn; a dataset's is drawn only as the value a ticked box sends in the next address (rule 7).
 * Plain words, British English.
 */
import { TYPOLOGY_LABELS } from "@ospreyflow/glass-shared";

/** A right as the page says it: `investigate` is "the right to investigate", `trace_ownership` "the right to trace ownership". */
export const rightWords = (right: string): string => `the right to ${right.replace(/_/g, " ")}`;

/** The right a 403 `right_required` names (`require_right` in `services/api/app.py`), when it is a right's plain code; else `undefined`. */
export function rightRequired(body: unknown): string | undefined {
  const detail = isObject(body) ? body["detail"] : undefined;
  if (!isObject(detail) || detail["error"] !== "right_required") return undefined;
  const right = detail["right"];
  return typeof right === "string" && /^[a-z][a-z_]{0,63}$/.test(right) ? right : undefined;
}

/** One page of results, the React results page's size (`apps/workspace/src/search/SearchResults.tsx`, `RESULTS_PAGE_SIZE`). */
export const PAGE_SIZE = 20;

export const SEARCH_WORDS = {
  // The governing prototype's search screen (6 December 2026): the page is the results; the words are the frame's Search's.
  title: "Search results",
  /** The page's own leaf in Where you are, after the case (the final prototype: "Analyse networks › ‹case› › Search results"). */
  whereHere: "Search results",
  // Slice DS: each result links to its item's documents, the dossier page, when the service serves it.
  dossier: (name: string): string => `Documents that mention ${name}`,
  errorTitle: "Error: Search results",
  lede: "Search the records this case reads. This page only shows what is found.",
  againFor: (q: string): string => `For “${q}”. To search again, use the search bar at the top of the page.`,
  againNone: "Search this case with the search bar at the top of the page.",
  filters: "Show",
  filter: "Filter",
  words: "Words to search for",
  group: "Group",
  all: "All",
  mentions: "Mentioned in documents",
  datasets: "Datasets",
  keptDataset: (n: number): string => `A dataset you chose (${n}), not offered with these results`,
  from: "From date",
  to: "To date",
  // REQ-013: each date is a day, a month and a year, side by side, under its legend (the pack's date input, which names the parts).
  dateHint: "For example, 30 11 2026",
  search: "Search",
  results: "Results",
  limited: "Results are limited.",
  found: (count: string): string => `Found ${count}.`,
  foundInGroup: (count: string, group: string): string => `Found ${count} in all groups. This table lists one group: ${group}.`,
  dated: (earliest: string, latest: string): string => `The matches are dated from ${earliest} to ${latest}.`,
  caption: (query: string): string => `Results for ‘${query}’`,
  columns: ["Result", "Type", "Why it matched", "Passage", "Date", "Datasets"],
  noName: "No name",
  noPassage: "No passage",
  noDate: "No date",
  noDatasets: "None shown",
  unnamedDataset: "A dataset not named here",
  none: "No results match this search.",
  nonePage: "There are no results on this page.",
  /** REQ-040: an empty result's next step, a search begun again. */
  again: "Start a new search",
  pages: "Pages",
  previous: "Previous page",
  next: "Next page",
  page: (n: number): string => `Page ${n}`,
  problem: "There is a problem",
  errors: {
    noWords: "Enter the words to search for",
    longWords: (max: number): string => `The words to search for must be ${max} characters or fewer`,
    words: "The words to search for were refused",
    group: "Choose a group from the list",
    from: "The From date must be a real date, for example 30 11 2026",
    to: "The To date must be a real date, for example 30 11 2026",
    datasets: "Choose fewer datasets",
    otherDataset: "A chosen dataset is not one of this case's datasets. Untick it and search again.",
    page: "That page of results cannot be asked for",
    other: "The search was refused. Check the words and the filters, then search again.",
  },
  unreadable: "The search's results could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  // REQ-044: a search refused for want of a right says which, in words, and whom to ask; never "Page not found".
  needsRight: (right: string): string => `Searching a case needs ${rightWords(right)}, which your account does not hold.`,
  askForRight: (right: string): string => `Ask an administrator to give you ${rightWords(right)}.`,
  toCase: "Back to this case",
  back: "Back to Home",
} as const;

/** Each model the page reads: the fields it draws from and the fields it leaves out (Scenario SP names the same). */
export const CENSUS = {
  SearchPageResponse: { drawn: ["nodes", "query", "limited", "limited_reason", "total", "counts_exact", "groups", "filters", "page", "more", "results"], left: ["source", "page_size"] },
  SearchResult: { drawn: ["node_ids", "type", "match", "passage", "date", "datasets"], left: ["is_document"] },
  SearchMatch: { drawn: ["why", "field"], left: ["band"] },
  PassagePart: { drawn: ["text", "match"], left: [] },
  SearchGroup: { drawn: ["key", "label", "count"], left: [] },
  OfferedFilters: { drawn: ["datasets", "dates"], left: [] },
  DatasetFilter: { drawn: ["id", "name", "count"], left: [] },
  DateSpan: { drawn: ["earliest", "latest"], left: [] },
  Node: { drawn: ["id", "type", "properties"], left: ["provenance", "handling", "resolution", "audit", "datasets"] },
} as const;

type Model = keyof typeof CENSUS;

/** Every field each model sends: the strict reader asks for each one. */
export const REQUIRED = Object.fromEntries(Object.entries(CENSUS).map(([model, { drawn, left }]) => [model, [...drawn, ...left]])) as Record<Model, string[]>;

// The values each closed field may take: the models' own, which `tests/glass_trees/test_govuk_search_scenario.py` holds these lists
// to, so a value added to a model fails that test, not a reader's page.
export const BANDS = ["identifier", "name_exact", "name_words", "name_sounds", "name_typo", "mention_phrase", "mention_words", "mention_some"] as const;
export const SOURCES = ["index", "fallback"] as const;

// ------------------------------------------------------------------------------------------------ what was asked

/** A date of the filter as the form sends it (REQ-013): its day, month and year, each as typed. */
export interface DateParts {
  day: string;
  month: string;
  year: string;
}

export const NO_DATE: DateParts = { day: "", month: "", year: "" };

/** The names a date's parts have in the address: `from-day`, `from-month`, `from-year`, and the same for `to`. */
export const datePartNames = (end: "from" | "to"): Record<keyof DateParts, string> => ({ day: `${end}-day`, month: `${end}-month`, year: `${end}-year` });

/**
 * The one date the route is sent for a date's parts, as it was sent when the form had one box for it: empty when no part is typed
 * (no filter), otherwise year, month and day joined by hyphens, a month or a day of one digit given its leading zero and the space
 * around each part taken off. Nothing else is checked here: a part missing, or not a number, makes a date the route refuses, and its
 * refusal is said beside the date (rule: what the route refuses is refused by the route).
 */
export function dateOf(parts: DateParts): string {
  const day = parts.day.trim();
  const month = parts.month.trim();
  const year = parts.year.trim();
  if (day === "" && month === "" && year === "") return "";
  const two = (part: string): string => (/^\d$/.test(part) ? `0${part}` : part);
  return [year, two(month), two(day)].join("-");
}

/** The search as the address says it: each value as typed, kept in the form whatever the Conduit answers. */
export interface Chosen {
  q: string;
  /** Empty for every group. */
  group: string;
  datasets: string[];
  from: DateParts;
  to: DateParts;
  page: string;
}

export const NOTHING_CHOSEN: Chosen = { q: "", group: "", datasets: [], from: NO_DATE, to: NO_DATE, page: "" };

/** The body of `POST /v1/investigations/{id}/search` (`SearchPageRequest`). A filter left empty is not sent; nothing typed is cut
 * or checked here, so that what the route refuses is refused by the route. */
export function requestBody(chosen: Chosen): Record<string, unknown> {
  const filters: Record<string, unknown> = {};
  const from = dateOf(chosen.from);
  const to = dateOf(chosen.to);
  if (chosen.datasets.length > 0) filters["datasets"] = chosen.datasets;
  if (from !== "") filters["date_from"] = from;
  if (to !== "") filters["date_to"] = to;
  // A page that is not a whole number goes as written, for the route to refuse.
  const page = chosen.page === "" ? 1 : /^\d{1,15}$/.test(chosen.page) ? Number(chosen.page) : chosen.page;
  return { query: chosen.q, group: chosen.group === "" ? null : chosen.group, filters, page, page_size: PAGE_SIZE };
}

/** The address of one page of this search: the case, then each thing chosen.
 *
 * A string ending in the word "from" is written here with backticks: `test/server/buildLayout.test.ts` reads that word before a
 * quotation mark, anywhere in a built bundle, as an import of a package. */
export function searchHref(caseId: string, chosen: Chosen, page: number): string {
  const query = new URLSearchParams({ case: caseId, q: chosen.q });
  if (chosen.group !== "") query.set("group", chosen.group);
  for (const dataset of chosen.datasets) query.append("dataset", dataset);
  for (const [end, parts] of [[`from`, chosen.from], ["to", chosen.to]] as const) {
    const names = datePartNames(end);
    if (dateOf(parts) !== "") for (const part of ["day", "month", "year"] as const) query.set(names[part], parts[part]);
  }
  query.set("page", String(page));
  return `/cases/search?${query.toString()}`;
}

// ------------------------------------------------------------------------------------------------ the strict reader

interface ReadNode {
  id: string;
  type: string;
  properties: Record<string, unknown>;
}

interface Result {
  node_ids: string[];
  type: string;
  why: string;
  field: string | null;
  passage: { text: string; match: boolean }[];
  date: string | null;
  datasets: string[];
}

export interface SearchResponse {
  nodes: Map<string, ReadNode>;
  query: string;
  limited: boolean;
  limited_reason: string | null;
  total: number;
  counts_exact: boolean;
  groups: { key: string; label: string; count: number }[];
  datasets: { id: string; name: string; count: number | null }[];
  dates: { earliest: string | null; latest: string | null } | null;
  page: number;
  more: boolean;
  results: Result[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isTextOrNull = (value: unknown): value is string | null => value === null || isText(value);
const isFlag = (value: unknown): value is boolean => typeof value === "boolean";
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isPage = (value: unknown): value is number => isCount(value) && value >= 1;
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && (value as unknown[]).every(isText);

/** Every entry read, in the order sent; `undefined` when it is not a list or any entry cannot be read. */
function eachOf<T>(value: unknown, readOne: (entry: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: T[] = [];
  for (const entry of value as unknown[]) {
    const one = readOne(entry);
    if (one === undefined) return undefined;
    out.push(one);
  }
  return out;
}

// No separate presence check: each field is checked for its type, and `undefined` is no field's type, so a missing field is refused by
// the same check as a wrong one. `test/govuk/search.test.ts` SP10 removes each field of `REQUIRED` in turn.

function nodeOf(body: unknown): ReadNode | undefined {
  if (!isObject(body)) return undefined;
  const { id, type, properties, provenance, handling, resolution, audit, datasets } = body;
  if (!isText(id) || !isText(type) || !isObject(properties) || !isTexts(datasets)) return undefined;
  if (!isObject(provenance) || !isObject(handling) || !isObject(resolution) || !isObject(audit)) return undefined;
  return { id, type, properties };
}

function passageOf(body: unknown): { text: string; match: boolean } | undefined {
  if (!isObject(body)) return undefined;
  const { text, match } = body;
  return isText(text) && isFlag(match) ? { text, match } : undefined;
}

function resultOf(body: unknown): Result | undefined {
  if (!isObject(body)) return undefined;
  const { node_ids, type, match, passage, date, datasets, is_document } = body;
  if (!isTexts(node_ids) || node_ids.length === 0 || !isText(type) || !isTextOrNull(date) || !isTexts(datasets) || !isFlag(is_document)) return undefined;
  if (!isObject(match)) return undefined;
  const { band, why, field } = match;
  if (!BANDS.some((known) => known === band) || !isText(why) || !isTextOrNull(field)) return undefined;
  const parts = eachOf(passage, passageOf);
  return parts === undefined ? undefined : { node_ids, type, why, field, passage: parts, date, datasets };
}

function groupOf(body: unknown): { key: string; label: string; count: number } | undefined {
  if (!isObject(body)) return undefined;
  const { key, label, count } = body;
  return isText(key) && isText(label) && isCount(count) ? { key, label, count } : undefined;
}

function datasetOf(body: unknown): { id: string; name: string; count: number | null } | undefined {
  if (!isObject(body)) return undefined;
  const { id, name, count } = body;
  return isText(id) && isText(name) && (count === null || isCount(count)) ? { id, name, count } : undefined;
}

function datesOf(body: unknown): { earliest: string | null; latest: string | null } | null | undefined {
  if (body === null) return null;
  if (!isObject(body)) return undefined;
  const { earliest, latest } = body;
  return isTextOrNull(earliest) && isTextOrNull(latest) ? { earliest, latest } : undefined;
}

/** `SearchPageResponse`, or `undefined` when the body is not the route's (said as a failure). */
export function readResponse(body: unknown): SearchResponse | undefined {
  if (!isObject(body)) return undefined;
  const { nodes, query, source, limited, limited_reason, total, counts_exact, groups, filters, page, page_size, more, results } = body;
  if (!isText(query) || !SOURCES.some((known) => known === source) || !isFlag(limited) || !isTextOrNull(limited_reason)) return undefined;
  if (!isCount(total) || !isFlag(counts_exact) || !isPage(page) || !isPage(page_size) || !isFlag(more) || !isObject(filters)) return undefined;
  const readNodes = eachOf(nodes, nodeOf);
  const readGroups = eachOf(groups, groupOf);
  const readDatasets = eachOf(filters["datasets"], datasetOf);
  const dates = datesOf(filters["dates"]);
  const readResults = eachOf(results, resultOf);
  if (!readNodes || !readGroups || !readDatasets || dates === undefined || !readResults) return undefined;
  const byId = new Map(readNodes.map((node) => [node.id, node]));
  // A result naming a record the answer does not hold is never drawn without it (rule 2).
  if (!readResults.every((result) => result.node_ids.every((id) => byId.has(id)))) return undefined;
  return { nodes: byId, query, limited, limited_reason, total, counts_exact, groups: readGroups, datasets: readDatasets, dates, page, more, results: readResults };
}

// ------------------------------------------------------------------------------------------------ what a record is called

const asText = (value: unknown): string | undefined => {
  if (typeof value === "string") return value === "" ? undefined : value;
  return typeof value === "number" || typeof value === "boolean" ? String(value) : undefined;
};

/** The identifiers a thing with no name is known by, in the order `packages/glass-shared/src/canvas/defaultLabel.ts` tries them. */
const IDENTIFYING = ["account_number", "imei", "imsi", "e164", "email", "handle", "org_ref", "registration"];

/**
 * What a record is called: the React canvas's default (`defaultLabel`, which the React results use), with one difference: where the
 * canvas falls back to the record's identifier, this page says it has no name (rule 7). The analyst's own choice of property is kept
 * in their browser by the React workspace, and a page drawn on the server does not see it.
 */
function nameOf(node: ReadNode): string {
  const { properties } = node;
  if (node.type === "Alert") {
    const typology = asText(properties["typology"]);
    const label = typology === undefined ? undefined : TYPOLOGY_LABELS[typology];
    return label === undefined ? "Alert" : `${label} alert`;
  }
  const family = asText(properties["family_name"]);
  if (family !== undefined) {
    const given = asText(properties["given_names"]);
    return given === undefined ? family : `${family}, ${given}`;
  }
  for (const key of ["name", "title", "value_normalised", ...IDENTIFYING]) {
    const value = asText(properties[key]);
    if (value !== undefined) return value;
  }
  return SEARCH_WORDS.noName;
}

// ------------------------------------------------------------------------------------------------ the views

export interface Option {
  id: string;
  value: string;
  label: string;
  checked: boolean;
}

export interface ResultRow {
  /** The record the hit is named by (GG2f1b): the add form's hidden field, never text. */
  node: string;
  name: string;
  type: string;
  why: string;
  passage: { text: string; match: boolean }[];
  date: string;
  datasets: string[];
}

export interface ErrorLine {
  /** The id of the part of the form the line links to. */
  field: "case-bar-q" | "search-group" | "search-datasets" | "search-from-day" | "search-to-day";
  message: string;
}

export interface Form {
  caseId: string;
  q: string;
  from: DateParts;
  to: DateParts;
  groups: Option[];
  datasets: Option[];
  /** The message beside each field the Conduit refused, by the field's id. */
  errors: Record<string, string>;
}

export interface ResultsView {
  kind: "results";
  limited: string | undefined;
  summary: string;
  dated: string | undefined;
  caption: string;
  rows: ResultRow[];
  nothing: string | undefined;
  /** REQ-040: where "Start a new search" goes when there is nothing to show: this case's search, nothing chosen. */
  again: string;
  page: string;
  previous: string | undefined;
  next: string | undefined;
  /** GG2f1b: the add form's address, for a reader at Editor or above; otherwise `undefined`, and no form. */
  add?: { action: string } | undefined;
}

export type SearchView =
  | ResultsView
  | { kind: "form" }
  | { kind: "refused"; errors: ErrorLine[] }
  | { kind: "ended" }
  | { kind: "unreadable" }
  /** REQ-044: the search refused for want of a right, said with the right and whom to ask. */
  | { kind: "needsRight"; happened: string; todo: string };

const counted = (n: number, exact: boolean): string => `${exact ? "" : "about "}${n.toLocaleString("en-GB")}`;
const countedResults = (n: number, exact: boolean): string => `${counted(n, exact)} ${n === 1 ? "result" : "results"}`;

const groupWords = (key: string): string => (key === "mentions" ? SEARCH_WORDS.mentions : key);

const options = (name: string, given: { value: string; label: string }[], chosen: (value: string) => boolean): Option[] =>
  given.map(({ value, label }, i) => ({ id: `search-${name}-${i + 1}`, value, label, checked: chosen(value) }));

/**
 * The form: the words and the dates as typed, and the groups and datasets the route offered with its counts (none before a search, or
 * when it offered none). What was chosen and is not offered stays in the form, still chosen, so that sending it again asks the same
 * and the person can take it away.
 */
export function formOf(caseId: string, chosen: Chosen, response?: SearchResponse, errors: ErrorLine[] = []): Form {
  const exact = response?.counts_exact ?? true;
  const groups: { value: string; label: string }[] = [];
  if (response) {
    groups.push({ value: "", label: `${SEARCH_WORDS.all} (${counted(response.total, exact)})` });
    for (const group of response.groups) groups.push({ value: group.key, label: `${group.label} (${counted(group.count, exact)})` });
  }
  if (chosen.group !== "" && !groups.some((g) => g.value === chosen.group)) {
    if (!response) groups.push({ value: "", label: SEARCH_WORDS.all });
    groups.push({ value: chosen.group, label: groupWords(chosen.group) });
  }
  const datasets = (response?.datasets ?? []).map((d) => ({ value: d.id, label: d.count === null ? d.name : `${d.name} (${counted(d.count, exact)})` }));
  let kept = 0;
  for (const id of chosen.datasets) {
    if (!datasets.some((d) => d.value === id)) datasets.push({ value: id, label: SEARCH_WORDS.keptDataset((kept += 1)) });
  }
  return {
    caseId,
    q: chosen.q,
    from: chosen.from,
    to: chosen.to,
    groups: options("group", groups, (value) => value === chosen.group),
    datasets: options("dataset", datasets, (value) => chosen.datasets.includes(value)),
    errors: Object.fromEntries(errors.map((e) => [e.field, e.message])),
  };
}

/** A result's datasets by the names the answer offers; one it names nowhere is said so, never by its identifier. */
function datasetNames(ids: string[], names: Map<string, string>): string[] {
  const out: string[] = [];
  let unnamed = false;
  for (const id of ids) {
    const name = names.get(id);
    if (name === undefined) unnamed = true;
    else out.push(name);
  }
  if (unnamed) out.push(SEARCH_WORDS.unnamedDataset);
  return out;
}

export function resultsView(caseId: string, chosen: Chosen, response: SearchResponse): ResultsView {
  const names = new Map(response.datasets.map((d) => [d.id, d.name]));
  const total = countedResults(response.total, response.counts_exact);
  const group = response.groups.find((g) => g.key === chosen.group)?.label ?? groupWords(chosen.group);
  const { dates } = response;
  return {
    kind: "results",
    limited: response.limited ? [SEARCH_WORDS.limited, ...(response.limited_reason === null ? [] : [response.limited_reason])].join(" ") : undefined,
    summary: chosen.group === "" ? SEARCH_WORDS.found(total) : SEARCH_WORDS.foundInGroup(total, group),
    dated: dates !== null && dates.earliest !== null && dates.latest !== null ? SEARCH_WORDS.dated(dates.earliest, dates.latest) : undefined,
    caption: SEARCH_WORDS.caption(response.query),
    rows: response.results.map((result) => ({
      // The reader has checked that every record a result names is among the nodes.
      node: result.node_ids[0] as string,
      name: nameOf(response.nodes.get(result.node_ids[0] as string) as ReadNode),
      type: result.type,
      why: result.field === null ? result.why : `${result.why} (${result.field})`,
      passage: result.passage,
      date: result.date ?? SEARCH_WORDS.noDate,
      datasets: datasetNames(result.datasets, names),
    })),
    nothing: response.results.length > 0 ? undefined : response.page === 1 ? SEARCH_WORDS.none : SEARCH_WORDS.nonePage,
    again: `/cases/search?${new URLSearchParams({ case: caseId }).toString()}`,
    page: SEARCH_WORDS.page(response.page),
    previous: response.page > 1 ? searchHref(caseId, chosen, response.page - 1) : undefined,
    // Only the route's `more` says there is another page: never worked out from a count.
    next: response.more ? searchHref(caseId, chosen, response.page + 1) : undefined,
  };
}

// ------------------------------------------------------------------------------------------------ a refused search

/** The route's own sentences that name nothing but the search (`services/api/search_service.py`, `_check`): said as they are. */
const TOO_DEEP = /^results are listed \d+ deep at most; narrow the search to see further$/;
const DATES_BACKWARDS = "the date filter ends before it starts";
/** This one names dataset identifiers, so the page says it in its own words (rule 7). */
const NOT_A_DATASET = "not a dataset of this case:";

const capitalised = (sentence: string): string => `${sentence.charAt(0).toUpperCase()}${sentence.substring(1)}`;

/** One entry of FastAPI's 422 list, by where it is: the framework's own words and the value sent are never passed on. */
function listedError(entry: unknown): ErrorLine {
  const { type, loc, ctx } = isObject(entry) ? entry : {};
  const where = Array.isArray(loc) ? (loc as unknown[]) : [];
  const [, field, inner] = where;
  if (field === "query") {
    if (type === "string_too_short") return { field: "case-bar-q", message: SEARCH_WORDS.errors.noWords };
    const max = isObject(ctx) ? ctx["max_length"] : undefined;
    const message = type === "string_too_long" && isCount(max) ? SEARCH_WORDS.errors.longWords(max) : SEARCH_WORDS.errors.words;
    return { field: "case-bar-q", message };
  }
  if (field === "group") return { field: "search-group", message: SEARCH_WORDS.errors.group };
  // A refused date is linked to its first field, the day (GOV.UK's date input), which shows the date's own message.
  if (field === "filters" && inner === "date_from") return { field: `search-from-day`, message: SEARCH_WORDS.errors.from };
  if (field === "filters" && inner === "date_to") return { field: "search-to-day", message: SEARCH_WORDS.errors.to };
  if (field === "filters" && inner === "datasets") return { field: "search-datasets", message: SEARCH_WORDS.errors.datasets };
  if (field === "page") return { field: "case-bar-q", message: SEARCH_WORDS.errors.page };
  return { field: "case-bar-q", message: SEARCH_WORDS.errors.other };
}

/** The lines of the error summary for the route's 422; at least one, whatever its shape. */
export function refusalErrors(body: unknown): ErrorLine[] {
  const detail = isObject(body) ? body["detail"] : undefined;
  if (Array.isArray(detail) && detail.length > 0) return (detail as unknown[]).map(listedError);
  if (isText(detail)) {
    if (TOO_DEEP.test(detail)) return [{ field: "case-bar-q", message: capitalised(detail) }];
    if (detail === DATES_BACKWARDS) return [{ field: `search-from-day`, message: capitalised(detail) }];
    if (detail.startsWith(NOT_A_DATASET)) return [{ field: "search-datasets", message: SEARCH_WORDS.errors.otherDataset }];
  }
  return [{ field: "case-bar-q", message: SEARCH_WORDS.errors.other }];
}
