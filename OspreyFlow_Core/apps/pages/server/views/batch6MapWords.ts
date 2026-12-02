/**
 * The case map's words added in 0.7.5 batch 6 (map and sites). A file of the batch's own, so no other batch edits it.
 *
 * Slice M1: the map with a case and no view (the F1 look of 2 December 2026, "`/cases/map` answers 404 even with a case"). The map is
 * a saved view's places, so the page lists the case's saved views, each a link to its own map.
 */
export const MAP_CHOOSE_WORDS = {
  title: "Places on a map",
  lede: "A map shows the places in one saved view of this case. Choose a view to see its places on a map.",
  listHeading: "This case's saved views",
  shared: "Shared with the case",
  onlyYou: "Only you",
  noView: "This case has no saved view yet, so there are no places to show on a map.",
  noneNext: "Save a view on the case's page, then come back to see its places on a map.",
  toCase: "Back to this case",
} as const;
