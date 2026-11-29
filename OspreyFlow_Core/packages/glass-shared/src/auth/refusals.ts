// The sign-in refusals a person is told in words, kept once for both front ends (slice SI2; ADR-148 Amendments 8, 15, 17 and 18;
// convention 5 of the 28 November drafts): the React screen's `apps/workspace/src/auth/disabledAccount.ts` and `refusalWords.ts`
// read a `Response` and hand its status and body here; the GOV.UK tree's pages hand the Conduit's `Reply` the same way. Plain
// TypeScript, no React, no fetch.

/** `principal_auth`'s words for a person disabled in this deployment (`principal_from_claims`). */
export const CONDUIT_DISABLED_DETAIL = "this account is disabled in this deployment: ask an administrator";

/** What a person disabled in this deployment is told. */
export const DISABLED_ACCOUNT_WORDS = "Your account is disabled in this deployment. Ask an administrator.";

/** The tags whose `detail` is shown to the person (`principal_auth`'s `PrincipalResolutionError.error`). */
export const ACTIONABLE_REFUSALS: readonly string[] = ["access_not_set", "token_version", "guest_not_admitted"];

/** Whether an answer is the Conduit saying this person is disabled here: a 401 whose `detail` is those words exactly, never a guess
 * from any other status, body or failure to read one. */
export function isDisabledAnswer(status: number, body: unknown): boolean {
  if (status !== 401 || typeof body !== "object" || body === null) return false;
  return (body as { detail?: unknown }).detail === CONDUIT_DISABLED_DETAIL;
}

/** The Conduit's words for a 401 tagged as one the person can act on, or null for any other answer: another status, another or no
 * tag, no words, or a body that is not an object. */
export function actionableAnswerWords(status: number, body: unknown): string | null {
  if (status !== 401 || typeof body !== "object" || body === null) return null;
  const { detail, error } = body as { detail?: unknown; error?: unknown };
  if (typeof error !== "string" || !ACTIONABLE_REFUSALS.includes(error)) return null;
  return typeof detail === "string" && detail.trim() !== "" ? detail : null;
}
