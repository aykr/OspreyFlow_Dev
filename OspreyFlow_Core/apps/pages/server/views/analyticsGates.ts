/**
 * The analytics reads that wait for security fix A1 (slice SE9m), switched off in code (0.7.5 batch 7; batch 6's review W4).
 *
 * The heat layer and hotspot cells (batch 6, `caseMapHeat.ts`) and the trail (batch 7, piece 5; R41) read routes that, until A1 lands,
 * count, place or return events by an end the reader may not see. "Who was near" (`batch7Near.ts`, R47) has its own gate too (batch 7
 * review M1 (b)): its route refuses until A1, and the page asks it nothing before then rather than relying on that refusal. The owner ruled that the fix is the Vault's, "never a page filter"
 * (GG5c Q2 (a), 27 November 2026), so until then the page asks none of them and says they are not available yet. **A1's change turns a
 * read on by editing its literal below**, in the same change that lands A1 with its tests (R41 for the trail).
 *
 * The object is frozen, so no module can switch a read on by assignment. A test proves the page's reads through the test seam alone
 * (`test/support/analyticsSeam.ts`), which sets a flag under `SEAM_KEY` on the process's global object; no product file sets it
 * (`test/batch7/analytics-gates.test.ts` AG3 holds that). It is a constant of the code, never a deployment's setting.
 */
export const ANALYTICS_READS: Readonly<{ heat: boolean; near: boolean; trail: boolean }> = Object.freeze({ heat: false, near: false, trail: false });

/** The global key the test seam sets; named only here and in the seam. */
export const SEAM_KEY = "ospreyflow.pages.test.analytics-reads";

/** Whether the page makes a read: on in code (after A1), or switched on by a test through the seam. */
export function readsOn(name: keyof typeof ANALYTICS_READS): boolean {
  if (ANALYTICS_READS[name]) return true;
  const seam = (globalThis as Record<symbol, unknown>)[Symbol.for(SEAM_KEY)] as Partial<Record<string, boolean>> | undefined;
  return seam?.[name] === true;
}
