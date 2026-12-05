/**
 * The Graph | Map switch and the map's "the graph now" mode (0.7.5 batch 7; the owner's ruling R68, 4 December 2026, option (b)), and
 * "Play on the map" from the graph's item card (R32, R62): their words and addresses.
 *
 * - **The switch** is two plain links under the case's title, on the live graph page and on the case map: Graph, the case's live graph
 *   (`/cases/graph?case=<id>`), and Map, the case's graph now on the map (`/cases/map?case=<id>&graph=now`). The page the person is on
 *   is marked as the current page; a saved view's map marks neither, since it is neither the graph nor the graph's map.
 * - **"The graph now"** reads the case's working set as the reader may see it (`GET /v1/investigations/{id}/working-set/members`), in
 *   place of a saved view, then the same places read as a view's map. A reader without the right to investigate (the geometries read's
 *   right) sees the graph's items and is told which right draws their places (REQ-044).
 * - **"Play on the map"** on an item's card opens the graph's map with that item to play (`play=<item id>`), which the trail chooses when
 *   it is one of the graph's vehicles or people (`caseMapTrail.ts`).
 */
import { TRAIL_TYPES } from "./batch7TrailWords.js";

export const GRAPH_MAP_WORDS = {
  /** The switch's navigation landmark. */
  switchLabel: "Show this case as",
  graph: "Graph",
  map: "Map",
  title: (caseName: string): string => `${caseName}: the graph now, on a map`,
  lede: "The places among the items on this case's graph now, as you may see them, on the case's basemap. Nothing on this page changes the graph.",
  itemsHeading: "Items on the graph now",
  itemsCaption: (n: number): string => `${n.toLocaleString("en-GB")} ${n === 1 ? "item" : "items"} on the graph now`,
  itemsHeaders: { name: "Item", type: "Type", onMap: "On the map" },
  onMap: "Yes",
  notOnMap: "No map position",
  noItems: "There are no items on this case's graph yet.",
  noPlaces: "You need the right “Investigate” to see where places are on a map, so no places are drawn. The graph's items are listed below.",
  playOnMap: "Play on the map",
  /** The members read's refusal of a view past the cap (the review's M1b): the page's title; the figures and options are a view's. */
  tooLargeTitle: "This case's graph is too large to show on a map",
} as const;

/** The case's live graph. */
export function caseGraphPageHref(caseId: string): string {
  return `/cases/graph?case=${encodeURIComponent(caseId)}`;
}

/** The case's graph now, on the map (R68). */
export function graphMapHref(caseId: string): string {
  return `/cases/map?case=${encodeURIComponent(caseId)}&graph=now`;
}

/** "Play on the map" from the graph's item card (R32, R62): the graph's map with the item to play, the product's own id. */
export function playOnGraphMapHref(caseId: string, itemId: string): string {
  return `${graphMapHref(caseId)}&play=${encodeURIComponent(itemId)}`;
}

/** Whether an item of `type` can be played on the map: the trail's own subjects, vehicles and people (R32). */
export function playable(type: string): boolean {
  return (TRAIL_TYPES as readonly string[]).includes(type);
}

export interface SwitchLink {
  text: string;
  href: string;
  current: boolean;
}

/** The switch's two links, with the one for the page the person is on marked (`null`: a saved view's map, which is neither). The dates
 * chosen on either page (the graph timeline's `from` and `to`), when there are some, go with both links: the two pages share them
 * (0.7.5 group 4, point e, D). */
export function switchOf(caseId: string, here: "graph" | "map" | null, dates?: { from: string; to: string } | null): { label: string; links: SwitchLink[] } {
  const kept = dates ? `&from=${encodeURIComponent(dates.from)}&to=${encodeURIComponent(dates.to)}` : "";
  return {
    label: GRAPH_MAP_WORDS.switchLabel,
    links: [
      { text: GRAPH_MAP_WORDS.graph, href: `${caseGraphPageHref(caseId)}${kept}`, current: here === "graph" },
      { text: GRAPH_MAP_WORDS.map, href: `${graphMapHref(caseId)}${kept}`, current: here === "map" },
    ],
  };
}

/**
 * The keyboard actions this slice adds (rule 13), each proved end to end by a case of `test/govuk/keyboard/graph-map-switch.spec.ts`
 * registered under `GRAPH_MAP_SWITCH_ACTIONS`, and a last case that checks every id was proved.
 */
export const OFFERED_GRAPH_MAP_ACTIONS = ["play-on-the-map-from-an-items-menu-by-keyboard", "graph-to-map-by-keyboard", "map-to-graph-by-keyboard"] as const;
