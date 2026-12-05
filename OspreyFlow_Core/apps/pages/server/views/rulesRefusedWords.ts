/**
 * Rules and alerts' refusals about the person, in words (0.7.5 batch 4, REQ-044; the F1 look of 2 December 2026, findings 3 and 5).
 *
 * The Conduit gives three refusals that are true of the person whatever the case, each checked in the route's own `dependencies`
 * before the case is read (`services/api/app.py`: `require_right`, `require_rules_place`, `require_queue_rows`):
 *  - `403 {"detail": {"error": "right_required", "right": …}}`: the right the action needs (said as batch 3's pages say it);
 *  - `403 {"detail": {"error": "place_required", "rights": […]}}`: Rules and alerts is not offered to the person; any one of
 *    `rights` opens it (`services/api/rules_place.py`'s `refusal`);
 *  - `403 {"detail": {"error": "queue_rows_not_offered"}}`: the person's role reads the alerts' counts, not the alerts.
 * Saying any of them reveals nothing about a case or an item (rule 3). Every other refusal (a case's level, a case not there or not
 * the person's) is `undefined` here, and the page answers it as a path nothing serves.
 */
import { rightName } from "./helpWords.js";
import { RIGHT_NEEDED_WORDS, rightRequired } from "./rightNeededWords.js";

export type PersonRefusal = { kind: "right"; right: string } | { kind: "place"; rights: string[] } | { kind: "rows" };

const RIGHT = /^[a-z][a-z_]*$/;

/** The refusal about the person a Conduit answer carries, or `undefined` for any other answer. */
export function personRefusal(status: number, body: unknown): PersonRefusal | undefined {
  const right = rightRequired(status, body);
  if (right !== undefined) return { kind: "right", right };
  if (status !== 403 || typeof body !== "object" || body === null) return undefined;
  const detail = (body as Record<string, unknown>)["detail"];
  if (typeof detail !== "object" || detail === null) return undefined;
  const fields = detail as Record<string, unknown>;
  if (fields["error"] === "queue_rows_not_offered") return { kind: "rows" };
  if (fields["error"] !== "place_required") return undefined;
  const rights = Array.isArray(fields["rights"]) ? fields["rights"].filter((r): r is string => typeof r === "string" && RIGHT.test(r)) : [];
  return { kind: "place", rights };
}

const quoted = (right: string): string => `“${rightName(right)}”`;

/** Two or more names joined as a person reads them: "A or B", "A, B or C". */
function either(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

export const RULES_REFUSED_WORDS = {
  title: RIGHT_NEEDED_WORDS.title,
  // The final prototype's words for a missing right (Rules and alerts, step 12), and its link to the rights' explanations in Help.
  todo: "Ask an administrator to give you this right.",
  help: { text: "What each right lets you do", href: "/help#help-rights" },
  /** What the person was doing, for each read of Rules and alerts, by the right a refusal names. */
  doing: {
    author_rules: "write a rule",
    read_alert_queue: "read the alerts",
    triage_alerts: "work an alert",
    keep_watches: "keep watches and hotlists",
    read_held_rows: "read the held rows",
    decide_held_rows: "decide the held rows",
    read_rule_audit: "read the changes to rules",
    investigate: "read your saved patterns",
  } as Record<string, string>,
  doingOther: "do this",
  place: (rights: string[]): string =>
    rights.length === 0
      ? "Rules and alerts is not open to you."
      : `Rules and alerts is open to people with the right ${either(rights.map(quoted))}.`,
  placeTodo: "Ask an administrator to give you one of these rights, then try again.",
  rows: "Your role shows how many alerts a case has, not the alerts themselves.",
  rowsTodo: "Ask an administrator if you need to work the alerts.",
} as const;

/** The `problem` component's `happened` and `todo` for a refusal about the person. */
export function refusalSaid(refusal: PersonRefusal): { happened: string; todo: string; help?: { text: string; href: string } } {
  if (refusal.kind === "right") {
    const doing = RULES_REFUSED_WORDS.doing[refusal.right] ?? RULES_REFUSED_WORDS.doingOther;
    return { happened: RIGHT_NEEDED_WORDS.happened(refusal.right, doing), todo: RULES_REFUSED_WORDS.todo, help: RULES_REFUSED_WORDS.help };
  }
  if (refusal.kind === "place") return { happened: RULES_REFUSED_WORDS.place(refusal.rights), todo: RULES_REFUSED_WORDS.placeTodo };
  return { happened: RULES_REFUSED_WORDS.rows, todo: RULES_REFUSED_WORDS.rowsTodo };
}
