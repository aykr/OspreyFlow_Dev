/**
 * Maps and sites (0.7.5 group 4, lane B2, task FE8; the final prototype's screens `map` and `mapx`): the words of the page reached from
 * the case map's "Maps and sites", and the views drawn from what was chosen or answered. A file of the task's own.
 *
 * Two tabs, each its own address on `/cases/sites`: **Choose a map** (`&tab=map`), the map drawn under the case's places, remembered for
 * the person in every case (`basemapChoice.ts`); and **Sites** (the case's site plans), with **Add a site** in four steps: name and
 * marking, the plan, pin it to the map by three matching points, and a check of the fit (`siteFit.ts`).
 *
 * Plain words, British English. A site is shown by its name, never its id.
 */

/** The maps a person may choose (the prototype's four cards). Every one is drawn from this service's own tiles: nothing leaves it. */
export const BASEMAPS = ["streets", "plain", "contrast", "site"] as const;
export type Basemap = (typeof BASEMAPS)[number];
export const DEFAULT_BASEMAP: Basemap = "streets";
export const isBasemap = (value: unknown): value is Basemap => typeof value === "string" && (BASEMAPS as readonly string[]).includes(value);

export const MAPS_WORDS = {
  title: "Maps and sites",
  tabsLabel: "Map settings",
  tabs: { map: "Choose a map", sites: "Sites" },
  /** The case map's own link here, at its header's right (the prototype's `map`). */
  link: "Maps and sites",
  chooseHeading: "Choose a map",
  chooseLede: "The map under this case's places. Every map here is held on this service, so choosing one sends nothing outside it.",
  chooseLegend: "The map",
  cards: {
    streets: { name: "Streets", says: "Roads, buildings and names" },
    plain: { name: "Plain", says: "Outlines only, easiest to read over" },
    contrast: { name: "High contrast", says: "Dark background, strong lines" },
    site: { name: "A site plan", says: "The prison's own plan, where one is pinned" },
  } satisfies Record<Basemap, { name: string; says: string }>,
  use: "Use this map",
  note: "Aerial photographs need a licence; your administrator can add them. Your choice is remembered for you, in every case.",
  chosen: (name: string): string => `The map is now ${name}. It is remembered for you.`,
  noChoice: "Choose one of the maps.",
  done: "Done",
  sitesHeading: "Sites",
  sitesLede: "A site is a place with its own plan, such as a prison, pinned to the map so items inside it sit in the right wing or yard.",
  headers: { site: "Site", marking: "Marking", plan: "Plan" },
  pinnedGrid: "Plan pinned, grid drawn",
  pinnedNoGrid: "Plan pinned, no grid yet",
  notPinned: "Not pinned to the map yet",
  add: "Add a site",
  clearance: "You see only the sites your clearance allows. A site marked above it doesn't appear, and nothing hints at it.",
  noSites: "This case has no site yet.",
  added: (name: string): string => `${name} is added and pinned to the map.`,
  toMap: "Back to the case map",
  pinIt: "Pin it to the map",
  pinAgain: "Pin it to the map again",
} as const;

export const ADD_STEPS = ["Name and marking", "The plan", "Pin it to the map", "Check"] as const;

