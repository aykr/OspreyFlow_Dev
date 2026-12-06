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

/** The bucketings `HistogramBucketing` has (`test_govuk_timeline_scenario.py` holds this list to the model's). The page asks for the
 * first two; an answer of any other is not the one asked. */
export const BUCKETINGS = ["fixed_interval", "weekday_hour", "categorical"] as const;
type Bucketing = (typeof BUCKETINGS)[number];

/** Each model the page reads: the fields it draws and the fields it leaves out (Scenario TL names the same). */
export const CENSUS = {
  Histogram: { drawn: ["bucketing", "buckets", "total"], left: [] },
  HistogramBucket: { drawn: ["start", "end", "weekday", "hour", "count"], left: ["label"] },
  CaseEvents: { drawn: ["has_events", "held_by"], left: [] },
  CaseEventHolder: { drawn: ["investigation_id", "name"], left: [] },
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

// ------------------------------------------------------------------------------------------------ the views

export type TimelineChoice = "time" | "week";

/** The address of the page, of a case and a view (GR1a's query form). */
/** A view's address; with a window, it keeps the window (GG3h), so a reader moving between the views keeps their dates. */
export const timelineHref = (caseId: string, view: TimelineChoice, window: DateWindow | null = null): string =>
  `/cases/timeline?case=${encodeURIComponent(caseId)}&view=${view}${window ? `&from=${window.from}&to=${window.to}` : ""}`;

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
  | { kind: "density"; counted: string; total: string; chart: Chart & { bars: Bar[]; first: string; last: string; axisY: number; axisRight: number }; rows: { head: string; cells: string[] }[] }
  | { kind: "grid"; total: string; chart: Chart & { cells: GridCell[]; days: { text: string; y: number }[]; hours: { text: string; x: number }[] }; rows: { head: string; cells: string[] }[] }
  | { kind: "none"; sentence: string }
  | { kind: "elsewhere"; lead: string; cases: { name: string; href: string; after: string }[] };

export interface TimelineView {
  kind: "timeline";
  views: { text: string; href: string | null }[];
  body: Body;
  caseHref: string;
  loadHref: string;
  caseId: string;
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

/** A case with no events of its own: the cases named as holding them, each a link to its case, or that it has no dated events. */
export function emptyBody(parts: EventsElsewhereParts | null): Body {
  if (parts === null) return { kind: "none", sentence: TIMELINE_WORDS.noEvents };
  return { kind: "elsewhere", lead: parts.lead, cases: parts.cases.map((c) => ({ name: c.name, href: caseGraphHref(c.investigation_id), after: c.after })) };
}

/** The page's view: the two views' links (the current one not a link), the body, the way back to the case. */
export function timelineView(caseId: string, choice: TimelineChoice, body: Body, window: DateWindow | null = null): TimelineView {
  return {
    kind: "timeline",
    views: [
      { text: TIMELINE_WORDS.overTime, href: choice === "time" ? null : timelineHref(caseId, "time", window) },
      { text: TIMELINE_WORDS.byWeek, href: choice === "week" ? null : timelineHref(caseId, "week", window) },
    ],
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
          whole: timelineHref(caseId, choice),
          light: `/cases/graph?case=${encodeURIComponent(caseId)}&from=${window.from}&to=${window.to}`,
        }
      : { view: choice, from: "", to: "" },
  };
}
