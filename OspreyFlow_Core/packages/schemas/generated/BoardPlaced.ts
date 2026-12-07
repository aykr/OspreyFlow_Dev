// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type NodeId = string;
export type Added = NodeId[];

/**
 * What *Add to the board* placed: the items newly on the board (none when all already were).
 */
export interface BoardPlaced {
  added: Added;
  [k: string]: unknown;
}
