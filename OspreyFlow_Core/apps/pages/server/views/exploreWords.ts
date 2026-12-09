/**
 * The words of the Explore and Find connections pages, and the views they are drawn from (slice GG4g; ADR-100 and ADR-116; ADR-152
 * decisions 5, 6, 8 and 12; FUNCTIONS rows `graph-extras` and `find-connections`; scenario EX). Nothing here is a call or a right: a
 * word, or a function from what the Conduit answered to what a template draws.
 *
 * **The strict reader.** A body is read field by field against the routes' models (`packages/schemas/explore.py`; `Connections` and
 * `Path`, `packages/schemas/domain.py`; `SuggestResponse`, `services/api/search.py`). Every field the route sends (`REQUIRED`;
 * FastAPI sends a field's default too) must be there, of its type; a ranking whose `offset` is not the one asked or whose `total` is
 * under its rows, a route that does not run from the chosen From to the chosen To link by link, or a degree that is not the one asked
 * is not a view (`undefined`), said as "could not be read", never as an empty figure (rule 2).
 * **The field census.** `CENSUS` names, for each model, the fields the pages draw and the fields they leave out; Scenario EX's "Left
 * out, by field name" sentence names the same, and `tests/glass_trees/test_govuk_explore_scenario.py` holds both to the models' fields.
 *
 * **Every figure is the route's.** Each count, total, rank and route is drawn as sent and in the order sent; the pages add nothing up
 * and cut nothing. The one order they choose is of the types in *What this case holds*, which the route sends as a map with no order:
 * most first, ties by name, as the React panel lists them. A type the route counts as none is not listed (`spec/02`: "types with none
 * left out"). A node is its name and type as text (`namedLabel`, the canvas's default label, from the shared package), never its id;
 * a link's type is its name in sentence case (`linkTypeName`, ADR-091) and its count named by what it counts (`linkCaption`).
 *
 * **Times are UTC**, written by hand so they are the same on every engine. Plain words, British English.
 */
import { eventsNoun, linkCaption, linkTypeName, namedLabel } from "@ospreyflow/glass-shared";

/** Each model the pages read: the fields they draw and the fields they leave out (Scenario EX names the same). */
export const CENSUS = {
  TypeCounts: { drawn: ["nodes", "edges", "computed_at"], left: [] },
  RankedNodes: { drawn: ["nodes", "total", "offset", "computed_at"], left: [] },
  RankedNode: { drawn: ["node", "degree"], left: [] },
  RankedLinks: { drawn: ["links", "total", "offset", "computed_at"], left: [] },
  RankedLink: { drawn: ["edge", "source", "target"], left: [] },
  BusiestDays: { drawn: ["days", "total", "offset", "computed_at"], left: [] },
  BusyDay: { drawn: ["start", "count"], left: ["end"] },
  Groups: { drawn: ["groups", "total_groups", "not_shown_groups", "bridges", "total_bridges", "computed_at"], left: [] },
  Group: { drawn: ["size", "dominant_type", "central"], left: ["id", "central_links"] },
  Bridge: { drawn: ["node", "groups_reached", "links"], left: [] },
  WhatsNew: { drawn: ["loads", "loads_total", "confirmed", "confirmed_total", "marked", "marked_total", "computed_at"], left: [] },
  LoadSummary: { drawn: ["load_id", "nodes", "links", "latest"], left: ["recipe_id", "recipe_version"] },
  ConfirmedNode: { drawn: ["node", "confirmed_at"], left: ["confirmed_by"] },
  MarkedNode: { drawn: ["node", "marked_at", "reason"], left: ["marked_by"] },
  Connections: { drawn: ["degree", "paths", "more", "searched_to"], left: [] },
  Path: { drawn: ["nodes", "edges", "length"], left: [] },
  SuggestResponse: { drawn: ["nodes", "more"], left: ["source", "limited", "limited_why"] },
  // Batch 2 (REQ-035): Where to start's starter questions; a question's id is its form's value, its pattern is the route's to rebuild.
  StarterQuestions: { drawn: ["questions", "total"], left: [] },
  StarterQuestion: { drawn: ["id", "question"], left: ["pattern"] },
} as const;

type Model = keyof typeof CENSUS;

/** Every field each model sends: the strict reader asks for each one. */
export const REQUIRED = Object.fromEntries(Object.entries(CENSUS).map(([model, { drawn, left }]) => [model, [...drawn, ...left]])) as Record<Model, string[]>;

