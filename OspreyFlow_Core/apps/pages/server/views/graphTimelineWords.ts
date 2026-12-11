/**
 * The timeline on the graph page (batch 8, 0.7.5; the owner's R50 (D), sketch 0.3 key D): its words, what the address asks of it, and
 * the strip's and the grid's drawing, all plain functions with no read (the reads are `../graphTimeline.ts`'s).
 *
 * 0.7.0's timeline (`git show 16f8c6323:OspreyFlow_Core/apps/workspace/src/timeline/Timeline.tsx`) is the measure of parity: the folded
 * strip with its date range; the density strip of the whole case by the day (by the hour when every event is on one day), with a window
 * dragged across it or typed ("Set exact dates"); the weekly grid, day by hour, with cells dragged or chosen ("Choose cells (UTC)": the
 * days ticked over the hours from and to, "Weekend", "Clear"); another case overlaid on the same strip; playback with its speed. Added for
 * 0.7.5: what is chosen is said in words, and every choice is a plain GET form or link, so it works with scripts off.
 *
 * The address (`/cases/graph?case=…`), each value once but `day`:
 *  - `timeline`  `time` (Over time, the default) or `week` (By day and hour); naming it opens the fold;
 *  - `from`, `to` a window of whole days, both or neither (GG3h's, `timelineWords.windowOf`);
 *  - `day`       the days of the chosen cells, `mon` to `sun`, any of them, each once;
 *  - `hour-from`, `hour-to` the hours of the chosen cells, 0 to 23, either way round; left out, the whole day;
 *  - `compare`   another of the person's cases, drawn on the same strip.
 * A malformed address (a value twice, an unknown view or day) is the one 404, as the page's other parts treat theirs. A wrong date, an
 * hour that is not one, hours with no day, or a case to compare that is not one of the person's own is said at its field (REQ-008).
 */
import { HOUR_SECONDS, DAY_SECONDS, TIMELINE_WORDS, WEEKDAYS, dateWords, formatNumber, windowField, windowOf } from "./timelineWords.js";
import type { DateWindow } from "./timelineWords.js";

const plural = (n: number, one: string, many: string): string => `${formatNumber(n)} ${n === 1 ? one : many}`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Two plain dates as a range in words: "8 to 21 March 2026", "1 March to 30 April 2026", "8 March 2026". */
export function rangeWords(from: string, to: string): string {
  if (from === to) return dateWords(from);
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  if (fy === ty && fm === tm) return `${fd} to ${td} ${MONTHS[tm - 1]} ${ty}`;
  if (fy === ty) return `${fd} ${MONTHS[fm - 1]} to ${td} ${MONTHS[tm - 1]} ${ty}`;
  return `${dateWords(from)} to ${dateWords(to)}`;
}

export const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const DAY_PLURALS = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
const hh = (h: number): string => String(h).padStart(2, "0");

