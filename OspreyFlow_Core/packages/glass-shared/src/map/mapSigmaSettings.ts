// The Sigma settings a graph drawn over a map is made with (slice GG5f; `spec/02` §3.5, "so the graph draws over the map in
// the same projection"): one set, for both front ends. They are WS4b's values for the React workspace's map layer, written
// once here so that the page service's case map reads the same three and copies none. WS4b's own workspace file takes its
// import from here when it merges; until then this is the only copy in the tree.
//
// Plain values and one function: it imports nothing from Sigma (this package imports no drawing library, ADR-152
// decision 9), so the type below names only the three settings it gives, and Sigma's own `Settings` accepts it.

/** What `MAP_SIGMA_SETTINGS` gives Sigma: a partial of Sigma 4's own settings, by name. */
export interface MapSigmaSettings {
  /** A label is drawn only for a node at least this many pixels across. */
  readonly labelRenderedSizeThreshold: number;
  /** Sizes are in screen pixels, not graph units: a node is the same size on the screen however the map is zoomed. */
  readonly itemSizesReference: "screen";
  /** Sigma's zoom never scales a node: the map's zoom moves the places, and the markers stay the size they are. */
  readonly zoomToSizeRatioFunction: (ratio: number) => number;
}

/** The map's one set of Sigma settings (WS4b's values): screen-sized nodes, unscaled by zoom, labels from five pixels. */
export const MAP_SIGMA_SETTINGS: MapSigmaSettings = Object.freeze({
  labelRenderedSizeThreshold: 5,
  itemSizesReference: "screen",
  zoomToSizeRatioFunction: () => 1,
});
