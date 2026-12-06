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
  needsEdit: "You need the right “Add site plans” to add a site plan. Ask an administrator to give it to you.",
  rightNeeded: (right: string): string => `You need the right “${right}” to see this case's site plans.`,
  askAdmin: "Ask an administrator to give you the right, then try again.",
} as const;

/** Slice S2: adding a site plan, the upload-and-calibrate page (`/cases/sites?case=…&add=1`). */
const STEPS = ["Upload the plan's picture", "Place its four corners on the map", "Draw its grid"] as const;

export const SITE_ADD_WORDS = {
  title: "Add a site plan",
  lede: "A site plan is a picture of a site, placed on the map by its four corners, with a grid whose cells are places in this case.",
  stepsHeading: "The steps",
  steps: STEPS,
  upload: "Upload and continue",
  nextStep: (n: 2 | 3): string => `Step ${n} of 3: ${(STEPS[n - 1] ?? "").toLowerCase()}.`,
  needsEdit: "You need the right “Add site plans” to add a site plan.",
  // Batch 7 (batch 6's review W3): the upload route also needs the case's Editor level, said before the form.
  needsEditor: "You need the Editor level on this case to add a site plan.",
  needsEditorTodo: "Ask the case's Author to give you the Editor level, then try again.",
  toList: "Back to the site plans",
} as const;
