/**
 * The case bar (0.7.5 batch 8, R50 B) is the frame's, as the sign-out form is: "Search this case", Search and "Ask AI about this case",
 * inside the main landmark above a case page's heading (`views/case-bar.njk`, drawn from `server/caseBar.ts`). A page family's own
 * checks of its structure, its forms and its stops are about the page's own content, so they take the bar out first, as they allow the
 * sign-out form; the bar's own tests are `test/batch8/case-bar.test.ts`.
 */
const BAR = /<(form|div) class="app-case-bar"[^>]*>[\s\S]*?<\/\1>\s*/g;

/** The page as served, without the case bar. */
export const withoutCaseBar = (html: string): string => html.replace(BAR, "");
