/**
 * The Analyse panel's words (FC2; R96, R97; the governing prototype's `graph` screen, its Analyse panel), as the prototype says them
 * where the build does the same; where it does not, the build's own words, said plainly.
 */
export const ANALYSE_WORDS = {
  title: "Analyse",
  tabsLabel: "Analyse",
  tabs: { connected: "How are these connected?", query: "Query", metrics: "Metrics" },
  from: "From",
  to: "To",
  // The prototype's "Up to [6] steps", as a short choice's legend (REQ-006: radios).
  upTo: "Up to how many steps",
  find: "Find the connection",
  /** The steps the paths route takes (`PathRequest.max_hops`, 1 to 8: ADR-033); the prototype's 10 is past its ceiling. */
  stepChoices: [3, 4, 5, 6, 8] as const,
  stepsDefault: 6,
  /** FC3 (C-2108): the label over the tool's answer to a question Ask AI's Try link put. The page wrote the question from the items
   * the answer cited, so the prototype's "put into words by AI" would not be true; AI named the items. */
  viaAi: { lead: "Asked through AI.", rest: "AI named these two items; the route below is worked out by the tool, not the model." },
  found: (steps: number): string => `${steps} step${steps === 1 ? "" : "s"}, shown on the graph:`,
  none: (steps: number, from: string, to: string): string => `No connection within ${steps} steps between ${from} and ${to}.`,
  offGraph: (count: number): string => `${count} of these ${count === 1 ? "isn't" : "aren't"} on the case's graph yet.`,
  note: "A found path is shown, not stored.",
  // FC1 (R96; the conductor's ruling C-0154): the prototype's "Add them to the case" under a found path, and what it says after.
  addPath: "Add them to the case",
  added: (n: number): string => (n === 0 ? "Nothing was added: these items are on the case's graph already." : `${n} item${n === 1 ? "" : "s"} added to the case. Case history records it.`),
  notShown: (n: number): string => ` ${n} of them could not be added.`,
  addNeedsEditor: "You need the Editor level on this case to add to it. Nothing was added.",
  addNeedsRight: "You need the right to investigate cases to add to this case. Nothing was added.",
  addFailed: "The items could not be added just now. Nothing was added. Try again.",
  addNoRoute: "That connection is no longer found, so nothing was added.",
  // The review of FC1 part 3, M1: the route found again is not the one shown.
  addChanged: "That connection has changed. Look at it again. Nothing was added.",
  nothingAdded: "Nothing was added.",
  sameItem: "Choose two different items.",
  chooseSome: "Choose 2 to 25 items on the case's graph.",
  chosen: (count: number, links: number, joined: number): string =>
    // The review of FC2, S3: the prototype's words.
    `${count} items selected (Shift-click on the graph, up to 25). ${links} link${links === 1 ? "" : "s"} ${links === 1 ? "joins" : "join"} ${joined} of them, shown on the graph.`,
  unjoined: (steps: number, names: string[]): string => `Not connected within ${steps} steps: ${names.join(", ")}.`,
  notOnGraph: "Choose items on the case's graph.",
  stepsNotOffered: "Choose up to 3, 4, 5, 6 or 8 steps.",
  unreadable: "The connection could not be found just now. Try again in a moment.",
  // The review of FC2, S2: the paths route's other refusals, each for what it is.
  caseGone: "This case could not be found, or you cannot open it, so nothing was found.",
  notAsked: "The connection could not be asked as chosen. Choose the items and steps again.",
  // S1: the rights unread, as the page's tools say it (`LIVE_WORDS.toolsUnread`), apart from a right not held.
  rightsUnread: "Whether you may analyse this graph could not be read just now. Try again in a moment.",
  // M3: the graph's items unread, or past the cap (after the cap's own sentence): never said as an empty graph.
  itemsUnread: "The items on this case's graph could not be read just now, so there is nothing to analyse. Try again in a moment.",
  overCap: "The case's graph holds more than you can open at once, so it cannot be analysed here. Take some items off the graph first.",
  // S4: Metrics with items on the graph but no link between them.
  noLinks: "No item on this case's graph is linked to another yet.",
  noItems: "Nothing is on this case's graph yet, so there is nothing to analyse.",
  needsRight: "You need the right to investigate cases to analyse this graph.",
  queryLede: "Find a pattern of items and links in this case, such as a person held at a place who used a device.",
  queryLink: "Build a query",
  mostTitle: "Most connected",
  links: (n: number): string => `${n} link${n === 1 ? "" : "s"}`,
  // S3: the prototype's note.
  mostNote: "Counts only what is in this case. A missing record changes the answer.",
} as const;