/** The page sizes: the route's default of 10 for a ranking, and 5 for an opened type (the React panel's `TOP_PER_TYPE`). */
export const RANKING_PAGE = 10;
export const TYPE_PAGE = 5;
/** ADR-116's figures (`packages/schemas/domain.py`): the furthest a search may be widened. */
export const CONNECTIONS_CEILING = 8;
/** The fewest letters suggest takes (`SUGGEST_MIN_CHARS`, `services/api/search.py`). */
export const SUGGEST_MIN_CHARS = 2;
export const SUGGEST_LIMIT = 10;

const COUNT = new Intl.NumberFormat("en-GB");
export const formatNumber = (n: number): string => COUNT.format(n);
const plural = (n: number, one: string, many: string): string => `${COUNT.format(n)} ${n === 1 ? one : many}`;
const pad = (n: number): string => String(n).padStart(2, "0");
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dateOf = (iso: string): Date => new Date(iso);
const dayWords = (at: Date): string => `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()] as string} ${at.getUTCFullYear()}`;
const clock = (at: Date): string => `${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}`;
/** "4 March 2026 at 08:00 UTC". */
export const whenWords = (iso: string): string => `${dayWords(dateOf(iso))} at ${clock(dateOf(iso))} UTC`;

const UNREADABLE_TAIL = "Nothing is shown, and nothing has changed. Try again in a few minutes.";

