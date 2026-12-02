/**
 * A case's saved views on its page: the words, and the views the template draws (slice GR1d; ADR-144 decisions 1 to 5; ADR-152
 * decisions 5, 6 and 12; FUNCTIONS row `cases-and-views`; scenario CS's rows CS45 to CS61). Nothing here is a call or a right: a word,
 * or a function from what the Conduit answered (or the reader typed) to what the template draws (or the page sends).
 *
 * **The strict reader.** `GET /v1/investigations/{id}/views` is read view by view against `CaseView`, and each view's filter against
 * `ViewFilter` (`packages/schemas/case_views.py`): every field the route sends (`VIEWS_REQUIRED`, `FILTER_REQUIRED`) must be there, of its
 * type, and a view is one of chosen nodes (`chosen` a count, `filter` none) or a filtered one (`filter` a filter, `chosen` none), never
 * both or neither. `GET /v1/me` must carry the reader's own `id`. Anything else is not a view of the part (`undefined`), said as the case
 * could not be read, never as no views (rule 2).
 * **The census.** `VIEWS_CENSUS` names, for each model read, the fields the part draws, the fields it uses without showing them and the
 * fields it leaves out; `INPUT_CENSUS`, for each model the save form sends, the fields it sends and those it never sends. Scenario CS's
 * "saved views' census" sentence names the same, and `tests/glass_trees/test_govuk_cases_scenario.py` holds both to the models' fields.
 *
 * The part keeps every view the Conduit sent, in the order it sent them: nothing here removes, cuts, sorts or counts (decision 5). The
 * Conduit lists only the views this reader may see (their own and those shared with the case, never a board), counts `chosen` through
 * the reader's own access and names `first_item` only from what they may see (rules 3 and 7); the part draws what it is given. Whether a
 * view is the reader's own (`created_by` against `GET /v1/me`'s `id`) decides only whether share and delete are offered: the Conduit
 * refuses them to anyone else all the same, and who made a view is never shown (left out for 0.7.0, D268). Plain words, British English.
 */
import { caseBoardsHref, utcStampOf } from "./casesWords.js";

export const VIEWS_WORDS = {
  heading: "Saved views",
  lede: "The views of this case you may open: your own, and those shared with the case. Each shows the case as you may see it now.",
  shareOnce: "Sharing a view with the case cannot be undone: everyone on the case then sees it, at their own level.",
  caption: "Saved views in this case",
  columns: ["View", "Who sees it", "What it shows", "Saved", "What you can do"],
  shared: "Shared with the case",
  onlyYou: "Only you",
  noViews: "No saved views in this case yet.",
  boards: "Drawing boards are not listed here.",
  boardsLink: "See this case's drawing boards",
  share: "Share with the case",
  remove: "Delete",
  noneSeen: "No items you can see",
  oneSeen: "1 item you can see",
  seen: (n: number): string => `${n.toLocaleString("en-GB")} items you can see`,
  first: (label: string): string => `First: ${label}`,
  // A view converted from a retired case, or made from a merged drawing (the owner's ruling of 28 November 2026): that it was, never
  // from which case or by which load.
  converted: "Made from the case this view replaced",
  merged: "A drawing merged into the dataset",
  types: (names: readonly string[]): string => (names.length === 0 ? "No entity types" : `Entity types: ${names.join(", ")}`),
  fromTo: (from: string, to: string): string => `From ${from} to ${to}`,
  from: (from: string): string => `From ${from}`,
  upTo: (to: string): string => `Up to ${to}`,
  // The save form.
  saveHeading: "Save a view of this case",
  saveLede:
    "This form saves a date window. It cannot choose entity types, because no part of the service this page may read lists this case's types; a view of chosen items is saved from the canvas.",
  name: "Name",
  start: "Start date",
  end: "End date",
  dateHint: "For example, 1 3 2026. Leave it empty for no start.",
  endHint: "For example, 30 4 2026. Leave it empty for no end. The view keeps the whole of the last day.",
  day: "Day",
  month: "Month",
  year: "Year",
  saveButton: "Save the view",
  problem: "There is a problem",
  errorPrefix: "Error:",
  noName: "Enter a name for the view",
  longName: "The name must be 200 characters or fewer",
  noDate: "Enter a start date, an end date, or both",
  badStart: "The start date must be a real date",
  badEnd: "The end date must be a real date",
  endsBefore: "The end date must be the same as or after the start date",
  refusedSave: "The view could not be saved as it was given. Check the name and the dates, and try again.",
  // What was done, said once on the page the reader is sent back to.
  saved: "Your view was saved. Only you can see it until you share it with the case.",
  nowShared: "Your view is now shared with the case.",
  deleted: "Your view was deleted. Nothing else was deleted with it.",
  notYours: "Only the person who saved a view can share or delete it.",
  // The page that asks before a delete.
  askTitle: "Delete a saved view",
  ask: (name: string): string => `Delete the view “${name}”?`,
  askSays: "Deleting a view deletes nothing else: what was drawn on it stays on the case.",
  askOnce: "A deleted view cannot be brought back.",
  askButton: "Delete the view",
  askBack: "No, go back to the case",
  // A write the Conduit did not answer or failed.
  writeFailedTitle: "The change could not be made",
  writeFailed: "The change could not be made just now. Nothing has changed. Try again in a few minutes.",
  toCase: "Back to the case",
  // Slice GA1d: a link on each row to the view's own conversation on the Ask & Chat page.
  askAbout: "Ask about this view",
  // Slice C2: a link on each row to the view's places on a map.
  onMap: "Show",
  onMapEnd: "on a map",
} as const;

