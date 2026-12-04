/**
 * Admin's refusal for want of a right, read from a served page (0.7.5 batch 5, slice A11; REQ-044). The Admin tests written before it
 * asserted "the page of a path nothing serves" for a refusal the Conduit gives as `right_required`; the page now says which right. What
 * those cases prove beside it (nothing of the section drawn, nothing more asked, nothing written) they still assert themselves.
 *
 * Every problem with `res` as that refusal, in words: not a 403, the right not named, the side navigation drawn (which would mean the
 * rights were read after the refusal), or the words of the 404 page. `checks.test.ts` CK6 shows each red.
 */
import { rightName } from "@ospreyflow/glass-shared";

export function rightRefusalProblems(res: { status: number; text: string }, right: string): string[] {
  const found: string[] = [];
  if (res.status !== 403) found.push(`answered ${res.status}, not 403`);
  if (!res.text.includes(`You need the right ${rightName(right)} to open `)) found.push(`does not name the right ${rightName(right)}`);
  if (res.text.includes('class="admin-nav"')) found.push("draws the side navigation");
  if (res.text.includes("Page not found")) found.push('says "Page not found"');
  return found;
}
