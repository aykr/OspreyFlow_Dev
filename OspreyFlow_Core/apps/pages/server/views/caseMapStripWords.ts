/**
 * The case map's date strip's words (0.7.5 item 8, F04c; the binding prototype `…_mapsidecolumn.html`'s `dsDraw`): the strip under the map
 * and its side column. Plain words, British English. The dates are the graph's own (`from` and `to`), so the strip says the graph uses them.
 */
export const MAP_STRIP_WORDS = {
  heading: "Timeline",
  /** The prototype's "N dated events, 1 March to 30 April 2026", from the case's own first and last day. */
  says: (events: number, first: string, last: string): string => `${events.toLocaleString("en-GB")} dated ${events === 1 ? "event" : "events"}, ${first} to ${last}`,
  none: "The case has no dated events.",
  shown: "Shown:",
  allDates: "all dates",
  range: (from: string, to: string): string => `${from} to ${to}`,
  clear: "Clear",
  from: "From",
  to: "To",
  hint: "A day, for example 2026-03-08",
  button: "Show these dates",
  /** Under the bars: how the dates chosen reach the rest of the page. */
  noDates: "No dates are chosen, so every place is shown. The graph uses the same dates.",
  chosen: "Places without events in these dates are dimmed. The graph uses the same dates.",
  /** Said by the strip's script, never by the page without one. */
  drag: "With a mouse, drag across the bars to choose dates.",
  barsLabel: "Events by day",
  bar: (day: string, count: number): string => `${day}: ${count.toLocaleString("en-GB")} ${count === 1 ? "event" : "events"}`,
  failed: "The events by day could not be read just now, so the bars are not drawn. You can still choose dates in the boxes.",
  rightNeeded: (right: string): string => `You need the right “${right}” to see the events by day, so the bars are not drawn. You can still choose dates in the boxes.`,
  tooWide: "The case's events run over more than a year, so the bars are not drawn. Choose dates in the boxes.",
  notYet: "The events by day are not read yet, so the bars are not drawn. You can still choose dates in the boxes.",
} as const;

/** The most days the strip draws a bar for: a year and a day, so a leap year's span is whole. */
export const MOST_STRIP_DAYS = 366;