export const ADD_WORDS = {
  title: "Add a site",
  steps: ADD_STEPS,
  stepsLabel: "Adding a site",
  toSites: "Sites",
  name: "Name",
  marking: "Marking",
  markingHint: "Who can see the site and its plan. Not above your clearance.",
  noName: "Give the site a name",
  noMarking: "Choose who can see the site",
  continue: "Continue",
  // SITE-STEP2 (ADR-010 Amendment 3): the governing prototype's words for step 2.
  planLede: "Upload the site's plan. It is checked and kept with the site's marking.",
  plan: "Plan",
  planHint:
    "A PDF (choose the page), or a PNG or JPEG image, up to 50 MB. A CAD drawing (DWG or DXF) is exported to PDF first. A GeoPDF or GeoTIFF that already holds map coordinates is placed for you; any other plan you pin by three points in the next step.",
  // C-0137b (ADR-010 Amendment 3 decision 7): a PDF of more than one page, its page chosen from a list of its titles after it is sent.
  pagesLegend: "Page, for a PDF",
  pagesHint: "The plan is on one page of the PDF. Choose that page.",
  pageItem: (page: number, title: string | null): string => (title === null || title.trim() === "" ? `Page ${page}` : `Page ${page}: ${title}`),
  noPageChosen: "Choose the page the plan is on",
  tooLarge: "The plan is larger than 50 MB. Send a smaller file: a PDF of the one page, say.",
  placedFromFile: "Placed from the file's own map coordinates. Check the fit, then save the site.",
  notPlaced: "The plan holds no map coordinates this service could read, so pin it to the map by three points.",
  /** Step 3 after the Conduit's own reason (SITE-STEP2 review S4): what to do, said after why. */
  pinByThree: "Pin it to the map by three points.",
  notPlacedBecause: (why: string): string => `${why.trim().replace(/\.?$/, ".")} Pin it to the map by three points.`,
  noPlan: "Choose the plan to upload",
  pinLede: "Choose the same three points on the plan and on the map, in the same order: corners work best.",
  pointLegend: (n: number): string => `Point ${n}`,
  across: "On the plan, across (pixels from the left)",
  down: "On the plan, down (pixels from the top)",
  where: "On the map, latitude and longitude",
  whereHint: "For example, 51.4416, -1.1612",
  placeCorners: "Place the plan's corners for me",
  cornersPlaced: "The plan's top left, top right and bottom right corners are placed as points 1, 2 and 3. Give each its place on the map.",
  keyboard: "With a keyboard:",
  checkFit: "Check the fit",
  badPixel: (n: number, width: number, height: number): string => `Give point ${n} on the plan as two whole numbers, across from 0 to ${width} and down from 0 to ${height}`,
  badWhere: (n: number): string => `Give point ${n} on the map as a latitude and a longitude, for example 51.4416, -1.1612`,
  inALine: "The three points are in a line. Choose three that make a triangle: corners work best",
  mirrored: "The points on the map run the other way round from the points on the plan. Choose them in the same order on both",
  samePlace: "Two of the points are in the same place. Choose three points apart from each other",
  fitHeading: "The fit",
  furthest: (metres: number): string => `${metres.toLocaleString("en-GB")} m`,
  furthestSays: "how far, at most, a point on the plan lands from where you put it on the map",
  grades: { good: "Good", fair: "Fair", poor: "Poor" },
  gradeSays: {
    good: "fit: places inside the site will sit in the right wing or yard",
    fair: "fit: places near a wall may sit on the wrong side of it",
    poor: "fit: the plan does not keep its shape on the map, so places inside it may sit in the wrong wing or yard",
  },
  checkLede: "The site is drawn over the map with the points you chose. If the fit is poor, go back and choose the points again.",
  save: "Save the site",
  again: "Choose the points again",
  planHeading: "The plan",
  mapHeading: "The map",
  pickAlt: (name: string): string => `Place the next point on ${name}'s plan`,
  mapRegion: "The map, to place the points on",
  typedOnMap: "Give each point's latitude and longitude below, read from the case map or a survey.",
  checkRegion: "The site over the map",
  // With scripts on (steps 3 and 4's maps, `modules/map/site-plan.page.ts`): the words the module says, given it as page data.
  pinMapLabel: "The map: click to place the next point",
  orClick: "Or click on the map to place the next point there.",
  // `{n}` is the point's number, put in by the module.
  pinPlaced: "Point {n} is placed on the map.",
  pinAllPlaced: "All three points have a place on the map. Clear a point's latitude and longitude to place it again.",
  checkMapLabel: "The site's plan over the map, at the points you chose",
  mapFailed: "The map could not be drawn just now. Give each point's latitude and longitude below.",
  checkMapFailed: "The map could not be drawn just now. The fit above is worked out all the same.",
  markingsFailed: "A site cannot be added just now: this deployment's markings could not be read. Try again in a few minutes.",
  toCase: "Back to the case",
} as const;

export type Grade = keyof typeof ADD_WORDS.grades;
