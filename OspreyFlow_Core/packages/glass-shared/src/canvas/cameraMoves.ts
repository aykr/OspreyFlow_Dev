import { zoomBandForRatio } from "./zoomBands";

/** Draws the canvas again once a camera move has finished. The renderer leaves links out while the
 * camera is moving (`hideEdgesOnMove`), and the move's last frame is drawn before it counts as
 * finished, so without this the links stay missing until something else makes the canvas redraw,
 * which was a click on the empty canvas. Seen 3 October 2026 on the Fixture Corp hub. */
export function redrawWhenCameraStops(sigma: { refresh: () => void }, move: Promise<void>): void {
  void move.then(() => {
    // One frame later, so the move has been counted as finished by the time it is drawn.
    requestAnimationFrame(() => sigma.refresh());
  });
}

/** A camera listener that draws the canvas again when the zoom crosses into another band. The
 * renderer reruns its reducers only when asked, and a wheel zoom does not ask, so without this a
 * node's band-chosen size and its icon (shown from the neighbourhood band in, ADR-115 Amendment 1)
 * stayed as they were until something else redrew the canvas. */
export function redrawOnBandChange(
  sigma: { refresh: () => void },
  startRatio: number,
): (state: { ratio: number }) => void {
  let band = zoomBandForRatio(startRatio);
  return ({ ratio }) => {
    const now = zoomBandForRatio(ratio);
    if (now === band) return;
    band = now;
    sigma.refresh();
  };
}

/** The part of Sigma `refreshNodesWhenCameraStops` needs. */
export interface StoppingRenderer {
  getCamera(): {
    on(event: "updated", listener: () => void): unknown;
    removeListener(event: "updated", listener: () => void): unknown;
    isAnimating(): boolean;
  };
  getGraphState(): { isIdle: boolean };
  getGraph(): { nodes(): string[] };
  refresh(opts?: { partialGraph?: { nodes?: string[] }; skipIndexation?: boolean; schedule?: boolean }): unknown;
}

/** How long the camera must have been still, in milliseconds, before the nodes are refreshed. */
export const CAMERA_STILL_MS = 150;

interface Timers {
  set: (step: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

/** Refreshes every node once the camera has stopped (WS4b-speed, D282 Q2): no update for `stillMs`, no animation
 * running, and Sigma's own graph state idle (no pan, zoom gesture or drag under way). The reducers read the camera's
 * position for a label's side, which Sigma 4's full passes at each move's start and end refreshed until the canvas
 * declared its reducers as reading item state (`reducerDependency.ts`). Nodes only, without re-indexing (a still
 * camera moves no node); if Sigma refuses that (a node not yet indexed), its own full refresh. Returns the detach. */
export function refreshNodesWhenCameraStops(
  sigma: StoppingRenderer,
  stillMs: number = CAMERA_STILL_MS,
  timers: Timers = { set: (step, ms) => setTimeout(step, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) },
): () => void {
  const camera = sigma.getCamera();
  let pending: unknown = null;
  const arm = () => {
    if (pending !== null) timers.clear(pending);
    pending = timers.set(fire, stillMs);
  };
  const fire = () => {
    pending = null;
    if (camera.isAnimating() || !sigma.getGraphState().isIdle) {
      arm(); // still moving, or held: asked again
      return;
    }
    try {
      sigma.refresh({ partialGraph: { nodes: sigma.getGraph().nodes() }, skipIndexation: true, schedule: true });
    } catch {
      sigma.refresh({ schedule: true });
    }
  };
  camera.on("updated", arm);
  return () => {
    camera.removeListener("updated", arm);
    if (pending !== null) timers.clear(pending);
    pending = null;
  };
}
