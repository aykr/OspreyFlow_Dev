/**
 * The words of *Save a smaller view* and *Try again*, on a saved view's 409 page and the live graph's over-cap state (slice GG2f3; scenario
 * GV29 to GV37 and GW109 to GW111), and the plain reading of the form: no Express, no Conduit. The workspace's dialog
 * (`apps/workspace/src/workingset/ViewOverCapDialog.tsx`) is the screen these give parity with; its checks and its sentences after a save
 * are its own words, word for word.
 */

export const OVER_CAP_WORDS = {
  formTitle: "Save a smaller view",
  formLede: "A view of this case that holds fewer items, private to you. Choose some types of item, a window of dates, or both.",
  name: "Name of the smaller view",
  defaultName: (caseName: string): string => `Smaller view of ${caseName}`,
  types: "Types of item",
  noTypes: "The types of item could not be read just now, so only a window of dates can be chosen.",
  from: "From",
  to: "To",
  day: "Day",
  month: "Month",
  year: "Year",
  windowHint: "For example, 3 3 2026. The window takes in the whole of its last day.",
  save: "Save and open the view",
  tryAgain: "Try again",
  tryAgainHint: "Others' work may have made the case smaller again.",
  batch: "A batch job runs an expansion, not a view: run one from the live graph when you expand.",
  // The workspace's own checks, before anything is sent (`ViewOverCapDialog.tsx`).
  chooseSomething: "Choose entity types, a date window, or both.",
  windowAlone:
    "A date window selects links, not nodes, so on its own it cannot bring a view with too many nodes under the limit. Choose entity types as well.",
  badDate: (which: string): string => `The ${which} date is not a date. Give a day, a month and a year.`,
  reversed: "The window ends before it starts.",
  nameNeeded: "Give the view a name of 1 to 200 characters.",
  // After a save that did not help (`ViewOverCapDialog.tsx`): the view is removed, and what is said says whether it was.
  kept: "No view was kept.",
  // FC1 (C-0154, Q1 (a)): no page lists or deletes a saved view now, so the sentence sends the reader nowhere; the stored view stays unread.
  notRemoved: (name: string): string => `The view "${name}" was saved and could not be removed.`,
  stillTooLarge: (figure: string, kept: string): string => `${figure} ${kept} Narrow the choice and try again.`,
  nothingMatched: (kept: string): string => `Nothing matched that choice. ${kept} Choose other types or dates.`,
  notOpened: (kept: string): string => `The view could not be opened. ${kept} Try again.`,
  // The route's refusals of the save, in the page's words.
  rightNeeded: "You cannot save views in this case: saving a view needs the right to investigate.",
  notSaved: "The view could not be saved just now. Try again in a few minutes.",
  errorTitle: "There is a problem",
  backToView: "Back to the view",
  backToGraph: "Back to the case's graph",
} as const;

/** A date from the form's three boxes, as `YYYY-MM-DD`; `null` when all three are empty; `undefined` when it is not a date. */
export function dateOf(day: string | undefined, month: string | undefined, year: string | undefined): string | null | undefined {
  const parts = [day ?? "", month ?? ""].map((p) => p.trim());
  const y = (year ?? "").trim();
  if (parts.every((p) => p === "") && y === "") return null;
  if (!/^\d{1,2}$/.test(parts[0] as string) || !/^\d{1,2}$/.test(parts[1] as string) || !/^\d{4}$/.test(y)) return undefined;
  const d = Number(parts[0]);
  const m = Number(parts[1]);
  const at = new Date(Date.UTC(Number(y), m - 1, d));
  if (at.getUTCFullYear() !== Number(y) || at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return undefined;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export interface SmallerAsked {
  name: string;
  types: string[];
  from: string | null;
  to: string | null;
}

/**
 * What the form asks, or the one sentence that refuses it before anything is sent: the workspace's two checks (nothing chosen; a window
 * alone against a cap of items), and a date that is not one, a window that ends before it starts, a name out of `CaseViewInput`'s bounds.
 * `offered` is the ontology's types: a type the page did not offer is no choice of the form's.
 */
export function readSmaller(
  fields: { name?: string; types: string[]; from: [string?, string?, string?]; to: [string?, string?, string?] },
  capKind: string,
  offered: readonly string[] | undefined,
): SmallerAsked | { refused: string } {
  const name = (fields.name ?? "").trim();
  if ([...name].length < 1 || [...name].length > 200) return { refused: OVER_CAP_WORDS.nameNeeded };
  const from = dateOf(...fields.from);
  if (from === undefined) return { refused: OVER_CAP_WORDS.badDate("from") };
  const to = dateOf(...fields.to);
  if (to === undefined) return { refused: OVER_CAP_WORDS.badDate("to") };
  const types = offered === undefined ? [] : offered.filter((type) => fields.types.includes(type));
  if (types.length === 0 && from === null && to === null) return { refused: OVER_CAP_WORDS.chooseSomething };
  if (types.length === 0 && capKind === "nodes") return { refused: OVER_CAP_WORDS.windowAlone };
  if (from !== null && to !== null && from > to) return { refused: OVER_CAP_WORDS.reversed };
  return { name, types, from, to };
}
