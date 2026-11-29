/**
 * A saved view's *First seen* table (slice GG3i; scenario GV38 to GV41; the owner's P1 (a) of 29 November 2026): with scripts off there is
 * no playback, and this is the table that takes the place of the graph under the existing `scripts-off-drawn-canvas` line. One
 * `POST /v1/analytics/first-seen` with the case and the view's own items (`EventFilter.node_ids`: the reader's own answer's items, never
 * the case's), read as the person; the items in the order they were first seen, each with its date, the undated last. No Express here.
 */
import type { ItemRead } from "./savedViewWords.js";

export const FIRST_SEEN_WORDS = {
  heading: "First seen",
  lede: "When each item of this view was first seen, earliest first. With scripts on, the live graph plays this back.",
  caption: "Each item of this view, and when it was first seen",
  columns: ["Item", "Type", "First seen"],
  none: "No dated events",
  failed: "When these items were first seen could not be read just now. The rest of the view is shown.",
  refused: "You cannot read when these items were first seen in this case.",
} as const;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** An instant as its day in words, in UTC: "10 March 2026". */
export function dayWords(iso: string): string {
  const at = new Date(iso);
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
}

/** The filter of the one read: the case, and the items of the reader's own answer. */
export function firstSeenFilter(caseId: string, items: readonly ItemRead[]): { filter: { investigation_scope: string; node_ids: string[] } } {
  return { filter: { investigation_scope: caseId, node_ids: items.map((item) => item.id) } };
}

/** The answer's map of nodes, read strictly: an object of date-time strings; `undefined` for anything else. */
export function firstSeenNodesOf(body: unknown): Record<string, string> | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const nodes = (body as Record<string, unknown>)["nodes"];
  if (typeof nodes !== "object" || nodes === null || Array.isArray(nodes)) return undefined;
  const out: Record<string, string> = {};
  for (const [id, at] of Object.entries(nodes)) {
    if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return undefined;
    out[id] = at;
  }
  return out;
}

/** The table's rows: the view's items alone (an id the answer names that the view does not hold is never a row), earliest first, then
 * the undated in the view's own order. Each row is named and typed as the page's other tables name them; no id is a cell. */
export function firstSeenRows(items: readonly ItemRead[], seen: Readonly<Record<string, string>>): { name: string; type: string; when: string }[] {
  const dated = items.filter((item) => seen[item.id] !== undefined).sort((a, b) => Date.parse(seen[a.id] as string) - Date.parse(seen[b.id] as string));
  const undated = items.filter((item) => seen[item.id] === undefined);
  return [...dated.map((item) => ({ name: item.label, type: item.type, when: dayWords(seen[item.id] as string) })), ...undated.map((item) => ({ name: item.label, type: item.type, when: FIRST_SEEN_WORDS.none }))];
}
