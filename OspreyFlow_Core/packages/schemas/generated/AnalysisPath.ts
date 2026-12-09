// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
/**
 * @minItems 2
 * @maxItems 7
 */
export type Nodes =
  | [NodeId, NodeId]
  | [NodeId, NodeId, NodeId]
  | [NodeId, NodeId, NodeId, NodeId]
  | [NodeId, NodeId, NodeId, NodeId, NodeId]
  | [NodeId, NodeId, NodeId, NodeId, NodeId, NodeId]
  | [NodeId, NodeId, NodeId, NodeId, NodeId, NodeId, NodeId];
export type NodeId = string;
/**
 * @minItems 1
 * @maxItems 6
 */
export type Edges =
  | [EdgeId]
  | [EdgeId, EdgeId]
  | [EdgeId, EdgeId, EdgeId]
  | [EdgeId, EdgeId, EdgeId, EdgeId]
  | [EdgeId, EdgeId, EdgeId, EdgeId, EdgeId]
  | [EdgeId, EdgeId, EdgeId, EdgeId, EdgeId, EdgeId];
export type EdgeId = string;

/**
 * The path *How are these two connected?* found (FC5; R96): its items in order, from one end to
 * the other, and the link between each two. The Conduit never trusts it: each is read again as the
 * submitter.
 */
export interface AnalysisPath {
  nodes: Nodes;
  edges: Edges;
}
