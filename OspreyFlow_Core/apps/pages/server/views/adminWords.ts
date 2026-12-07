/**
 * The Admin page's own words (slice AD3c; ADR-145 decisions 5 and 13; FUNCTIONS row `admin`; scenario AX): the index's title, the side
 * navigation's label, the groups in the React place's order (`apps/workspace/src/admin/sections.json`), the word a section still coming
 * carries, and what is said when the rights cannot be read. A section's own words are its own file's (`adminPeopleWords.ts`).
 * Nothing here is a call or a right. Plain words, British English.
 */

/** The Admin index's groups, in the 6 December prototype's order (`admin`; the adviser's NOTE_ADMIN_FRAME): a section names one of
 * them, and its page says it as the small caption over its heading. */
export const ADMIN_GROUPS = ["People and access", "Data", "What people see", "Running the service"] as const;
export type AdminGroup = (typeof ADMIN_GROUPS)[number];

export const ADMIN_WORDS = {
  title: "Admin",
  lede: "Manage the people who use the service, the data it holds, what people see, and how the service runs. The parts your roles open are listed.",
  navLabel: "Admin sections",
  coming: "Coming",
  navUnreadable: "The Admin sections could not be read just now. Try again in a few minutes.",
  back: "Back to Home",
  /** A section page's way back to the index (the prototype's "‹ Admin"). */
  backToIndex: "Admin",
} as const;

/**
 * A refusal for want of a right (0.7.5 batch 5, slice A11; REQ-044, REQ-043): which right, what it lets a person do, and how to ask for
 * it. The way to ask is the deployment's own help with accounts (`welcome.account_help`) when it names one; otherwise whom to ask.
 */
export const REFUSED_WORDS = {
  needs: (right: string, place: string): string => `You need the right ${right} to open ${place}.`,
  lets: (says: string): string => `That right lets a person: ${says.charAt(0).toLowerCase()}${says.slice(1)}`,
  askWith: "Ask an administrator to give it to you:",
  askWithout: "Ask an administrator to give it to you: the person who looks after accounts on this service.",
  helpLink: "Help with your account",
  index: "Admin needs an administration right, such as Manage people or Administer system.",
  indexAsk: "Ask an administrator if your work needs one:",
  indexAskWithout: "Ask an administrator if your work needs one: the person who looks after accounts on this service.",
  rightsHelp: "What each right lets a person do",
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
