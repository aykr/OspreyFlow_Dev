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
  "READER_ACTIONS",
];

export const NOT_YET_OFFERED: readonly NotYetOffered[] = [
  // The GOV.UK reader (slice GG3f1 proves `mark-an-entity-in-the-reader-by-keyboard`). Extraction and its findings are GG3f2's draft and
  // opening the reader from a canvas the graph spine's, neither yet a row of slices.tsv: unowned until they are.
  { registry: "READER_ACTIONS", id: "enter-on-a-document-opens-it-to-read", by: "unowned" },
  { registry: "READER_ACTIONS", id: "escape-closes-the-reader", by: "unowned" },
  { registry: "READER_ACTIONS", id: "extract-and-accept-from-the-reader-by-keyboard", by: "unowned" },
  { registry: "READER_ACTIONS", id: "read-full-screen-from-a-documents-menu", by: "unowned" },
  { registry: "READER_ACTIONS", id: "reject-a-finding-in-the-reader-by-keyboard", by: "unowned" },
  { registry: "READER_ACTIONS", id: "accept-all-pending-in-the-reader-by-keyboard", by: "unowned" },
  { registry: "READER_ACTIONS", id: "ask-the-model-to-extract-in-the-reader-by-keyboard", by: "unowned" },
];
