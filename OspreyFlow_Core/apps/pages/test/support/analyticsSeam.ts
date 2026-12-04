/**
 * The test seam for the reads that waited for security fix A1 (`server/views/analyticsGates.ts`; batch 6's review W4): a test switches a
 * read on or off here, and gives back the code's own in `afterEach`. Since A1 every read is on in code, so the seam is how a test proves
 * what the page does with a read off. Only tests import this file; the production build leaves `test/` out.
 */
import { SEAM_KEY } from "../../server/views/analyticsGates.js";

/** Switches the named reads on (`true`) or off (`false`) for this process; a read not named, and every read after `{}`, is the code's own. */
export function switchReads(on: { heat?: boolean; near?: boolean; trail?: boolean }): void {
  (globalThis as Record<symbol, unknown>)[Symbol.for(SEAM_KEY)] = { ...on };
}
