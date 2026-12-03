/**
 * The test seam for the reads that wait for security fix A1 (`server/views/analyticsGates.ts`; batch 6's review W4): a test switches a
 * read on here, and back off in `afterEach`, to prove what the page does once A1 lands. Only tests import this file; the production
 * build leaves `test/` out.
 */
import { SEAM_KEY } from "../../server/views/analyticsGates.js";

/** Switches the named reads on for this process; `{}` switches every one off again. */
export function switchReads(on: { heat?: boolean; near?: boolean; trail?: boolean }): void {
  (globalThis as Record<symbol, unknown>)[Symbol.for(SEAM_KEY)] = { ...on };
}
