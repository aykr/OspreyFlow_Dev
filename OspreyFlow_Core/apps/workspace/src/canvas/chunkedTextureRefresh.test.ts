// The perf gate's profile (15 October 2026): a texture's full refresh held the page 8 s on CI.
import { describe, expect, it } from "vitest";

import { chunkedRefresher, withChunkedLayerRefresh, type Refreshable } from "@ospreyflow/glass-shared";

function fakeRenderer(count: number) {
  const nodes = Array.from({ length: count }, (_, i) => `n${i}`);
  const present = new Set(nodes);
  const calls: Parameters<Refreshable["refresh"]>[0][] = [];
  const renderer = {
    refresh: (opts?: Parameters<Refreshable["refresh"]>[0]) => {
      calls.push(opts);
    },
    getGraph: () => ({ nodes: () => [...nodes], hasNode: (n: string) => present.has(n) }),
    zoomRatio: 3,
  };
  const frames: (() => void)[] = [];
  const runFrames = () => {
    while (frames.length) frames.shift()!();
  };
  return { renderer, calls, frames, runFrames, present };
}

describe("chunkedRefresher", () => {
  it("turns a full refresh into node-only refreshes, a share per frame, and none at once", () => {
    const { renderer, calls, frames, runFrames } = fakeRenderer(5000);
    const proxied = chunkedRefresher(renderer, (s) => frames.push(s), 2000);
    proxied.refresh();
    expect(calls).toEqual([]); // nothing in the task that asked
    runFrames();
    expect(calls.map((c) => c?.partialGraph?.nodes?.length)).toEqual([2000, 2000, 1000]);
    expect(calls.every((c) => c?.skipIndexation === true && !c?.partialGraph?.edges)).toBe(true);
    expect(new Set(calls.flatMap((c) => c?.partialGraph?.nodes ?? [])).size).toBe(5000);
  });

  it("passes a refresh with options straight to Sigma", () => {
    const { renderer, calls } = fakeRenderer(10);
    chunkedRefresher(renderer, () => undefined).refresh({ schedule: true });
    expect(calls).toEqual([{ schedule: true }]);
  });

  it("a newer texture supersedes the spread still running", () => {
    const { renderer, calls, frames, runFrames } = fakeRenderer(5000);
    const proxied = chunkedRefresher(renderer, (s) => frames.push(s), 2000);
    proxied.refresh();
    frames.shift()!(); // one share of the first spread
    proxied.refresh();
    runFrames();
    expect(calls.map((c) => c?.partialGraph?.nodes?.length)).toEqual([2000, 2000, 2000, 1000]);
  });

  it("skips a node removed meanwhile, and falls back to one full refresh if Sigma refuses", () => {
    const { renderer, calls, frames, runFrames, present } = fakeRenderer(3);
    present.delete("n1");
    const proxied = chunkedRefresher(renderer, (s) => frames.push(s), 10);
    proxied.refresh();
    runFrames();
    expect(calls[0]?.partialGraph?.nodes).toEqual(["n0", "n2"]);

    const refusing = { ...renderer, refresh: (o?: Parameters<Refreshable["refresh"]>[0]) => {
      calls.push(o);
      if (o?.partialGraph) throw new Error("Sigma: node can't be repaint");
    } };
    calls.length = 0;
    chunkedRefresher(refusing, (s) => frames.push(s), 10).refresh();
    runFrames();
    expect(calls.at(-1)).toEqual({ schedule: true });
  });

  it("leaves everything else on the renderer as it was", () => {
    const { renderer } = fakeRenderer(1);
    expect(chunkedRefresher(renderer, () => undefined).zoomRatio).toBe(3);
  });
});

