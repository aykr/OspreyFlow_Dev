/**
 * The words of a case's history page and the views it is drawn from (slice GR1e2; ADR-128; ADR-152 decisions 1, 5 and 6; FUNCTIONS row
 * `case-history`; scenario CS's rows CS111 to CS122). Nothing here is a call: a word, or a function from what the Conduit answered to
 * what the template draws.
 *
 * The page reads three answers, each strictly: the case (`Investigation`, through the cases page's own reader), the history
 * (`list[HistoryStepSummary]`: `id`, `label`, `created_at`, `restorable`, every field the route sends, each of its type, the label one the
 * route can send) and the list (`InvestigationListing`, for the reader's level on this case alone). A body that is not the route's is
 * "could not be read" (rule 2), never an empty history. Whether a step can be restored is the route's `restorable`, never the page's guess
 * from its label; whether the reader may restore is their level, as the route's gate reads it (Editor or Author), and the offer is words
 * only: the route refuses all the same. A step's id is only an address's or a form's value, never words (rule 7).
 */
import { HISTORY_LABELS, LEVELS, utcStampOf } from "./casesWords.js";
import { SAVED_VIEW_WORDS, limitView } from "./savedViewWords.js";

export const HISTORY_WORDS = {
  title: (name: string): string => `History of ${name}`,
  lede: "Restoring a step sets the case's graph back to how it was then.",
  caption: "Changes to this case, in the order the case records them",
  columns: ["Step", "When"],
  restoreColumn: "Restore",
  restore: "Restore",
  /** After *Restore*, for a screen reader: which step it restores. */
  restoreWhich: (label: string, when: string): string => ` the step ${label}, ${when}`,
  cannotRestore: "Cannot be restored",
  noSteps: "Nothing has changed in this case yet.",
  askTitle: "Restore this step?",
  asks: (label: string, when: string): string => `Restore the graph to how it was at ${label}, ${when}? Everyone working on this case will see the graph change.`,
  restoreButton: "Restore the graph",
  cancel: "Cancel",
  notRestorable: "That step changed the brief, not the graph, so there is nothing to restore.",
  needsEditor: "You need the Editor level on this case to restore its history.",
  notInHistory: "That step is not in this case's history.",
  refusedTitle: "This step cannot be restored",
  unreadable: "The case's history could not be read.",
  failed: "The graph could not be restored.",
  tooLargeTitle: "This step is too large to restore",
  // The restore's 409 offers no form of its own for the three options (the saved view's own words lost theirs to GG2f3's form).
  noPageYet: "None of these has a page in this service yet.",
  // The route's typed refusal past the working-set cap (rule 2), read by the saved view page's strict reader: the restorer's own count.
  tooLarge: (wouldBe: number, kind: string, cap: number): string =>
    `Too many for the canvas: ${wouldBe.toLocaleString("en-GB")} ${kind} against a limit of ${cap.toLocaleString("en-GB")}. Nothing was restored, and the graph has not changed.`,
  toGraph: "Go to the case's graph",
  backToGraph: "Back to the case's graph",
  backToHistory: "Back to the history",
  toCase: "Back to the case",
  back: "Back to Home",
} as const;

/** The address of a case's history page. */
export const historyHref = (id: string): string => `/cases/history?case=${encodeURIComponent(id)}`;
/** The address of the page that asks before a step is restored. */
export const askHref = (id: string, step: string): string => `${historyHref(id)}&step=${encodeURIComponent(step)}`;
/** The address of the case's live graph, where a restore ends. */
export const graphHref = (id: string): string => `/cases/graph?case=${encodeURIComponent(id)}`;

/** One step as the page reads it: its id (for an address alone), its label as sent, its time, and the route's `restorable`. */
export interface Step {
  id: string;
  label: string;
  when: string;
  restorable: boolean;
}

