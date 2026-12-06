/**
 * The live graph page's *Match strictness* section: its words, its three stops and the readers of what the Conduit answers (slice GG4i3;
 * `spec/01_DOMAIN_MODEL.md` §4; ADR-006, ADR-124 decision 1; scenario RS). Nothing here is a call: a word, or a function from what the
 * Conduit answered to what the template draws.
 *
 * The three stops are the projection's three detents (`services/resolve/projection.py`: `THRESHOLD_STRICT`, `THRESHOLD_BALANCED`,
 * `THRESHOLD_BROAD`), the React control's (`apps/workspace/src/resolution/ThresholdControl.tsx`), held equal to the projection's by
 * `tests/glass_trees/test_govuk_resolution_scenario.py`. Balanced is where a case starts (`DEFAULT_THRESHOLD`). A setting that is none of
 * them (the route takes any number from 0 to 1) is said as a custom one, never as the nearest stop.
 *
 * Rules 5 and 6 are in the words: a group is shown as one at query time and nothing is merged in storage; a model's match stays inferred
 * until a person confirms it, and no word here says a match is confirmed.
 */

export type Stop = "strict" | "balanced" | "broad";

export const STOPS = [
  { stop: "strict", threshold: 0.99, label: "Strict", says: "Only the closest matches are shown as one item: a model's score of 0.99 or more, or a person's assertion." },
  { stop: "balanced", threshold: 0.95, label: "Balanced", says: "Close matches are shown as one item: a score of 0.95 or more. This is where a case starts." },
  { stop: "broad", threshold: 0.8, label: "Broad", says: "Looser matches are shown as one item too: a score of 0.80 or more. Check each group before you rely on it." },
] as const satisfies readonly { stop: Stop; threshold: number; label: string; says: string }[];

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const MATCH_WORDS = {
  heading: "Match strictness",
  now: (label: string): string => `Match strictness is ${label}.`,
  custom: (value: number): string => `Custom (${value.toFixed(2)})`,
  customSays: "It was set to a number that is none of the three below. Nothing changes until one of them is chosen.",
  what: "Items that a model matches closely enough are shown as one item on the graph. Nothing is merged in storage; the matches are a model's and stay inferred until a person confirms them.",
  legend: "Change match strictness",
  everyone: "This changes how the case's graph is shown to everyone who reads it.",
  change: "Change match strictness",
  editorNeeded: "You need the Editor level on this case to change match strictness.",
  levelUnread: "Your level on this case could not be read just now, so no change is offered. Reload the page to try again.",
  noRight: "You need the right to investigate to see match strictness.",
  unreadable: "Match strictness could not be read just now. Try again in a few minutes.",
  failed: "Match strictness could not be changed just now. Nothing was changed. Try again in a few minutes.",
  choose: "Choose Strict, Balanced or Broad.",
  already: (label: string): string => `Match strictness is already ${label}. Nothing was changed.`,
  changed: (c: { label: string; merged: number; split: number; affected: number }): string =>
    `Match strictness is now ${c.label}. ${counted(c.merged, "group was", "groups were")} shown as one, ${c.split} ${c.split === 1 ? "was" : "were"} split, ${counted(c.affected, "item was", "items were")} affected. Nothing was merged in storage; the matches are a model's and stay inferred until a person confirms them.`,
  explainScriptsOff: "Why a group of items is shown as one can be read on the live graph, which needs scripts switched on.",
  problem: "There is a problem",
  errorPrefix: "Error:",
} as const;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** `ThresholdResponse`, read strictly: one field, a number from 0 to 1; `undefined` for anything else. */
export function thresholdOf(body: unknown): number | undefined {
  if (!isObject(body) || Object.keys(body).length !== 1) return undefined;
  const value = body["threshold"];
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : undefined;
}

/** The stop a setting is, exactly; `undefined` for a custom one. */
export const stopAt = (value: number): (typeof STOPS)[number] | undefined => STOPS.find((s) => s.threshold === value);

/** The stop a form names; `undefined` for anything that is not one of the three. */
export const stopNamed = (value: unknown): (typeof STOPS)[number] | undefined => STOPS.find((s) => s.stop === value);

/** `ResolutionOutcome`'s three figures, the actor's own (ADR-124 decision 1), read strictly; `undefined` when the body is not the route's. */
export function outcomeOf(body: unknown): { merged: number; split: number; affected: number } | undefined {
  if (!isObject(body) || !isObject(body["delta"]) || body["delta"]["op"] !== "reproject") return undefined;
  const { merged, split, affected } = body;
  return isCount(merged) && isCount(split) && isCount(affected) ? { merged, split, affected } : undefined;
}

/** The reader's level on the case from the case list (`InvestigationListing`, as the query builder reads it): whether they may change. */
export function editsIn(body: unknown, caseId: string): boolean | undefined {
  if (!Array.isArray(body) || !body.every((row) => isObject(row) && typeof row["id"] === "string" && ["viewer", "editor", "author"].includes(row["level"] as string))) return undefined;
  return (body as Json[]).some((row) => row["id"] === caseId && (row["level"] === "editor" || row["level"] === "author"));
}

/** What the section draws: the setting read (and whether the reader may change it), or why there is none. */
export type Strictness =
  | { kind: "read"; value: number; edits: boolean | undefined }
  | { kind: "noRight" }
  | { kind: "unreadable" };

/** The section's view for the template. */
export function strictnessView(s: Strictness): Json {
  if (s.kind !== "read") return { kind: s.kind, says: s.kind === "noRight" ? MATCH_WORDS.noRight : MATCH_WORDS.unreadable };
  const at = stopAt(s.value);
  return {
    kind: "read",
    now: MATCH_WORDS.now(at ? at.label : MATCH_WORDS.custom(s.value)),
    // G4 GRAPH (d, E): the setting alone, for the fold's summary on the graph page.
    setting: at ? at.label : MATCH_WORDS.custom(s.value),
    custom: at === undefined,
    edits: s.edits === true,
    why: s.edits === false ? MATCH_WORDS.editorNeeded : s.edits === undefined ? MATCH_WORDS.levelUnread : undefined,
    stops: STOPS.map((stop) => ({ stop: stop.stop, label: stop.label, says: stop.says, checked: at?.stop === stop.stop })),
  };
}
