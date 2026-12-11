/**
 * The case's own navigation on every case page, one row (P3 of the 0.7.5 patterns: the owner's R223 and R225, the approved render): the
 * views as tabs (Graph, Map, Timeline, Board, Submitted data), then Reports and Dossiers as tabs (`links`; Reports before Dossiers, R100),
 * the page's own current and said, not linked; then **Case**, a plain disclosure holding the case's own pages (`more`: Where to start,
 * History and restore, Assessment, Site plans, Add items from a list, Case settings). About this case is the Where you are bar's alone (R225).
 * The graph's tools are its toolbar's (`liveGraph.ts`'s `graphTools`, `tree-govuk/live-graph.njk`'s Tools), not this row's.
 *
 * Each link is drawn only where the tree serves its page (`served`): a link to a path nothing serves would be a dead link. Submitted data
 * (FC11) and the case's Dossiers (FS2) join as their pages land. Presentation only, never a gate: each page's own read decides.
 */

export interface CaseTab {
  text: string;
  /** A right the view's page asks (R103, R121): not drawn for a reader known not to hold it. */
  needs?: string;
  /** `null` for the page the person is on: said, not linked. */
  href: string | null;
  current: boolean;
}

export interface CaseLink {
  text: string;
  href: string;
  /** A right the page's own read asks: a reader without it is not offered the link (R54: nothing offered leads to Page not found). */
  needs?: string;
  /** P7: a second right the link needs as well (Reports' canvas asks investigate as well as read_reports). */
  alsoNeeds?: string;
  /** P7: a right whose holder is offered another link instead (a holder of investigate is sent to the canvas, not to the figures). */
  unless?: string;
  /** Where the reader is, within the page (FC2's Analyse on `&analyse=…`; the review of FC2, S6): still a link, said `aria-current`. */
  current?: boolean;
}

export interface CaseTabs {
  views: CaseTab[];
  /** P3 (R225): Reports and Dossiers, tabs of the one row after the views (not views: the heading scale keys on `views` alone). */
  links: CaseLink[];
  /** P3 (R225): the case's own pages, under the row's Case disclosure. About this case is not here: it is the Where you are bar's alone. */
  more: CaseLink[];
}

/** The views, in the prototype's order: each its path, and the paths that are the same view (the map's near-a-place page is the map's). */
// R121: the graph and its map ask investigate (R103: the views and the working set); the timeline and the boards are a holder's alone.
const VIEWS: readonly { text: string; path: string; also?: readonly string[]; tail?: string; needs?: string }[] = [
  { text: "Graph", path: "/cases/graph", needs: "investigate" },
  // R68 (option b): the Map tab is the graph's map, the items on the graph now, as the Graph | Map switch was; the tabs replace that switch.
  { text: "Map", path: "/cases/map", also: ["/cases/map/near"], tail: "&graph=now", needs: "investigate" },
  { text: "Timeline", path: "/cases/timeline", needs: "investigate" },
  { text: "Board", path: "/cases/boards", needs: "investigate" },
  // The Conduit's list route asks investigate (`_READS_BOARDS`): not offered to a reader without it (R54; the sweep's B8S1).
  { text: "Submitted data", path: "/cases/submitted", needs: "investigate" },
];

/** P3 (R223, R225; the approved render): the case's own pages under Case, in the render's order. "Explore the case's data" went (the same
 * page as Where to start), and the graph's tools went to the graph's toolbar (`liveGraph.ts`'s `graphTools`). */
const CASE_PAGES: readonly { text: string; path: string; hash?: string; tail?: string; needs?: string; here?: (query: Record<string, unknown>) => boolean }[] = [
  { text: "Where to start", path: "/cases/explore", hash: "#starters", needs: "investigate" },
  // The render's "Case history" would share its name with the case page's part of that name, the whole case's history
  // (`/cases/case-history`; WCAG 2.4.4, case-parts C1f), so this page keeps its own name, the one the graph's tools gave it.
  { text: "History and restore", path: "/cases/history", needs: "investigate" },
  { text: "Assessment", path: "/cases/assessment", needs: "investigate" },
  { text: "Site plans", path: "/cases/sites" },
  { text: "Add items from a list", path: "/cases/graph/add", needs: "investigate" },
  { text: "Case settings", path: "/cases", tail: "&settings=1", needs: "investigate", here: (query) => query["settings"] !== undefined },
];

