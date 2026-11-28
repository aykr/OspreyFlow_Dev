// What the canvas's reducers depend on, declared to Sigma 4 (WS4b-speed, D282 Q2). A version-bound file, as
// `sigmaPrimitives.ts` is.
//
// Sigma 4.0.6 treats any renderer with a reducer as depending on graph-level state ("Reducers are opaque functions that
// receive state, so force \"graph-state\""), so every graph-state change (each wheel zoom animation's start and end, a
// pan's start and end) re-runs both reducers over every node and every link: on the 50,000-node,
// 250,000-link budget fixture that was most of the sweep (WS4b-perf's E1 and E2). The canvas's reducers read nothing
// of Sigma's graph-level state. They read:
// - the item's own state (Sigma's styles: hover's depth), which "item-state" still refreshes, item by item;
// - the canvas's own selection, hover, folds, hidden links and filters, for which the canvas asks for its own refresh;
// - the camera's zoom band, for which the canvas refreshes at a band change (`redrawOnBandChange`);
// - the camera's position, for a label's side (`labelSides`), and what no event of its own refreshes (the view's size,
//   setting a node's size and a link's width; a link type's declared look; a font that finished loading): every node
//   and link refreshed once the camera stops (`refreshNodesWhenCameraStops`), as Sigma's passes at each move did;
// - a node's degree, which decides whether a large view labels it at the structure band (`computeNodeFrameAttributes`).
//   Sigma marks an added or dropped link's two ends for refresh only under "graph-state" (`markNodesDirty`); every link
//   the canvas gains or loses arrives in a working-set delta, which refreshes the whole canvas on its own paths (an
//   added link's arrangement, a removal's refold: WS4b-speed's probe `r-removewho.log` counts four full refreshes for
//   one removed leaf), so nothing more is done here. `keyboard/canvas-link-picking.spec.ts`'s last case holds the
//   outcome: a hub's label follows its degree when a link goes, the camera still.
// The guard below sets the fields only where Sigma holds "graph-state" for both. It cannot tell the reducers' forcing
// from the styles' own: the theme's label colours are functions (`glassLabelStyles`), which Sigma also classes as
// "graph-state". They read the theme, not Sigma's state (a change of theme is a refresh); a style added later that does
// read Sigma's graph state would be declared item state here, without a word, and needs this file changed with it.
// Sigma has no option for this; the two fields set here are its private ones, read back by
// `keyboard/canvas-reducer-passes.spec.ts` from the live renderer, which fails if Sigma moves them. The upstream report
// asking for an option is the developer repository's `UPSTREAM_SIGMA_REPORT.md` (the owner's to send).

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
