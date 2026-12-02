/**
 * The site plans' words added in 0.7.5 batch 6 (map and sites). A file of the batch's own, so no other batch edits it.
 *
 * Slice S1: the case's list of site plans, built to the shape of the A11 route's answer (`GET /v1/investigations/{id}/sites`, the
 * security batch's): `[{ id, label, marking, calibrated, grid_drawn }]`.
 */
export const SITE_LIST_WORDS = {
  caption: "This case's site plans",
  headers: { name: "Name", marking: "Marking", map: "On the map", grid: "Grid" },
  onMap: "On the map",
  notOnMap: "Not yet: place its four points",
  gridDrawn: "Drawn",
  noGrid: "Not drawn",
  add: "Add a site plan",
  toMap: "See this case's places on a map",
  unavailable: "This service cannot list a case's site plans yet. A plan you add is opened from its own page, whose address you can keep.",
  failed: "This case's site plans could not be read just now. Reload the page to try again.",
  needsEdit: "You need the right “Edit graph” to add a site plan. Ask an administrator to give it to you.",
  rightNeeded: (right: string): string => `You need the right “${right}” to see this case's site plans.`,
  askAdmin: "Ask an administrator to give you the right, then try again.",
} as const;
