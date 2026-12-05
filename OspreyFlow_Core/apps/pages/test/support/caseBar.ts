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

/** The page as served, without the frame's context bar (and so without the case bar inside it), and without the bar's Ask description. */
export function withoutCaseBar(served: string): string {
  const html = served.replace(ASK_SAID, "");
  const start = BAR_START.exec(html);
  if (start === null) return html;
  const tags = /<\/?div\b[^>]*>/g;
  tags.lastIndex = start.index;
  let depth = 0;
  for (let tag = tags.exec(html); tag !== null; tag = tags.exec(html)) {
    depth += tag[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(0, start.index) + html.slice(tags.lastIndex).replace(/^\s*/, "");
  }
  return html;
}

/** The context bar's first stop on a case's page: "Where you are"'s parent crumb, the place, a link to its first page (FRAME_SKETCH_v3). */
export const CRUMB_STOP = "a: Analyse networks";
/**
 * The case bar's tab stops, after the frame's "Sign out" and before a case page's own, the crumb's place link first, as each family's walk says a stop: the words
 * box (named by `aria-label` or its text, so empty), Search, Ask (its text: the AI mark, then its words) and About this case (R54). A walk is a person's keyboard,
 * so it keeps them; they are proved by `keyboard/case-bar.spec.ts`.
 */
export const CASE_BAR_STOPS = [CRUMB_STOP, "input: ", "button: Search", "a: AI Ask AI about this case", "a: About this case"];
/** The same, as the cases pages' walk says a field (its id, then its label). */
export const CASE_BAR_STOPS_BY_ID = [CRUMB_STOP, "input#case-bar-q: Search this case", "button: Search", "a: AI Ask AI about this case", "a: About this case"];
/** The same, as the cases pages' step-by-step walk names a field (by its label). */
export const CASE_BAR_STOPS_BY_LABEL = [CRUMB_STOP, "input: Search this case", "button: Search", "a: AI Ask AI about this case", "a: About this case"];
/** The same, as the document pages' walk past their controls says a field (its id alone). */
export const CASE_BAR_STOPS_BY_ID_ONLY = [CRUMB_STOP, "input#case-bar-q", "button: Search", "a: AI Ask AI about this case", "a: About this case"];
/** On the search page the bar draws no box of its own (the page's box is the one): Ask alone. The search page is answered on the case's
 * level alone before its words, so its bar offers no About this case (the R54 review's M1, `server/caseBar.ts` `holderOnly`). */
export const SEARCH_PAGE_BAR_STOPS = [CRUMB_STOP, "a: AI Ask AI about this case"];
/** The bar on a page the Conduit answers on the case's level alone, which reads no rights: no About this case (the R54 review's M1). */
export const CASE_BAR_STOPS_LEVEL_ALONE = [CRUMB_STOP, "input: ", "button: Search", "a: AI Ask AI about this case"];
/** The same, as the document pages' walk says a field (its id alone). */
export const CASE_BAR_STOPS_BY_ID_ONLY_LEVEL_ALONE = [CRUMB_STOP, "input#case-bar-q", "button: Search", "a: AI Ask AI about this case"];
