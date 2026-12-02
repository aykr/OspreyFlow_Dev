/**
 * A refusal for want of a right, in words (0.7.5 batch 3, REQ-044; the F1 look of 2 December 2026, finding 3: a refusal shown as "Page not
 * found" tells a person who lacks a right that the page does not exist). Used by the timeline, document, ownership and assessment pages.
 *
 * Only a refusal that is about the person's rights is said this way: the Conduit's `403 {"detail": {"error": "right_required", "right":
 * "<right>"}}`, or a page's own read of `GET /v1/me/rights` that lacks the right a place needs. Either is true of the person whatever the
 * case, so saying it reveals nothing about a case or an item (rule 3). A 404 (no such case, or one the person may not see), or a 403 for
 * a case's level, stays the page of a path nothing serves.
 *
 * The words are drawn with the pack's `problem` component: what happened, what to do (ask an administrator), and a way on.
 */
import { rightName } from "./helpWords.js";

export const RIGHT_NEEDED_WORDS = {
  title: "You cannot do this",
  happened: (right: string, doing: string): string => `You need the right “${rightName(right)}” to ${doing}.`,
  todo: "Ask an administrator to give you the right, then try again.",
} as const;

/** The right a Conduit answer refuses for, when it is a `403` whose detail is `right_required` naming one; otherwise `undefined`. */
export function rightRequired(status: number, body: unknown): string | undefined {
  if (status !== 403 || typeof body !== "object" || body === null) return undefined;
  const detail = (body as Record<string, unknown>)["detail"];
  if (typeof detail !== "object" || detail === null) return undefined;
  const { error, right } = detail as Record<string, unknown>;
  return error === "right_required" && typeof right === "string" && /^[a-z][a-z_]*$/.test(right) ? right : undefined;
}

/** The `problem` component's parameters for a right not held: what the person was doing, and where to go instead. */
export function rightNeeded(right: string, doing: string, next: { text: string; href: string }): { happened: string; todo: string; next: { text: string; href: string } } {
  return { happened: RIGHT_NEEDED_WORDS.happened(right, doing), todo: RIGHT_NEEDED_WORDS.todo, next };
}