export const EXPLORE_WORDS = {
  title: "Explore the case's data",
  lead: "What the case's data holds, and where to start in it. Every figure is of the case's datasets as you may see them.",
  holds: "What this case holds",
  entityTypes: "Entity types in this case",
  linkTypes: "Link types in this case",
  entityColumns: ["Entity type", "Count"],
  linkColumns: ["Link type", "Count"],
  nothingHeld: "This case's data holds nothing you can see yet.",
  counted: (iso: string): string => `Counted at ${clock(dateOf(iso))} UTC, and again after any change.`,
  top: "Most connected",
  // R201: the live graph's empty state, from the same ranking: each item's button, the way to the whole list, and what an add did.
  putItemOnGraph: "Put on graph",
  fullList: "See them all in Where to start",
  putSaid: "It has been put on the case's graph.",
  putNotSaid: "It could not be put on the case's graph. Nothing has changed, and there is nothing you need to do.",
  backToGraph: "Back to the case's graph",
  byType: "By entity type",
  links: "Busiest links",
  days: "Busiest days",
  groups: "Groups and bridges",
  news: "What's new",
  loads: "Loads",
  confirmed: "Confirmed",
  marked: "Marked for suppression",
  noneSeen: "None you can see.",
  /** "The 10 most connected of 3,204." */
  firstOf: (shown: number, what: string, total: number): string => `The ${COUNT.format(shown)} ${what} of ${COUNT.format(total)}.`,
  allShown: (total: number): string => `All ${COUNT.format(total)} shown.`,
  /** "Most connected 11 to 20 of 3,204." */
  ranks: (heading: string, from: number, to: number, total: number, last: boolean): string =>
    `${heading} ${COUNT.format(from)} to ${COUNT.format(to)} of ${COUNT.format(total)}${last ? ": the last of them" : ""}.`,
  pastTheEnd: (total: number): string => `None past the first ${COUNT.format(total)}.`,
  /** Each paging link names its block, so two links of one page never share their words: "Show the next 10 most connected". */
  next: (n: number, noun: string): string => `Show the next ${COUNT.format(n)} ${noun}`,
  first: (n: number, noun: string): string => `Show the first ${COUNT.format(n)} ${noun}`,
  ofType: (type: string): string => `most connected of ${type}`,
  busiestLinks: "busiest links",
  busiestDays: "busiest days",
  mostConnected: "most connected",
  busiest: "busiest",
  // REQ-035 (batch 2; the owner's R24): Where to start's starter questions, each run with one action by an Editor.
  starters: "Starter questions",
  startersSaid: (shown: number, total: number): string =>
    `${total === 1 ? "1 starter question suits" : `${formatNumber(total)} starter questions suit`} this case.${shown < total ? ` The first ${formatNumber(shown)} are shown.` : ""}`,
  noStarters: "No starter question suits this case's types.",
  toPatterns: "Build a query of your own in the query builder",
  putOnGraph: "Put its answer on the graph",
  editorsRun: "An Editor of the case can put a question's answer on the graph.",
  // REQ-065 (batch 2; the owner's R24): an item opened in the Inspector, from the page's own read of it.
  inspector: "Inspector",
  inspectorName: "Name",
  inspectorType: "Type",
  inspectorMarking: "Marking",
  inspectorLinks: "Links to items you can see",
  notAmong: "That item is not among those Explore shows you here.",
  closeInspector: "Close the Inspector",
  riskOf: "Neighbourhood risk",
  nodeRow: (label: string, type: string, degree: number): string => `${label} · ${type} · ${plural(degree, "link", "links")}`,
  linkRow: (from: string, to: string, caption: string): string => `${from} → ${to} · ${caption}`,
  dayRow: (iso: string, count: number): string => `${WEEKDAYS[dateOf(iso).getUTCDay()] as string} ${dayWords(dateOf(iso))} · ${plural(count, "event", "events")}`,
  typeRow: (type: string, count: number): string => `${type} · ${COUNT.format(count)}`,
  groupsShown: (shown: number, total: number, notShown: number): string =>
    `The largest ${COUNT.format(shown)} of ${COUNT.format(total)} groups${notShown > 0 ? `; ${COUNT.format(notShown)} not shown.` : "."}`,
  noGroups: "No groups you can see.",
  bridgesShown: (shown: number, total: number): string => `The strongest ${COUNT.format(shown)} of ${COUNT.format(total)} bridges.`,
  groupRow: (size: number, type: string, around: string): string => `Group of ${COUNT.format(size)} · mostly ${type} · around ${around}`,
  bridgeRow: (label: string, reached: number, links: number): string => `${label} · reaches ${plural(reached, "other group", "other groups")} · ${plural(links, "link", "links")}`,
  /** A case too large to group (the route's 409 `limit_exceeded`), both figures: the React panel's sentence, with nodes said as entities. */
  tooLarge: (capKind: string, wouldBe: number, cap: number): string =>
    `Too large to group here: ${COUNT.format(wouldBe)} ${capKind === "nodes" ? "entities" : "links"}, more than ${COUNT.format(cap)}.`,
  latestOf: (shown: number, total: number, what: string): string => `The latest ${COUNT.format(shown)} of ${COUNT.format(total)} ${what}.`,
  allOf: (total: number, what: string): string => `All ${COUNT.format(total)} ${what} shown.`,
  noLoads: "No loads you can see.",
  noConfirmed: "Nothing confirmed you can see.",
  noMarked: "Nothing marked you can see.",
  load: (nodes: number, links: number, latest: string): string => `A load of ${plural(nodes, "entity", "entities")} and ${plural(links, "link", "links")}, the latest on ${whenWords(latest)}`,
  outsideLoad: (nodes: number, links: number, latest: string): string =>
    `Written outside a load: ${plural(nodes, "entity", "entities")} and ${plural(links, "link", "links")}, the latest on ${whenWords(latest)}`,
  confirmedRow: (label: string, type: string, at: string): string => `${label} · ${type} · confirmed on ${whenWords(at)}`,
  markedRow: (label: string, type: string, at: string, reason: string): string => `${label} · ${type} · marked for suppression on ${whenWords(at)} · “${reason}” · hides nothing yet`,
  unnamed: (type: string): string => `${/^[AEIOU]/i.test(type) ? "An" : "A"} ${type} with no name`,
  /** GG4g2: the pathfinder's page, linked from each of these pages. */
  toPaths: "Find paths",
  unreadable: `The case's figures could not be read just now. ${UNREADABLE_TAIL}`,
  toCase: "Back to the case",
  back: "Back to Home",
} as const;

