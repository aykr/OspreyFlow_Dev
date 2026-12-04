/**
 * What batch 4 holds every Reports page to, read from a served page (0.7.5 batch 4, REQ-072 on the Reports pages: Figures, Trends, Packs,
 * Trends shown together, Published and Data feeds). `checkPage` (`test/kit/pageRules.ts`) holds the every-page rows and `checkForms`
 * (`formRules.ts`, batch 3's, unchanged) the review's form rows; this reads the rest the Reports pages' tests need:
 *
 *  - `reportsPlaces`: the Reports leaves of Rules and alerts' tree (batch 9), each leaf's words and link (`null` for the leaf the person
 *    is on);
 *  - `emptyNext`: the link an empty state gives as its next step (REQ-040), found by the empty state's own words;
 *  - `rightRefusal`: whether the page says a right is needed, naming it, and to ask an administrator (REQ-044);
 *  - `isNotFound`: whether the page is the page of a path nothing serves (a 404 stays one: rule 3).
 *
 * `test/govuk/reports-rules.test.ts` shows each red against a planted page of the shape these pages write (rule 15).
 */
import { JSDOM } from "jsdom";

export interface PlaceLink {
  text: string;
  href: string | null;
}

const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

function read<T>(html: string, fn: (doc: Document) => T): T {
  const dom = new JSDOM(html);
  try {
    return fn(dom.window.document);
  } finally {
    dom.window.close();
  }
}

/** The navigation's name, one for every page of Rules and alerts (batch 9: one tree, whose last group is the Reports leaves). */
export const PLACES_LABEL = "Rules and alerts";
/** The name of the tree's group of Reports leaves, which labels its list. */
export const REPORTS_GROUP = "Reports";

/** The Reports leaves drawn in the main landmark, in the tree named `PLACES_LABEL`, in the list its group's name `REPORTS_GROUP` labels,
 * in order; `[]` when there is no such navigation or group. */
export function reportsPlaces(html: string): PlaceLink[] {
  return read(html, (doc) => {
    const nav = doc.querySelector(`main nav[aria-label='${PLACES_LABEL}']`);
    const list = nav ? Array.from(nav.querySelectorAll("ul[aria-labelledby]")).find((ul) => words(doc.getElementById(ul.getAttribute("aria-labelledby") ?? "")) === REPORTS_GROUP) : undefined;
    if (!list) return [];
    return Array.from(list.querySelectorAll("li")).map((li) => {
      const a = li.querySelector("a");
      return { text: words(li), href: a ? a.getAttribute("href") : null };
    });
  });
}

/** The href of the link an empty state whose words begin with `text` gives as its next step: `undefined` when there is no such empty
 * state, `null` when it has no link. */
export function emptyNext(html: string, text: string): string | null | undefined {
  return read(html, (doc) => {
    const empty = Array.from(doc.querySelectorAll("main .app-empty")).find((el) => words(el).startsWith(text));
    if (!empty) return undefined;
    return empty.querySelector("a[href]")?.getAttribute("href") ?? null;
  });
}

/** Whether the page says the right `rightWords` is needed, by name, and to ask an administrator, in an alert, and is not the not-found
 * page. */
export function rightRefusal(html: string, rightWords: string): boolean {
  return read(html, (doc) => {
    const alert = doc.querySelector("main [role='alert']");
    const said = words(alert);
    return said.includes(`“${rightWords}”`) && /ask an administrator/i.test(said) && !/page not found/i.test(words(doc.querySelector("main")));
  });
}

/** Whether the page is the page of a path nothing serves, or a case that cannot be opened, saying nothing of any right. */
export function isNotFound(html: string): boolean {
  return read(html, (doc) => {
    const main = words(doc.querySelector("main"));
    return /^(Page not found|Case not found)/.test(words(doc.querySelector("main h1"))) && !/right/i.test(main);
  });
}