export interface StepRow {
  label: string;
  when: string;
  /** The address of the asking page, for a step the reader may restore; none otherwise. */
  restoreHref: string | undefined;
  /** For screen readers, after *Restore*. */
  which: string;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isTime = (value: unknown): value is string => isText(value) && !Number.isNaN(new Date(value).getTime());
const RESTORING_LEVELS: readonly string[] = ["editor", "author"];

/** `GET /history` as steps, in the order sent; `undefined` when it is not a list of `HistoryStepSummary`. */
export function stepsOf(body: unknown): Step[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const steps: Step[] = [];
  for (const item of body as unknown[]) {
    if (!isObject(item)) return undefined;
    const { id, label, created_at, restorable } = item;
    if (!isText(id) || id === "" || !isText(label) || !HISTORY_LABELS.includes(label) || !isTime(created_at) || typeof restorable !== "boolean") return undefined;
    steps.push({ id, label, when: utcStampOf(created_at), restorable });
  }
  return steps;
}

/**
 * Whether the reader may restore this case's history, from `GET /v1/investigations`: their level on it is Editor or Author. `undefined`
 * when the list is not the route's (a row without an id or with a level the model does not have) or does not hold the case: a reader the
 * case's own read let in is in the list, so a list without the case is not one the page can draw from.
 */
export function restoresIn(caseId: string, body: unknown): boolean | undefined {
  if (!Array.isArray(body)) return undefined;
  let level: string | undefined;
  for (const row of body as unknown[]) {
    if (!isObject(row) || !isText(row["id"]) || !isText(row["level"]) || !(LEVELS as readonly string[]).includes(row["level"])) return undefined;
    if (row["id"] === caseId) level = row["level"];
  }
  return level === undefined ? undefined : RESTORING_LEVELS.includes(level);
}

/** A step's label in words a person reads (batch 2, 0.7.5; REQ-053): the route's "Seeded" and "Expanded" said as what was done; every
 * other label is already plain and is drawn as sent. */
export function stepWords(label: string): string {
  if (label === "Seeded") return "Started the graph from an item";
  if (label === "Expanded") return "Added what is linked to an item";
  return label;
}

/** The history's rows: *Restore* offered for a `restorable` step to a reader who may restore, and to no one else. */
export function rowsOf(caseId: string, steps: readonly Step[], restores: boolean): StepRow[] {
  return steps.map((step) => ({
    label: stepWords(step.label),
    when: step.when,
    restoreHref: restores && step.restorable ? askHref(caseId, step.id) : undefined,
    which: HISTORY_WORDS.restoreWhich(stepWords(step.label), step.when),
  }));
}

/** The route's refusal of a restore, read from its status and its own code: which of the page's sentences says it, if any. */
export type RestoreRefusal = "needs-editor" | "not-restorable" | "not-in-history" | "not-found";

const codeOf = (body: unknown): unknown => {
  if (!isObject(body)) return undefined;
  if ("error" in body) return body["error"];
  const detail = body["detail"];
  return isObject(detail) ? detail["error"] : undefined;
};

/**
 * A 4xx of `POST /history/{step}` (but a 401): the route's 403 for a level below Editor (any 403 but the right's, which is the case's
 * refusal to a reader without the right to investigate, the same 404 page as the case's: CS115), its `409 step_not_restorable`, and its
 * `404 history_step_not_found` (met only past the case's gate, so it says nothing about any other case). Every other refusal is the case's
 * own (no level, another unit, no such case) or the router's: the page of a path nothing serves.
 */
export function refusalOf(status: number, body: unknown): RestoreRefusal {
  const code = codeOf(body);
  if (status === 403 && code !== "right_required") return "needs-editor";
  if (status === 409 && code === "step_not_restorable") return "not-restorable";
  if (status === 404 && code === "history_step_not_found") return "not-in-history";
  return "not-found";
}

/** What each refusal says, and its status. */
export const REFUSAL_WORDS: Record<Exclude<RestoreRefusal, "not-found">, { status: number; text: string }> = {
  "needs-editor": { status: 403, text: HISTORY_WORDS.needsEditor },
  "not-restorable": { status: 409, text: HISTORY_WORDS.notRestorable },
  "not-in-history": { status: 404, text: HISTORY_WORDS.notInHistory },
};

/**
 * The restore's `409 limit_exceeded` (the working-set cap, checked before anything is written: `WorkingSetService.restore`), read by the
 * saved view page's strict reader (`limitView`), so a body that is not the route's is not drawn from; said with its figures and its three
 * options in words. `undefined` when the body is not one.
 */
export function restoreLimitOf(body: unknown): { says: string; whatYouCanDo: string; options: string[]; noPageYet: string } | undefined {
  const limit = limitView(body);
  if (limit === undefined || !isObject(body)) return undefined;
  const kind = SAVED_VIEW_WORDS.kinds[body["cap_kind"] as keyof typeof SAVED_VIEW_WORDS.kinds];
  return { says: HISTORY_WORDS.tooLarge(body["would_be"] as number, kind, body["cap"] as number), whatYouCanDo: SAVED_VIEW_WORDS.whatYouCanDo, options: limit.options, noPageYet: HISTORY_WORDS.noPageYet };
}
