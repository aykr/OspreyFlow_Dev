// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type NodeId = string;

/**
 * *Same as…* (FC8 part 2; R94): any two items on the board, drawn or placed there, linked as
 * the same by one confirmed `SAME_AS` in the layer, submitted data like any drawn link. Neither
 * item changes (decision 6; rule 6).
 */
export interface SameAsInput {
  a: NodeId;
  b: NodeId;
}
