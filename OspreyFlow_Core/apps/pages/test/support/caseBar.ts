/**
 * The case bar (0.7.5 batch 8, R50 B) is the frame's, as the sign-out form is: "Search this case", Search and "Ask AI about this case",
 * inside the main landmark above a case page's heading (`views/case-bar.njk`, drawn from `server/caseBar.ts`). A page family's own
 * checks of its structure, its forms and its stops are about the page's own content, so they take the bar out first, as they allow the
 * sign-out form; the bar's own tests are `test/batch8/case-bar.test.ts`.
 */
const BAR = /<(form|div) class="app-case-bar"[^>]*>[\s\S]*?<\/\1>\s*/g;

/** The page as served, without the case bar. */
export const withoutCaseBar = (html: string): string => html.replace(BAR, "");

/**
 * The case bar's tab stops, after the frame's "Your account" and before a case page's own, as each family's walk says a stop: the words
 * box (named by `aria-label` or its text, so empty), Search, Ask (its text: the AI mark, then its words) and About this case (R54). A walk is a person's keyboard,
 * so it keeps them; they are proved by `keyboard/case-bar.spec.ts`.
 */
export const CASE_BAR_STOPS = ["input: ", "button: Search", "a: AI Ask AI about this case", "a: About this case"];
/** The same, as the cases pages' walk says a field (its id, then its label). */
export const CASE_BAR_STOPS_BY_ID = ["input#case-bar-q: Search this case", "button: Search", "a: AI Ask AI about this case", "a: About this case"];
/** The same, as the cases pages' step-by-step walk names a field (by its label). */
export const CASE_BAR_STOPS_BY_LABEL = ["input: Search this case", "button: Search", "a: AI Ask AI about this case", "a: About this case"];
/** The same, as the document pages' walk past their controls says a field (its id alone). */
export const CASE_BAR_STOPS_BY_ID_ONLY = ["input#case-bar-q", "button: Search", "a: AI Ask AI about this case", "a: About this case"];
/** On the search page the bar draws no box of its own (the page's box is the one): Ask alone. The search page is answered on the case's
 * level alone before its words, so its bar offers no About this case (the R54 review's M1, `server/caseBar.ts` `holderOnly`). */
export const SEARCH_PAGE_BAR_STOPS = ["a: AI Ask AI about this case"];
/** The bar on a page the Conduit answers on the case's level alone, which reads no rights: no About this case (the R54 review's M1). */
export const CASE_BAR_STOPS_LEVEL_ALONE = ["input: ", "button: Search", "a: AI Ask AI about this case"];
/** The same, as the document pages' walk says a field (its id alone). */
export const CASE_BAR_STOPS_BY_ID_ONLY_LEVEL_ALONE = ["input#case-bar-q", "button: Search", "a: AI Ask AI about this case"];
