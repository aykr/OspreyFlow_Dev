/**
 * The analytics reads that waited for security fix A1 (slice SE9m), switched in code (0.7.5 batch 7; batch 6's review W4).
 *
 * The heat layer and hotspot cells (batch 6, `caseMapHeat.ts`), "who was near" (`batch7Near.ts`, R47; batch 7 review M1 (b)) and the
 * trail (batch 7, piece 5; R41) read routes that, until A1, counted, placed or returned events by an end the reader may not see. The
 * owner ruled that the fix is the Vault's, "never a page filter" (GG5c Q2 (a), 27 November 2026), so the page asked none of them and said
 * they were not available yet. **All three are on since A1 landed with batch 7 (group 2's landing; A1's report of 4 December, section
 * 4)**: each route reads events only through the store's three-way predicate and is held at the route (heat and hotspots:
 * `test_analytics_hidden_end_routes.py`; near and seen together: `test_route_proximity.py`; sightings: S1's cases).
 *
 * The object is frozen, so no module can switch a read by assignment. A test proves what the page does with a read off through the test
 * seam alone (`test/support/analyticsSeam.ts`), which sets a flag under `SEAM_KEY` on the process's global object; no product file sets
 * it (`test/batch7/analytics-gates.test.ts` AG3 holds that). It is a constant of the code, never a deployment's setting. With all three
 * on, the gate and its seam can go in a later change (A1's report recommends it; not needed for landing).
 */
export const ANALYTICS_READS: Readonly<{ heat: boolean; near: boolean; trail: boolean }> = Object.freeze({ heat: true, near: true, trail: true });

/** The global key the test seam sets; named only here and in the seam. */
export const SEAM_KEY = "ospreyflow.pages.test.analytics-reads";

/** Whether the page makes a read: the code's own literal, unless a test has switched it through the seam (on or off). */
export function readsOn(name: keyof typeof ANALYTICS_READS): boolean {
  const seam = (globalThis as Record<symbol, unknown>)[Symbol.for(SEAM_KEY)] as Partial<Record<string, boolean>> | undefined;
  const switched = seam?.[name];
  return typeof switched === "boolean" ? switched : ANALYTICS_READS[name];
}