export const GRAPH_TIMELINE_WORDS = {
  label: "Timeline",
  summary: (n: number, from: string, to: string): string => `Timeline · ${plural(n, "dated event", "dated events")}, ${rangeWords(from, to)}`,
  summaryNone: "Timeline · no dated events",
  summaryRight: "Timeline · needs a right you do not hold",
  summaryUnread: "Timeline · could not be read just now",
  views: "Show the timeline",
  overTime: "Over time",
  byWeek: "By day and hour",
  utc: TIMELINE_WORDS.utc,
  chartTitle: (interval: number, from: string, to: string): string =>
    interval === DAY_SECONDS
      ? `Dated events by the day, ${rangeWords(from, to)}`
      : interval < DAY_SECONDS
        ? `Dated events by the hour, ${rangeWords(from, to)}`
        : `Dated events in ${interval / DAY_SECONDS}-day periods, ${rangeWords(from, to)}`,
  chartDesc: "Each bar is one period, taller for more events. The span shown on the graph is outlined.",
  byHour: "By the hour: every dated event is on one day.",
  byPeriod: (days: number): string => `Counted in ${days}-day periods: the case covers too long a time to draw by the day.`,
  shownWhole: "Shown: the whole case.",
  shown: (from: string, to: string): string => `Shown: ${rangeWords(from, to)}.`,
  showWhole: "Show the whole case",
  dragSpan: "Drag across the strip to show only that span on the graph, or type it.",
  typeSpan: "Type the dates to show only that span on the graph.",
  chooseDates: "Choose dates",
  from: TIMELINE_WORDS.windowFrom,
  to: TIMELINE_WORDS.windowTo,
  datesHint: TIMELINE_WORDS.windowHint,
  datesShow: "Show these dates on the graph",
  compare: "Compare with another case",
  compareLegend: "Which of your cases",
  compareShow: "Compare",
  compared: (name: string, n: number, from: string, to: string): string => `Compared with ${name}: ${plural(n, "dated event", "dated events")}, ${rangeWords(from, to)}.`,
  comparedNone: (name: string): string => `Compared with ${name}: it has no dated events.`,
  comparedUnread: (name: string): string => `Compared with ${name}: its timeline could not be read just now.`,
  stopComparing: "Stop comparing",
  compareRefused: "Choose one of your other cases to compare with.",
  noOtherCase: "You have no other case to compare with.",
  keyThis: (name: string): string => `${name}: solid bars`,
  keyOther: (name: string): string => `${name}: outlined bars`,
  gridTitle: "Dated events by day of the week and hour",
  gridDesc: "Each cell is an hour of a day of the week, darker for more events. Chosen cells are outlined.",
  gridSays: `Monday to Sunday down, 00 to 23 along. ${TIMELINE_WORDS.utc}`,
  noCells: "No cells chosen: every day and hour is shown.",
  cellsChosen: (days: number[], from: number, to: number): string => `Chosen: ${daysWords(days)}, ${hoursWords(from, to)}.`,
  clearCells: "Clear the cells",
  dragCells: "Drag across cells, or choose cells by day and hour.",
  typeCells: "Choose cells by day and hour.",
  chooseCells: "Choose cells",
  days: "Days",
  hourFrom: "From hour",
  hourTo: "To hour, included",
  cellsShow: "Show these cells on the graph",
  weekends: "Weekends, all day",
  noDay: "Choose at least one day.",
  badHour: "Choose an hour from 00 to 23.",
  asTables: "The same figures as tables, on the timeline page",
  problem: "There is a problem with the timeline",
  unreadable: "The timeline could not be read just now. The graph is not affected. Try again in a few minutes.",
  noEvents: TIMELINE_WORDS.noEvents,
  noEventsNext: TIMELINE_WORDS.noEventsNext,
  loadByEngineer: TIMELINE_WORDS.loadByEngineer,
  rightDoing: TIMELINE_WORDS.rightDoing,
  toCase: TIMELINE_WORDS.toCase,
  // What is lit when cells are chosen, in the graph's own sentence's pattern (`modules/graph/liveLit.ts`, `LIT_WORDS.lit`).
  litCells: (days: number[], from: number, to: number, window: DateWindow | null): string =>
    `Lit: first seen on ${daysWords(days)}, ${hoursWords(from, to)}${window ? `, from ${dateWords(window.from)} to ${dateWords(window.to)}` : ""}.`,
  // The module's words (`modules/graph/liveTimeline.ts`).
  spanLabel: "Span shown on the graph",
  cellLabel: (day: string, hour: number, count: number): string => `${day} ${hh(hour)}:00, ${plural(count, "event", "events")}`,
} as const;

/** The days of chosen cells in words: "Sundays", "Saturdays and Sundays", "Mondays, Wednesdays and Fridays", "every day". */
export function daysWords(days: readonly number[]): string {
  if (days.length === 7) return "every day";
  const said = [...days].sort((a, b) => a - b).map((d) => DAY_PLURALS[d] as string);
  return said.length === 1 ? (said[0] as string) : `${said.slice(0, -1).join(", ")} and ${said[said.length - 1] as string}`;
}

