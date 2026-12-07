// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type NodeId = string;
export type EdgeId = string;

/**
 * *Add to the board* (FC9; R94 (2)): an existing item, or a relationship by its two ends,
 * right-clicked on the graph or the map and placed on one of the person's own boards as a live
 * reference. Exactly one of the two. Nothing is written into the data (rule 6).
 */
export interface BoardReference {
  node_id?: NodeId | null;
  edge_id?: EdgeId | null;
}
