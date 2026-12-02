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
  // 0.7.5 batch 4: REQ-040's next steps, and REQ-044's words for a right not held.
  noPacksMake: "Make a pack",
  noPacksPublished: "Read the case's published packs",
  rightDoing: "work on this case's packs",
  toCase: "Back to the case",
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
  backToPack: "Back to the pack",
  back: "Back to Home",
  places: "Reports places",
  inferred: "Suggested",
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

/** Adding an item (slice GR5a2): React's words where React has them (`apps/workspace/src/reports/PacksTab.tsx`, the add form). */
export const PACK_ADD_WORDS = {
  heading: "Add an item",
  kindLegend: "What kind of item?",
  kinds: [
    { value: "trend", text: "Trend" },
    { value: "assessment", text: "Assessment" },
    { value: "note", text: "Note" },
    { value: "alert", text: "Alert" },
  ],
  next: "Continue",
  choose: { trend: "Choose a saved trend", assessment: "Choose an assessment", alert: "Choose an alert", note: "Write the note" } as Record<string, string>,
  empty: {
    trend: "No trends are saved in this case",
    assessment: "No assessments have been recorded in this case",
    alert: "No alerts in this case's queue that you can add",
  } as Record<string, string>,
  emptyNext: { trend: "Build a trend", assessment: "Record an assessment", alert: "Work the alert queue" },
  noteLabel: "The note",
  noteHint: "At most 4,000 characters.",
  markingLegend: "Marking",
  markingHint: "Choose a marking for the note: it is never marked for you.",
  addItem: "Add item",
  otherKind: "Choose another kind of item",
  errors: {
    trend: "Choose a saved trend to add.",
    assessment: "Choose an assessment to add.",
    alert: "Choose an alert to add.",
    text: "Write the note in 1 to 4,000 characters.",
    classification: "Choose a marking for the note.",
  } as Record<string, string>,
  added: (what: string): string => `Added to the pack: ${what}`,
  addedSomething: "An item was added to the pack.",
  tooHigh: "You cannot mark a note higher than you may read.",
  cannotAdd: "That item cannot be added.",
  editorOnly: "Only an editor of this case can change a pack.",
  cannotPick: "You cannot add this kind of item.",
  addFailed: "The item could not be added just now. Open the pack again to see whether it was, then try again.",
  bannerTitle: "Done",
} as const;

/** A working pack's items moved, refreshed and removed (slice GR5a3): React's three controls (`PacksTab.tsx`), each naming its item. */
export const PACK_ITEMS_WORDS = {
  moveUp: (name: string): string => `Move '${name}' up`,
  moveDown: (name: string): string => `Move '${name}' down`,
  refresh: (name: string): string => `Refresh '${name}'`,
  remove: (name: string): string => `Remove '${name}'`,
  removeTitle: "Remove an item",
  removeQuestion: (name: string): string => `Remove '${name}' from this pack? A published version keeps it.`,
  removeButton: "Remove",
  cancel: "Cancel",
  changed: "This pack's order was changed while you had it open. Here it is now.",
  refreshed: "Refreshed: the earlier snapshot is kept in the pack's history.",
  removed: (name: string): string => `Removed from the pack: ${name}`,
  gone: "That item is no longer in this pack.",
  editorOnly: "Only an editor of this case can change a pack.",
  failed: "The pack could not be changed just now. Open the pack again to see it as it is, then try again.",
} as const;

/** Publishing, withdrawing and the history (slice GR5b): React's words where React has them (`PacksTab.tsx`: "Publish", "Versions",
 * "Withdraw", "Show history", "Earlier snapshots"). Who published or withdrew is named as the route sends the name, "someone"
 * otherwise, never the id (Q2 (a)). */