/** The hours of chosen cells in words: "08:00 to 10:59", "all day". */
export function hoursWords(from: number, to: number): string {
  return from === 0 && to === 23 ? "all day" : `${hh(from)}:00 to ${hh(to)}:59`;
}

// ------------------------------------------------------------------------------------------------ what the address asks

export type TimelineView = "time" | "week";

export interface Cells {
  days: number[];
  from: number;
  to: number;
}

export type Field = "from" | "to" | "day" | "hour-from" | "hour-to" | "compare";

export interface TimelineAsk {
  view: TimelineView;
  /** Whether the address names any part of the timeline: the fold is drawn open. */
  asked: boolean;
  window: DateWindow | null;
  cells: Cells | null;
  compare: string | null;
  /** A choice the page cannot take, said at its field (REQ-008); that choice is left out. */
  problem?: { text: string; field: Field };
  /** The values as typed, for the forms to show again. */
  typed: { from: string; to: string; days: string[]; hourFrom: string; hourTo: string; compare: string };
}

export const TIMELINE_KEYS = ["timeline", "from", "to", "day", "hour-from", "hour-to", "compare"] as const;

const once = (value: unknown): value is string | undefined => value === undefined || typeof value === "string";
const plainId = (value: string): boolean => value !== "" && value !== "." && value !== ".." && !value.includes("/");

/** An hour as typed: `undefined` when left out (or empty), the hour, or `null` for one that is not an hour. */
function hourOf(value: string | undefined): number | undefined | null {
  if (value === undefined || value === "") return undefined;
  if (!/^\d{1,2}$/.test(value)) return null;
  const h = Number(value);
  return h <= 23 ? h : null;
}

/** What the address asks of the timeline, or `"refused"` for a malformed address (the one 404). */
export function timelineAskOf(query: Record<string, unknown>): TimelineAsk | "refused" {
  const single = [query["timeline"], query["from"], query["to"], query["compare"], query["hour-from"], query["hour-to"]];
  if (!single.every(once)) return "refused";
  const [timeline, from, to, compare, hourFrom, hourTo] = single as (string | undefined)[];
  if (timeline !== undefined && timeline !== "time" && timeline !== "week") return "refused";
  const rawDays = query["day"] === undefined ? [] : Array.isArray(query["day"]) ? query["day"] : [query["day"]];
  if (!rawDays.every((d) => typeof d === "string" && (DAY_KEYS as readonly string[]).includes(d))) return "refused";
  const dayKeys = rawDays as string[];
  if (new Set(dayKeys).size !== dayKeys.length) return "refused";
  if (compare !== undefined && compare !== "" && !plainId(compare)) return "refused";
  const typed = { from: from ?? "", to: to ?? "", days: dayKeys, hourFrom: hourFrom ?? "", hourTo: hourTo ?? "", compare: compare ?? "" };
  const asked = TIMELINE_KEYS.some((k) => query[k] !== undefined);
  const ask: TimelineAsk = { view: timeline === "week" ? "week" : "time", asked, window: null, cells: null, compare: null, typed };
  const problem = (text: string, field: Field): TimelineAsk => (ask.problem ? ask : { ...ask, problem: { text, field } });
  let result = ask;
  // An empty pair is the dates form sent with nothing typed: no window.
  const window = from === "" && to === "" ? null : windowOf(from, to);
  if (window !== null && "refused" in window) result = problem(window.refused, windowField(from, to, window.refused));
  else result = { ...result, window };
  const f = hourOf(hourFrom);
  const t = hourOf(hourTo);
  if (f === null) result = problem(GRAPH_TIMELINE_WORDS.badHour, "hour-from");
  else if (t === null) result = problem(GRAPH_TIMELINE_WORDS.badHour, "hour-to");
  else if (dayKeys.length === 0 && (f !== undefined || t !== undefined)) result = problem(GRAPH_TIMELINE_WORDS.noDay, "day");
  else if (dayKeys.length > 0) {
    // Left out, from is 00 and to is 23; either way round, as 0.7.0's "Choose cells" took them.
    const a = f ?? 0;
    const b = t ?? 23;
    const days = dayKeys.map((k) => (DAY_KEYS as readonly string[]).indexOf(k)).sort((x, y) => x - y);
    result = { ...result, cells: { days, from: Math.min(a, b), to: Math.max(a, b) } };
  }
  if (compare !== undefined && compare !== "") result = { ...result, compare };
  return result;
}

