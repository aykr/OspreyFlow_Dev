/**
 * Review submitted data's words and its strict readers (FC11 step 4; R94; the final prototype's `review` screen; scenario RV). Nothing
 * here is a call or a right: words, and functions from what the Conduit answered to what the page draws. The queue
 * (`GET /v1/submissions/queue`, `SubmissionView` with FC11 step 4a's label, type, case name, people's names, `own` and `waits_for`) and
 * a merge's answer (`SubmittedMergeView`) are each read strictly: a row or an answer that is not the route's makes the whole read
 * unreadable (rule 2), never a shorter list and never counts invented from what is missing.
 */

import { SUBMITTED_WORDS } from "./submittedWords.js";

/** The most items the merge route takes in one call (`MergeSubmittedBody.items`, `max_length=500`). */
export const MERGE_MAX = 500;

export const REVIEW_WORDS = {
  title: "Review submitted data",
  heading: "Review submitted data",
  intro:
    "Verified data from the unit's cases, waiting to be merged into this dataset. New types come first: items that use a type can be " +
    "merged only with it or after it. You can't merge anything you added or verified.",
  none: "Nothing is waiting. Verified data from the unit's cases appears here.",
  columns: ["What", "From case", "Added by", "Verified by", "Action"],
  choose: "Choose",
  chooseWhich: (label: string): string => `Choose ${label}`,
  kindAndType: SUBMITTED_WORDS.kindAndType,
  kinds: SUBMITTED_WORDS.kinds,
  verifiedBy: (name: string, comment: string): string => (comment === "" ? name : `${name}: “${comment}”`),
  own: "You added or verified it",
  waits: (end: string): string => `Waits for ${end} to be verified: a link goes only with both its ends`,
  reject: "Reject",
  rejectWhich: (label: string): string => ` ${label}`,
  dryRunButton: "Dry run the chosen items",
  // The asking page for a rejection.
  rejectTitle: "Reject this item",
  rejectHeading: (label: string): string => `Reject ${label}`,
  reasonLabel: "Why it can't be merged",
  reasonHint: (adder: string): string => (adder === "" ? "The analysts see this." : `The analysts see this. ${adder} sees it in the case.`),
  rejectButton: "Reject",
  cancel: "Cancel",
  reasonRequired: "Give a reason: the analysts see it",
  reasonTooLong: "Your reason must be 2,000 characters or fewer",
  rejected: (label: string, adder: string): string =>
    adder === "" ? `${label} is rejected. Its adder sees your reason in the case.` : `${label} is rejected. ${adder} sees your reason in the case.`,
  // The dry run.
  dryTitle: "Dry run",
  dryHeading: "Dry run",
  nothingYet: "Nothing has been merged yet.",
  into: "Into",
  newTypes: "New types",
  noNewTypes: "None",
  modelVersion: (from: number, to: number): string => `domain model version ${from} to ${to}`,
  items: "Items",
  links: "Links and same-as",
  pictures: "Pictures",
  revertNote: "A revert takes back the load, not the type.",
  mergeButton: (n: number): string => `Merge ${n} into the dataset`,
  back: "Back",
  merged: (n: number, dataset: string, load: string | null): string =>
    load === null
      ? `${n} merged into ${dataset}. No load was written.`
      : `${n} merged into ${dataset} as load ${load}. The analysts see them as Merged; other cases now see them as part of the dataset.`,
  bannerTitle: "Done",
  // Refusals and failures.
  problemTitle: "There is a problem",
  nothingChosen: "Choose at least one item to merge",
  // The merge route takes at most MERGE_MAX items a call (rule 2: never cut, always said with the figure).
  tooMany: (n: number): string => `You can merge up to ${MERGE_MAX} items at once. You chose ${n}: untick some, and merge the rest in a second turn.`,
  tooManyTitle: "Too many items chosen",
  tooManyToRead: `You can merge up to ${MERGE_MAX} items at once. You chose more than that: go back, untick some, and merge the rest in a second turn.`,
  notUnderstood: "That could not be understood. Choose again.",
  needsRight: "Reviewing submitted data needs the right to merge submitted data, which you do not hold.",
  gone: "That item is not waiting to be reviewed. Someone may have acted on it already.",
  changed: "An item has changed since you read the queue. Read it again before merging it.",
  unreadable: "The submitted data could not be read.",
  dryUnanswered: "The dry run could not be carried out just now. Nothing was changed.",
  mergeUnanswered: "The merge was sent but no answer came back. It may have been merged: read the queue and the loads again before trying again.",
  rejectUnanswered: "The rejection was sent but no answer came back. It may not have been rejected: read the queue again to see.",
  readWhat: "The submitted data",
  doneWhat: "That",
  noDataset: "This case reads no dataset, so there is nothing to review.",
} as const;

