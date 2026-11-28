/**
 * The words of the Packs page, and the views it is drawn from (slice GR5a1; ADR-152 decisions 5, 6 and 10; FUNCTIONS row
 * `reports-packs`; scenario PK). React's words where React has them (`apps/workspace/src/reports/PacksTab.tsx`): "Packs", "No packs
 * have been made in this case yet.", "Create pack", "Versions". A pack's items are read and drawn by `packItemWords.ts`. Nothing here
 * is a call or a right. Plain words, British English.
 */
import { formatDay, formatNumber } from "@ospreyflow/glass-shared";

import { WITHHELD_ITEMS_SENTENCE } from "@ospreyflow/glass-shared";

import { isList, isReportPack } from "./packTrendsWords.js";

export const PACKS_WORDS = {
  title: "Packs",
  lede: "A pack is an ordered set of trends, assessments, entities, notes and alerts, made in a case and published as a frozen version.",
  caption: "The packs of this case, in the order they were made",
  columns: ["Title", "Last changed", "Versions"],
  noPacks: "No packs have been made in this case yet.",
  makeHeading: "Make a pack",
  titleLabel: "Title",
  titleHint: "At most 120 characters.",
  create: "Create pack",
  titleError: "Enter a title of 1 to 120 characters.",
  errorTitle: "There is a problem",
  errorPrefix: "Error:",
  editorOnlyMake: "Only an editor of this case can make a pack.",
  working: "The working pack, as it stands now.",
  packMarking: (marking: string): string => `Marking of this pack: ${marking}`,
  withheld: WITHHELD_ITEMS_SENTENCE,
  noItems: "This pack has no items yet.",
  trends: "Trends shown together",
  toPacks: "All packs of this case",
  back: "Back to Home",
  places: "Reports places",
  inferred: "Suggested, not confirmed",
  unreadable: "The packs could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  makeFailed: "The pack could not be made just now. Open the packs again to see whether it was, then try again.",
} as const;

/** A title the route accepts (`PackInput.title`: 1 to 120 characters), checked before any call; spaces alone are no title. */
export const titleFits = (title: string): boolean => title.trim().length > 0 && title.length <= 120;

export interface ListView {
  kind: "list";
  rows: { title: string; href: string; changed: string; versions: string }[];
}

export const packHref = (caseId: string, packId: string): string => `/packs?case=${encodeURIComponent(caseId)}&pack=${encodeURIComponent(packId)}`;
export const packsHref = (caseId: string): string => `/packs?case=${encodeURIComponent(caseId)}`;
export const trendsHref = (caseId: string, packId: string): string => `/packs/trends?case=${encodeURIComponent(caseId)}&pack=${encodeURIComponent(packId)}`;

/** `GET /v1/investigations/{id}/packs`'s list, strictly, in the order sent; `undefined` when it is not a list of `ReportPack`. */
export function readList(caseId: string, body: unknown): ListView | undefined {
  if (!isList(body) || !body.every(isReportPack)) return undefined;
  return {
    kind: "list",
    rows: body.map((pack) => ({
      title: pack["title"] as string,
      href: packHref(caseId, pack["id"] as string),
      changed: formatDay(pack["updated_at"] as string),
      versions: formatNumber(isList(pack["versions"]) ? pack["versions"].length : 0),
    })),
  };
}

/** The new pack's id from the make's `ReportPack`, when it is one. */
export function madeId(body: unknown): string | undefined {
  return isReportPack(body) ? (body["id"] as string) : undefined;
}