/** The chosen cells as the first-seen read and the module take them: each hour of each day, Monday 0. */
export function cellList(cells: Cells): { weekday: number; hour: number }[] {
  const out: { weekday: number; hour: number }[] = [];
  for (const weekday of cells.days) for (let hour = cells.from; hour <= cells.to; hour += 1) out.push({ weekday, hour });
  return out;
}

export interface Chosen {
  view: TimelineView;
  window: DateWindow | null;
  cells: Cells | null;
  compare: string | null;
  below: boolean;
}

/** The graph page's address with these choices, each kept in one order, and the timeline's fold as its place on the page. */
export function timelineHref(caseId: string, c: Chosen): string {
  const q = new URLSearchParams({ case: caseId, timeline: c.view });
  if (c.window) {
    q.append("from", c.window.from);
    q.append("to", c.window.to);
  }
  if (c.cells) {
    for (const d of c.cells.days) q.append("day", DAY_KEYS[d] as string);
    if (!(c.cells.from === 0 && c.cells.to === 23)) {
      q.append("hour-from", String(c.cells.from));
      q.append("hour-to", String(c.cells.to));
    }
  }
  if (c.compare) q.append("compare", c.compare);
  if (c.below) q.append("below", "hidden");
  return `/cases/graph?${q.toString()}#graph-timeline`;
}

/** The hidden fields a form carries so that sending it keeps every other choice: `except` names the fields the form itself sends. */
export function keptFields(caseId: string, c: Chosen, except: readonly string[]): { name: string; value: string }[] {
  const href = timelineHref(caseId, c);
  const q = new URLSearchParams(href.slice(href.indexOf("?") + 1, href.indexOf("#")));
  return Array.from(q.entries())
    .filter(([name]) => !except.includes(name))
    .map(([name, value]) => ({ name, value }));
}

// ------------------------------------------------------------------------------------------------ drawing

