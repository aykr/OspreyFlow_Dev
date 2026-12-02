/**
 * The case page's list of its pages (slice C1), as a test of the case page expects its stops: each part's address, in the list's order,
 * for the pages a test's app serves. Taken from `views/casePartsWords.ts` and the test's own page table, so a test of the case page's
 * other parts does not restate the list (`test/govuk/case-parts.test.ts` holds the list itself to the pages served).
 */
import type { PageModule } from "../../server/pages.js";
import { casePartLinks } from "../../server/views/casePartsWords.js";

/** The parts' links the case page draws, as `href`s, for a reader holding `rights`. */
export function partHrefs(caseId: string, pages: readonly PageModule[], rights: readonly string[] = ["investigate"]): string[] {
  const served = new Set(pages.map((p) => p.path));
  return casePartLinks(caseId, served, rights).flatMap((g) => g.links.flatMap((l) => (l.href === undefined ? [] : [l.href])));
}

/** The same links' words. */
export function partTexts(caseId: string, pages: readonly PageModule[], rights: readonly string[] = ["investigate"]): string[] {
  const served = new Set(pages.map((p) => p.path));
  return casePartLinks(caseId, served, rights).flatMap((g) => g.links.flatMap((l) => (l.href === undefined ? [] : [l.text])));
}

/** The number of groups the list draws (each an `h3`). */
export function partGroups(caseId: string, pages: readonly PageModule[]): number {
  return casePartLinks(caseId, new Set(pages.map((p) => p.path)), ["investigate"]).length;
}