/** The views that share the dates chosen (G4 GRAPH e, D): the graph's timeline and the map read the same `from` and `to`. */
const DATED = new Set(["/cases/graph", "/cases/map"]);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The dates a page was asked for, as the Graph and Map tabs carry them: both, each a plain day, or none. The page's own read decides
 * whether they are taken; the tabs only pass them on, as the Graph | Map switch did. */
export function datesOf(query: Record<string, unknown> | undefined): { from: string; to: string } | null {
  const from = query?.["from"];
  const to = query?.["to"];
  return typeof from === "string" && typeof to === "string" && DAY.test(from) && DAY.test(to) ? { from, to } : null;
}

/** The case's navigation for a page at `path` in case `caseId`, with the paths the tree serves, and the dates chosen, if any, which the
 * Graph and Map tabs carry (the switch they replaced did: G4 GRAPH e, D). `query` is the page's own, to say which page under Case it is. */
export function caseTabsFor(path: string, caseId: string, served: ReadonlySet<string>, dates?: { from: string; to: string } | null, query: Record<string, unknown> = {}): CaseTabs {
  const q = `?case=${encodeURIComponent(caseId)}`;
  const kept = dates && DAY.test(dates.from) && DAY.test(dates.to) ? `&from=${dates.from}&to=${dates.to}` : "";
  const views = VIEWS.filter((v) => served.has(v.path)).map((v) => {
    const current = path === v.path || (v.also ?? []).includes(path);
    return { text: v.text, href: current ? null : `${v.path}${q}${v.tail ?? ""}${DATED.has(v.path) ? kept : ""}`, current, ...(v.needs ? { needs: v.needs } : {}) };
  });
  const links = [
    // R100: Reports before Dossiers. The case's Dossiers (FS2) are read with investigate (R100), so offered only to its holder (R54).
    // P7 (R223): Reports opens on its list, the report canvas, for a holder of investigate (its route asks it); a reader of published reports
    // alone keeps the figures page, which is what they could open before.
    ...(served.has("/reports/canvas") ? [{ text: "Reports", href: `/reports/canvas${q}`, needs: "read_reports", alsoNeeds: "investigate" }] : []),
    ...(served.has("/reports") ? [{ text: "Reports", href: `/reports${q}`, needs: "read_reports", ...(served.has("/reports/canvas") ? { unless: "investigate" } : {}) }] : []),
    ...(served.has("/cases/dossiers") ? [{ text: "Dossiers", href: `/cases/dossiers${q}`, needs: "investigate", ...(path === "/cases/dossiers" ? { current: true } : {}) }] : []),
  ];
  // Case's own pages: the page the reader is on is still a link there, said `aria-current` (the render), so Case can be drawn as here.
  const more = CASE_PAGES.filter((m) => served.has(m.path)).map((m) => {
    const here = path === m.path && (m.here ? m.here(query) : true);
    return { text: m.text, href: `${m.path}${q}${m.tail ?? ""}${m.hash ?? ""}`, ...(m.needs ? { needs: m.needs } : {}), ...(here ? { current: true } : {}) };
  });
  return { views, links, more };
}

/** The navigation for a reader with `rights` (`null`: unread): a link whose page asks a right they do not hold is left out (R54). */
export function caseTabsForRights(tabs: CaseTabs, rights: ReadonlySet<string> | null): CaseTabs {
  const offered = (l: CaseLink): boolean =>
    (l.needs === undefined || rights?.has(l.needs) === true) && (l.alsoNeeds === undefined || rights?.has(l.alsoNeeds) === true) && (l.unless === undefined || rights?.has(l.unless) !== true);
  // R121: a view is left out only for a reader known not to hold its right; with rights unread, the views stay and each page says.
  const view = (v: CaseTab): boolean => v.current || v.needs === undefined || rights === null || rights.has(v.needs);
  return { views: tabs.views.filter(view), links: tabs.links.filter(offered), more: tabs.more.filter(offered) };
}
