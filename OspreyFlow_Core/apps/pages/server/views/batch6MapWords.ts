/**
 * The case map's words added in 0.7.5 batch 6 (map and sites). A file of the batch's own, so no other batch edits it.
 *
 * Slice M1: the map with a case and no view (the F1 look of 2 December 2026, "`/cases/map` answers 404 even with a case"). The map is
 * a saved view's places, so the page lists the case's saved views, each a link to its own map.
 */
import { readsOn } from "./analyticsGates.js";

export const MAP_CHOOSE_WORDS = {
  title: "Places on a map",
  lede: "A map shows the places in one saved view of this case. Choose a view to see its places on a map.",
  listHeading: "This case's saved views",
  shared: "Shared with the case",
  onlyYou: "Only you",
  noView: "This case has no saved view yet, so there are no places to show on a map.",
  noneNext: "Save a view on the case's page, then come back to see its places on a map.",
  noneNeedsRight: "Saving a view needs the right to investigate, which your account does not hold. Ask an administrator to give it to you.",
  noneUnread: "Whether you may save a view could not be read just now, so the way to save one is not offered.",
  toCase: "Back to this case",
} as const;

/**
 * Slice M3: the heat layer and the hotspot cells (acceptance A2 and A3; `spec/08` "Implementation note — A2's mechanism"; REQ-067).
 *
 * **`MAP_HEAT.reads` follows `ANALYTICS_READS.heat`** (`analyticsGates.ts`, batch 7), which A1's landing turns on. The routes these layers read (`POST /v1/analytics/geobins`
 * and `/histogram`) counted, bucketed and named events by an end the reader may not see until A1, and the owner ruled that the fix is the
 * Vault's, "never a page filter" (GG5c Q2 (a), 27 November 2026). A1 is that fix: an event is read only by who may read both its ends,
 * in the store's own query (ADR-010 Amendment 3), held at the routes by `tests/services/api/test_analytics_hidden_end_routes.py` with an
 * end hidden on either side of a place of the view. `test/batch6/map-heat.test.ts` HM0 and `test/batch7/analytics-gates.test.ts` AG1
 * pin it. It is a constant of the code, not a deployment's setting.
 */
export const MAP_HEAT: Readonly<{ reads: boolean; precision: number }> = Object.freeze({
  /** `ANALYTICS_READS.heat` in `analyticsGates.ts`, on since A1 (batch 7, batch 6's review W4: no longer assignable). */
  get reads(): boolean {
    return readsOn("heat");
  },
  precision: 9,
});

const counted = (n: number): string => n.toLocaleString("en-GB");
const events = (n: number): string => (n === 1 ? "1 event" : `${counted(n)} events`);
const share = (n: number, total: number): string => (total === 0 ? "0%" : `${Math.round((n / total) * 100)}%`);

export const MAP_HEAT_WORDS = {
  notYet: "Hotspot cells and the heat layer are not available yet.",
  hotspotsHeading: "Hotspot cells",
  hotspotsLede: "The places in this view where the most events happened, busiest first. Choose a place to show it alone and centre the map on it.",
  total: (n: number): string => `This view's items have ${events(n)} in all.`,
  barsHeading: "Events at each place, busiest first",
  hotspotsCaption: "Events at each place in this view",
  hotspotHeaders: { place: "Place", events: "Events", share: "Share of this view's events" },
  shown: "Shown on the map",
  bar: (name: string, n: number): string => `${name}: ${events(n)}`,
  share,
  elsewhere: (n: number): string => `${n === 1 ? "1 event is" : `${counted(n)} events are`} at items that are not places in this view, so not in a cell.`,
  noHotspots: "None of this view's places has an event.",
  showing: (name: string, n: number, total: number): string => `Showing one hotspot cell: ${name}, with ${events(n)} (${share(n, total)} of this view's events). The map is centred on it.`,
  showAll: "Show every cell",
  badCell: "That is not one of this view's hotspot cells, so every cell is shown.",
  hotspotsFailed: "The hotspot cells could not be read just now. Reload the page to try again; the map and the places are shown.",
  heatHeading: "Where events are densest",
  heatLede: "The map's heat layer, as a table: each area's centre and its count of events, densest first.",
  heatCaption: "Areas by count of events",
  heatHeaders: { where: "Centre of the area", events: "Events" },
  noHeat: "No event of this view's items has a map position.",
  heatFailed: "The heat layer could not be read just now. Reload the page to try again; the map and the places are shown.",
  rightNeeded: (right: string): string => `You need the right “${right}” to see the hotspot cells and the heat layer. Ask an administrator to give it to you.`,
} as const;

/**
 * Slice M4: drawing a boundary (GG5d2's boundary; REQ-066 and REQ-023; `spec/02` §3.5, "a drawn or selected boundary is a spatial
 * filter like any other"). A form of points, so it works by keyboard and with scripts off alike.
 */
export const BOUNDARY_MAX_POINTS = 50;

const places = (n: number): string => (n === 1 ? "1 place" : `${counted(n)} places`);

export const BOUNDARY_WORDS = {
  heading: "Draw a boundary",
  label: "The boundary's corners",
  hint: `One corner a line, as latitude then longitude, for example 51.43, -1.14. Give 3 to ${BOUNDARY_MAX_POINTS} corners, in order around the area.`,
  draw: "Draw boundary",
  inside: (n: number, of: number): string => `${places(n)} of ${counted(of)} ${of === 1 ? "is" : "are"} inside the boundary`,
  insideNames: "Inside the boundary:",
  noneInside: "No place in this view is inside the boundary. Change its corners, or remove it.",
  showInside: "Show only these places",
  showAll: "Show every place",
  remove: "Remove the boundary",
  change: "Change the boundary",
  showingInside: (n: number, of: number): string => `Showing only the ${places(n)} inside the boundary, of ${counted(of)} in this view.`,
  problemTitle: "There is a problem",
  empty: "Type the boundary's corners, one a line, as latitude then longitude.",
  tooFew: "A boundary needs at least 3 corners. Add more corners, one a line.",
  tooMany: `A boundary can have at most ${BOUNDARY_MAX_POINTS} corners. Use fewer corners.`,
  notAPoint: (line: number): string => `Line ${line} is not a position. Write it as latitude then longitude, for example 51.43, -1.14, with a latitude from -90 to 90 and a longitude from -180 to 180.`,
} as const;

/** The case map page's own keyboard actions added in batch 6 (rule 13), each proved by `test/govuk/keyboard/case-map-batch6.spec.ts`. */
export const OFFERED_MAP_BATCH6_ACTIONS = ["draw-a-boundary-by-keyboard", "choose-a-hotspot-cell-by-keyboard"] as const;
