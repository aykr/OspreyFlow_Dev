// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type NodeId = string;
export type EdgeId = string;
export type DocumentItemId = string;
export type LinkItemId = string;

/**
 * *Attach evidence* (FC9; R94 (2)): the file drawn as a Document, the item's `MENTIONED_IN`
 * link to it, and the two board items, each submitted data *Added*.
 */
export interface EvidenceAttached {
  document_id: NodeId;
  edge_id: EdgeId;
  document_item_id: DocumentItemId;
  link_item_id: LinkItemId;
  [k: string]: unknown;
}
