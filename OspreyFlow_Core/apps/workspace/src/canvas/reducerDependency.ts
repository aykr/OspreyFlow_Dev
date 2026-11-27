// What the canvas's reducers depend on, declared to Sigma 4 (WS4b-speed, D282 Q2). A version-bound file, as
// `sigmaPrimitives.ts` is.
//
// Sigma 4.0.6 treats any renderer with a reducer as depending on graph-level state ("Reducers are opaque functions that
// receive state, so force \"graph-state\""), so every graph-state change (each wheel zoom animation's start and end, a
// pan's start and end, the hover flag) re-runs both reducers over every node and every link: on the 50,000-node,
// 250,000-link budget fixture that was most of the sweep (WS4b-perf's E1 and E2). The canvas's reducers read nothing
// of Sigma's graph-level state. They read:
// - the item's own state (Sigma's styles: hover's depth), which "item-state" still refreshes, item by item;
// - the canvas's own selection, hover, folds, hidden links and filters, for which the canvas asks for its own refresh;
// - the camera's zoom band, for which the canvas refreshes at a band change (`redrawOnBandChange`);
// - the camera's position, for a label's side (`labelSides`): refreshed once the camera stops
//   (`refreshNodesWhenCameraStops`), where Sigma's passes at the move's start and end refreshed it before;
// - a node's degree, for its size: Sigma marks an added or dropped link's two ends for refresh only under
//   "graph-state" (`markNodesDirty`), so the canvas refreshes them itself (`refreshEndpoints`).
// Sigma has no option for this; the two fields set here are its private ones, read back by
// `keyboard/canvas-reducer-passes.spec.ts` from the live renderer, which fails if Sigma moves them. The upstream report
// asking for an option is `OspreyFlow_Build/process/lanes/v062/away/UPSTREAM_SIGMA_REPORT.md`.

/** Sigma 4.0.6's private style analyses, where its constructor writes the dependency it forces on reducers. */
interface DependencyFields {
  internals?: { nodeStyleAnalysis?: { dependency?: unknown } };
  edgeStyleAnalysis?: { dependency?: unknown };
}

/** The dependency Sigma holds for each kind of reducer now; `undefined` where the private field is not there. */
export function reducerDependencies(sigma: object): { nodes: unknown; edges: unknown } {
  const fields = sigma as DependencyFields;
  return { nodes: fields.internals?.nodeStyleAnalysis?.dependency, edges: fields.edgeStyleAnalysis?.dependency };
}

/** Declares the canvas's reducers as reading item state, not graph state, where Sigma holds the "graph-state" it
 * forces; anything else (a Sigma whose fields have moved, or that already declares less) is left as it is, and the
 * answer is `false`. */
export function declareReducersItemState(sigma: object): boolean {
  const fields = sigma as DependencyFields;
  const nodes = fields.internals?.nodeStyleAnalysis;
  const edges = fields.edgeStyleAnalysis;
  if (nodes?.dependency !== "graph-state" || edges?.dependency !== "graph-state") return false;
  nodes.dependency = "item-state";
  edges.dependency = "item-state";
  return true;
}

/** The part of Sigma `refreshEndpoints` needs. */
export interface EndpointRefresher {
  refresh(opts: { partialGraph: { nodes: string[] }; schedule: boolean }): unknown;
}

/** A graph listener for `edgeAdded` and `edgeDropped`: refreshes the link's two ends, as Sigma's own `markNodesDirty`
 * does under "graph-state" (a node's size reads its degree). */
export function refreshEndpoints(sigma: () => EndpointRefresher | undefined): (link: { source: string; target: string }) => void {
  return ({ source, target }) => {
    sigma()?.refresh({ partialGraph: { nodes: [source, target] }, schedule: true });
  };
}