export const CONNECTIONS_WORDS = {
  title: "Find connections",
  lead: "How two things in the case's data are connected, through what you may see: the fewest links between them first, then one more at a time, up to eight.",
  formHeading: "From and To",
  from: "From",
  to: "To",
  hint: "Type part of a name for each, then find the matches.",
  findMatches: "Find matches",
  find: "Find connections",
  whichFrom: "Which is From?",
  whichTo: "Which is To?",
  match: (label: string, type: string): string => `${label} (${type})`,
  noMatch: (typed: string): string => `Nothing you can see matches “${typed}”.`,
  moreMatch: "More match than are shown; type more of the name.",
  problem: "There is a problem",
  tooShort: (end: "From" | "To"): string => `Enter at least ${SUGGEST_MIN_CHARS} letters of a name for ${end}.`,
  choose: (end: "From" | "To"): string => `Choose which is ${end}.`,
  routes: "Routes",
  apart: (from: string, to: string, degree: number): string => `${from} and ${to} are ${plural(degree, "degree", "degrees")} apart.`,
  atDegree: (degree: number): string => `At ${plural(degree, "degree", "degrees")}`,
  more: (shown: number): string => `More routes at this degree than are shown (${COUNT.format(shown)} shown).`,
  noneAt: (degree: number): string => `No route at exactly ${plural(degree, "degree", "degrees")}.`,
  noneUpTo: (reach: number): string => `No route was found up to ${plural(reach, "degree", "degrees")}.`,
  widen: (degree: number): string => `Show routes at ${plural(degree, "degree", "degrees")}`,
  lookFurther: (degree: number): string => `Look for routes at ${plural(degree, "degree", "degrees")}`,
  toPaths: "Find paths",
  unreadable: `The connections could not be read just now. ${UNREADABLE_TAIL}`,
  noRight: "Finding connections needs the right to investigate, which your account does not hold. Ask an administrator to give it to you.",
  toCase: "Back to the case",
  back: "Back to Home",
} as const;

// ------------------------------------------------------------------------------------------------ the strict reader

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isTime = (value: unknown): value is string => isText(value) && !Number.isNaN(Date.parse(value));
const isTimeOrNull = (value: unknown): value is string | null => value === null || isTime(value);
const has = (body: Record<string, unknown>, model: Model): boolean => REQUIRED[model].every((field) => field in body);
const listOf = <T>(value: unknown, read: (item: unknown) => T | undefined): T[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const out: T[] = [];
  for (const item of value) {
    const one = read(item);
    if (one === undefined) return undefined;
    out.push(one);
  }
  return out;
};

/** A node as the pages need one: its id (to match a route's ends, never drawn), its type and its name. */
export interface SeenNode {
  id: string;
  type: string;
  label: string;
}
export function nodeOf(value: unknown): SeenNode | undefined {
  if (!isObject(value) || !isText(value["id"]) || !isText(value["type"]) || !isObject(value["properties"])) return undefined;
  const label = namedLabel({ type: value["type"], properties: value["properties"] } as unknown as Parameters<typeof namedLabel>[0]) ?? EXPLORE_WORDS.unnamed(value["type"]);
  return { id: value["id"], type: value["type"], label };
}
interface SeenEdge {
  id: string;
  type: string;
  source: string;
  target: string;
  occurrences: number;
}
function edgeOf(value: unknown): SeenEdge | undefined {
  if (!isObject(value) || !isText(value["id"]) || !isText(value["type"]) || !isText(value["source"]) || !isText(value["target"]) || !isCount(value["occurrences"])) return undefined;
  return { id: value["id"], type: value["type"], source: value["source"], target: value["target"], occurrences: value["occurrences"] };
}
const counts = (value: unknown): [string, number][] | undefined => {
  if (!isObject(value)) return undefined;
  const out: [string, number][] = [];
  for (const [name, n] of Object.entries(value)) {
    if (!isCount(n)) return undefined;
    out.push([name, n]);
  }
  return out;
};

/** `StarterQuestions` (`packages/schemas/explore.py`): each question's id and words, and how many suit the case in all (rule 2). */
export interface Starters {
  questions: { id: string; question: string }[];
  total: number;
}
export function startersOf(body: unknown): Starters | undefined {
  if (!isObject(body) || !has(body, "StarterQuestions") || !isCount(body["total"])) return undefined;
  const questions = listOf(body["questions"], (q) => (isObject(q) && has(q, "StarterQuestion") && isText(q["id"]) && q["id"] !== "" && isText(q["question"]) && isObject(q["pattern"]) ? { id: q["id"], question: q["question"] } : undefined));
  if (!questions || questions.length > body["total"]) return undefined;
  return { questions, total: body["total"] };
}

export interface Holds {
  entities: [string, number][];
  links: [string, number][];
  computed_at: string | null;
}
export function holdsOf(body: unknown): Holds | undefined {
  if (!isObject(body) || !has(body, "TypeCounts") || !isTimeOrNull(body["computed_at"])) return undefined;
  const entities = counts(body["nodes"]);
  const links = counts(body["edges"]);
  if (!entities || !links) return undefined;
  const order = (list: [string, number][]): [string, number][] => list.filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { entities: order(entities), links: order(links), computed_at: body["computed_at"] };
}

