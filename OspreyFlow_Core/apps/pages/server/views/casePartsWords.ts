/**
 * The pages a case has, for the case page's own list of them (0.7.5 batch 3, slice C1; the F1 look of 2 December 2026, finding 2).
 * Stub: the lists are filled by the slice's fix.
 */

/** A page of a case, opened with the case alone (`<path>?case=<id>`): the case page links to it. */
export interface CasePart {
  path: string;
  text: string;
  hint: string;
}

/** A page of one thing in a case (a saved view, a document, an item): it needs more than the case, so another page links to it. */
export interface OneThingPage {
  path: string;
  needs: string;
  linkedFrom: string;
}

export const CASE_PART_GROUPS: readonly { heading: string; parts: readonly CasePart[] }[] = [];
export const ONE_THING_PAGES: readonly OneThingPage[] = [];
export const NOT_OF_A_CASE: readonly string[] = [];

/** How each served path stands to a case; `undefined` for a path no list names. */
export function classify(_path: string): "part" | "one-thing" | "not-of-a-case" | undefined {
  return undefined;
}

/** The case page's list of its pages: every case part the service serves, in its group. */
export function casePartLinks(_caseId: string, _served: ReadonlySet<string>): { heading: string; links: { href: string; text: string; hint: string }[] }[] {
  return [];
}
