/**
 * The words of the case map that responds (0.7.5 batch 7, piece 3; R31; the owner on batch 6's map: "looks very bland" and "not
 * responsive"). The server part (`server/caseMapRespond.ts`) draws them in `views/case-map-respond.njk` and the places table, and hands the
 * map module (`modules/map/caseMapRespond.ts`) the ones it says, under the data block's `respond` key (decision 1: a module's words come
 * from the page). British English; colour is never the only signal (brief §4), so every type on the map is named with its shape in words.
 */

/** A type's shape, as the legend says it (the shapes `caseMapLayers.ts` can draw; any other is drawn, and said, as a circle). */
export const SHAPE_WORDS: Record<string, string> = {
  circle: "a circle",
  square: "a square",
  diamond: "a diamond",
  triangle: "a triangle",
  pin: "a pin",
  hexagon: "a hexagon",
  page: "a page",
};

/** The layers the switches turn on and off, in the order they are offered; `heat` only where the page has the heat layer. */
export const LAYER_WORDS = {
  places: "Places",
  links: "Links between places",
  shapes: "Places' own shapes",
  buildings: "Buildings",
  names: "Names",
  heat: "Heat: where events are densest",
} as const;
export type LayerName = keyof typeof LAYER_WORDS;

export const RESPOND_WORDS = {
  // The legend (piece 3, part 8).
  legendHeading: "Key",
  legendType: (type: string, shape: string): string => `${type}: ${shape}`,
  legendLink: "A line: a link between two places",
  legendShape: "A filled outline: a place's own shape",
  legendGroup: "A dark circle with a number: that many places close together. Press it to zoom in and split them.",
  sizedByEvents: "Larger: more events",
  notSized: "Places are not sized by their events, because event counts are not available yet. Every place is drawn the same size.",
  // The layer switches (part 5).
  layersLegend: "Show on the map",
  layersHint: "Each switch changes the map at once. Nothing reloads.",
  shown: (names: string[]): string => (names.length === 0 ? "Nothing is shown on the map." : `Shown on the map: ${names.join(", ")}.`),
  // The detail of one place (part 3), on the server and in the module alike.
  detailType: "Type",
  detailWhere: "Where",
  detailEvents: "Events",
  detailLinks: "Links in this view",
  noLinks: "No links in this view.",
  events: (n: number): string => (n === 1 ? "1 event" : `${n.toLocaleString("en-GB")} events`),
  close: "Close",
  // FC4 (C-2237b): the place's item's Provenance page, by way of `/cases/map/provenance`.
  provenance: "Provenance",
  show: "Show",
  showOnMap: (name: string): string => `Show ${name} on the map`,
  chosen: "(shown)",
  badPlace: "That place is not on this map. Every place on it is listed below.",
  twoPlaces: "Choose one place at a time. Every place on the map is listed below.",
  // What the module says in the live line.
  opened: (name: string): string => `Showing ${name}. Its detail is beside the map.`,
  closedDetail: "Detail closed.",
  group: (n: number): string => `${n.toLocaleString("en-GB")} places close together. Press to zoom in and split them.`,
};

/**
 * The case map's responsive actions this page offers by keyboard (rule 13), each proved end to end by a case of
 * `test/govuk/keyboard/case-map-respond.spec.ts` registered under `CASE_MAP_RESPOND_ACTIONS`, and a last case that checks every id was
 * proved.
 */
export const OFFERED_MAP_RESPOND_ACTIONS = [
  "show-a-place-card-by-keyboard",
  "open-a-place-detail-by-keyboard",
  "close-the-detail-by-keyboard",
  "choose-a-place-from-the-table-by-keyboard",
  "switch-a-layer-by-keyboard",
  // FC4 (C-2237b): Provenance in a place's panel, by Tab and Enter, opens its item's Provenance page.
  "open-a-places-provenance-by-keyboard",
] as const;

/** The words the module reads from the data block, with `{n}` and `{name}` for the number and the name it fills in. */
export const RESPOND_MODULE_WORDS = {
  detailType: RESPOND_WORDS.detailType,
  detailWhere: RESPOND_WORDS.detailWhere,
  detailEvents: RESPOND_WORDS.detailEvents,
  detailLinks: RESPOND_WORDS.detailLinks,
  noLinks: RESPOND_WORDS.noLinks,
  eventsOne: RESPOND_WORDS.events(1),
  eventsMany: "{n} events",
  close: RESPOND_WORDS.close,
  provenance: RESPOND_WORDS.provenance,
  chosen: RESPOND_WORDS.chosen,
  opened: RESPOND_WORDS.opened("{name}"),
  closedDetail: RESPOND_WORDS.closedDetail,
  group: RESPOND_WORDS.group(2).replace("2", "{n}"),
  shownNone: RESPOND_WORDS.shown([]),
  shownSome: "Shown on the map: {names}.",
  ...Object.fromEntries(Object.entries(LAYER_WORDS).map(([k, v]) => [`layer-${k}`, v])),
} as Record<string, string>;