export interface Ranking<R> {
  rows: R[];
  total: number;
  offset: number;
  computed_at: string | null;
}
function rankingOf<R>(body: unknown, model: "RankedNodes" | "RankedLinks" | "BusiestDays", list: string, offset: number, read: (item: unknown) => R | undefined): Ranking<R> | undefined {
  if (!isObject(body) || !has(body, model) || !isCount(body["total"]) || !isCount(body["offset"]) || !isTimeOrNull(body["computed_at"])) return undefined;
  const rows = listOf(body[list], read);
  if (!rows || body["offset"] !== offset) return undefined;
  // A page of rows the total does not hold, or rows past the total, is not the route's ranking.
  if (rows.length > 0 && body["offset"] + rows.length > body["total"]) return undefined;
  return { rows, total: body["total"], offset: body["offset"], computed_at: body["computed_at"] };
}
/** A ranked item (batch 2, REQ-065): its row's words, and what the Inspector shows of it, from the route's own answer. Its id is the
 * product's own item id, put in an address alone, never drawn. */
export interface NodeRow {
  text: string;
  node: SeenNode;
  degree: number;
  marking: string | null;
}
export const rankedNodesOf = (body: unknown, offset: number): Ranking<NodeRow> | undefined =>
  rankingOf(body, "RankedNodes", "nodes", offset, (item) => {
    if (!isObject(item) || !has(item, "RankedNode") || !isCount(item["degree"])) return undefined;
    const node = nodeOf(item["node"]);
    if (!node) return undefined;
    const handling = (item["node"] as Record<string, unknown>)["handling"];
    const marking = isObject(handling) && isText(handling["classification"]) ? handling["classification"] : null;
    return { text: EXPLORE_WORDS.nodeRow(node.label, node.type, item["degree"]), node, degree: item["degree"], marking };
  });
export const rankedLinksOf = (body: unknown, offset: number): Ranking<string> | undefined =>
  rankingOf(body, "RankedLinks", "links", offset, (item) => {
    if (!isObject(item) || !has(item, "RankedLink")) return undefined;
    const edge = edgeOf(item["edge"]);
    const source = nodeOf(item["source"]);
    const target = nodeOf(item["target"]);
    if (!edge || !source || !target) return undefined;
    const sourceNode = { type: source.type, properties: (item["source"] as Record<string, unknown>)["properties"] } as unknown as Parameters<typeof eventsNoun>[1];
    return EXPLORE_WORDS.linkRow(source.label, target.label, linkCaption(linkTypeName(edge.type, []), edge.occurrences, eventsNoun(edge.type, sourceNode)));
  });
export const busiestDaysOf = (body: unknown, offset: number): Ranking<string> | undefined =>
  rankingOf(body, "BusiestDays", "days", offset, (item) => {
    if (!isObject(item) || !has(item, "BusyDay") || !isTime(item["start"]) || !isTime(item["end"]) || !isCount(item["count"])) return undefined;
    return EXPLORE_WORDS.dayRow(item["start"], item["count"]);
  });

export type GroupsRead =
  | { kind: "groups"; groups: string[]; bridges: string[]; said: string; bridgesSaid: string | null; computed_at: string | null }
  | { kind: "too large"; said: string };
