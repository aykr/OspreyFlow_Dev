/**
 * The Admin page's own words (slice AD3c; ADR-145 decisions 5 and 13; FUNCTIONS row `admin`; scenario AX): the index's title, the side
 * navigation's label, the groups in the React place's order (`apps/workspace/src/admin/sections.json`), the word a section still coming
 * carries, and what is said when the rights cannot be read. A section's own words are its own file's (`adminPeopleWords.ts`).
 * Nothing here is a call or a right. Plain words, British English.
 */

/** The groups of the side navigation, in the React place's order (`sections.json`'s `groups`). A section names one of them. */
export const ADMIN_GROUPS = ["People", "Data", "Running", "Policies", "Audit", "Demo packs"] as const;
export type AdminGroup = (typeof ADMIN_GROUPS)[number];

export const ADMIN_WORDS = {
  title: "Admin",
  lede: "The parts of Admin your roles open. Choose one.",
  navLabel: "Admin sections",
  coming: "Coming",
  navUnreadable: "The Admin sections could not be read just now. Try again in a few minutes.",
  back: "Back to Home",
} as const;

/**
 * The shared package's place names as the pages say them (0.7.5 batch 5; REQ-050, the glossary `glossary/0.7.5-foundation.json`): the
 * words the React workspace used for a place, kept in `packages/glass-shared` for it, are said here by the place's task name. Longest
 * first, so "in the Ingest Studio" is said "in Load data" and not "in the Load data".
 */
const PLACE_NAMES_ON_THE_PAGES: readonly (readonly [string, string])[] = [
  ["Investigation (the Glass)", "Analyse networks"],
  ["in the Ingest Studio", "in Load data"],
  ["Ingest Studio", "Load data"],
  ["Alerts and rules", "Rules and alerts"],
];

export function placeNamesOnThePages(text: string): string {
  return PLACE_NAMES_ON_THE_PAGES.reduce((said, [old, now]) => said.split(old).join(now), text);
}
