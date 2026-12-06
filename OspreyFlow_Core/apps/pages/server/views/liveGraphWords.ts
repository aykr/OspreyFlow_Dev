/**
 * The live graph page's words and the views it is drawn from (slice GG2e1; ADR-152 decisions 1, 5 and 6; FUNCTIONS row `working-set`;
 * scenario GW). Nothing here is a call: a word, or a function from what the Conduit answered to what the template draws.
 *
 * The page reads two answers, each in part and strictly: the case (`Investigation`: its `id`, which must be the one asked for, and its
 * `name`, the heading) and the case's saved views (`CaseView`, read against the cases page's own field list, `VIEWS_REQUIRED`, so a field
 * the model adds or drops is the cases page's census's to name). Each view is a link to GG2b's page, by name; its id is only in the link's
 * query (rule 7). A body that is not the route's is "could not be read" (rule 2), never an empty list.
 */
import { VIEWS_REQUIRED, viewHref } from "./caseViewsWords.js";
import { ASSESSMENT_WORDS } from "./assessmentWords.js";
import { SAVED_VIEW_WORDS } from "./savedViewWords.js";

export const LIVE_WORDS = {
  title: (name: string): string => `Live graph: ${name}`,
  // R103: the case's graph asks the right to investigate; a reader without it is told so (REQ-044), with the way Home.
  rightDoing: "open the case's graph",
  // Batch 2 (0.7.5, REQ-052): what a person can do here, in place of where they are. The workspace is gone, so it is not named.
  lede: "See the people, things and links in this case, follow a link to what is next to it, and add what you find. Anyone's change to the case appears here without reloading the page.",
  needsScripts: "The live graph needs scripts switched on. Each of this case's saved views can be read as tables, on its own page:",
  // Batch 2: the graph's own pages, linked outside the canvas so they are there with scripts off (the F1 look: they were unlinked).
  toolsHeading: "Work with this case's graph",
  // Batch 8 (0.7.5; the owner's R50 (C), sketch 0.3): the graph's toolbar starts with the main button, and a hint sentence (not a
  // tooltip) says what it does.
  graphTools: "Graph tools",
  drawGraph: "Draw your graph",
  drawHint: '"Draw your graph" opens a whiteboard: sketch people, places and links freely, then turn any of them into case data.',
  // The Preview's graph gaps, item 3: the disclosure that holds the hint, the jumps and the keyboard's help.
  howToUse: "How to use the graph",
  tools: {
    whereToStart: "Where to start: the most connected items and starter questions",
    patterns: "Build a query, with measures and cross-filter (query builder)",
    explore: "Explore the case",
    connections: "Find connections between two items",
    paths: "Find paths between two items",
    add: "Add many items to the graph by their identifiers",
    views: "Saved views, each with its matrix view",
    risk: "Neighbourhood risk of an item",
    strength: "Connection strength",
    history: "History and restore",
    define: "Define a new link type",
  },
  // G4 GRAPH (d, A): the words of the four tools on the title row's one line (wave2f screen 2), each the start of the tool's whole words;
  // the rest are under More tools.
  toolsShort: ["Where to start", "Find connections", "Find paths", "Saved views"],
  moreTools: "More tools",
  // The R54 fixes' review (N1, REQ-044) and the sweep (B8S1): the tools that need the right to investigate, named where they are not
  // offered.
  toolsNeedRight:
    "Where to start, the query builder, Explore the case, Find connections, Find paths, Add many items, Connection strength and History and restore need the right to investigate, which your account does not hold. Ask an administrator to give it to you.",
  toolsUnread:
    "Whether you may use Where to start, the query builder, Explore the case, Find connections, Find paths, Add many items, Connection strength and History and restore could not be read just now, so they are not offered.",
  // The graph that could not be read: open it again (the sweep, B8S1).
  retry: "Open the case's live graph again",
  matrixEntry: "Matrix view: the graph as two tables",
  rankingEntry: "Ranking: measures such as betweenness",
  defineForLink: "Define a new link type for this link",
  closeMessage: "Close the message",
  // REQ-035: a starter question's run, said once on the graph page.
  starterPut: (items: number, links: number): string =>
    `The starter question put ${new Intl.NumberFormat("en-GB").format(items)} ${items === 1 ? "item" : "items"} and ${new Intl.NumberFormat("en-GB").format(links)} ${links === 1 ? "link" : "links"} on the graph.`,
  starterTooMany: (atLeast: number): string => `At least ${new Intl.NumberFormat("en-GB").format(atLeast)} items match that question, more than can be shown, so nothing was put on the graph.`,
  starterCap: "That would put more on the graph than it can hold, so nothing was put on it.",
  starterGone: "That starter question is no longer offered for this case, so nothing was put on the graph.",
  starterEditor: "You need to be an Editor of this case to put a question's answer on the graph.",
  starterFailed: "The starter question could not be run just now, so nothing was put on the graph. Try again in a few minutes.",
  withoutScripts: "Without scripts,",
  openSaved: "open a saved view",
  asTables: "to see it as tables.",
  viewsCaption: "Saved views of this case",
  // Batch 8 (0.7.5; the owner's R50 (E), sketch 0.3 key E): the sections under the graph fold, and one control hides them all.
  belowLabel: "Under the graph",
  hideBelow: "Hide this section",
  hideBelowSays: "hides everything but the graph and its side column; each section below also folds on its own.",
  showBelow: "Show the sections under the graph",
  showBelowSays: "The matrix view, match strictness and saved views are hidden, so the graph and its side column are the focus.",
  matrixNeedsScripts: "The matrix view is drawn from the live graph, which needs scripts switched on. Each saved view below has its own matrix view, as tables.",
  noViews: "This case has no saved views.",
  // G4 GRAPH (d, E): each fold under the graph says what it holds, folded or open.
  matrixHolds: "the graph's items and links, as two tables",
  viewsHolds: (count: number): string => (count === 0 ? "none yet" : count === 1 ? "1 saved view" : `${count} saved views`),
  canvasLabel: "The case's live graph",
  connecting: "Opening the live graph…",
  // GG2e2: the read-only actions, the legend and the live Matrix.
  canvasHelp:
    "Tab to the graph to start at its first item. Arrow keys follow a link; L steps through the focused item's links; Ctrl and an arrow key moves within the selection; Ctrl, Shift and an arrow key walks every item. Plus and minus zoom, and F fits the graph to the view.",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  fit: "Fit to view",
  legend: "Legend",
  moveLegend: "Move the legend",
  // GG2h2: the Labels menu and the legend's value icons (`modules/graph/liveLabels.ts`).
  labels: "Labels",
  labelsTitle: "Name items by",
  labelsKept: "Kept in this browser only: never sent, and not part of the case.",
  labelsClose: "Close",
  legendIcons: "Icons by value",
  // G4 GRAPH (d, row 7): the legend's two lists, each type with how many are on the graph.
  // The review's S5: what an empty graph says on its canvas.
  emptyGraph: "Nothing is on this case's graph yet. Choose Where to start, search this case, or Find connections to put items on it.",
  legendItems: "Item types on the graph",
  legendLinks: "Link types on the graph",
  // GG2h1: the Icons menu (`modules/graph/liveIcons.ts`) and an item's own picture in the panel (`modules/graph/livePictures.ts`).
  icons: "Icons",
  iconsTitle: "Draw items with",
  iconsKept: "Kept in this browser only: never sent, and not part of the case.",
  iconsClose: "Close",
  pictureTitle: "Picture",
  // PV-GRAPH item 5: the form folded behind these words.
  pictureAdd: "Add a picture",
  pictureHint: "A picture is added to the case as evidence, with its marking and legal basis. Any earlier one is kept.",
  pictureFile: "Picture file",
  pictureMarking: "Marking",
  pictureBasis: "Legal basis",
  pictureSet: "Set picture",
  pictureRemove: "Remove picture",
  // GG2h3: the manual same-as and split's reason box (the module's words are `modules/graph/liveResolution.ts`).
  resolveReason: "Why? (required, kept with the change, up to 1,000 characters)",
  // GG3h: what is lit, from the timeline's window.
  selectLit: "Select what is lit",
  // GG3i: playback.
  playback: "Playback",
  play: "Play",
  speed: "Speed",
  playStart: "Back to the start",
  panelTitle: "Selected item",
  panelItem: "Item",
  panelType: "Type",
  nothingSelected: "None selected",
  matrix: "Matrix view",
  matrixKeys:
    "Each table is a grid: Tab reaches it once. The arrow keys move between cells; Home and End go to the ends of a row, and with Ctrl to the first and last cell; Page Down and Page Up turn the page; Enter selects a row on the graph too, and Space adds it to the selection or takes it out; Show puts the graph's focus on that item.",
  sortStrength: "Sort links by connection strength",
  sortRarity: "Sort links by rarity",
  // GG2f1a: the expansion's one control drawn by the server (the menu and the prompts are the module's, `modules/graph/liveExpand.ts`).
  showLinksAmong: "Show links among the view",
  // GG2g1: the selection bar, hidden links, and saving the selection as a view (the module's words are `modules/graph/liveSelection.ts`).
  selection: "Selection",
  showHidden: "Show hidden links",
  saveTitle: "Save as a view",
  saveName: "Name of the view",
  save: "Save the view",
  cancel: "Cancel",
  // GG2g2: arranging and clearing (the module's words are `modules/graph/liveArrange.ts`).
  arrange: "Arrange",
  layout: "Layout",
  grid: "Grid",
  previousPositions: "Show previous positions",
  previousList: "Previous positions",
  clearGraph: "Clear the graph",
  // GG2g3: groups (the module's words are `modules/graph/liveGroups.ts`).
  // GG2g4: the suppression mark's reason box and a drawn item in the panel (the module's words are `modules/graph/liveMarks.ts`).
  markTitle: "Mark this record for suppression (hides nothing yet)",
  markReason: "Why should it be suppressed? (required, kept with the mark)",
  markSend: "Mark for suppression",
  panelDrawn: "Drawn",
  groupsTitle: "Groups",
  groupsList: "Groups",
  communities: "Communities",
  collapseAll: "Collapse all",
  expandAll: "Expand all",
  bubblesBy: "Bubbles by",
  byType: "Entity type",
  byCommunity: "Community",
  bubbles: "Bubbles",
  // AE3: exporting the chart (the module's words are `CHART_WORDS` below; a blocked export and every refusal are AE2's).
  exportChart: "Export the chart",
  exportChartLede: "Exports a picture of the graph as it is drawn now, marked with its handling. Each export is recorded.",
  exportSend: "Export",
  justification: ASSESSMENT_WORDS.justification,
  originatorReference: ASSESSMENT_WORDS.originatorReference,
  overrideLede: ASSESSMENT_WORDS.overrideLede,
  overrideButton: ASSESSMENT_WORDS.overrideButton,
  // GG4i2: the Ranking section (the module's words are `modules/graph/liveMetrics.ts` and the shared `metrics/ranking.ts`).
  ranking: "Ranking",
  rankBy: "Rank by",
  compareWith: "Compare with",
  rank: "Rank",
  strengthLegend: "Strength legend",
  // GG4i3: a group shown as one, in the selected item's panel, and its explanation (the module's words are `modules/graph/liveExplain.ts`;
  // the Match strictness section's are `server/views/matchStrictnessWords.ts`).
  panelGroup: "Group",
  explainTitle: "Why these are shown as one",
  close: "Close",
  clearSays: "This takes them off the case's graph for everyone in the case. Nothing is deleted from the data.",
  // GG4g2: the pathfinder's dialogs (the module's words are `modules/graph/livePaths.ts`'s, which `live-paths.test.ts` holds these to).
  pathsTitle: "Find paths",
  pathsTo: "To",
  pathsSend: "Find paths",
  pathsRoutes: "Routes",
  pathsNext: "Next route",
  pathsPrevious: "Previous route",
  pathsClose: "Close",
  pathsAsTable: "See the route as a table",
  pathsErrorTitle: "The routes could not be found",
  unreadable: "This case could not be read just now. Nothing is shown. Try again in a few minutes.",
  toCase: "Back to this case",
  // GR1e2: the way to the case's history page, where a step is restored (`server/caseHistory.ts`).
  history: "History and restore",
  back: "Back to Home",
} as const;