export function groupsOf(status: number, body: unknown): GroupsRead | undefined {
  if (status === 409) {
    if (!isObject(body) || body["error"] !== "limit_exceeded" || !isText(body["cap_kind"]) || !isCount(body["cap"]) || !isCount(body["would_be"])) return undefined;
    return { kind: "too large", said: EXPLORE_WORDS.tooLarge(body["cap_kind"], body["would_be"], body["cap"]) };
  }
  if (status !== 200 || !isObject(body) || !has(body, "Groups") || !isTimeOrNull(body["computed_at"])) return undefined;
  const { total_groups: total, not_shown_groups: notShown, total_bridges: totalBridges } = body;
  if (!isCount(total) || !isCount(notShown) || !isCount(totalBridges)) return undefined;
  const groups = listOf(body["groups"], (item) => {
    if (!isObject(item) || !has(item, "Group") || !isText(item["id"]) || !isCount(item["size"]) || !isText(item["dominant_type"]) || !isCount(item["central_links"])) return undefined;
    const central = nodeOf(item["central"]);
    return central && EXPLORE_WORDS.groupRow(item["size"], item["dominant_type"], central.label);
  });
  const bridges = listOf(body["bridges"], (item) => {
    if (!isObject(item) || !has(item, "Bridge") || !isCount(item["groups_reached"]) || !isCount(item["links"])) return undefined;
    const node = nodeOf(item["node"]);
    return node && EXPLORE_WORDS.bridgeRow(node.label, item["groups_reached"], item["links"]);
  });
  if (!groups || !bridges || groups.length > total || bridges.length > totalBridges) return undefined;
  return {
    kind: "groups",
    groups,
    bridges,
    said: total === 0 ? EXPLORE_WORDS.noGroups : EXPLORE_WORDS.groupsShown(groups.length, total, notShown),
    bridgesSaid: totalBridges > 0 ? EXPLORE_WORDS.bridgesShown(bridges.length, totalBridges) : null,
    computed_at: body["computed_at"],
  };
}

export interface NewsList {
  said: string;
  rows: string[];
}
export interface News {
  loads: NewsList;
  confirmed: NewsList;
  marked: NewsList;
  computed_at: string | null;
}
const shown = (rows: string[], total: number, what: string, none: string): NewsList => ({
  said: total === 0 ? none : rows.length < total ? EXPLORE_WORDS.latestOf(rows.length, total, what) : EXPLORE_WORDS.allOf(total, what),
  rows,
});
export function newsOf(body: unknown): News | undefined {
  if (!isObject(body) || !has(body, "WhatsNew") || !isTimeOrNull(body["computed_at"])) return undefined;
  const { loads_total: loadsTotal, confirmed_total: confirmedTotal, marked_total: markedTotal } = body;
  if (!isCount(loadsTotal) || !isCount(confirmedTotal) || !isCount(markedTotal)) return undefined;
  const loads = listOf(body["loads"], (item) => {
    if (!isObject(item) || !has(item, "LoadSummary") || !isCount(item["nodes"]) || !isCount(item["links"]) || !isTime(item["latest"])) return undefined;
    if (item["load_id"] !== null && !isText(item["load_id"])) return undefined;
    return (item["load_id"] === null ? EXPLORE_WORDS.outsideLoad : EXPLORE_WORDS.load)(item["nodes"], item["links"], item["latest"]);
  });
  const confirmed = listOf(body["confirmed"], (item) => {
    if (!isObject(item) || !has(item, "ConfirmedNode") || !isTime(item["confirmed_at"]) || !isText(item["confirmed_by"])) return undefined;
    const node = nodeOf(item["node"]);
    return node && EXPLORE_WORDS.confirmedRow(node.label, node.type, item["confirmed_at"]);
  });
  const marked = listOf(body["marked"], (item) => {
    if (!isObject(item) || !has(item, "MarkedNode") || !isTime(item["marked_at"]) || !isText(item["marked_by"]) || !isText(item["reason"])) return undefined;
    const node = nodeOf(item["node"]);
    return node && EXPLORE_WORDS.markedRow(node.label, node.type, item["marked_at"], item["reason"]);
  });
  if (!loads || !confirmed || !marked || loads.length > loadsTotal || confirmed.length > confirmedTotal || marked.length > markedTotal) return undefined;
  return {
    loads: shown(loads, loadsTotal, "loads", EXPLORE_WORDS.noLoads),
    confirmed: shown(confirmed, confirmedTotal, "confirmed", EXPLORE_WORDS.noConfirmed),
    marked: shown(marked, markedTotal, "marked", EXPLORE_WORDS.noMarked),
    computed_at: body["computed_at"],
  };
}

// ------------------------------------------------------------------------------------------------ the Explore view

export type Block = "top" | "type" | "links" | "days";
export const BLOCKS: readonly Block[] = ["top", "type", "links", "days"];

/** Where the page is: the case, the opened type, and the one block paged and its offset. */
export interface ExploreState {
  caseId: string;
  type: string | null;
  more: Block | null;
  offset: number;
  /** REQ-065: the item opened in the Inspector, by its own id; `null` for none. */
  item?: string | null;
}

