// The manual same-as and split's words and their checks before anything is sent (slice GG2h3; ADR-080), said alike by the live graph's
// module (`modules/graph/liveResolution.ts`) and the saved view's scripts-off forms (`server/viewResolution.ts`).
export const RESOLVE_WORDS = {
  link: "Link as the same",
  split: "Mark as not the same",
  confirm: "Confirm as the same",
  linkTitle: "Link these two as the same",
  splitTitle: "Mark these two as not the same",
  pair: (a: string, b: string): string => `${a} and ${b}`,
  linkMenu: (a: string, b: string): string => `The same-as link between ${a} and ${b}`,
  needWhy: { link: "Say why before linking.", split: "Say why before marking them as not the same." },
  tooLong: "Say why in 1,000 characters or fewer.",
  done: {
    link: (a: string, b: string): string => `Linked ${a} and ${b} as the same. The graph is brought up to date from the case.`,
    split: (a: string, b: string): string => `Marked ${a} and ${b} as not the same. The graph is brought up to date from the case.`,
  },
  refused: "You need the right to resolve entities, at the Editor level, to do this.",
  failed: "It could not be done.",
} as const;

/** The routes' own limit on a reason (`ManualAssertionRequest.reason`, at most 1,000 characters). */
export const MAX_REASON = 1_000;

export type ResolveKind = "link" | "split";

/** What is wrong with a reason before anything is sent, or `null`: none given, or longer than the route takes. */
export function reasonProblem(kind: ResolveKind, typed: string): string | null {
  const trimmed = typed.trim();
  if (trimmed === "") return RESOLVE_WORDS.needWhy[kind];
  if (trimmed.length > MAX_REASON) return RESOLVE_WORDS.tooLong;
  return null;
}

/** What the page says of a refusal: the level or the right as one sentence; anything else, an item the reader may not see among it, as
 * "It could not be done." and nothing more. */
export function refusalSaid(status: number): string {
  return status === 403 ? RESOLVE_WORDS.refused : RESOLVE_WORDS.failed;
}
