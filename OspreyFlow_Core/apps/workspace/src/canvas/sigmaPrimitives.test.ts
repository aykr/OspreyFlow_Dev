// WS4b-speed (Q5): the primitives a renderer is made with, its node pictures' layer asking for its refresh a share per
// frame (`withChunkedLayerRefresh`), and every other layer, and the pictures' own definition, as they were.
import { beforeAll, describe, expect, it, vi } from "vitest";

// `@sigma/node-image` makes its texture atlas's canvas when its layer is made, which a test's DOM cannot draw on: a
// stand-in layer of the same shape (a definition, and a lifecycle).
vi.mock("@sigma/node-image", () => ({
  layerImage: (options: unknown) => ({ name: "image", glsl: "", options, lifecycle: () => ({}) }),
}));

import type * as Primitives from "./sigmaPrimitives";

let GLASS_PRIMITIVES!: typeof Primitives.GLASS_PRIMITIVES;
let NODE_IMAGE_LAYER!: typeof Primitives.NODE_IMAGE_LAYER;
let glassPrimitivesFor!: typeof Primitives.glassPrimitivesFor;
beforeAll(async () => {
  // Sigma's rendering module checks for `WebGL2RenderingContext` when it loads; nothing here draws (as `App.help.test.tsx`).
  const g = globalThis as { WebGL2RenderingContext?: unknown; WebGLRenderingContext?: unknown };
  g.WebGL2RenderingContext ??= class {};
  g.WebGLRenderingContext ??= class {};
  ({ GLASS_PRIMITIVES, NODE_IMAGE_LAYER, glassPrimitivesFor } = await import("./sigmaPrimitives"));
});

describe("glassPrimitivesFor", () => {
  it("wraps the node pictures' layer, and only it", () => {
    const made = glassPrimitivesFor(() => undefined);
    const at = GLASS_PRIMITIVES.nodes.layers.indexOf(NODE_IMAGE_LAYER);
    expect(at).toBeGreaterThanOrEqual(0);
    made.nodes.layers.forEach((layer, i) => {
      if (i === at) expect(layer).not.toBe(NODE_IMAGE_LAYER);
      else expect(layer).toBe(GLASS_PRIMITIVES.nodes.layers[i]);
    });
    const wrapped = made.nodes.layers[at] as typeof NODE_IMAGE_LAYER;
    expect(wrapped.lifecycle).not.toBe(NODE_IMAGE_LAYER.lifecycle);
    expect({ ...wrapped, lifecycle: undefined }).toEqual({ ...NODE_IMAGE_LAYER, lifecycle: undefined });
    expect(made.edges).toBe(GLASS_PRIMITIVES.edges);
  });
});
