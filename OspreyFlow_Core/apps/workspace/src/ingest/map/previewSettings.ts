// The Studio's graph preview's Sigma settings (slice WS4b), apart from `MapCanvas.tsx` so a spec run in Node can read
// them (`keyboard/sigma-settings.spec.ts` reads each back from a live renderer).

/** Every setting the Studio's graph preview gives Sigma. */
export const STUDIO_PREVIEW_SIGMA_SETTINGS = {
  renderLabels: true,
  // Sigma 3's default, which the preview's node sizes have always meant (Sigma 4's default is "positions": WS4b).
  itemSizesReference: "screen",
} as const;