export const caseHref = (caseId: string): string => `/cases?case=${encodeURIComponent(caseId)}`;
/** The pathfinder's page of the case (slice GG4g2). */
export const pathsPageHref = (caseId: string): string => `/cases/paths?case=${encodeURIComponent(caseId)}`;
export const exploreHref = (state: { caseId: string; type: string | null; more?: Block | null; offset?: number; item?: string | null }, anchor: string): string => {
  const params = new URLSearchParams({ case: state.caseId });
  if (state.type !== null) params.set("type", state.type);
  if (state.more) {
    params.set("more", state.more);
    params.set("offset", String(state.offset ?? 0));
  }
  if (state.item) params.set("item", state.item);
  return `/cases/explore?${params.toString()}#${anchor}`;
};

export interface RankingView {
  said: string;
  /** Each row's words, and for an item the address that opens it in the Inspector (REQ-065). */
  rows: { text: string; href: string | null }[];
  start: number;
  next: { href: string; text: string } | null;
  first: { href: string; text: string } | null;
  counted: string | null;
}

/** A ranking's sentence and its links, from the route's own total and offset (rule 2: a page never passes for the whole). */
export function rankingView(read: Ranking<string | NodeRow>, state: ExploreState, block: Block, anchor: string, size: number, what: string, heading: string, noun: string): RankingView {
  const { total, offset } = read;
  const here = { caseId: state.caseId, type: state.type, more: state.more, offset: state.offset };
  const rows = read.rows.map((row) => (typeof row === "string" ? { text: row, href: null } : { text: row.text, href: exploreHref({ ...here, item: row.node.id }, "inspector") }));
  const pageAt = (at: number | null): string => exploreHref({ caseId: state.caseId, type: state.type, more: at === null ? null : block, offset: at ?? 0 }, anchor);
  const end = offset + rows.length;
  let said: string;
  if (total === 0) said = EXPLORE_WORDS.noneSeen;
  else if (rows.length === 0) said = EXPLORE_WORDS.pastTheEnd(total);
  else if (offset === 0 && end === total) said = EXPLORE_WORDS.allShown(total);
  else if (offset === 0) said = EXPLORE_WORDS.firstOf(rows.length, what, total);
  else said = EXPLORE_WORDS.ranks(heading, offset + 1, end, total, end === total);
  const left = total - end;
  return {
    said,
    rows,
    start: offset + 1,
    next: rows.length > 0 && left > 0 ? { href: pageAt(end), text: EXPLORE_WORDS.next(Math.min(size, left), noun) } : null,
    first: offset > 0 ? { href: pageAt(null), text: EXPLORE_WORDS.first(size, noun) } : null,
    counted: read.computed_at === null ? null : EXPLORE_WORDS.counted(read.computed_at),
  };
}

export interface ExploreView {
  kind: "explore";
  caseHref: string;
  pathsHref: string;
  holds: { entities: { name: string; count: string }[]; links: { name: string; count: string }[]; counted: string | null };
  top: RankingView;
  types: { name: string; text: string; href: string | null }[];
  opened: { name: string; ranking: RankingView } | null;
  links: RankingView;
  days: RankingView;
  groups: GroupsRead & { counted: string | null };
  news: News & { counted: string | null };
}

export function exploreView(
  state: ExploreState,
  read: { holds: Holds; top: Ranking<NodeRow>; type: Ranking<NodeRow> | null; links: Ranking<string>; days: Ranking<string>; groups: GroupsRead; news: News },
): ExploreView {
  return {
    kind: "explore",
    caseHref: caseHref(state.caseId),
    pathsHref: pathsPageHref(state.caseId),
    holds: {
      entities: read.holds.entities.map(([name, n]) => ({ name, count: formatNumber(n) })),
      links: read.holds.links.map(([name, n]) => ({ name: linkTypeName(name, []), count: formatNumber(n) })),
      counted: read.holds.computed_at === null ? null : EXPLORE_WORDS.counted(read.holds.computed_at),
    },
    top: rankingView(read.top, state, "top", "top", RANKING_PAGE, EXPLORE_WORDS.mostConnected, EXPLORE_WORDS.top, EXPLORE_WORDS.mostConnected),
    types: read.holds.entities.map(([name, n]) => ({
      name,
      text: EXPLORE_WORDS.typeRow(name, n),
      href: name === state.type ? null : exploreHref({ caseId: state.caseId, type: name }, "types"),
    })),
    opened: state.type === null || read.type === null ? null : { name: state.type, ranking: rankingView(read.type, state, "type", "types", TYPE_PAGE, EXPLORE_WORDS.mostConnected, EXPLORE_WORDS.top, EXPLORE_WORDS.ofType(state.type)) },
    links: rankingView(read.links, state, "links", "links", RANKING_PAGE, EXPLORE_WORDS.busiest, EXPLORE_WORDS.links, EXPLORE_WORDS.busiestLinks),
    days: rankingView(read.days, state, "days", "days", RANKING_PAGE, EXPLORE_WORDS.busiest, EXPLORE_WORDS.days, EXPLORE_WORDS.busiestDays),
    groups: { ...read.groups, counted: read.groups.kind === "groups" && read.groups.computed_at !== null ? EXPLORE_WORDS.counted(read.groups.computed_at) : null },
    news: { ...read.news, counted: read.news.computed_at === null ? null : EXPLORE_WORDS.counted(read.news.computed_at) },
  };
}

