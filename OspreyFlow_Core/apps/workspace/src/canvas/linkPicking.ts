// Where Sigma draws the links into its picking buffer (WS4b-speed, D282 Q4: the owner's ruling of 27 November 2026). With `enableEdgeEvents` on, Sigma 4 draws
// every link a second time, into the buffer the pointer is tested against: on the 50,000-node, 250,000-link budget
// fixture that was about 4.7 s of the first frame's GPU work (WS4b-perf's E7). ADR-119 does not draw a large working
// set's links one by one while zoomed out (a link between two communities stands for them), so nothing there is drawn
// for the pointer to find: Sigma's link picking is on only where links are drawn one by one, which on a large working
// set is from the neighbourhood band in, and on a smaller one is everywhere, as before.
//
// A link a large view draws by itself zoomed out (the chosen link, a found path's) keeps picking on while it is drawn
// (`linksDrawnAlone`): without it a click on that link reached the canvas as a click on empty canvas, whose node reach
// (24 by 24, DESIGN.md §5a) is tested before links, so a click on the link by its end chose the end's node, and a
// double-click folded a community (found on review; `keyboard/canvas-link-picking.spec.ts`). Choosing a link by
// keyboard never used the pointer. `GLASS_SIGMA_SETTINGS.enableEdgeEvents` stays the value where links are drawn one
// by one.
import { drawsCommunityLinks, zoomBandForRatio, type ZoomBand } from "@ospreyflow/glass-shared";

/** Whether Sigma should pick links (draw them into its picking buffer) at this band, for a view of this many links,
 * `linksDrawnAlone` when a link is drawn by itself where the others are not (the chosen one, a found path's). */
export function picksLinks(band: ZoomBand, linkCount: number, linksDrawnAlone = false): boolean {
  return linksDrawnAlone || !drawsCommunityLinks(band, linkCount);
}

/** The part of Sigma `syncLinkPicking` needs. */
export interface PickingRenderer {
  getSetting(key: "enableEdgeEvents"): unknown;
  setSetting(key: "enableEdgeEvents", value: boolean): unknown;
  getCamera(): { ratio: number };
}

/** Turns Sigma's link picking on or off for the camera's band and the view's size now. Sigma's `setSetting` refreshes
 * the whole canvas itself, so the answer says whether it did: `true` when the setting changed. */
export function syncLinkPicking(sigma: PickingRenderer, linkCount: number, linksDrawnAlone = false): boolean {
  const want = picksLinks(zoomBandForRatio(sigma.getCamera().ratio), linkCount, linksDrawnAlone);
  if (sigma.getSetting("enableEdgeEvents") === want) return false;
  sigma.setSetting("enableEdgeEvents", want);
  return true;
}
