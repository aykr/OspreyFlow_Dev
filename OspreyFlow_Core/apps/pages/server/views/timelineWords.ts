/**
 * The timeline page's words and the views it is drawn from (slice GG3c; ADR-152 decisions 5, 6, 8 and 12; FUNCTIONS row
 * `timeline-playback`; scenario TL). Nothing here is a call or a right: a word, or a function from what the Conduit answered to what the
 * template draws.
 *
 * **The strict reader.** A body is read field by field against the routes' models, `Histogram`, `HistogramBucket`, `CaseEvents` and
 * `CaseEventHolder` (`packages/schemas/analytics.py`). Every field the route sends (`REQUIRED`; FastAPI sends a field's default too) must
 * be there, of its type; a body missing one, with one of another shape, of another bucketing than the one asked, with its periods out of
 * the route's order (`GROUP BY bucket ORDER BY bucket`) or with a total that is not its periods' sum is not a view (`undefined`), said as
 * "could not be read", never as an empty chart or table (rule 2).
 * **The field census.** `CENSUS` names, for each model, the fields the page draws and the fields it leaves out; Scenario TL's "Left out,
 * by field name" sentence names the same, and `tests/glass_trees/test_govuk_timeline_scenario.py` holds both to the models' own fields.
 *
 * **Every figure is the route's.** The route counts as the reader (rule 3) and sends only the periods that hold an event; the page draws
 * each period it is sent, in the order sent, and adds up nothing but a day's row of the weekday and hour grid and that day's share of the
 * route's own total. It fills no empty period with a zero row (the grid's table has a cell for every hour of the week, and an hour the
 * route sent no count for is one that holds no event). Nothing is removed, sorted or cut (decision 5, rule 2).
 *
 * **The charts are plain SVG with classes** (`spec/02` section 2.0f). Over time, one upright bar a period on a time axis from the first
 * period's start to the last one's end: its place and width from its own start and end, its height in proportion to the largest count,
 * so a gap between periods is a gap. By weekday and hour, a 7 × 24 grid of cells, each with a class from a fixed five-step scale of the
 * largest cell (`--0` for none). A class cannot say where a bar is or how tall, and a `style` attribute is refused (decision 8), so that is
 * the geometry attributes of its `rect`. Each bar and cell has its words in its own `title`; the table that follows says the same.
 *
 * **Times are UTC**, as the route counts them; a day and a month are written by hand, not by Intl, so they are the same on every engine.
 * Plain words, British English.
 */
import type { EventsElsewhereParts } from "@ospreyflow/glass-shared";

import { typeWords } from "./entityTypeWords.js";

/** The bucketings `HistogramBucketing` has (`test_govuk_timeline_scenario.py` holds this list to the model's). The page asks for each:
 * the count over time, the grid, and (FC6 part 4) the kinds' counts; an answer of another than the one asked is not the route's. */
export const BUCKETINGS = ["fixed_interval", "weekday_hour", "categorical"] as const;
type Bucketing = (typeof BUCKETINGS)[number];

/** Each model the page reads: the fields it draws and the fields it leaves out (Scenario TL names the same). */
export const CENSUS = {
  Histogram: { drawn: ["bucketing", "buckets", "total"], left: [] },
  HistogramBucket: { drawn: ["start", "end", "weekday", "hour", "label", "count"], left: [] },
  CaseEvents: { drawn: ["has_events", "held_by"], left: [] },
  CaseEventHolder: { drawn: ["investigation_id", "name"], left: [] },
  CaseEventPage: { drawn: ["total", "events"], left: [] },
  CaseEventRow: { drawn: ["event_id", "edge_type", "occurred_at", "source", "target"], left: [] },
  CaseEventEnd: { drawn: ["id", "label"], left: [] },
} as const;

type Model = keyof typeof CENSUS;

/** Every field each model sends: the strict reader asks for each one. */
export const REQUIRED = Object.fromEntries(Object.entries(CENSUS).map(([model, { drawn, left }]) => [model, [...drawn, ...left]])) as Record<Model, string[]>;

/** The periods the count over time is asked in, in order: a day, then 7, 30 and 365 days, each asked only while the answer before it
 * has more than `MOST_PERIODS` (an hour is asked instead when every event is on one day). */
export const DAY_SECONDS = 86_400;
export const HOUR_SECONDS = 3_600;
export const COARSER = [7 * DAY_SECONDS, 30 * DAY_SECONDS, 365 * DAY_SECONDS] as const;
export const MOST_PERIODS = 400;
/** R208 (TL39; the visual sweep's F06b): past this many periods with events by the day, the page asks again by 7 days, the route's own
 * coarser step (and on by 30 and 365 past `MOST_PERIODS`, as before). */
export const WEEKLY_PAST = 60;
/** R208 (TL40): the count over time's table shows this many periods a page; every bar is drawn on every page. */
export const PERIODS_A_PAGE = 26;

/**
 * R208 (TL40): the table's page `page` (from 1) of `rows`, 26 a page, with which rows it holds of how many, and how many pages there are;
 * `undefined` for a page past the last. The one cut the page makes of what the route sent (spec/02 section 2.0f, scenario TL): its pages
 * together are every row, in the route's order, and the chart beside it draws every bar on every page. With none, one empty page.
 */
export function pageOfPeriods<T>(rows: readonly T[], page: number): { rows: T[]; first: number; last: number; of: number; pages: number } | undefined {
  const pages = Math.max(1, Math.ceil(rows.length / PERIODS_A_PAGE));
  if (page > pages) return undefined;
  const from = (page - 1) * PERIODS_A_PAGE;
  const shown = rows.slice(from, from + PERIODS_A_PAGE);
  return { rows: shown, first: shown.length === 0 ? 0 : from + 1, last: from + shown.length, of: rows.length, pages };
}

