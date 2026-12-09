// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type NodeId = string;
export type Type = string;
export type Marking = string;
export type GradingSchemeName = string;
export type GradeSource = string;
export type GradeIntelligence = string;
export type GradeHandling = string;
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
 * *Submit a direct link* from an analysis (FC5; R96; C-0853): a link the person believes
 * between the two ends of a path found, drawn on one of their own boards with the analysis as its
 * source. `type` is a kind of link the case offers between the ends, or `SAME_AS` for *Same as*.
 * The marking is at least the path's (its strictest element), the analyst's to raise; the grade is
 * asked, as every drawn element's is (ADR-143 decision 11).
 */
export interface AnalysisLinkInput {
  source: NodeId;
  target: NodeId;
  type: Type;
  marking: Marking;
  grading: Grading;
  path: AnalysisPath;
}
/**
 * A grade in one scheme, kept with its scheme so a later change of scheme (L3.7) keeps the
 * original beside the new one (C13).
 *
 * A grade of a built-in scheme is checked against its parts here. A grade of a scheme file's
 * scheme (Amendment 6) is checked where a grade enters, against the deployment's scheme: the
 * board routes and the grading change. A stored one is read as stored, since an original may be of
 * a scheme the deployment no longer has.
 */
export interface Grading {
  scheme?: GradingSchemeName;
  source: GradeSource;
  intelligence: GradeIntelligence;
  handling: GradeHandling;
}
/**
 * The path *How are these two connected?* found (FC5; R96): its items in order, from one end to
 * the other, and the link between each two. The Conduit never trusts it: each is read again as the
 * submitter.
 */
export interface AnalysisPath {
  nodes: Nodes;
  edges: Edges;
}
