/**
 * The case's own navigation on every case page (FE2; R100; the final prototype's case pages): **Views of this case** as tabs (Graph, Map,
 * Timeline, Board, Submitted data), the page's own current and said, not linked; then **This case** as a row of links (Where to start,
 * Analyse, Reports, Dossiers, Case settings) and **More tools**, folded, for the case's other pages. Reports comes before Dossiers (R100).
 * On the graph, its own tools join More tools (`withMoreTools`, FC2): the graph has no row of its own (the final prototype).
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
  links: CaseLink[];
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

/** The case's other pages, under More tools, in the case parts' order (`views/casePartsWords.ts`). */
const MORE: readonly { text: string; path: string; needs?: string }[] = [
  { text: "Explore the case's data", path: "/cases/explore", needs: "investigate" },
  { text: "Query builder", path: "/cases/patterns", needs: "investigate" },
  // FC2: these three ask the right to investigate, as the graph's own tools have always offered them (B8O12).
  { text: "Find connections", path: "/cases/connections", needs: "investigate" },
  { text: "Find paths", path: "/cases/paths", needs: "investigate" },
  { text: "Site plans", path: "/cases/sites" },
  { text: "Add items from a list", path: "/cases/graph/add", needs: "investigate" },
  // R121: a holder's alone (`caseBar.ts`'s HOLDER_ONLY).
  { text: "Link types in this case", path: "/cases/link-types", needs: "investigate" },
  { text: "The case's assessment", path: "/cases/assessment", needs: "investigate" },
  { text: "The case's history", path: "/cases/history", needs: "investigate" },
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
 * Graph and Map tabs carry (the switch they replaced did: G4 GRAPH e, D). */
export function caseTabsFor(path: string, caseId: string, served: ReadonlySet<string>, dates?: { from: string; to: string } | null, analysing = false): CaseTabs {
  const q = `?case=${encodeURIComponent(caseId)}`;
  const kept = dates && DAY.test(dates.from) && DAY.test(dates.to) ? `&from=${dates.from}&to=${dates.to}` : "";
  const views = VIEWS.filter((v) => served.has(v.path)).map((v) => {
    const current = path === v.path || (v.also ?? []).includes(path);
    return { text: v.text, href: current ? null : `${v.path}${q}${v.tail ?? ""}${DATED.has(v.path) ? kept : ""}`, current, ...(v.needs ? { needs: v.needs } : {}) };
  });
  const links = [
    ...(served.has("/cases/explore") ? [{ text: "Where to start", href: `/cases/explore${q}#starters`, needs: "investigate" }] : []),
    // FC2 (R96, R97; the final prototype's row): the graph's Analyse panel, How are these connected? first.
    // S6: marked where the reader is when the graph's address asks for the panel (`&analyse=…`).
    ...(served.has("/cases/graph") ? [{ text: "Analyse", href: `/cases/graph${q}&analyse=connected#analyse`, needs: "investigate", ...(analysing && path === "/cases/graph" ? { current: true } : {}) }] : []),
    // R100: Reports before Dossiers. The case's Dossiers (FS2) are read with investigate (R100), so offered only to its holder (R54).
    // P7 (R223): Reports opens on its list, the report canvas, for a holder of investigate (its route asks it); a reader of published reports
    // alone keeps the figures page, which is what they could open before.
    ...(served.has("/reports/canvas") ? [{ text: "Reports", href: `/reports/canvas${q}`, needs: "read_reports", alsoNeeds: "investigate" }] : []),
    ...(served.has("/reports") ? [{ text: "Reports", href: `/reports${q}`, needs: "read_reports", ...(served.has("/reports/canvas") ? { unless: "investigate" } : {}) }] : []),
    ...(served.has("/cases/dossiers") ? [{ text: "Dossiers", href: `/cases/dossiers${q}`, needs: "investigate" }] : []),
    ...(served.has("/cases") ? [{ text: "Case settings", href: `/cases${q}&settings=1`, needs: "investigate" }] : []),
  ];
  const more = MORE.filter((m) => served.has(m.path) && m.path !== path).map((m) => ({ text: m.text, href: `${m.path}${q}`, ...(m.needs ? { needs: m.needs } : {}) }));
  return { views, links, more };
}

/** A page's own tools added to More tools after the case's (FC2: the graph's), each address once: one the row already holds is not
 * repeated. The page has already offered only what its reader may open; the rights filter below still applies to the case's own. */
export function withMoreTools(tabs: CaseTabs, tools: readonly { text: string; href: string }[]): CaseTabs {
  const held = new Set([...tabs.links, ...tabs.more].map((l) => l.href));
  const added: CaseLink[] = [];
  for (const tool of tools) {
    if (held.has(tool.href)) continue;
    held.add(tool.href);
    added.push({ text: tool.text, href: tool.href });
  }
  return { ...tabs, more: [...tabs.more, ...added] };
}

/** The navigation for a reader with `rights` (`null`: unread): a link whose page asks a right they do not hold is left out (R54). */
export function caseTabsForRights(tabs: CaseTabs, rights: ReadonlySet<string> | null): CaseTabs {
  const offered = (l: CaseLink): boolean =>
    (l.needs === undefined || rights?.has(l.needs) === true) && (l.alsoNeeds === undefined || rights?.has(l.alsoNeeds) === true) && (l.unless === undefined || rights?.has(l.unless) !== true);
  // R121: a view is left out only for a reader known not to hold its right; with rights unread, the views stay and each page says.
  const view = (v: CaseTab): boolean => v.current || v.needs === undefined || rights === null || rights.has(v.needs);
  return { views: tabs.views.filter(view), links: tabs.links.filter(offered), more: tabs.more.filter(offered) };
}
