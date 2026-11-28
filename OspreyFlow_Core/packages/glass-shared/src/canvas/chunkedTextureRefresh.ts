// When `@sigma/node-image` finishes a texture (an icon loaded), it asks for Sigma's refresh with no
// arguments (Sigma 3: `renderer.refresh()`; Sigma 4: its layer's `requestRefresh`, the same thing):
// Sigma then re-processes every node and every edge in one task. On the 50k/250k
// fixture that one task held the page for 8 s on a CI runner after it had reported ready (the perf
// gate's profile, 15 October 2026). A texture changes what nodes draw, never where they are, and no
// edge reads it — so the nodes are refreshed instead, a share per frame, without re-indexing, and
// the edges not at all. Every other refresh (with options) is Sigma's own, untouched.

/** The part of Sigma this needs; a test passes a fake. */
export interface Refreshable {
  refresh(opts?: {
    partialGraph?: { nodes?: string[]; edges?: string[] };
    skipIndexation?: boolean;
    schedule?: boolean;
  }): unknown;
  getGraph(): { nodes(): string[]; hasNode(node: string): boolean };
}

/** Nodes refreshed per frame: small enough that a frame stays short on a software renderer. */
export const NODES_PER_FRAME = 2000;

type Schedule = (step: () => void) => unknown;

/** A stand-in for `renderer` that turns a full refresh into one spread across frames. Calling it
 * again before the last one finished starts over with the graph as it is then. */
export function chunkedRefresher<R extends Refreshable>(
  renderer: R,
  nextFrame: Schedule = (step) => requestAnimationFrame(() => step()),
  perFrame: number = NODES_PER_FRAME,
): R {
  let run = 0;
  const spread = () => {
    const mine = ++run;
    const graph = renderer.getGraph();
    const nodes = graph.nodes();
    let at = 0;
    const step = () => {
      if (mine !== run) return; // a newer texture superseded this one
      const share = nodes.slice(at, at + perFrame).filter((node) => graph.hasNode(node));
      at += perFrame;
      try {
        if (share.length) {
          renderer.refresh({ partialGraph: { nodes: share }, skipIndexation: true, schedule: true });
        }
      } catch {
        // A node the renderer has not indexed yet (the graph changed under the spread): Sigma's
        // own full refresh, once, rather than a node drawn with a stale texture.
        run += 1;
        renderer.refresh({ schedule: true });
        return;
      }
      if (at < nodes.length) nextFrame(step);
    };
    nextFrame(step);
  };
  return new Proxy(renderer, {
    get(target, key, receiver) {
      if (key === "refresh") {
        return (opts?: Parameters<R["refresh"]>[0]) => (opts ? target.refresh(opts) : spread());
      }
      const value = Reflect.get(target, key, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/** What a Sigma 4 layer's lifecycle is handed, as far as this needs it (Sigma's `LayerLifecycleContext`; this package
 * imports no drawing library). */
export interface LayerRefreshContext {
  requestRefresh: () => void;
}

/** A Sigma 4 layer, whose lifecycle may ask for a refresh (`@sigma/node-image`'s layer does, once a texture is ready).
 * Its context is Sigma's, and at least a `LayerRefreshContext`. */
export interface RefreshingLayer {
  lifecycle?: (context: never) => unknown;
}

/** Sigma 3's program subclass (`withChunkedTextureRefresh`) for Sigma 4 (WS4b-speed, Q5): Sigma 4 has no program
 * class to extend, and `@sigma/node-image` 4 asks for its refresh through the layer's lifecycle context
 * (`requestRefresh`, Sigma's full refresh). The layer is returned with that request turned into the spread above, over
 * the renderer `renderer()` names; before there is one (Sigma's own constructor), Sigma's request is used as it is. */
export function withChunkedLayerRefresh<L extends object>(
  layer: L,
  renderer: () => Refreshable | undefined,
  nextFrame?: Schedule,
  perFrame?: number,
): L {
  const lifecycle = (layer as RefreshingLayer).lifecycle as ((context: LayerRefreshContext) => unknown) | undefined;
  if (!lifecycle) return layer;
  // One stand-in per renderer, kept, so a second texture supersedes the first one's spread still running.
  let chunked: { of: Refreshable; refresher: Refreshable } | undefined;
  return {
    ...layer,
    lifecycle: (context: LayerRefreshContext) =>
      lifecycle({
        ...context,
        requestRefresh: () => {
          const of = renderer();
          if (!of) return context.requestRefresh();
          if (chunked?.of !== of) chunked = { of, refresher: chunkedRefresher(of, nextFrame, perFrame) };
          chunked.refresher.refresh();
        },
      }),
  };
}