// The count over time's chart, in its own units.
export const PLOT_LEFT = 40;
export const PLOT_WIDTH = 640;
/** The tallest a bar is drawn: the largest count is this tall and the rest are in proportion. */
export const TALLEST = 160;
/** Where the bars stand. */
export const BAR_BASE = 180;
const DENSITY_VIEW = `0 0 ${PLOT_LEFT * 2 + PLOT_WIDTH} ${BAR_BASE + 28}`;

// The weekday and hour grid's chart.
const GRID_LEFT = 84;
const GRID_TOP = 24;
const CELL = 20;
const CELL_DRAWN = 18;
const GRID_VIEW = `0 0 ${GRID_LEFT + 24 * CELL + 8} ${GRID_TOP + 7 * CELL + 8}`;
/** The steps of the grid's scale: a cell with no event is step 0, the others 1 to 5 by their share of the largest cell. */
export const GRID_STEPS = 5;

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

export const TIMELINE_WORDS = {
  title: "The case's timeline",
  /** The page's own leaf in Where you are, after the case (the final prototype: "Analyse networks › ‹case› › Timeline"). */
  whereHere: "Timeline",
  views: "Show the timeline",
  overTime: "Over time",
  byWeek: "By weekday and hour",
  // REQ-058: no tool named on the screen.
  utc: "Times are in UTC.",
  densityHeading: "Events over time",
  byDay: "Counted by the day.",
  byHour: "Counted by the hour.",
  byPeriod: (days: number, first: string): string => `Counted in ${days}-day periods, from ${first}.`,
  total: (n: number): string => `${formatNumber(n)} ${n === 1 ? "event" : "events"} in all.`,
  notListed: "Periods with no events are not listed.",
  densityCaption: "Events in each period",
  periodColumns: ["Period", "Events"],
  tableFollows: "The table that follows gives the same figures.",
  gridHeading: "Events by weekday and hour",
  gridCaption: "Events by weekday and hour, in UTC",
  gridDesc: "Each cell is an hour of a day of the week, darker for more events.",
  gridColumns: ["Day", ...HOURS, "Total", "Share of all events"],
  events: (n: number): string => `${formatNumber(n)} ${n === 1 ? "event" : "events"}`,
  noEvents: "This case has no dated events.",
  // REQ-040: the next step for a case with no dated events: its events come from the data loaded for it.
  noEventsNext: "Load data for this case",
  /** R109: said in the link's place to a person whose rights do not open Load data ("dataset level features are for the data
   * engineers"). */
  loadByEngineer: "A data engineer loads data for this case in Load data.",
  // REQ-044: what a person without the right to investigate was doing.
  rightDoing: "see a case's timeline",
  unreadable: "This timeline could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  toCase: "Back to the case",
  back: "Back to Home",
  // GG3h: the window of dates, a GET form of two plain dates.
  windowHeading: "Show a window of dates",
  windowFrom: "From",
  windowTo: "To",
  windowShow: "Show",
  windowHint: "Each as a year, a month and a day, for example 2026-03-03. The window takes in the whole of its last day.",
  windowWhole: "Show the whole case",
  // REQ-058: "Light" was the graph tool's own word for it; the link says what it does.
  windowLight: "Show these dates on the graph",
  windowSaid: (from: string, to: string): string => `From ${from} to ${to}`,
  windowProblem: "There is a problem with the window",
  windowReversed: "The window ends before it starts.",
  windowBadDate: "A date of the window is not a date. Give each as a day, a month and a year.",
  windowOneEnd: "Give both dates of the window, or neither.",
  noEventsInWindow: "There are no dated events in this window.",
  // FC6 part 2 (R100; the final prototype's timeline screen): the List view, this week, and choosing an event.
  list: "List",
  listCaption: "Events, newest first",
  listColumns: ["When (UTC)", "Kind", "What happened"],
  showing: (first: number, last: number, total: number): string => `Showing ${formatNumber(first)} to ${formatNumber(last)} of ${formatNumber(total)} ${total === 1 ? "event" : "events"}.`,
  pages: "Pages of events",
  // R208 (TL40): the count over time's table, past 26 periods, a page at a time.
  periodPages: "Pages of the periods",
  periodsShowing: (first: number, last: number, total: number): string =>
    `Showing ${total === 1 ? "period" : "periods"} ${formatNumber(first)} to ${formatNumber(last)} of ${formatNumber(total)}.`,
  previousPage: "Previous page",
  nextPage: "Next page",
  weeks: "Weeks",
  previousWeek: "Previous week",
  nextWeek: "Next week",
  thisWeek: (n: number): string => `${formatNumber(n)} ${n === 1 ? "event" : "events"} this week`,
  nothingThisWeek: "Nothing happened this week",
  weekByWeek: "Show one week at a time",
  what: (source: string, target: string): string => `${source} to ${target}`,
  eventLine: (kind: string, when: string): string => `${kind} · ${when}`,
  eventItems: "Items:",
  showOnGraph: "Show on the graph",
  // FC6 part 4 (the final prototype's Kinds of event and Only events with): the kinds' form and the item.
  kindsHeading: "Kinds of event",
  kindsLegend: "Show events of these kinds",
  kindsShow: "Show these kinds",
  kindsAll: "Show every kind",
  kindCount: (kind: string, n: number): string => `${kind} (${formatNumber(n)})`,
  itemHeading: "Only events with",
  itemAny: "Show events with any item",
  onlyWith: (name: string): string => `Only events with ${name}`,
  noEventsNarrowed: "No events match the kinds and item chosen.",
  // Review3's M1: more than twenty kinds chosen at the form is said there, never the page of a path nothing serves.
  kindsTooMany: "Choose at most twenty kinds, or show every kind",
  kindsProblem: "There is a problem with the kinds chosen",
  // Review3's S2: an item the route's event names at neither end (a node a successor replaced) is said so, never "could not be read".
  itemChosen: "the item chosen",
  // FC6 part 5 (R135 (a)): Save as a trend, said plainly.
  trendHeading: "Save as a trend",
  trendTitle: "The trend's title",
  trendSave: "Save as a trend",
  trendTitleOf: (kinds: string): string => `${kinds} by week`,
  trendTitleLong: "Kinds of event by week",
  trendWhat: (kinds: string, weeks: number): string =>
    `This saves the kinds shown here, ${kinds}, counted by week and split by kind, over the last ${weeks} ${weeks === 1 ? "week" : "weeks"} counted back from the day the trend is opened.`,
  trendWindow: (from: string, to: string): string => `That is the length of this window, from ${from} to ${to}: the trend keeps the length, not the dates.`,
  trendSpan: (from: string, to: string): string => `That is the length of the events shown here, from ${from} to ${to}: the trend keeps the length, not the dates.`,
  trendMost: "A trend counts back at most 104 weeks.",
  trendItem: (name: string): string => `It counts every event of these kinds, not only those with ${name}: a trend does not keep an item.`,
  trendNeedsTime: "To save these kinds as a trend, show them over time or in a window of dates: a trend counts back over a length of time.",
  trendTooMany: "Choose at most twelve kinds to save as a trend: a trend counts at most twelve.",
  // FC6 S1 (REQ-044): the trends page's save asks run_analysis; anyone else is told so in place of the form, before any work.
  trendNeedsRight: "Saving a trend needs the right to run analysis, which you do not hold.",
  // FC6 part 3 (the final prototype's Play and Speed): shown only by the timeline module; with scripts off, Show one week at a time and
  // each week's Previous week and Next week do what Play does.
  playerHeading: "Play week by week",
  speedLegend: "Speed",
  speeds: [
    { value: "2000", text: "Slow: a week every 2 seconds" },
    { value: "1000", text: "Normal: a week a second" },
    { value: "400", text: "Fast: a week every 0.4 seconds" },
  ],
  /** The module's words for its button and its live line ("Playing · From … to … · 5 events this week"). */
  play: {
    play: "Play",
    stop: "Stop",
    playing: "Playing",
    stopped: "Stopped",
    finished: "Played to the last week",
    failed: "The next week could not be shown, so play has stopped.",
  },
} as const;