export const PACK_PUBLISH_WORDS = {
  publish: "Publish",
  publishTitle: "Publish a pack",
  question: (title: string, version: number): string =>
    `Publish '${title}' as version ${version}? A published version is frozen: refreshing an item later changes only the working pack.`,
  publishButton: "Publish",
  cancel: "Cancel",
  published: (version: number): string => `Published as version ${version}.`,
  withheld: "This pack holds items you cannot see, so you cannot publish it. Someone who can see every item must publish it.",
  empty: "An empty pack has nothing to publish.",
  versions: "Versions",
  versionsCaption: "The versions of this pack, oldest first",
  versionColumns: ["Version", "Published on", "Published by", "Withdrawn"],
  noVersions: "This pack has not been published.",
  publishThis: "Publish this pack",
  live: "Not withdrawn",
  withdrawn: (day: string, who: string, reason: string): string => `Withdrawn on ${day} by ${who}: ${reason}`,
  someone: "someone",
  reasonLabel: (version: number): string => `Why version ${version} is withdrawn`,
  reasonHint: "1 to 500 characters.",
  withdraw: (version: number): string => `Withdraw version ${version}`,
  reasonError: "Say why it is withdrawn, in 1 to 500 characters.",
  already: "That version is already withdrawn.",
  showHistory: "Show history",
  earlier: "Earlier snapshots",
  noEarlier: "No item of this pack has been refreshed yet.",
  replaced: (day: string): string => `Replaced on ${day}`,
  editorOnly: "Only an editor of this case can change a pack.",
  failed: "The pack could not be changed just now. Open the pack again to see it as it is, then try again.",
} as const;

/** A withdrawal's reason the route accepts (`PackWithdrawal.reason`: 1 to 500), never spaces alone. */
export const reasonFits = (reason: string): boolean => reason.trim().length > 0 && reason.length <= 500;
/** The route's refusal of a pack with nothing in it, copied and matched. */
export const EMPTY_PACK = "an empty pack has nothing to publish";

/** The store's refusal of a note marked above what its author may read, copied and matched, never passed through. */
export const NOTE_TOO_HIGH = "a note cannot be marked above what its author may read";
/** A note's words the route accepts (`AddPackItem.text`: at most 4,000), and never spaces alone. */
export const noteFits = (text: string): boolean => text.trim().length > 0 && text.length <= 4000;

// ------------------------------------------------------------------------------------------------ the pickers' strict readers (GR5a2)

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const plainId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
const text = (value: unknown): value is string => typeof value === "string";

export interface Choice {
  value: string;
  label: string;
}

/** `GET …/trends`: each saved trend by its title, in the order sent; `undefined` when it is not a list of trends. */
export function readTrendChoices(body: unknown): Choice[] | undefined {
  if (!Array.isArray(body) || !body.every((t) => isFields(t) && plainId(t["id"]) && text(t["title"]))) return undefined;
  return (body as Fields[]).map((t) => ({ value: t["id"] as string, label: t["title"] as string }));
}

/** `GET …/judgements`'s `JudgementListResponse`: each assessment by its statement, in the order sent. */
export function readAssessmentChoices(body: unknown): Choice[] | undefined {
  const list = isFields(body) ? body["judgements"] : undefined;
  if (!Array.isArray(list) || !list.every((j) => isFields(j) && plainId(j["id"]) && text(j["statement"]))) return undefined;
  return (list as Fields[]).map((j) => ({ value: j["id"] as string, label: j["statement"] as string }));
}

/** `GET …/alert-queue`'s rows: each alert in words (its summary, the entities named as the reader sees them), in the order sent. */
export function readAlertChoices(body: unknown): Choice[] | undefined {
  if (!Array.isArray(body) || !body.every((r) => isFields(r) && isFields(r["alert"]) && plainId(r["alert"]["id"]) && text(r["summary"]))) return undefined;
  return (body as Fields[]).map((r) => ({ value: (r["alert"] as Fields)["id"] as string, label: r["summary"] as string }));
}

/** `GET /v1/handling-scheme`: the scheme's classifications, in its order (React offers every one, none chosen in advance). */
export function readMarkings(body: unknown): string[] | undefined {
  const list = isFields(body) ? body["classification"] : undefined;
  return Array.isArray(list) && list.length > 0 && list.every(plainId) ? (list as string[]) : undefined;
}