// WS4b-speed (Q5): Sigma 4 has no program class to extend; `@sigma/node-image` 4 asks for its refresh through its
// layer's lifecycle context (`requestRefresh`), which is Sigma's full refresh of every node and link in one task.
describe("withChunkedLayerRefresh", () => {
  /** A layer like `@sigma/node-image`'s: its lifecycle keeps the context it is handed and returns its hooks. */
  function fakeLayer() {
    const held: { context?: { requestRefresh: () => void; gl: string } } = {};
    const hooks = { init: () => undefined };
    const layer = {
      name: "image",
      glsl: "// the layer's own shader",
      lifecycle: (context: { requestRefresh: () => void; gl: string }) => {
        held.context = context;
        return hooks;
      },
    };
    return { layer, held, hooks };
  }

  it("turns the layer's refresh request into node-only refreshes, a share per frame, and none at once", () => {
    const { renderer, calls, frames, runFrames } = fakeRenderer(5000);
    const { layer, held } = fakeLayer();
    const sigmasOwn = { requestRefresh: () => calls.push({ schedule: false }), gl: "gl" };
    withChunkedLayerRefresh(layer, () => renderer, (s) => frames.push(s), 2000).lifecycle(sigmasOwn);
    held.context!.requestRefresh();
    expect(calls).toEqual([]); // neither Sigma's full refresh nor a share in the task that asked
    runFrames();
    expect(calls.map((c) => c?.partialGraph?.nodes?.length)).toEqual([2000, 2000, 1000]);
    expect(calls.every((c) => c?.skipIndexation === true && !c?.partialGraph?.edges)).toBe(true);
  });

  it("a second texture supersedes the first one's spread, across requests from the same layer", () => {
    const { renderer, calls, frames, runFrames } = fakeRenderer(5000);
    const { layer, held } = fakeLayer();
    withChunkedLayerRefresh(layer, () => renderer, (s) => frames.push(s), 2000).lifecycle({
      requestRefresh: () => undefined,
      gl: "gl",
    });
    held.context!.requestRefresh();
    frames.shift()?.(); // one share of the first spread
    held.context!.requestRefresh();
    runFrames();
    // 2000 from the first, then the second's whole spread; the first's remaining shares are dropped.
    expect(calls.map((c) => c?.partialGraph?.nodes?.length)).toEqual([2000, 2000, 2000, 1000]);
  });

  it("uses Sigma's own request before there is a renderer to spread over (Sigma's constructor)", () => {
    const { layer, held } = fakeLayer();
    let sigmas = 0;
    withChunkedLayerRefresh(layer, () => undefined, () => undefined).lifecycle({
      requestRefresh: () => (sigmas += 1),
      gl: "gl",
    });
    held.context!.requestRefresh();
    expect(sigmas).toBe(1);
  });

  it("hands the layer the rest of its context, and returns its hooks and definition unchanged", () => {
    const { renderer } = fakeRenderer(1);
    const { layer, held, hooks } = fakeLayer();
    const wrapped = withChunkedLayerRefresh(layer, () => renderer, () => undefined);
    expect(wrapped.lifecycle({ requestRefresh: () => undefined, gl: "the gl" })).toBe(hooks);
    expect(held.context!.gl).toBe("the gl");
    expect({ ...wrapped, lifecycle: undefined }).toEqual({ ...layer, lifecycle: undefined });
  });

  // WS4b round 4: on Sigma 4 each share is drawn as a whole frame, every link included. At 2,000 a frame the 50,000-node
  // budget fixture took 25 whole-scene frames, one after another, and `perf/community-links.spec.ts` waited behind them
  // past its 30 s. Asked as the canvas asks (`glassPrimitivesFor`: no share given).
  it.each([
    [5_000, [2000, 2000, 1000]],
    [8_000, [2000, 2000, 2000, 2000]],
    [8_001, [2001, 2001, 2001, 1998]],
    [50_000, [12_500, 12_500, 12_500, 12_500]],
  ])("spreads a texture's refresh of %i nodes over no more than four frames", (count, shares) => {
    const { renderer, calls, frames, runFrames } = fakeRenderer(count);
    const { layer, held } = fakeLayer();
    withChunkedLayerRefresh(layer, () => renderer, (s) => frames.push(s)).lifecycle({
      requestRefresh: () => undefined,
      gl: "gl",
    });
    held.context!.requestRefresh();
    expect(calls).toEqual([]);
    runFrames();
    expect(calls.map((c) => c?.partialGraph?.nodes?.length)).toEqual(shares);
    expect(new Set(calls.flatMap((c) => c?.partialGraph?.nodes ?? [])).size).toBe(count);
  });

  it("leaves a layer with no lifecycle as it is", () => {
    const plain = { name: "fill", glsl: "" };
    expect(withChunkedLayerRefresh(plain, () => undefined)).toBe(plain);
  });
});
