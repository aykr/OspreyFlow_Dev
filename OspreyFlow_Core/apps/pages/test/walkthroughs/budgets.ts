// The walkthroughs' timing budgets (the owner's ruling R208, 9 December 2026), each a page reached by a person's own click.

/** Graph to Map by its link (the sweep's B4: that click once hung for over two minutes, where opening Map directly took under half a
 * second). TODO(B7): B7 sets this after its HTTP/2 attempt; until then a provisional 10 seconds, and the walkthroughs are non-blocking
 * in run 3. */
export const GRAPH_TO_MAP_BUDGET_MS = 10_000;
