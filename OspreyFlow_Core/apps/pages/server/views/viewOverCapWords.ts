/**
 * What a page past the working-set cap says it can do (slice GG2f3, as R146 left it: the owner's answer of 7 December 2026, no saved views
 * of any kind in 0.7.5, C-0154 Q2): the cap's two options in words, and *Try again*, on a saved view's 409 page and the live graph's
 * over-cap state. *Save a smaller view* and its form went with R146; a slice of a case is kept in a dossier. No Express, no Conduit.
 */
import { SAVED_VIEW_WORDS } from "./savedViewWords.js";

export const OVER_CAP_WORDS = {
  heading: SAVED_VIEW_WORDS.whatYouCanDo,
  /** The cap's two options (`LimitOption`), in its own order. */
  options: [SAVED_VIEW_WORDS.optionWords.filter, SAVED_VIEW_WORDS.optionWords.promote_to_batch],
  tryAgain: "Try again",
  tryAgainHint: "Others' work may have made the case smaller again.",
} as const;
