/**
 * The strict readers every GOV.UK page shares, and one trend's figures as a page draws them (slice GR4a; ADR-152 decisions 5, 6, 10 and
 * 12). Nothing here is a call or a right: a word, or a function from what the Conduit answered to what the template draws.
 *
 * Trends shown together and the Packs page that drew it are gone (the owner's ruling R124 of 6 December 2026, ADR-113 Amendment 6): what
 * stays is what other pages import, the readers (`isObject`, `isText`, `isDay`, `optional`, …) and `trendView`, which Trends draws with.
 * The file keeps its name until 0.7.6, when the pack store goes too (Amendment 6 names it), so that no other lane's import changes now.
 *
 * What a trend is said in is the shared package's (`packages/glass-shared`), imported and never written again here: the sentence of a
 * trend's figures (`trendSentence`), the periods of its window (`periodsOf`, `periodKey`), the day (`formatDay`) and the number
 * (`formatNumber`).
 *
 * **It reads strictly** (the owner's ruling for GR3a of 25 November 2026, carried to every GOV.UK page): a body that lacks a required
 * field, or holds one of the wrong shape, is not a view (`undefined`), which the page says as "could not be read": never a zero, an empty
 * chart or a part of a page (rule 2). Plain words, British English.
 */
import { formatDay, formatNumber, periodKey, periodsOf, trendSentence } from "@ospreyflow/glass-shared";

/** A trend's figures, as the shared sentence reads them (the generated `TrendFigures`). */
type TrendFigures = Parameters<typeof trendSentence>[0];

/** The words of one trend's figures, as `trendView` draws them. */
const TREND_WORDS = {
  period: (from: string, to: string): string => `From ${from} to ${to}`,
  countedOn: (day: string): string => `Counted on ${day}`,
  marking: (marking: string): string => `Marking: ${marking}`,
  caption: (title: string): string => `The figures of ${title}`,
  weekStarting: "Week starting",
  monthStarting: "Month starting",
  count: "Count",
  sum: (field: string): string => `Sum of ${field}`,
  total: "Total",
  noSeries: "No series",
  chart: (title: string, bars: number, unit: string, from: string, to: string, most: string | undefined, below: boolean): string =>
    `${title}: one bar for each of ${formatNumber(bars)} ${unit}, from ${from} to ${to}; ` +
    (most === undefined ? "no bar has any height, as no total is above zero" : `the tallest bar is ${most}`) +
    (below ? "; a period whose total is below zero has no height, and the table gives every figure." : "."),
  weeks: "weeks",
  months: "months",
} as const;

