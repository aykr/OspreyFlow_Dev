import { afterEach, describe, expect, it, vi } from "vitest";

import { redrawOnBandChange, redrawWhenCameraStops, refreshNodesWhenCameraStops } from "@ospreyflow/glass-shared";

afterEach(() => vi.unstubAllGlobals());

describe("redrawWhenCameraStops", () => {
  it("draws the canvas again after the move has finished, and not before", async () => {
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
      callback();
      return 0;
    });
    const refresh = vi.fn();
    let finish: () => void = () => undefined;
    redrawWhenCameraStops({ refresh }, new Promise<void>((resolve) => (finish = resolve)));
    expect(refresh).not.toHaveBeenCalled();
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("redrawOnBandChange", () => {
  // ADR-115 Amendment 1: a node's icon appears from the neighbourhood band in. The renderer reruns
  // its reducers only when asked, and a wheel zoom does not ask, so crossing a band must.
  it("draws again when the zoom crosses into another band, and not while it stays in one", () => {
    const refresh = vi.fn();
    const onBand = redrawOnBandChange({ refresh }, 1);
    onBand({ ratio: 0.9 });
    onBand({ ratio: 0.5 });
    expect(refresh).not.toHaveBeenCalled();
    onBand({ ratio: 0.3 });
    expect(refresh).toHaveBeenCalledTimes(1);
    onBand({ ratio: 0.25 });
    expect(refresh).toHaveBeenCalledTimes(1);
    onBand({ ratio: 1 });
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});

// WS4b-speed (Q2): with the reducers declared as reading item state, Sigma no longer re-runs them at a move's start and
// end, and a label's side reads where its node is drawn: the nodes are refreshed once the camera stops.
describe("refreshNodesWhenCameraStops", () => {
  function fakeRenderer(nodes = ["a", "b", "c"]) {
    const listeners = new Set<() => void>();
    const state = { animating: false, idle: true, refuse: false };
    const asked: unknown[] = [];
    const sigma = {
      getCamera: () => ({
        on: (_: "updated", l: () => void) => listeners.add(l),
        removeListener: (_: "updated", l: () => void) => listeners.delete(l),
        isAnimating: () => state.animating,
      }),
      getGraphState: () => ({ isIdle: state.idle }),
      getGraph: () => ({ nodes: () => nodes, edges: () => ["ab", "bc"] }),
      refresh: (opts?: unknown) => {
        asked.push(opts);
        if (state.refuse && (opts as { skipIndexation?: boolean } | undefined)?.skipIndexation) {
          throw new Error('Sigma: node "a" can\'t be repaint');
        }
      },
    };
    let pending: (() => void) | null = null;
    const timers = {
      set: (step: () => void) => {
        pending = step;
        return step;
      },
      clear: (h: unknown) => {
        if (pending === h) pending = null;
      },
    };
    const elapse = () => {
      const step = pending;
      pending = null;
      step?.();
    };
    const move = () => listeners.forEach((l) => l());
    return { sigma, state, asked, timers, elapse, move, listeners };
  }

  it("refreshes every node and link once, without re-indexing, when the camera has been still", () => {
    const f = fakeRenderer();
    refreshNodesWhenCameraStops(f.sigma, 150, f.timers);
    f.move();
    f.move();
    expect(f.asked).toEqual([]); // nothing while it moves
    f.elapse();
    expect(f.asked).toEqual([
      { partialGraph: { nodes: ["a", "b", "c"], edges: ["ab", "bc"] }, skipIndexation: true, schedule: true },
    ]);
    f.elapse();
    expect(f.asked).toHaveLength(1); // once a stop, not again until it moves
  });

  it("waits while an animation runs or Sigma's graph state is not idle (a pan held still, a drag)", () => {
    const f = fakeRenderer();
    refreshNodesWhenCameraStops(f.sigma, 150, f.timers);
    f.move();
    f.state.animating = true;
    f.elapse();
    expect(f.asked).toEqual([]);
    f.state.animating = false;
    f.state.idle = false;
    f.elapse();
    expect(f.asked).toEqual([]);
    f.state.idle = true;
    f.elapse();
    expect(f.asked).toHaveLength(1);
  });

  it("falls back to Sigma's own full refresh if it refuses the nodes without re-indexing", () => {
    const f = fakeRenderer();
    f.state.refuse = true;
    refreshNodesWhenCameraStops(f.sigma, 150, f.timers);
    f.move();
    f.elapse();
    expect(f.asked.at(-1)).toEqual({ schedule: true });
  });

  it("stops listening when detached", () => {
    const f = fakeRenderer();
    const detach = refreshNodesWhenCameraStops(f.sigma, 150, f.timers);
    f.move();
    detach();
    expect(f.listeners.size).toBe(0);
    f.elapse();
    expect(f.asked).toEqual([]);
  });
});