// ------------------------------------------------------------------------------------------------ Find connections

export interface Matches {
  nodes: SeenNode[];
  more: boolean;
}
export function matchesOf(body: unknown): Matches | undefined {
  if (!isObject(body) || !has(body, "SuggestResponse") || typeof body["more"] !== "boolean") return undefined;
  const nodes = listOf(body["nodes"], nodeOf);
  return nodes && { nodes, more: body["more"] };
}

export interface Found {
  degree: number | null;
  routes: { words: string; from: string; to: string }[];
  more: boolean;
  searched_to: number;
}
/** One answer of `POST …/connections`: each route must run from `source` to `target`, link by link, its links as many as its degree;
 * `degree` the one asked when one was, and `searched_to` the degree whenever a route was found (`connections.py`). */
export function foundOf(body: unknown, source: string, target: string, asked: number | null): Found | undefined {
  if (!isObject(body) || !has(body, "Connections") || typeof body["more"] !== "boolean" || !isCount(body["searched_to"])) return undefined;
  const degree = body["degree"];
  if (degree !== null && !isCount(degree)) return undefined;
  if (asked !== null && degree !== asked) return undefined;
  const routes = listOf(body["paths"], (item) => {
    if (!isObject(item) || !has(item, "Path") || !isCount(item["length"])) return undefined;
    // A route's `length` is its own count of links (`GraphPath`), which the pathfinder page draws (GG4g2).
    if (Array.isArray(item["edges"]) && item["length"] !== item["edges"].length) return undefined;
    const nodes = listOf(item["nodes"], nodeOf);
    const edges = listOf(item["edges"], edgeOf);
    if (!nodes || !edges || nodes.length !== edges.length + 1 || edges.length !== degree) return undefined;
    if (nodes[0]?.id !== source || nodes[nodes.length - 1]?.id !== target) return undefined;
    const words: string[] = [(nodes[0] as SeenNode).label];
    for (let i = 0; i < edges.length; i += 1) {
      const e = edges[i] as SeenEdge;
      const a = (nodes[i] as SeenNode).id;
      const b = (nodes[i + 1] as SeenNode).id;
      if (!((e.source === a && e.target === b) || (e.source === b && e.target === a))) return undefined;
      words.push(linkTypeName(e.type, []), (nodes[i + 1] as SeenNode).label);
    }
    return { words: words.join(" → "), from: (nodes[0] as SeenNode).label, to: (nodes[nodes.length - 1] as SeenNode).label };
  });
  if (!routes) return undefined;
  if (degree === null && (routes.length > 0 || body["more"] === true)) return undefined;
  // With no degree asked, a degree is said only with its routes (the fewest that join the two).
  if (asked === null && degree !== null && routes.length === 0) return undefined;
  if (degree !== null && body["searched_to"] !== degree) return undefined;
  return { degree, routes, more: body["more"], searched_to: body["searched_to"] };
}

/** The connections page's own address, in one order of keys, so each link is the form's own submission. */
export function connectionsHref(caseId: string, fields: { from_name?: string; to_name?: string; step?: string; from?: string; to?: string; upto?: number } = {}, anchor = ""): string {
  const params = new URLSearchParams({ case: caseId });
  for (const key of ["from_name", "to_name", "step", "from", "to", "upto"] as const) {
    const value = fields[key];
    if (value !== undefined) params.set(key, String(value));
  }
  return `/cases/connections?${params.toString()}${anchor === "" ? "" : `#${anchor}`}`;
}