/** Each model the saved views read: the fields they draw, the fields they use without showing, and the fields they leave out. */
export const VIEWS_CENSUS = {
  CaseView: { drawn: ["id", "name", "created_at", "shared", "chosen", "first_item", "filter"], used: ["created_by", "converted_from_case", "merged_load"], left: ["case_id", "window", "threshold", "drawing"] },
  ViewFilter: { drawn: ["entity_types", "valid_from", "valid_to"], used: [], left: [] },
} as const;

/** Each model the save form sends: the fields it sends and the fields it never sends. */
export const INPUT_CENSUS = {
  CaseViewInput: { sent: ["name", "filter"], unsent: ["node_ids", "layout", "window", "threshold"] },
  ViewFilter: { sent: ["valid_from", "valid_to"], unsent: ["entity_types"] },
} as const;

/** Every field each read model sends (all of them: the route answers each field, its default included). */
export const VIEWS_REQUIRED: readonly string[] = [...VIEWS_CENSUS.CaseView.drawn, ...VIEWS_CENSUS.CaseView.used, ...VIEWS_CENSUS.CaseView.left];
export const FILTER_REQUIRED: readonly string[] = [...VIEWS_CENSUS.ViewFilter.drawn, ...VIEWS_CENSUS.ViewFilter.used, ...VIEWS_CENSUS.ViewFilter.left];

/** The address of a view's own page: GG2b's `/cases/{case_id}/views/{view_id}` in the query form (not built yet). */
export const viewHref = (caseId: string, viewId: string): string => `/cases/views?case=${encodeURIComponent(caseId)}&view=${encodeURIComponent(viewId)}`;
/** The page that asks before a view is deleted: the case's page with the view in its query. */
export const askHref = (caseId: string, viewId: string): string => `/cases?case=${encodeURIComponent(caseId)}&delete=${encodeURIComponent(viewId)}`;
/** A view's own conversation on the Ask & Chat page (slice GA1d): the case and the view by their ids, never the view's name. */
export const askAboutHref = (caseId: string, viewId: string): string => `/cases/ask?case=${encodeURIComponent(caseId)}&view=${encodeURIComponent(viewId)}`;