/** The chart's words in the module (slice AE3): the template's, and AE2's for a blocked export, the override and every refusal. */
export const CHART_WORDS = {
  button: LIVE_WORDS.exportChart,
  title: LIVE_WORDS.exportChart,
  lede: LIVE_WORDS.exportChartLede,
  send: LIVE_WORDS.exportSend,
  exporting: "Exporting the chart…",
  exported: (name: string): string => `The chart was exported as ${name}.`,
  nothingToExport: "The graph holds nothing you may see, so there is nothing to export.",
  notYours: "You cannot export from this case.",
  blockedHard: ASSESSMENT_WORDS.blockedHard,
  blockedSoft: ASSESSMENT_WORDS.blockedSoft,
  overrideNotYours: ASSESSMENT_WORDS.overrideNotYours,
  editorOnly: ASSESSMENT_WORDS.editorOnly,
  refused: ASSESSMENT_WORDS.exportRefused,
  failed: ASSESSMENT_WORDS.exportFailed,
} as const;

/** The words the graph module reads from the page's data block (decision 1: a module's words come from the page). */
export const LIVE_MODULE_WORDS = {
  canvasLabel: LIVE_WORDS.canvasLabel,
  showBelow: LIVE_WORDS.showBelow,
  showBelowSays: LIVE_WORDS.showBelowSays,
  connecting: LIVE_WORDS.connecting,
  ended: "Your session has ended, so the live graph has stopped. Sign in again to carry on.",
  retrying: "The live graph could not be reached. Trying once more…",
  unreachable: "The live graph could not be reached. Try again in a few minutes, or read the case's saved views below.",
  tooLargeTitle: SAVED_VIEW_WORDS.tooLargeTitle,
  /** The canvas's figure (`ViewOverCapDialog.tsx`'s `figure`), and that nothing was drawn in part. */
  kinds: { nodes: "nodes", edges: "links" },
  nothingChanged: "Nothing on the graph has changed.",
  options: {
    save_as_view: SAVED_VIEW_WORDS.optionWords.save_as_view,
    filter: SAVED_VIEW_WORDS.optionWords.filter,
    promote_to_batch: SAVED_VIEW_WORDS.optionWords.promote_to_batch,
  },
  noName: "with no name",
} as const;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isFilled = (value: unknown): value is string => typeof value === "string" && value.length > 0;

/** The case's name, when the body is the case asked for (`Investigation`); `undefined` when it is not. */
export function caseNameOf(caseId: string, body: unknown): string | undefined {
  if (!isObject(body) || body["id"] !== caseId || !isFilled(body["name"])) return undefined;
  return body["name"];
}

export interface ViewLink {
  href: string;
  name: string;
}

/** The case's saved views as links, in the route's order; `undefined` when the body is not the route's list for this case. */
export function viewLinksOf(caseId: string, body: unknown): ViewLink[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const links: ViewLink[] = [];
  for (const row of body as unknown[]) {
    if (!isObject(row) || !VIEWS_REQUIRED.every((field) => field in row) || !Object.keys(row).every((key) => VIEWS_REQUIRED.includes(key))) return undefined;
    if (!isFilled(row["id"]) || row["case_id"] !== caseId || !isFilled(row["name"])) return undefined;
    links.push({ href: viewHref(caseId, row["id"]), name: row["name"] });
  }
  return links;
}
