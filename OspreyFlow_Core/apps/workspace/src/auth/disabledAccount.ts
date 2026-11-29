// ADR-148 Amendment 8: a person an administrator disabled in this deployment (Entra ID sign-in, where
// Entra still signs them in) is told so, and only when the Conduit says exactly that: its 401 carries
// `principal_auth`'s own words. Any other refusal keeps its own handling; none is read as this one.
// The words and the exact-match rule are kept in `packages/glass-shared` (slice SI2), for the GOV.UK tree too; this reads the
// `Response` and hands its status and body there.
import { isDisabledAnswer } from "@ospreyflow/glass-shared";

export { CONDUIT_DISABLED_DETAIL, DISABLED_ACCOUNT_WORDS } from "@ospreyflow/glass-shared";

/** Whether a refusal is the Conduit saying this person is disabled here: a 401 whose `detail` is those
 * words exactly, never a guess from any other status, body or failure to read one. */
export async function isDisabledRefusal(refusal: Response): Promise<boolean> {
  if (refusal.status !== 401) return false;
  try {
    return isDisabledAnswer(refusal.status, await refusal.json());
  } catch {
    return false;
  }
}