export interface QueueRow {
  itemId: string;
  kind: string;
  caseId: string;
  caseName: string;
  datasetId: string;
  label: string;
  type: string;
  addedByName: string;
  verifiedByName: string;
  verifiedComment: string;
  own: boolean;
  waitsFor: string | null;
  content: string;
}

const isText = (v: unknown): v is string => typeof v === "string";

/** One queue row as the route sends it; `undefined` when it is not the route's. */
function rowOf(value: unknown): QueueRow | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const r = value as Record<string, unknown>;
  const { item_id, kind, state, case_id, case_name, dataset_id, label, type, added_by_name, verified_by_name, verified_comment, own, waits_for, content } = r;
  if (!isText(item_id) || item_id === "" || !isText(kind) || !isText(case_id) || case_id === "" || !isText(case_name) || !isText(dataset_id)) return undefined;
  if (!isText(label) || !isText(type) || !isText(added_by_name) || !isText(verified_by_name) || !isText(content)) return undefined;
  if (state !== "verified" || typeof own !== "boolean") return undefined;
  if (verified_comment !== null && verified_comment !== undefined && !isText(verified_comment)) return undefined;
  if (waits_for !== null && waits_for !== undefined && !isText(waits_for)) return undefined;
  return {
    itemId: item_id, kind, caseId: case_id, caseName: case_name, datasetId: dataset_id, label, type, addedByName: added_by_name,
    verifiedByName: verified_by_name, verifiedComment: isText(verified_comment) ? verified_comment : "", own,
    waitsFor: isText(waits_for) && waits_for !== "" ? waits_for : null, content,
  };  // prettier-ignore
}

/** The queue, every row in the order sent; `undefined` when it is not a list or any row is not the route's (rule 2). */
export function queueOf(body: unknown): QueueRow[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const rows: QueueRow[] = [];
  for (const value of body as unknown[]) {
    const read = rowOf(value);
    if (read === undefined) return undefined;
    rows.push(read);
  }
  return rows;
}

export interface MergeAnswer {
  dryRun: boolean;
  datasetName: string;
  nodes: number;
  links: number;
  pictures: number;
  newTypes: string[];
  modelFrom: number | null;
  modelTo: number | null;
  loadId: string | null;
}

const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const versionOrNull = (v: unknown): number | null | undefined => (v === null || v === undefined ? null : count(v) ? v : undefined);

/** A merge's answer (`SubmittedMergeView`); `undefined` when it is not the route's. */
export function mergeAnswerOf(body: unknown): MergeAnswer | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return undefined;
  const v = body as Record<string, unknown>;
  const { dry_run, dataset_name, nodes, links, pictures, new_types, load_id } = v;
  if (typeof dry_run !== "boolean" || !isText(dataset_name) || !count(nodes) || !count(links) || !count(pictures)) return undefined;
  if (!Array.isArray(new_types) || !new_types.every(isText)) return undefined;
  const from = versionOrNull(v["model_from"]);
  const to = versionOrNull(v["model_to"]);
  if (from === undefined || to === undefined) return undefined;
  if (load_id !== null && load_id !== undefined && !isText(load_id)) return undefined;
  return { dryRun: dry_run, datasetName: dataset_name, nodes, links, pictures, newTypes: new_types as string[], modelFrom: from, modelTo: to, loadId: isText(load_id) ? load_id : null };
}
