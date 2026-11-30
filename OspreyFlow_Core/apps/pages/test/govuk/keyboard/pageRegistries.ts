// The registries a GOV.UK page offers at least one id of, and the ids of each that no GOV.UK page offers yet, each with the part that
// will offer it (slice I7a, 29 November 2026; `registryCoverage.test.ts` in this folder reads it). **Append-only, one entry to a line**:
// a part that offers a registry's first id adds the registry's name to `PAGE_REGISTRIES`, and lists every id of it that it does not offer
// in `NOT_YET_OFFERED`; a part that offers a listed id deletes that id's line, in the same change as its keyboard case (rule 13). Nothing
// here is edited in place, so two parts that each add lines merge with both kept.
//
// `by` is a row of `slices.tsv`, or `unowned` (which the backlog takes). A registry no GOV.UK page offers anything of is not here: the
// workspace's own coverage test holds it.
//
// It started empty: on the day it was built, no GOV.UK keyboard spec on main named a registry id. Its first rows come with the graph
// spine (GG2b's `CANVAS_ACTIONS`, GG2e2's `MATRIX_ACTIONS`) and GG4e2's `BOARD_ACTIONS`.

export interface NotYetOffered {
  readonly registry: string;
  readonly id: string;
  readonly by: string;
}

export const PAGE_REGISTRIES: readonly string[] = [
];

export const NOT_YET_OFFERED: readonly NotYetOffered[] = [
];
