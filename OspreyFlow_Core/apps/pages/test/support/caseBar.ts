/**
 * The case bar (0.7.5 batch 8, R50 B) is the frame's, as the sign-out form is: since group 4 (FRAME_SKETCH_v3, layer 5) it is the case's
 * half of the frame's context bar (`views/context-bar.njk`, `views/case-bar.njk`, drawn from `server/caseBar.ts`), which every page draws
 * between the phase banner and the main landmark: "Where you are", and Search (inside a case, the case's search and "Ask AI about this
 * case"). A page family's own checks of its structure, its forms and its stops are about the page's own content, so they take the whole
 * context bar out first, as they allow the sign-out form; the bar's own tests are `test/batch8/case-bar.test.ts` and
 * `test/kit/frame-layers.test.ts`.
 */
/** Where the context bar starts; it ends at the `</div>` that closes it. */
const BAR_START = /<div class="app-context-bar"[^>]*>/;

/** The bar's Ask link's description, which the frame says at the start of the main landmark where no Ask panel says it (the owner's
 * answer of 5 December 2026, 12:21, point 2): the bar's, not the page's. */
const ASK_SAID = /<p class="app-ask-said govuk-visually-hidden" id="ask-ai-said">[^<]*<\/p>\s*/;

/** Where the case's own navigation starts (FE2: the frame's, at the top of a case page's main landmark); it ends at its closing `</div>`. */
const CASE_HEADER_START = /<div class="app-case-header"[^>]*>/;

/** `html` without the `<div>` that `start` opens, closed at the same depth; `html` itself when there is none. */
function withoutDiv(html: string, start: RegExp): string {
  const found = start.exec(html);
  if (found === null) return html;
  const tags = /<\/?div\b[^>]*>/g;
  tags.lastIndex = found.index;
  let depth = 0;
  for (let tag = tags.exec(html); tag !== null; tag = tags.exec(html)) {
    depth += tag[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(0, found.index) + html.slice(tags.lastIndex).replace(/^\s*/, "");
  }
  return html;
}

/** The page as served, without the frame's context bar (and so without the case bar inside it), the bar's Ask description, and the case's
 * own navigation (FE2): each the frame's, not the page's. */
export function withoutCaseBar(served: string): string {
  return withoutDiv(withoutDiv(served.replace(ASK_SAID, "").replace(NAV_SEARCH, ""), BAR_START), CASE_HEADER_START);
}

/** The frame's Search in the service navigation row (FE1, R96: `views/nav-search.njk`), the frame's as the context bar is. */
const NAV_SEARCH = /(?:<a class="app-nav-search-link"[^>]*>[^<]*<\/a>\s*)?<form class="app-nav-search(?: app-nav-search--here)?" data-frame-search[\s\S]*?<\/form>\s*/;

/** The context bar's first stop on a case's page: "Where you are"'s parent crumb, the place, a link to its first page (FRAME_SKETCH_v3). */
export const CRUMB_STOP = "a: Analyse networks";
/**
 * The frame's Search, in the service navigation row before Your account and Sign out (FE1, R96): on a case's page the case's search (its
 * words box, named by `aria-label` or its text, so empty, then Search); outside a case, the search of your cases. Each family's walk says
 * the box its own way. Proved by `keyboard/case-bar.spec.ts`.
 */
// R223 (P2): a walk with no pack stylesheet (the scratch assets) draws both the Search link and the box, so the link is a stop before the box.
export const NAV_SEARCH_STOPS = ["a: Search", "input: ", "button: Search"];
/** The same, as the cases pages' walk says a field (its id, then its label). */
// R223 (P2): a walk with no pack stylesheet (the scratch assets) draws both the Search link and the box, so the link is a stop before the box.
export const NAV_SEARCH_STOPS_BY_ID = ["a: Search", "input#case-bar-q: Search this case", "button: Search"];
/** The same, as the cases pages' step-by-step walk names a field (by its label). */
export const NAV_SEARCH_STOPS_BY_LABEL = ["a: Search", "input: Search this case", "button: Search"];
/** The same, as the document pages' walk past their controls says a field (its id alone). */
export const NAV_SEARCH_STOPS_BY_ID_ONLY = ["a: Search", "input#case-bar-q", "button: Search"];
/**
 * The context bar's tab stops on a case's page, after the frame's "Sign out" and before the page's own: the crumb's place link first, then
 * Ask (its text: the AI mark, then its words) and About this case (R54). Its search is the service navigation's since FE1 (above).
 */
export const CASE_BAR_STOPS = [CRUMB_STOP, "a: AI Ask AI about this case", "a: About this case"];
/** The same, for the walks that say the frame's search by its id (the bar's own stops have no field since FE1). */
export const CASE_BAR_STOPS_BY_ID = CASE_BAR_STOPS;
/** The same, for the walks that say the frame's search by its label. */
export const CASE_BAR_STOPS_BY_LABEL = CASE_BAR_STOPS;
/** The same, for the walks that say the frame's search by its id alone. */
export const CASE_BAR_STOPS_BY_ID_ONLY = CASE_BAR_STOPS;
/** On the search page the frame draws no search box (the page's box is the one): the bar's Ask alone. The search page is answered on the
 * case's level alone before its words, so its bar offers no About this case (the R54 review's M1, `server/caseBar.ts` `holderOnly`). */
export const SEARCH_PAGE_BAR_STOPS = [CRUMB_STOP, "a: AI Ask AI about this case"];
/** The bar on a page the Conduit answers on the case's level alone, which reads no rights: no About this case (the R54 review's M1). */
export const CASE_BAR_STOPS_LEVEL_ALONE = [CRUMB_STOP, "a: AI Ask AI about this case"];
/** The same, for the walks that say the frame's search by its id alone. */
export const CASE_BAR_STOPS_BY_ID_ONLY_LEVEL_ALONE = CASE_BAR_STOPS_LEVEL_ALONE;

/**
 * The case's own navigation's stops (FE2: the frame's, at the top of a case page's main landmark, after the case bar's): the views' tabs
 * but the page's own (`current`, said and not linked), then This case's links the reader's rights open (Where to start, Dossiers and
 * Case settings ask investigate, Reports read_reports: R54, R100), then More tools' summary.
 */
export function caseNavStops(current: "Graph" | "Map" | "Timeline" | "Board" | null, rights: { investigate?: boolean; reports?: boolean; analyse?: boolean; submitted?: boolean } = {}): string[] {
  // `analyse`: FC2's Analyse (`caseTabs.ts`, `needs: "investigate"`), drawn wherever the graph is served to a reader whose rights are
  // read and hold investigate: so, as Where to start, with investigate unless a page's app serves no graph.
  const { investigate = true, reports = false } = rights;
  const analyse = rights.analyse ?? investigate;
  return [
    ...["Graph", "Map", "Timeline", "Board"].filter((v) => v !== current).map((v) => `a: ${v}`),
    // C3: the case's Submitted data tab, after the views, offered with `investigate` as its list route asks; a fixture whose reader
    // holds it and whose tree serves the page passes `submitted: true`.
    ...(rights.submitted === true ? ["a: Submitted data"] : []),
    ...(investigate ? ["a: Where to start"] : []),
    ...(analyse ? ["a: Analyse"] : []),
    ...(reports ? ["a: Reports"] : []),
    ...(investigate ? ["a: Dossiers"] : []),
    ...(investigate ? ["a: Case settings"] : []),
    "summary: More tools",
  ];
}
