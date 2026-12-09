/**
 * The pages a case has, for the case page's own list of them (0.7.5 batch 3, slice C1; the F1 look of 2 December 2026, finding 2: the
 * case page linked to none of the analysis pages, so a person reached the graph, the query builder, search, history, Ask, and a case's
 * rules, watches and reports only by typing an address).
 *
 * Every page the service serves stands in one of three lists:
 *  - `CASE_PART_GROUPS`: a part of a case, opened with the case alone (`<path>?case=<id>`). The case page links to each one the service
 *    serves (`casePartLinks`, drawn from `app.locals.pagePaths`), so a part that is not served is not offered;
 *  - `ONE_THING_PAGES`: a page of one thing in a case (a saved view, a document, an item), which needs more than the case: the page named
 *    in `linkedFrom` links to it;
 *  - `OTHER_PLACES`: a page that is not of one case (Help, Admin, the alert queue, the Studio's own places, reached from its frame).
 * `test/govuk/case-parts.test.ts` fails for a served page none of them names, so a page cannot be added unlinked without a test saying so.
 *
 * The words are each page's own heading where it has one, so the link says where it goes. A part that needs a right says which, to a
 * person who does not hold it (REQ-044; the F1 look, finding 3), rather than leaving the link out unexplained. The one exception is a part
 * that is dataset work (`place`): it is listed only for a person whose rights open its place, and not said to anyone else (the owner's
 * R109: an analyst's screens do not offer dataset-level features).
 */
import { placesFor } from "@ospreyflow/glass-shared";

/** A page of a case, opened with the case alone (`<path>?case=<id>`): the case page links to it. */
export interface CasePart {
  path: string;
  /** A field the link adds after the case, so the part opens on its own page and not on a 303 to it (the map's `graph=now`, C-0154 Q3). */
  also?: string;
  text: string;
  /** One line under the link: what the page is for. */
  hint: string;
  /** The right the page's routes need beyond the case's own (`GET /v1/me/rights`'s name); the link is drawn only for its holder. */
  right?: string;
  /** R109: a place of the service (`places.json`) the person's rights must open for the part to be listed at all; with rights unread, it
   * is not listed. */
  place?: "ingest";
}

/** A page of one thing in a case: it needs more than the case, so another page links to it. */
export interface OneThingPage {
  path: string;
  /** What it needs beyond the case, in words. */
  needs: string;
  /** The page that links to it: the case page, a part of a case, or another page of one thing that one of those links to. */
  linkedFrom: string;
}

/** A page that is not of one case, with where a person reaches it. A path ending in `/` stands for every page under it. */
export interface OtherPlace {
  path: string;
  reachedFrom: string;
}

