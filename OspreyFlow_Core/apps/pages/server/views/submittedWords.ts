/**
 * The Submitted data tab's words and its strict reader (FC11 step 3b; R94; the final prototype's `submitted` screen; scenario SD). Nothing
 * here is a call or a right: words, and functions from what the Conduit answered to what the page draws. The case's submitted list
 * (`GET /v1/investigations/{id}/submissions`, `SubmissionView` with FC11's label, type and names) is read strictly: a row that is not the
 * route's makes the whole list unreadable (rule 2), never a shorter list.
 */

export const SUBMITTED_WORDS = {
  title: (name: string): string => `Submitted data: ${name}`,
  heading: "Submitted data",
  hint:
    "What this case has added to the board, and where each item stands. Another analyst verifies an item; a data engineer then merges it " +
    "into the dataset. A rejected item comes back to its adder with the reason.",
  filtersLabel: "Show",
  all: (n: number): string => `All (${n})`,
  filter: (state: "added" | "verified" | "merged", n: number): string =>
    `${{ added: "Added", verified: "Verified", merged: "Merged" }[state]} (${n})`,
  caption: "Submitted items",
  columns: ["What", "Added by", "Where it stands", "Action"],
  kinds: { node: "Item", link: "Link", match: "Same as", same_as: "Same as", picture: "Picture", type_proposal: "New type" } as Record<string, string>,
  kindAndType: (kind: string, type: string): string => (type && type !== kind ? `${kind} · ${type}` : kind),
  states: { added: "Added", verified: "Verified", merged: "Merged", rejected: "Rejected" } as const,
  addedBy: (name: string, when: string): string => `${name}, ${when}`,
  verifiedBy: (name: string, comment: string): string => `Verified by ${name}: “${comment}”`,
  rejectedBy: (name: string, reason: string): string => `Rejected by ${name}: “${reason}”`,
  mergedBy: (name: string): string => `Merged by ${name}`,
  verify: "Verify",
  verifyWhich: (label: string): string => ` ${label}`,
  anotherVerifies: "Another analyst verifies it",
  needsVerifyRight: "Verifying an item needs the right to verify submitted data, which you do not hold.",
  none: "Nothing has been submitted in this case yet.",
  noneInState: "Nothing here in this state.",
  verified: (label: string): string => `${label} is verified. A data engineer can now merge it into the dataset.`,
  askTitle: "Verify this item",
  askHeading: (label: string): string => `Verify ${label}`,
  commentLabel: "Why you are verifying it",
  commentHint: (adder: string): string => `What you checked, and against what. ${adder} will see this.`,
  verifyButton: "Verify",
  cancel: "Cancel",
  problemTitle: "There is a problem",
  commentRequired: "Say why you are verifying it",
  commentTooLong: "Your reason must be 2,000 characters or fewer",
  changed: "This item has changed since you opened it. Read it again before verifying it.",
  ownItem: "You added this item, so another analyst must verify it.",
  notWaiting: "This item is no longer waiting to be verified. Someone may have acted on it already.",
  needsEditor: "Verifying an item needs the Editor level on this case.",
  unreadable: "The submitted data could not be read.",
  failed: "The item could not be verified.",
  backToList: "Back to submitted data",
  toCase: "Back to the case",
  back: "Back to Home",
} as const;

export type SubmittedState = "added" | "verified" | "merged";
export const STATES: readonly SubmittedState[] = ["added", "verified", "merged"];

export interface SubmittedRow {
  itemId: string;
  kind: string;
  state: SubmittedState;
  label: string;
  type: string;
  addedBy: string;
  addedByName: string;
  addedAt: string;
  verifiedByName: string | null;
  verifiedComment: string | null;
  rejectedByName: string | null;
  rejectedReason: string | null;
  mergedByName: string | null;
  content: string;
}

const isText = (v: unknown): v is string => typeof v === "string";
const isTextOrNull = (v: unknown): v is string | null => v === null || v === undefined || typeof v === "string";
const isTime = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

/** One row as the route sends it; `undefined` when it is not the route's. */
function rowOf(value: unknown): SubmittedRow | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const r = value as Record<string, unknown>;
  const { item_id, kind, state, label, type, added_by, added_by_name, added_at, content } = r;
  if (!isText(item_id) || !isText(kind) || !isText(label) || !isText(type) || !isText(added_by) || !isText(added_by_name)) return undefined;
  if (state !== "added" && state !== "verified" && state !== "merged") return undefined;
  if (!isTime(added_at) || !isText(content)) return undefined;
  for (const key of ["verified_by_name", "verified_comment", "rejected_by_name", "rejected_reason", "merged_by_name"]) {
    if (!isTextOrNull(r[key])) return undefined;
  }
  const text = (key: string): string | null => (isText(r[key]) ? (r[key] as string) : null);
  return {
    itemId: item_id, kind, state, label, type, addedBy: added_by, addedByName: added_by_name, addedAt: added_at,
    verifiedByName: text("verified_by_name"), verifiedComment: text("verified_comment"), rejectedByName: text("rejected_by_name"),
    rejectedReason: text("rejected_reason"), mergedByName: text("merged_by_name"), content,
  };  // prettier-ignore
}

/** The case's submitted list, every row in the order sent; `undefined` when any row is not the route's (rule 2). */
export function rowsOf(body: unknown): SubmittedRow[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const rows: SubmittedRow[] = [];
  for (const value of body as unknown[]) {
    const read = rowOf(value);
    if (read === undefined) return undefined;
    rows.push(read);
  }
  return rows;
}

/** The person's own account id (`GET /v1/me`), to tell their own items; `undefined` when it is not the route's. */
export function accountOf(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const id = (body as Record<string, unknown>)["id"];
  return isText(id) && id !== "" ? id : undefined;
}

/** A time as the case's pages say one: "7 December 2026, 09:52" (UTC). */
export function whenOf(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${date}, ${time}`;
}

export const submittedHref = (caseId: string, query = ""): string => `/cases/submitted?case=${encodeURIComponent(caseId)}${query}`;