export interface ViewRow {
  id: string;
  href: string;
  name: string;
  who: string;
  shows: string[];
  saved: string;
  /** Share offered: the reader's own view, private. */
  share: boolean;
  /** Delete offered: the reader's own view. */
  remove: boolean;
  askHref: string;
  /** Whether it is shared with the case (slice GA1d: the Ask page says a private one is private). */
  shared: boolean;
  /** Its own conversation on the Ask & Chat page (slice GA1d). */
  askAbout: string;
  /** Its places on a map (slice C2): the map page needs a view, so each view links to it. */
  map: string;
}

export interface ViewsPart {
  rows: ViewRow[];
  boardsHref: string;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isTime = (value: unknown): value is string => isText(value) && !Number.isNaN(new Date(value).getTime());
const isTimeOrNone = (value: unknown): value is string | null => value === null || isTime(value);
const isTextOrNone = (value: unknown): value is string | null => value === null || isText(value);
/** Both models forbid a field they do not declare (`extra="forbid"`): a body with one is not the route's. */
const onlyKeys = (body: Record<string, unknown>, fields: readonly string[]): boolean => Object.keys(body).every((key) => fields.includes(key));

/** A day as GOV.UK writes one ("1 March 2026"), in UTC: the window is the case's time, not the reader's clock's. */
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dayOf = (iso: string): string => DAY.format(new Date(iso));

/** A view's filter, read strictly: its words, or `undefined` when it is not one. */
function filterWords(body: unknown): string[] | undefined {
  if (!isObject(body) || !onlyKeys(body, FILTER_REQUIRED)) return undefined;
  const { entity_types, valid_from, valid_to } = body;
  // `ViewFilter` refuses a filter with no choice made: one with all three empty is not one the route sends.
  if (entity_types === null && valid_from === null && valid_to === null) return undefined;
  const types = entity_types === null ? null : Array.isArray(entity_types) && (entity_types as unknown[]).every(isText) ? (entity_types as string[]) : undefined;
  if (types === undefined || !isTimeOrNone(valid_from) || !isTimeOrNone(valid_to)) return undefined;
  const words: string[] = [];
  if (types !== null) words.push(VIEWS_WORDS.types(types));
  if (valid_from !== null && valid_to !== null) words.push(VIEWS_WORDS.fromTo(dayOf(valid_from), dayOf(valid_to)));
  else if (valid_from !== null) words.push(VIEWS_WORDS.from(dayOf(valid_from)));
  else if (valid_to !== null) words.push(VIEWS_WORDS.upTo(dayOf(valid_to)));
  return words;
}

const isWindow = (value: unknown): boolean => value === null || (isObject(value) && isTime(value["valid_from"]) && isTimeOrNone(value["valid_to"]));
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** One `CaseView`, read strictly, as a row for this reader (`me`; `undefined` where whose it is is not asked, slice GA1d); `undefined`
 * when it is not one the route sends. */
function rowOf(caseId: string, me: string | undefined, body: unknown): ViewRow | undefined {
  if (!isObject(body) || !onlyKeys(body, VIEWS_REQUIRED)) return undefined;
  const { id, case_id, name, created_by, created_at, shared, chosen, first_item, filter, window, threshold, drawing, converted_from_case, merged_load } = body;
  if (!isText(id) || !isText(case_id) || !isText(name) || !isText(created_by) || !isTime(created_at) || typeof shared !== "boolean") return undefined;
  if (!(chosen === null || isCount(chosen)) || !isTextOrNone(first_item) || !isWindow(window)) return undefined;
  if (!(threshold === null || typeof threshold === "number") || typeof drawing !== "boolean") return undefined;
  if (!isTextOrNone(converted_from_case) || !isTextOrNone(merged_load)) return undefined;
  // A view of chosen nodes or a filtered one, exactly one (`CaseViewInput`'s rule, kept by the store): never both, never neither.
  if ((chosen === null) === (filter === null)) return undefined;
  const shows: string[] = [];
  if (chosen !== null) {
    shows.push(chosen === 0 ? VIEWS_WORDS.noneSeen : chosen === 1 ? VIEWS_WORDS.oneSeen : VIEWS_WORDS.seen(chosen));
    if (first_item !== null) shows.push(VIEWS_WORDS.first(first_item));
  } else {
    const words = filterWords(filter);
    if (words === undefined) return undefined;
    shows.push(...words);
  }
  // `converted_from_case` (a retired case's id) and `merged_load` (a load's id): the route sends both to every reader of a shared view,
  // since its creator chose to share it (the owner's ruling of 28 November 2026). The row says that each is there, and neither id goes
  // into it, so no template can draw one.
  if (converted_from_case !== null) shows.push(VIEWS_WORDS.converted);
  if (merged_load !== null) shows.push(VIEWS_WORDS.merged);
  const mine = me !== undefined && created_by === me;
  return {
    id,
    href: viewHref(caseId, id),
    name,
    who: shared ? VIEWS_WORDS.shared : VIEWS_WORDS.onlyYou,
    shows,
    saved: utcStampOf(created_at),
    share: mine && !shared,
    remove: mine,
    askHref: askHref(caseId, id),
    shared,
    askAbout: askAboutHref(caseId, id),
    map: `/cases/map?case=${encodeURIComponent(caseId)}&view=${encodeURIComponent(id)}`,
  };
}

/** A view as `POST .../views` answers it (slice GA1e: *Save as a view* under an Ask & Chat answer), read with the list's own strict
 * reader: its name and its page's address; `undefined` when the body is not a `CaseView`. */
export function savedViewOf(caseId: string, body: unknown): { name: string; href: string } | undefined {
  const row = rowOf(caseId, undefined, body);
  return row === undefined ? undefined : { name: row.name, href: row.href };
}

/**
 * One view of the views route's answer, by its id, read as strictly as the part reads every view (slice GA1d: the Ask & Chat page's
 * heading and its private sentence): its name and whether it is shared. `null` when the answer holds no such view (deleted meanwhile,
 * or never the reader's to see), and `undefined` when the answer is not the route's. A view the reader may see that is not shared is
 * their own (`CaseView.shared`), so nothing here compares ids.
 */
export function viewNamed(caseId: string, views: unknown, viewId: string): { name: string; shared: boolean } | null | undefined {
  if (!Array.isArray(views)) return undefined;
  let found: { name: string; shared: boolean } | null = null;
  for (const view of views as unknown[]) {
    const row = rowOf(caseId, undefined, view);
    if (row === undefined) return undefined;
    if (row.id === viewId) found = { name: row.name, shared: row.shared };
  }
  return found;
}

/** The reader's own principal id from `GET /v1/me`; `undefined` when the body does not carry one. */
export function meOf(body: unknown): string | undefined {
  if (!isObject(body)) return undefined;
  const id = body["id"];
  return isText(id) && id !== "" ? id : undefined;
}

/** The saved views' part of a case's page, from the views route's answer and `GET /v1/me`'s; `undefined` when either is not the route's. */
export function viewsPart(caseId: string, views: unknown, me: unknown): ViewsPart | undefined {
  const reader = meOf(me);
  if (reader === undefined || !Array.isArray(views)) return undefined;
  const rows: ViewRow[] = [];
  for (const view of views as unknown[]) {
    const row = rowOf(caseId, reader, view);
    if (row === undefined) return undefined;
    rows.push(row);
  }
  return { rows, boardsHref: caseBoardsHref(caseId) };
}

// ------------------------------------------------------------------------------------------------------------- the save form

/** The save form's typed fields, by name, as the template draws them back. */
export const SAVE_FIELDS = ["name", "from-day", "from-month", "from-year", "to-day", "to-month", "to-year"] as const;
export type SaveField = (typeof SAVE_FIELDS)[number];
export type Typed = Record<SaveField, string>;

/** A problem with what was typed: its words, the field the summary links to, and the group it is said beside. */
export interface FieldProblem {
  text: string;
  href: "#view-name" | "#from-day" | "#to-day";
  beside: "view-name" | "from" | "to";
}

export interface SaveForm {
  typed: Typed;
  problems: FieldProblem[];
  /** Each group's problem, said beside its field (one at most: no two of a group's problems can both hold). */
  beside: Partial<Record<FieldProblem["beside"], string>>;
}

/** What a valid form sends (`CaseViewInput`): the name and a filter holding the window's ends that were given, nothing else. */
export interface SaveInput {
  name: string;
  filter: { valid_from?: string; valid_to?: string };
}

const pad = (n: number, width = 2): string => String(n).padStart(width, "0");

/** A date typed as day, month and year: `null` for none typed, `undefined` for one that is not a real date, else the day in UTC. */
function dateOf(day: string, month: string, year: string): { y: number; m: number; d: number } | null | undefined {
  const parts = [day.trim(), month.trim(), year.trim()];
  if (parts.every((p) => p === "")) return null;
  if (!/^\d{1,2}$/.test(parts[0] as string) || !/^\d{1,2}$/.test(parts[1] as string) || !/^\d{4}$/.test(parts[2] as string)) return undefined;
  const [d, m, y] = parts.map(Number) as [number, number, number];
  const at = new Date(Date.UTC(y, m - 1, d));
  if (y < 1000 || at.getUTCFullYear() !== y || at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return undefined;
  return { y, m, d };
}

/** The form as typed, checked: what is wrong with it against its fields, and, when nothing is, what it sends. */
export function readSaveForm(fields: Record<string, string>): { form: SaveForm; input: SaveInput | undefined } {
  const typed = Object.fromEntries(SAVE_FIELDS.map((field) => [field, fields[field] ?? ""])) as Typed;
  const problems: FieldProblem[] = [];
  const name = typed.name.trim();
  if (name === "") problems.push({ text: VIEWS_WORDS.noName, href: "#view-name", beside: "view-name" });
  // Counted in characters (code points), as `CaseViewInput`'s `max_length` counts them, not in UTF-16 units.
  else if ([...name].length > 200) problems.push({ text: VIEWS_WORDS.longName, href: "#view-name", beside: "view-name" });
  const from = dateOf(typed["from-day"], typed["from-month"], typed["from-year"]);
  const to = dateOf(typed["to-day"], typed["to-month"], typed["to-year"]);
  if (from === undefined) problems.push({ text: VIEWS_WORDS.badStart, href: "#from-day", beside: "from" });
  if (to === undefined) problems.push({ text: VIEWS_WORDS.badEnd, href: "#to-day", beside: "to" });
  if (from === null && to === null) problems.push({ text: VIEWS_WORDS.noDate, href: "#from-day", beside: "from" });
  const start = from ? `${pad(from.y, 4)}-${pad(from.m)}-${pad(from.d)}T00:00:00Z` : undefined;
  const end = to ? `${pad(to.y, 4)}-${pad(to.m)}-${pad(to.d)}T23:59:59Z` : undefined;
  if (start !== undefined && end !== undefined && start > end) problems.push({ text: VIEWS_WORDS.endsBefore, href: "#to-day", beside: "to" });
  const beside: SaveForm["beside"] = {};
  for (const problem of problems) beside[problem.beside] = problem.text;
  const form = { typed, problems, beside };
  if (problems.length > 0) return { form, input: undefined };
  return { form, input: { name, filter: { ...(start === undefined ? {} : { valid_from: start }), ...(end === undefined ? {} : { valid_to: end }) } } };
}

/** An empty form, for a page drawn with no form posted. */
export const emptyForm = (): SaveForm => ({ typed: Object.fromEntries(SAVE_FIELDS.map((field) => [field, ""])) as Typed, problems: [], beside: {} });