export const CASE_PART_GROUPS: readonly { heading: string; parts: readonly CasePart[] }[] = [
  {
    heading: "Read and analyse the network",
    parts: [
      { path: "/cases/graph", text: "The graph", hint: "The case's network, to expand, arrange and read, with its matrix view." },
      { path: "/cases/explore", text: "Explore the case's data", hint: "What kinds of thing the case holds, and which are the most connected." },
      { path: "/cases/search", text: "Search this case", hint: "Find people, numbers, places and documents by their words." },
      { path: "/cases/ask", text: "Ask a question", hint: "Ask about the case in plain words, and see the answer on the graph." },
      { path: "/cases/patterns", text: "Query builder", hint: "Find a pattern of links, and save it to use again." },
      { path: "/cases/connections", text: "Find connections", hint: "Whether two items are connected, and through what." },
      { path: "/cases/paths", text: "Find paths", hint: "The routes between two items, link by link." },
      { path: "/cases/timeline", text: "The case's timeline", hint: "When things happened, by day and by hour of the week." },
      // FC1 (C-0154): no saved view is listed on the case's page; the map is the case's own (Q3).
      { path: "/cases/map", also: "graph=now", text: "The case map", hint: "The places of the items on the case's graph, on a map you can turn and tilt, and the trail of a vehicle or a person." },
      { path: "/cases/sites", text: "Site plans", hint: "Plans of a site with its places marked on them." },
      { path: "/cases/graph/add", text: "Add items from a list", hint: "Paste a list of names or numbers to add them to the graph together." },
      { path: "/connection-strength", text: "Connection strength", hint: "What makes a link count as strong in this case." },
    ],
  },
  {
    heading: "Record what you find",
    parts: [
      { path: "/cases/boards", text: "Whiteboards in this case", hint: "Draw what the data does not yet say." },
      { path: "/cases/dossiers", text: "Dossiers", hint: "Hypotheses tested against the evidence for and against, with every version kept." },
      { path: "/cases/assessment", text: "The case's assessment", hint: "Write the case's assessment, and export it with its graph." },
      { path: "/cases/history", text: "The case's history", hint: "Each change to the case, and going back to an earlier step." },
      { path: "/cases/case-history", text: "History", hint: "Everything that happened in the case: its steps, dossiers, data and the case itself." },
      { path: "/cases/ownership", text: "Ownership and due diligence in this case", hint: "Who owns and controls the companies in the case.", right: "trace_ownership" },
    ],
  },
  {
    heading: "Rules, alerts and reports",
    parts: [
      { path: "/rules", text: "What raises alerts", hint: "The rules and screening lists that raise this case's alerts." },
      { path: "/watches", text: "Several items and hotlists", hint: "Alert rules over several linked items, and the values you are watching, with how often each is checked." },
      { path: "/reports", text: "Alert monitoring", hint: "How many alerts were raised each week." },
      { path: "/reports/trends", text: "Trends", hint: "Saved counts over time." },
      // FS6 (R99): the report canvas, the case's reports built from its own data.
      { path: "/reports/canvas", text: "Reports", hint: "Charts and tables built from this case's data to help test a hypothesis." },
      // R124 (ADR-113 Amendment 6): report packs are gone; dossiers publish.
      { path: "/reports/published", text: "Published", hint: "Dossiers and reports that have been published, frozen, for Reports viewers." },
      { path: "/reports/data-feeds", text: "Data feeds", hint: "The data that feeds this case, and when it last arrived." },
      // Batch 4's page (the owner's ruling of 1 December 2026), met at batches 1 and 4's landing (batch 4's review, W6). Like
      // the other Reports pages it takes the case for its navigation, and says the right it is refused for (REQ-044).
      { path: "/reports/dashboards", text: "Dashboards", hint: "The dashboards you may open, drawn on the page." },
    ],
  },
  {
    heading: "The case's data",
    parts: [
      // R109: dataset work is the data engineers'. Offered only to a person whose rights open Load data (`place`), and to no one else,
      // not even as words: an analyst's screens do not offer it.
      { path: "/studio", text: "Load data for this case", hint: "The sources, pipelines and model of the data this case reads.", place: "ingest" },
      // Batch 2's page (B11, R9), met at landing (both reviews' W6). It opens with the case alone and lists the case's link types to any
      // reader; only its form needs `propose_types` and an Editor's level, and the page itself says which a person lacks (REQ-044), so
      // the link carries no right of its own.
      { path: "/cases/link-types", text: "Link types in this case", hint: "The kinds of link this case can hold, and proposing a new one." },
    ],
  },
];

export const ONE_THING_PAGES: readonly OneThingPage[] = [
  { path: "/cases/map/near", needs: "a boundary drawn on the case map", linkedFrom: "/cases/map" },
  { path: "/cases/risk", needs: "an item", linkedFrom: "/cases/graph" },
  { path: "/cases/document", needs: "a document", linkedFrom: "/cases/graph" },
  { path: "/cases/graph/batch", needs: "a batch of items being added", linkedFrom: "/cases/graph" },
  { path: "/cases/dossier", needs: "an item", linkedFrom: "/cases/search" },
  // FC4 (C-2135): one item's provenance, from the Inspector's Provenance and the item's menu on the case's graph.
  { path: "/cases/provenance", needs: "an item", linkedFrom: "/cases/graph" },
  // FC4 on the map (C-2237b): a place's Provenance, from a place's panel on the case map; it answers with a 303 to the item's page.
  { path: "/cases/map/provenance", needs: "a place on the case map", linkedFrom: "/cases/map" },
];