/** One bar of a chart, in the chart's own units (its view box): drawn by attributes of the element and a class, never a style. */
export interface Bar {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TrendView {
  /** The trend's own id, never drawn. */
  id: string;
  title: string;
  period: string;
  countedOn: string;
  marking: string;
  sentence: string;
  chart: { label: string; width: number; height: number; bars: Bar[] };
  table: { caption: string; columns: string[]; rows: { head: string; cells: string[] }[] };
}

// ------------------------------------------------------------------------------------------------ the strict reader
// Exported for every page that reads strictly; nothing here imports another page's module.

export type Fields = Record<string, unknown>;
export const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
export const isText = (value: unknown): value is string => typeof value === "string";
export const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
export const isDay = (value: unknown): value is string => isText(value) && !Number.isNaN(new Date(value).getTime());
export const isList = (value: unknown): value is unknown[] => Array.isArray(value);
/** An optional field: missing, or (when `nullable`) null, or the shape `check` asks. */
export const optional = (fields: Fields, name: string, check: (value: unknown) => boolean, nullable = false): boolean =>
  !(name in fields) || fields[name] === undefined || (nullable && fields[name] === null) || check(fields[name]);
export const oneOf =
  (...values: string[]) =>
  (value: unknown): boolean =>
    isText(value) && values.includes(value);

const INTERVALS = oneOf("week", "month");
const MEASURES = oneOf("count", "sum");
const SOURCES = oneOf("events", "alerts");

function isPoint(point: unknown): boolean {
  return isObject(point) && isDay(point["period_start"]) && isNumber(point["value"]) && optional(point, "series", isText, true);
}

function isDefinition(definition: unknown): boolean {
  return (
    isObject(definition) &&
    isText(definition["title"]) &&
    optional(definition, "source", SOURCES) &&
    optional(definition, "event_types", isList) &&
    optional(definition, "measure", MEASURES) &&
    optional(definition, "measure_field", isText, true) &&
    optional(definition, "interval", INTERVALS) &&
    optional(definition, "weeks", isNumber) &&
    optional(definition, "group_by", isText, true) &&
    optional(definition, "filters", isList)
  );
}

function isResult(result: unknown): boolean {
  return (
    isObject(result) &&
    INTERVALS(result["interval"]) &&
    MEASURES(result["measure"]) &&
    isList(result["points"]) &&
    result["points"].every(isPoint) &&
    optional(result, "series", (s) => isList(s) && s.every(isText)) &&
    isNumber(result["total"]) &&
    isNumber(result["events"]) &&
    optional(result, "unvalued", isNumber, true) &&
    optional(result, "classifications", isList) &&
    optional(result, "handlings", isList)
  );
}

/** `TrendFigures`: its definition, its result, the day it was counted and the window's first day. */
export function isFigures(figures: unknown): figures is TrendFigures {
  return (
    isObject(figures) &&
    isDefinition(figures["definition"]) &&
    isResult(figures["result"]) &&
    isDay(figures["as_of"]) &&
    isDay(figures["window_start"]) &&
    optional(figures, "marking", isText, true)
  );
}

// ------------------------------------------------------------------------------------------------ the view

/** The chart's units: each period is a slot this wide, its bar a little narrower, and the tallest bar this high. */
const SLOT = 10;
const BAR = 8;
const TALLEST = 100;

/** One trend's figures as the page draws them: the sentence, a bar for each period of the window and the table of the same figures. */
export function trendView(id: string, figures: TrendFigures, marking: string): TrendView {
  const { definition, result } = figures;
  const periods = periodsOf(figures);
  // A column for each series, in the result's own order, then any a point names that the result's list does not: never dropped.
  const named = [...(result.series ?? [])];
  for (const point of result.points) {
    const series = point.series ?? "";
    if (point.series !== undefined && point.series !== null && !named.includes(series)) named.push(series);
  }
  const bySeries = named.length > 0;
  const columns = bySeries ? [...named, ...(result.points.some((p) => p.series === null || p.series === undefined) ? [""] : [])] : [""];
  const value = (period: string, series: string): number =>
    result.points.reduce((sum, p) => (periodKey(p.period_start) === period && (bySeries ? (p.series ?? "") === series : true) ? sum + p.value : sum), 0);
  const totals = periods.map((period) => columns.reduce((sum, series) => sum + value(period, series), 0));
  // A bar has no height below zero (a sum of a signed property can total less: `TrendPoint.value` has no lower bound), as the workspace's
  // chart draws it; the table gives the figure, and the text alternative says so rather than a tallest bar the table does not hold.
  const most = totals.reduce((a, b) => Math.max(a, b), 0);
  const below = totals.some((total) => total < 0);
  const measure = result.measure === "sum" ? TREND_WORDS.sum(definition.measure_field ?? "the chosen property") : TREND_WORDS.count;
  const first = formatDay(periods[0] ?? figures.window_start);
  const last = formatDay(periods[periods.length - 1] ?? figures.as_of);
  return {
    id,
    title: definition.title,
    period: TREND_WORDS.period(formatDay(figures.window_start), formatDay(figures.as_of)),
    countedOn: TREND_WORDS.countedOn(formatDay(figures.as_of)),
    marking: TREND_WORDS.marking(marking),
    sentence: trendSentence(figures),
    chart: {
      label: TREND_WORDS.chart(definition.title, periods.length, result.interval === "month" ? TREND_WORDS.months : TREND_WORDS.weeks, first, last, most > 0 || !below ? formatNumber(most) : undefined, below),
      width: Math.max(1, periods.length) * SLOT,
      height: TALLEST,
      bars: totals.map((total, i) => {
        const height = most === 0 || total <= 0 ? 0 : Math.round((total / most) * TALLEST * 100) / 100;
        return { x: i * SLOT + (SLOT - BAR) / 2, y: Math.round((TALLEST - height) * 100) / 100, width: BAR, height };
      }),
    },
    table: {
      caption: TREND_WORDS.caption(definition.title),
      columns: [
        result.interval === "month" ? TREND_WORDS.monthStarting : TREND_WORDS.weekStarting,
        ...(bySeries ? [...columns.map((s) => (s === "" ? TREND_WORDS.noSeries : s)), TREND_WORDS.total] : [measure]),
      ],
      rows: periods.map((period, i) => ({
        head: formatDay(period),
        cells: bySeries ? [...columns.map((s) => formatNumber(value(period, s))), formatNumber(totals[i] ?? 0)] : [formatNumber(totals[i] ?? 0)],
      })),
    },
  };
}