// ------------------------------------------------------------------------------------------------ words for a moment

/** A number as the page says it: "1,826". Written by hand, so it is the same on every engine. */
export function formatNumber(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * A moment as the Conduit sends it. `HistogramBucket.start` is a `datetime` with its zone (`datetime.fromtimestamp(…, tz=UTC)`), sent as
 * `…Z` or `…+00:00`; one with no offset is read as UTC, the Conduit's, whatever the server's own zone.
 */
function dateOf(iso: string): Date {
  return new Date(/T\d\d:\d\d/.test(iso) && !/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(iso) ? `${iso}Z` : iso);
}

/** A day: "Thursday 1 January 2026". */
function dayWords(at: Date): string {
  return `${WEEKDAYS[(at.getUTCDay() + 6) % 7] ?? ""} ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()] ?? ""} ${at.getUTCFullYear()}`;
}
const hourWords = (at: Date): string => `${String(at.getUTCHours()).padStart(2, "0")}:00`;
/** When an event happened: "Monday 2 March 2026, 08:05". */
export const whenWords = (at: Date): string => `${dayWords(at)}, ${String(at.getUTCHours()).padStart(2, "0")}:${String(at.getUTCMinutes()).padStart(2, "0")}`;

/** A period as its row says it, from its own start and end as the route sends them: a day, an hour of a day, or its first and last day. */
function periodWords(start: Date, end: Date): string {
  const seconds = (end.getTime() - start.getTime()) / 1000;
  if (seconds < DAY_SECONDS) return `${dayWords(start)}, ${hourWords(start)} to ${hourWords(end)}`;
  if (seconds === DAY_SECONDS) return dayWords(start);
  return `${dayWords(start)} to ${dayWords(new Date(end.getTime() - DAY_SECONDS * 1000))}`;
}

// ------------------------------------------------------------------------------------------------ the strict reader

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isTextOrNull = (value: unknown): value is string | null => value === null || isText(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isTime = (value: unknown): value is string => isText(value) && !Number.isNaN(dateOf(value).getTime());
const isWithin = (value: unknown, most: number): value is number => isCount(value) && value <= most;
const isBucketing = (value: unknown): value is Bucketing => BUCKETINGS.some((one) => one === value);

export interface Period {
  start: Date;
  end: Date;
  count: number;
}
export interface Cell {
  weekday: number;
  hour: number;
  count: number;
}

/** `Histogram` as a count over time, read strictly; `undefined` when the body is not the route's answer to a `fixed_interval` ask. */
export function periodsOf(body: unknown): { periods: Period[]; total: number } | undefined {
  if (!isObject(body)) return undefined;
  const { bucketing, buckets, total } = body;
  if (!isBucketing(bucketing) || bucketing !== "fixed_interval" || !Array.isArray(buckets) || !isCount(total)) return undefined;
  const periods: Period[] = [];
  let sum = 0;
  for (const item of buckets as unknown[]) {
    if (!isObject(item)) return undefined;
    const { start, end, weekday, hour, label, count } = item;
    if (!isTime(start) || !isTime(end) || weekday !== null || hour !== null || !isTextOrNull(label) || !isCount(count)) return undefined;
    const period = { start: dateOf(start), end: dateOf(end), count };
    const before = periods[periods.length - 1];
    // A period that ends where it starts, or starts before the last one ended: not the route's.
    if (period.end <= period.start || (before !== undefined && period.start < before.end)) return undefined;
    periods.push(period);
    sum += count;
  }
  return sum === total ? { periods, total } : undefined;
}

/** `Histogram` as the weekday and hour grid, read strictly; `undefined` when the body is not the route's answer to a `weekday_hour` ask. */
export function cellsOf(body: unknown): { cells: Cell[]; total: number } | undefined {
  if (!isObject(body)) return undefined;
  const { bucketing, buckets, total } = body;
  if (!isBucketing(bucketing) || bucketing !== "weekday_hour" || !Array.isArray(buckets) || !isCount(total)) return undefined;
  const cells: Cell[] = [];
  let sum = 0;
  let last = -1;
  for (const item of buckets as unknown[]) {
    if (!isObject(item)) return undefined;
    const { start, end, weekday, hour, label, count } = item;
    if (start !== null || end !== null || !isWithin(weekday, 6) || !isWithin(hour, 23) || !isTextOrNull(label) || !isCount(count)) return undefined;
    // In the route's order, each cell once.
    if (weekday * 24 + hour <= last) return undefined;
    last = weekday * 24 + hour;
    cells.push({ weekday, hour, count });
    sum += count;
  }
  return sum === total ? { cells, total } : undefined;
}

/** `CaseEvents`, read strictly; `undefined` when the body is not the route's. */
/** FC6 part 4: `Histogram` as the kinds' counts, read strictly; `undefined` when the body is not the route's answer to a `categorical`
 * ask by `edge_type`: each bucket its `label` alone set, a count, and `total` their sum. In the route's order. */
export function kindsOf(body: unknown): { kinds: { label: string; count: number }[]; total: number } | undefined {
  if (!isObject(body)) return undefined;
  const { bucketing, buckets, total } = body;
  if (!isBucketing(bucketing) || bucketing !== "categorical" || !Array.isArray(buckets) || !isCount(total)) return undefined;
  const kinds: { label: string; count: number }[] = [];
  let sum = 0;
  for (const item of buckets as unknown[]) {
    if (!isObject(item)) return undefined;
    const { start, end, weekday, hour, label, count } = item;
    if (start !== null || end !== null || weekday !== null || hour !== null || !isText(label) || !isCount(count)) return undefined;
    kinds.push({ label, count });
    sum += count;
  }
  return sum === total ? { kinds, total } : undefined;
}

export function holdersOf(body: unknown): { has_events: boolean; held_by: { investigation_id: string; name: string | null }[] } | undefined {
  if (!isObject(body)) return undefined;
  const { has_events, held_by } = body;
  if (typeof has_events !== "boolean" || !Array.isArray(held_by)) return undefined;
  const read: { investigation_id: string; name: string | null }[] = [];
  for (const item of held_by as unknown[]) {
    if (!isObject(item)) return undefined;
    const { investigation_id, name } = item;
    if (!isText(investigation_id) || !isTextOrNull(name)) return undefined;
    read.push({ investigation_id, name });
  }
  return { has_events, held_by: read };
}

/** One event as `CaseEventRow` sends it. */
export interface CaseEvent {
  id: string;
  kind: string;
  at: Date;
  source: { id: string; label: string };
  target: { id: string; label: string };
}

const endOf = (value: unknown): { id: string; label: string } | undefined => {
  if (!isObject(value)) return undefined;
  const { id, label } = value;
  return isText(id) && isText(label) ? { id, label } : undefined;
};

/**
 * `CaseEventPage`, read strictly, for a read of at most `limit` from `offset`; `undefined` when the body is not the route's: a field
 * missing or of another shape, more events than asked, or a total that cannot hold the events sent (rule 2: never drawn as fewer).
 */
export function eventsOf(body: unknown, offset: number, limit: number): { total: number; events: CaseEvent[] } | undefined {
  if (!isObject(body)) return undefined;
  const { total, events } = body;
  // A page past the last is sent empty, with the total: that is the route's (the page answers it as nothing there).
  if (!isCount(total) || !Array.isArray(events) || events.length > limit || (events.length > 0 && offset + events.length > total)) return undefined;
  const read: CaseEvent[] = [];
  for (const item of events as unknown[]) {
    if (!isObject(item)) return undefined;
    const { event_id, edge_type, occurred_at, source, target } = item;
    const from = endOf(source);
    const to = endOf(target);
    if (!isText(event_id) || !isText(edge_type) || !isTime(occurred_at) || from === undefined || to === undefined) return undefined;
    read.push({ id: event_id, kind: edge_type, at: dateOf(occurred_at), source: from, target: to });
  }
  return { total, events: read };
}

// ------------------------------------------------------------------------------------------------ the views

export type TimelineChoice = "time" | "week" | "list";

/** FC6 part 4: what narrows the page's events besides the window: the kinds chosen (none is every kind) and an item (`null`, any). */
export interface Narrow {
  kinds: readonly string[];
  item: string | null;
}
export const NOT_NARROWED: Narrow = { kinds: [], item: null };
/** Whether anything narrows the events (a view with nothing in it then says so, and asks no holders). */
export const isNarrowed = (narrow: Narrow): boolean => narrow.kinds.length > 0 || narrow.item !== null;

/** The address of the page, of a case and a view (GR1a's query form). A view's address keeps the window (GG3h) and the kinds and the item
 * (FC6 part 4), so a reader moving between the views, the weeks or Play keeps what they chose. */
export const timelineHref = (caseId: string, view: TimelineChoice, window: DateWindow | null = null, extra: { page?: number; event?: string; narrow?: Narrow } = {}): string =>
  `/cases/timeline?case=${encodeURIComponent(caseId)}&view=${view}${window ? `&from=${window.from}&to=${window.to}` : ""}${narrowQuery(extra.narrow ?? NOT_NARROWED)}${extra.page === undefined ? "" : `&page=${extra.page}`}${extra.event === undefined ? "" : `&event=${encodeURIComponent(extra.event)}`}`;

/** The kinds and the item as the address carries them: `&kind=…` each, then `&item=…`. */
const narrowQuery = (narrow: Narrow): string =>
  `${narrow.kinds.map((kind) => `&kind=${encodeURIComponent(kind)}`).join("")}${narrow.item === null ? "" : `&item=${encodeURIComponent(narrow.item)}`}`;

/** The filter fields the kinds and the item add to a read: `edge_types` and `node_ids`, each only when chosen. */
export const narrowFilter = (narrow: Narrow): Record<string, string[]> => ({
  ...(narrow.kinds.length > 0 ? { edge_types: [...narrow.kinds] } : {}),
  ...(narrow.item === null ? {} : { node_ids: [narrow.item] }),
});

/** The hidden fields a form carries so it keeps the kinds and the item. */
export const narrowFields = (narrow: Narrow, keep: { kinds: boolean; item: boolean }): { name: string; value: string }[] => [
  ...(keep.kinds ? narrow.kinds.map((kind) => ({ name: "kind", value: kind })) : []),
  ...(keep.item && narrow.item !== null ? [{ name: "item", value: narrow.item }] : []),
];

/** The kinds' form: a box a kind the route counted, in its order, each with its count, all ticked when none is chosen; a kind chosen that
 * the route did not count is drawn ticked at 0 (the reader's own word, so it tells nothing), so it can be unticked. With kinds chosen, the
 * way back to every kind. `undefined` when there is no kind to draw. */
export interface KindsPanel {
  boxes: { value: string; text: string; checked: boolean }[];
  fields: { name: string; value: string }[];
  all?: string;
  /** Review3's M1: the refusal said at the form, when more than twenty kinds were chosen there. */
  refused?: string;
}
export function kindsPanel(caseId: string, view: TimelineChoice, window: DateWindow | null, narrow: Narrow, counted: { label: string; count: number }[]): KindsPanel | undefined {
  const chosen = new Set(narrow.kinds);
  const boxes = counted.map((k) => ({ value: k.label, text: TIMELINE_WORDS.kindCount(typeWords(k.label), k.count), checked: chosen.size === 0 || chosen.has(k.label) }));
  const seen = new Set(counted.map((k) => k.label));
  for (const kind of narrow.kinds) if (!seen.has(kind)) boxes.push({ value: kind, text: TIMELINE_WORDS.kindCount(typeWords(kind), 0), checked: true });
  if (boxes.length === 0) return undefined;
  return {
    boxes,
    fields: [
      { name: "case", value: caseId },
      { name: "view", value: view },
      ...(window ? [{ name: "from", value: window.from }, { name: "to", value: window.to }] : []),
      ...narrowFields(narrow, { kinds: false, item: true }),
      // Review3's M1: the form says it is the form, so every box ticked is no narrowing and more than twenty is said in words.
      { name: "choose", value: "kinds" },
    ],
    ...(narrow.kinds.length > 0 ? { all: timelineHref(caseId, view, window, { narrow: { kinds: [], item: narrow.item } }) } : {}),
  };
}

/** FC6 part 5 (R135 (a)): the most kinds and weeks a trend holds (`TrendDefinitionInput`: `event_types` at most 12, `weeks` 1 to 104). */
export const TREND_MOST_KINDS = 12;
export const TREND_MOST_WEEKS = 104;

/** The trends page's own save (`/reports/trends`, `action=save`), as hidden fields: the kinds counted by week, split by kind, over
 * `weeks` counted back from now. The title is the reader's, beside them. TB33 posts exactly these to the trends page. */
export function trendFormFields(kinds: readonly string[], weeks: number): { name: string; value: string }[] {
  return [
    { name: "action", value: "save" },
    { name: "source", value: "events" },
    ...kinds.map((kind) => ({ name: "types", value: kind })),
    { name: "measure", value: "count" },
    { name: "interval", value: "week" },
    { name: "weeks", value: String(weeks) },
    { name: "group_by", value: "event_type" },
  ];
}

/** Save as a trend: what it saves, said plainly, and the form; or only the words, where the page has no length or too many kinds. */
export interface TrendSave {
  said: string[];
  action?: string;
  fields?: { name: string; value: string }[];
  title?: string;
}

/** Names in words: "Called", "Called and Met", "Called, Met and Visited". */
function listWords(names: readonly string[]): string {
  let said = "";
  names.forEach((name, i) => {
    said += i === 0 ? name : i === names.length - 1 ? ` and ${name}` : `, ${name}`;
  });
  return said;
}

/** The days a span holds, both ends included. */
const daysOf = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** R135 (a): the kinds shown (those chosen, or every kind counted), by week, over the length of the window (or, with none, of the events
 * shown, from the count's first day to its last), counted back from the day the trend is opened. */
export function trendSave(caseId: string, window: DateWindow | null, span: DateWindow | undefined, narrow: Narrow, counted: readonly { label: string }[], itemName: string | undefined, mayRun = true): TrendSave {
  // FC6 S1: a reader without run_analysis is told the right alone: no form, and nothing of what a save they cannot make would hold.
  if (!mayRun) return { said: [TIMELINE_WORDS.trendNeedsRight] };
  const kinds = narrow.kinds.length > 0 ? [...narrow.kinds] : counted.map((k) => k.label);
  const length = window ?? span;
  if (kinds.length > TREND_MOST_KINDS) return { said: [TIMELINE_WORDS.trendTooMany] };
  if (length === undefined) return { said: [TIMELINE_WORDS.trendNeedsTime] };
  const days = daysOf(length.from, length.to);
  const weeks = Math.min(Math.max(Math.ceil(days / 7), 1), TREND_MOST_WEEKS);
  const named = listWords(kinds.map(typeWords));
  const title = TIMELINE_WORDS.trendTitleOf(named);
  return {
    said: [
      TIMELINE_WORDS.trendWhat(named, weeks),
      (window ? TIMELINE_WORDS.trendWindow : TIMELINE_WORDS.trendSpan)(dateWords(length.from), dateWords(length.to)),
      ...(Math.ceil(days / 7) > TREND_MOST_WEEKS ? [TIMELINE_WORDS.trendMost] : []),
      ...(itemName === undefined ? [] : [TIMELINE_WORDS.trendItem(itemName)]),
    ],
    action: `/reports/trends?case=${encodeURIComponent(caseId)}`,
    fields: trendFormFields(kinds, weeks),
    title: title.length <= 120 ? title : TIMELINE_WORDS.trendTitleLong,
  };
}

/** The item chosen: its name as the route names it for the reader, and the way back to any item. */
export interface ItemPanel {
  name: string;
  any: string;
}

/** The events a page of the List view holds. */
export const PAGE_SIZE = 50;

/** A plain date `days` after another. */
export const plusDays = (date: string, days: number): string => isoDay(new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000));

/** Whether a window is one week: seven whole days. */
export const isWeek = (window: DateWindow): boolean => plusDays(window.from, 6) === window.to;

/** A window of whole days, `from` to `to` as plain dates (`YYYY-MM-DD`), both included. */
export interface DateWindow {
  from: string;
  to: string;
}

const PLAIN_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A moment's day as a plain date, `YYYY-MM-DD`, in UTC. */
const isoDay = (at: Date): string => `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, "0")}-${String(at.getUTCDate()).padStart(2, "0")}`;

/** A plain date that is a real day, or `undefined`. */
export function plainDate(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const m = PLAIN_DATE.exec(value);
  if (!m) return undefined;
  const at = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return isoDay(at) === value ? value : undefined;
}

/**
 * The window an address asks for (both or neither, each once, each a real day, not reversed), `null` for none, or the sentence that
 * refuses it. Shared by the timeline and the live graph, which read it alike (GG3h question 2 (a)).
 */
export function windowOf(from: unknown, to: unknown): DateWindow | null | { refused: string } {
  if (from === undefined && to === undefined) return null;
  if (from === undefined || to === undefined) return { refused: TIMELINE_WORDS.windowOneEnd };
  const f = plainDate(from);
  const t = plainDate(to);
  if (f === undefined || t === undefined) return { refused: TIMELINE_WORDS.windowBadDate };
  if (f > t) return { refused: TIMELINE_WORDS.windowReversed };
  return { from: f, to: t };
}

/** The window as `EventFilter.window` takes it: its first day's start to the start of the day after its last, so the last day is whole. */
export function intervalOf(window: DateWindow): { valid_from: string; valid_to: string } {
  const next = isoDay(new Date(Date.parse(`${window.to}T00:00:00Z`) + 86_400_000));
  return { valid_from: `${window.from}T00:00:00Z`, valid_to: `${next}T00:00:00Z` };
}

/**
 * The window's field a refusal is about, for the error summary's link and the field's own message (REQ-008): the end missing, the first
 * end that is not a date, or, for a window that ends before it starts, its end.
 */
export function windowField(from: unknown, to: unknown, refused: string): "from" | "to" {
  if (refused === TIMELINE_WORDS.windowOneEnd) return from === undefined ? "from" : "to";
  if (refused === TIMELINE_WORDS.windowBadDate) return typeof from === "string" && plainDate(from) !== undefined ? "to" : "from";
  return "to";
}

/** A plain date in words: "3 March 2026". */
export function dateWords(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${d} ${months[m - 1]} ${y}`;
}
/** GR1a's page of a case. */
export const caseHref = (caseId: string): string => `/cases?case=${encodeURIComponent(caseId)}`;
/** Where another case is opened from here, its graph (R54); `caseHref` stays the way back to this case's own page. */
export const caseGraphHref = (caseId: string): string => `/cases/graph?case=${encodeURIComponent(caseId)}`;

interface Chart {
  title: string;
  desc: string;
  viewBox: string;
}
interface Bar {
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
}
interface GridCell {
  x: number;
  y: number;
  step: number;
  title: string;
}

export type Body =
  | {
      kind: "density";
      firstDay: string;
      lastDay: string;
      counted: string;
      total: string;
      chart: Chart & { bars: Bar[]; first: string; last: string; axisY: number; axisRight: number };
      rows: { head: string; cells: string[] }[];
      /** R208 (TL40): past 26 periods, which rows this page of the table holds, and the pages either side. */
      showing?: string;
      previous?: string;
      next?: string;
    }
  | { kind: "grid"; total: string; chart: Chart & { cells: GridCell[]; days: { text: string; y: number }[]; hours: { text: string; x: number }[] }; rows: { head: string; cells: string[] }[] }
  | { kind: "none"; sentence: string }
  | { kind: "elsewhere"; lead: string; cases: { name: string; href: string; after: string }[] }
  | { kind: "list"; showing: string; rows: EventRow[]; previous?: string; next?: string };

/** An event as a row or a line of the page: when, its kind in words, its two ends, and the address that chooses it. */
export interface EventRow {
  when: string;
  kind: string;
  what: string;
  href: string;
}

/** This week: the count said, the week's events (the List view holds them itself), and the ways to the weeks either side. */
export interface WeekPanel {
  heading: string;
  lines: EventRow[];
  showing?: string;
  next?: string;
  previousWeek: string;
  nextWeek: string;
}

/** A chosen event: what happened, its kind and when, each item a link to it on the graph, and the graph with both. */
export interface EventPanel {
  heading: string;
  line: string;
  items: { text: string; href: string }[];
  /** FC6 part 4: each item's own events, as the item chosen. */
  only: { text: string; href: string }[];
  onGraph: string;
}

export interface TimelineView {
  kind: "timeline";
  views: { text: string; href: string | null }[];
  body: Body;
  caseHref: string;
  loadHref: string;
  caseId: string;
  /** FC6: this week, when the window is one; else the way to start week by week, when there is a first day to start from. */
  week?: WeekPanel;
  weekByWeek?: string;
  /** FC6 part 3: Play, where the page offers week by week: the last day to play to (the first week is `weekByWeek`). */
  play?: { end: string };
  /** FC6: the chosen event. */
  event?: EventPanel;
  /** FC6 part 4: the kinds' form, and the item chosen. */
  kinds?: KindsPanel;
  /** FC6 part 5: Save as a trend. */
  trend?: TrendSave;
  item?: ItemPanel;
  /** FC6 part 4: the window form's own hidden fields for the kinds and the item, so it keeps them. */
  keep: { name: string; value: string }[];
  /** GG3h: the window form's state: the view, the dates as asked, the window in words and its links, or the refusal. */
  window: {
    view: TimelineChoice;
    from: string;
    to: string;
    said?: string;
    whole?: string;
    light?: string;
    refused?: string;
    /** The field the refusal is about (REQ-008). */
    field?: "from" | "to";
  };
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

/** The count over time: the words for how it was counted, the chart and its table, from the periods as sent. */
export function densityBody(read: { periods: Period[]; total: number }, interval: number): Body {
  const { periods, total } = read;
  const first = periods[0] as Period;
  const t0 = first.start.getTime();
  const span = (periods[periods.length - 1] as Period).end.getTime() - t0;
  const most = Math.max(1, ...periods.map((p) => p.count));
  const rows = periods.map((p) => ({ head: periodWords(p.start, p.end), cells: [formatNumber(p.count)] }));
  const bars = periods.map((p, i): Bar => {
    const height = r2((p.count / most) * TALLEST);
    return {
      x: r2(PLOT_LEFT + ((p.start.getTime() - t0) / span) * PLOT_WIDTH),
      width: r2(((p.end.getTime() - p.start.getTime()) / span) * PLOT_WIDTH),
      y: r2(BAR_BASE - height),
      height,
      title: `${rows[i]?.head ?? ""}: ${TIMELINE_WORDS.events(p.count)}`,
    };
  });
  const counted = interval === DAY_SECONDS ? TIMELINE_WORDS.byDay : interval < DAY_SECONDS ? TIMELINE_WORDS.byHour : TIMELINE_WORDS.byPeriod(interval / DAY_SECONDS, dayWords(first.start));
  return {
    kind: "density",
    firstDay: isoDay(first.start),
    // The last period's last day: its end is the start of the day after (FC6 part 3, where Play ends).
    lastDay: isoDay(new Date((periods[periods.length - 1] as Period).end.getTime() - 1)),
    counted,
    total: TIMELINE_WORDS.total(total),
    chart: {
      title: TIMELINE_WORDS.densityHeading,
      desc: `${counted} ${TIMELINE_WORDS.tableFollows}`,
      viewBox: DENSITY_VIEW,
      bars,
      first: dayWords(first.start),
      last: dayWords(new Date((periods[periods.length - 1] as Period).end.getTime() - 1)),
      axisY: BAR_BASE + 18,
      axisRight: PLOT_LEFT + PLOT_WIDTH,
    },
    rows,
  };
}

/** The weekday and hour grid: the chart's 168 cells and the table's seven rows, Monday first, from the route's cells. */
export function gridBody(read: { cells: Cell[]; total: number }): Body {
  const grid = WEEKDAYS.map(() => HOURS.map(() => 0));
  for (const cell of read.cells) (grid[cell.weekday] as number[])[cell.hour] = cell.count;
  const most = Math.max(1, ...read.cells.map((c) => c.count));
  const cells: GridCell[] = [];
  grid.forEach((hours, d) =>
    hours.forEach((count, h) =>
      cells.push({
        x: GRID_LEFT + h * CELL,
        y: GRID_TOP + d * CELL,
        step: count === 0 ? 0 : Math.ceil((count / most) * GRID_STEPS),
        title: `${WEEKDAYS[d] ?? ""} ${HOURS[h] ?? ""} to ${HOURS[(h + 1) % 24] ?? ""}: ${TIMELINE_WORDS.events(count)}`,
      }),
    ),
  );
  const rows = grid.map((hours, d) => {
    const day = hours.reduce((a, b) => a + b, 0);
    return { head: WEEKDAYS[d] as string, cells: [...hours.map(formatNumber), formatNumber(day), `${read.total === 0 ? 0 : Math.round((day / read.total) * 100)}%`] };
  });
  return {
    kind: "grid",
    total: TIMELINE_WORDS.total(read.total),
    chart: {
      title: TIMELINE_WORDS.gridHeading,
      desc: `${TIMELINE_WORDS.gridDesc} ${TIMELINE_WORDS.tableFollows}`,
      viewBox: GRID_VIEW,
      cells,
      days: WEEKDAYS.map((text, d) => ({ text: text.substring(0, 3), y: GRID_TOP + d * CELL + 13 })),
      hours: [0, 6, 12, 18].map((h) => ({ text: HOURS[h] as string, x: GRID_LEFT + h * CELL })),
    },
    rows,
  };
}

/** An event as the page says it, with the address that chooses it on the page it is on. */
export function eventRow(e: CaseEvent, choose: (id: string) => string): EventRow {
  return { when: whenWords(e.at), kind: typeWords(e.kind), what: TIMELINE_WORDS.what(e.source.label, e.target.label), href: choose(e.id) };
}

/** The List view: a page of events as the route sent them, in its order, the total always said (rule 2), and the pages either side. */
export function listBody(read: { total: number; events: CaseEvent[] }, page: number, choose: (id: string) => string, pageHref: (n: number) => string): Body {
  const first = (page - 1) * PAGE_SIZE;
  return {
    kind: "list",
    showing: TIMELINE_WORDS.showing(first + 1, first + read.events.length, read.total),
    rows: read.events.map((e) => eventRow(e, choose)),
    ...(page > 1 ? { previous: pageHref(page - 1) } : {}),
    ...(first + read.events.length < read.total ? { next: pageHref(page + 1) } : {}),
  };
}

/** This week's panel, from the week's first page of events; `moreHref` is the List view's second page of the week. */
export function weekPanel(read: { total: number; events: CaseEvent[] }, choose: (id: string) => string, stepHref: (from: string) => string, moreHref: string, from: string): WeekPanel {
  return {
    heading: read.total === 0 ? TIMELINE_WORDS.nothingThisWeek : TIMELINE_WORDS.thisWeek(read.total),
    lines: read.events.map((e) => eventRow(e, choose)),
    ...(read.events.length < read.total ? { showing: TIMELINE_WORDS.showing(1, read.events.length, read.total), next: moreHref } : {}),
    previousWeek: stepHref(plusDays(from, -7)),
    nextWeek: stepHref(plusDays(from, 7)),
  };
}

/** The chosen event's panel; `onlyWith` is the address of an item's own events on this view (FC6 part 4). */
export function eventPanel(caseId: string, e: CaseEvent, onlyWith: (id: string) => string): EventPanel {
  const node = (id: string): string => `${caseGraphHref(caseId)}&node=${encodeURIComponent(id)}`;
  return {
    heading: TIMELINE_WORDS.what(e.source.label, e.target.label),
    line: TIMELINE_WORDS.eventLine(typeWords(e.kind), whenWords(e.at)),
    items: [e.source, e.target].map((end) => ({ text: end.label, href: node(end.id) })),
    only: [e.source, e.target].map((end) => ({ text: TIMELINE_WORDS.onlyWith(end.label), href: onlyWith(end.id) })),
    onGraph: `${caseGraphHref(caseId)}&choose=${encodeURIComponent(e.source.id)}&choose=${encodeURIComponent(e.target.id)}`,
  };
}

/** A case with no events of its own: the cases named as holding them, each a link to its case, or that it has no dated events. */
export function emptyBody(parts: EventsElsewhereParts | null): Body {
  if (parts === null) return { kind: "none", sentence: TIMELINE_WORDS.noEvents };
  return { kind: "elsewhere", lead: parts.lead, cases: parts.cases.map((c) => ({ name: c.name, href: caseGraphHref(c.investigation_id), after: c.after })) };
}

/** The page's view: the views' links (the current one not a link), the body, the way back to the case; each link keeps the window and
 * the kinds and the item (FC6 part 4). */
export function timelineView(caseId: string, choice: TimelineChoice, body: Body, window: DateWindow | null = null, narrow: Narrow = NOT_NARROWED): TimelineView {
  return {
    kind: "timeline",
    views: [
      { text: TIMELINE_WORDS.overTime, href: choice === "time" ? null : timelineHref(caseId, "time", window, { narrow }) },
      { text: TIMELINE_WORDS.byWeek, href: choice === "week" ? null : timelineHref(caseId, "week", window, { narrow }) },
      { text: TIMELINE_WORDS.list, href: choice === "list" ? null : timelineHref(caseId, "list", window, { narrow }) },
    ],
    keep: narrowFields(narrow, { kinds: true, item: true }),
    body,
    caseHref: caseHref(caseId),
    // REQ-040: where data is loaded, the next step for a case with no dated events: Load data, which is the unit's datasets' and
    // carries no case (R102, FC14).
    loadHref: "/studio",
    caseId,
    window: window
      ? {
          view: choice,
          from: window.from,
          to: window.to,
          said: TIMELINE_WORDS.windowSaid(dateWords(window.from), dateWords(window.to)),
          whole: timelineHref(caseId, choice, null, { narrow }),
          light: `/cases/graph?case=${encodeURIComponent(caseId)}&from=${window.from}&to=${window.to}`,
        }
      : { view: choice, from: "", to: "" },
  };
}