export const OTHER_PLACES: readonly OtherPlace[] = [
  { path: "/cases", reachedFrom: "the navigation's Analyse networks: the case list, and the case page itself" },
  { path: "/help", reachedFrom: "the footer" },
  { path: "/start", reachedFrom: "home, after a first sign-in, and Help (FC16: the Welcome page)" },
  { path: "/accessibility-statement", reachedFrom: "the footer" },
  { path: "/account", reachedFrom: "the header" },
  { path: "/admin", reachedFrom: "the navigation's Admin" },
  { path: "/alert-queue", reachedFrom: "the navigation's Rules and alerts" },
  { path: "/alerts", reachedFrom: "the alert queue" },
  { path: "/studio/", reachedFrom: "the Load data frame's places" },
  // R146 (review2's S3): no page links a saved view's page now; it answers its own address alone until FC1-C removes it.
  { path: "/cases/views", reachedFrom: "no page: a saved view's own address alone, until FC1-C removes it" },
];

const PARTS: readonly CasePart[] = CASE_PART_GROUPS.flatMap((g) => g.parts);

/** How a served path stands to a case; `undefined` for a path no list names. */
export function classify(path: string): "part" | "one-thing" | "other-place" | undefined {
  if (PARTS.some((p) => p.path === path)) return "part";
  if (ONE_THING_PAGES.some((p) => p.path === path)) return "one-thing";
  if (OTHER_PLACES.some((p) => (p.path.endsWith("/") ? path.startsWith(p.path) : p.path === path))) return "other-place";
  return undefined;
}

export const CASE_PARTS_WORDS = {
  heading: "What you can do in this case",
  needsRight: (right: string): string => `You need the right ${RIGHT_NAMES[right] ?? right} to open this. Ask your administrator for it.`,
  rightsUnread: "Whether you hold the right this needs could not be read just now, so the link is not shown.",
};

/** The rights a part can need, in words (`GET /v1/me/rights`'s names are code). */
const RIGHT_NAMES: Readonly<Record<string, string>> = { trace_ownership: "to trace ownership" };

export interface PartLink {
  text: string;
  hint: string;
  /** The address; absent when the person lacks the right, and `refused` says so. */
  href?: string;
  refused?: string;
}

/** The case page's list of its pages: every case part the service serves, in its group, each with the case. `rights` is the person's
 * rights, or `undefined` when they could not be read: a part needing a right is then drawn without its link, saying why. */
export function casePartLinks(caseId: string, served: ReadonlySet<string>, rights?: readonly string[]): { heading: string; links: PartLink[] }[] {
  const query = `?case=${encodeURIComponent(caseId)}`;
  return CASE_PART_GROUPS.map((group) => ({
    heading: group.heading,
    links: group.parts
      .filter((part) => served.has(part.path))
      .filter((part) => part.place === undefined || (rights !== undefined && placesFor(new Set(rights)).includes(part.place)))
      .map((part): PartLink => {
        if (part.right === undefined || rights?.includes(part.right) === true) return { text: part.text, hint: part.hint, href: `${part.path}${query}${part.also === undefined ? "" : `&${part.also}`}` };
        return { text: part.text, hint: part.hint, refused: rights === undefined ? CASE_PARTS_WORDS.rightsUnread : CASE_PARTS_WORDS.needsRight(part.right) };
      }),
  })).filter((group) => group.links.length > 0);
}