export interface Period {
  start: Date;
  end: Date;
  count: number;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;
export const STRIP = { left: 10, width: 700, base: 90, tallest: 80, view: "0 0 720 110", axisY: 106 } as const;
export const MINI = { width: 120, height: 16, view: "0 0 120 16" } as const;

const isoDay = (at: Date): string => at.toISOString().slice(0, 10);

/** The strip's drawing: this case's bars (and the compared case's, beside them on one axis), the span outlined, the axis's two ends. */
export function stripOf(own: Period[], other: Period[] | null, window: DateWindow | null, interval: number): {
  viewBox: string;
  title: string;
  first: string;
  last: string;
  axisY: number;
  axisRight: number;
  bars: { x: number; y: number; width: number; height: number; title: string; compare: boolean }[];
  span: { x: number; width: number } | null;
  from: string;
  to: string;
  t0: number;
  t1: number;
} {
  const all = [...own, ...(other ?? [])];
  const t0 = Math.min(...all.map((p) => p.start.getTime()));
  const t1 = Math.max(...all.map((p) => p.end.getTime()));
  const length = Math.max(1, t1 - t0);
  const most = Math.max(1, ...all.map((p) => p.count));
  const x = (t: number): number => r2(STRIP.left + ((t - t0) / length) * STRIP.width);
  const bar = (p: Period, compare: boolean) => {
    const width = ((p.end.getTime() - p.start.getTime()) / length) * STRIP.width;
    const height = r2((p.count / most) * STRIP.tallest);
    const half = other ? width / 2 : width;
    return {
      x: r2(x(p.start.getTime()) + (compare ? half : 0)),
      width: r2(half),
      y: r2(STRIP.base - height),
      height,
      title: `${interval < DAY_SECONDS ? `${p.start.toISOString().slice(11, 16)} to ${p.end.toISOString().slice(11, 16)}` : rangeWords(isoDay(p.start), isoDay(new Date(p.end.getTime() - 1)))}: ${plural(p.count, "event", "events")}`,
      compare,
    };
  };
  const from = isoDay(new Date(t0));
  const to = isoDay(new Date(t1 - 1));
  let span: { x: number; width: number } | null = null;
  if (window) {
    const a = Math.max(t0, Date.parse(`${window.from}T00:00:00Z`));
    const b = Math.min(t1, Date.parse(`${window.to}T00:00:00Z`) + DAY_SECONDS * 1000);
    span = b > a ? { x: x(a), width: r2(x(b) - x(a)) } : { x: x(Math.min(Math.max(a, t0), t1)), width: 0 };
  }
  return {
    viewBox: STRIP.view,
    title: GRAPH_TIMELINE_WORDS.chartTitle(interval, from, to),
    first: interval < DAY_SECONDS ? `${dateWords(from)} 00:00` : dateWords(from),
    last: interval < DAY_SECONDS ? "23:59" : dateWords(to),
    axisY: STRIP.axisY,
    axisRight: STRIP.left + STRIP.width,
    bars: [...own.map((p) => bar(p, false)), ...(other ?? []).map((p) => bar(p, true))],
    span,
    from,
    to,
    t0,
    t1,
  };
}

/** The folded strip: this case's bars in small, for the eye alone. */
export function miniOf(own: Period[]): { x: number; y: number; width: number; height: number }[] {
  const t0 = Math.min(...own.map((p) => p.start.getTime()));
  const t1 = Math.max(...own.map((p) => p.end.getTime()));
  const length = Math.max(1, t1 - t0);
  const most = Math.max(1, ...own.map((p) => p.count));
  return own.map((p) => {
    const height = r2(Math.max(1, (p.count / most) * MINI.height));
    return {
      x: r2(((p.start.getTime() - t0) / length) * MINI.width),
      width: r2(Math.max(0.5, ((p.end.getTime() - p.start.getTime()) / length) * MINI.width)),
      y: r2(MINI.height - height),
      height,
    };
  });
}

export const GRID = { left: 34, top: 20, cell: 16, view: "0 0 420 136", steps: 5 } as const;

/** The weekly grid: 168 cells, Monday first, each its shade's step and whether it is chosen; the days down, the hours along. */
export function gridOf(counts: { weekday: number; hour: number; count: number }[], cells: Cells | null) {
  const grid = WEEKDAYS.map(() => Array.from({ length: 24 }, () => 0));
  for (const c of counts) (grid[c.weekday] as number[])[c.hour] = c.count;
  const most = Math.max(1, ...counts.map((c) => c.count));
  const chosen = new Set(cells ? cellList(cells).map((c) => `${c.weekday}:${c.hour}`) : []);
  return {
    viewBox: GRID.view,
    title: GRAPH_TIMELINE_WORDS.gridTitle,
    desc: GRAPH_TIMELINE_WORDS.gridDesc,
    days: WEEKDAYS.map((text, d) => ({ text: text.substring(0, 3), y: GRID.top + d * GRID.cell + 12 })),
    hours: [0, 6, 12, 18, 23].map((h) => ({ text: hh(h), x: GRID.left + h * GRID.cell })),
    cells: grid.flatMap((hours, d) =>
      hours.map((count, h) => ({
        x: GRID.left + h * GRID.cell,
        y: GRID.top + d * GRID.cell,
        weekday: d,
        hour: h,
        step: count === 0 ? 0 : Math.ceil((count / most) * GRID.steps),
        chosen: chosen.has(`${d}:${h}`),
        title: `${GRAPH_TIMELINE_WORDS.cellLabel(WEEKDAYS[d] as string, h, count)}${chosen.has(`${d}:${h}`) ? ", chosen" : ""}`,
      })),
    ),
  };
}

export { DAY_SECONDS, HOUR_SECONDS };
