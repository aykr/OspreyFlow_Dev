// The network canvas's Sigma settings (slice WS4b), apart from `sigmaPrimitives.ts` so a spec run in Node can read them
// without loading the drawing library (`keyboard/sigma-settings.spec.ts` reads each back from a live renderer).
/** Every setting the canvas gives Sigma. Sigma 4 reads them in `options.settings` only (GG2a's finding: at the top level
 * they are ignored without a word), so `keyboard/sigma-settings.spec.ts` reads each one back from a live renderer. */
export const GLASS_SIGMA_SETTINGS = {
  // The toolbar above and the selection bar below sit over the canvas: fitting with Sigma's
  // 30px framed the outermost nodes under them (found live, 11 October 2026).
  stagePadding: 80,
  hideEdgesOnMove: true, // §1.1: "buys the frame budget at 250,000 edges"
  renderLabels: true,
  // Sigma 3's default, which the canvas has always drawn by: a node's size is in screen pixels. Sigma 4's default is
  // "positions" (graph units), which drew every node about five times larger (WS4b, the comparison's first run).
  itemSizesReference: "screen",
  // A link's label appears only at the closest zoom, or beside the node under the pointer (`computeEdgeAttributes`).
  // The canvas writes it itself, beside the line as Sigma 3 did (`linkLabelLayer.ts`; the owner's ruling D281, item 2),
  // so Sigma 4's own, written on the line, are off.
  renderEdgeLabels: false,
  labelRenderedSizeThreshold: 0,
  // Sigma 3 drew a label where its node fell, not snapped to a whole pixel (Sigma 4's default snaps).
  labelPixelSnapping: false,
  // One picking pixel to every 4 screen pixels a side (Sigma's default 2): the owner's ruling D286, Q3, on WS4b-speed's
  // measurement of the smallest drawn node (better pointing at its edge than 2, and faster).
  pickingDownSizingRatio: 4,
  // A node reaches 3 screen pixels past its drawn edge in the picking buffer (Sigma 4.0.6 widens it by half this value;
  // its default 0). At the ratio above, the sample a pointer reads can lie 2.83 px from it, so without this a small node
  // may hold no sample and a click on it takes the link through it, which Sigma pads (4). Nothing drawn changes. The
  // ratio and this are held together by `keyboard/smallest-node-picking.spec.ts`.
  nodePickingPadding: 6,
  enableEdgeEvents: true, // needed for edge inspection (hover/click)
} as const;
