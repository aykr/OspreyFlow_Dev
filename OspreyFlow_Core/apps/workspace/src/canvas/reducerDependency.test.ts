// WS4b-speed (Q2): the canvas's reducers declared to Sigma 4 as reading item state (`reducerDependency.ts`). The live
// renderer's own fields are read back by `keyboard/canvas-reducer-passes.spec.ts`; these cases hold the rule on
// stand-ins shaped as Sigma 4.0.6's are.
import { describe, expect, it } from "vitest";

import { declareReducersItemState, reducerDependencies, refreshEndpoints } from "./reducerDependency";

/** Sigma 4.0.6's two private analyses, as its constructor leaves them for a renderer with both reducers. */
const sigmaWithReducers = () => ({
  internals: { nodeStyleAnalysis: { dependency: "graph-state" as unknown, xAttribute: "x" } },
  edgeStyleAnalysis: { dependency: "graph-state" as unknown, xAttribute: null },
});

describe("declareReducersItemState", () => {
  it("declares both reducers as reading item state where Sigma forced graph state", () => {
    const sigma = sigmaWithReducers();
    expect(declareReducersItemState(sigma)).toBe(true);
    expect(reducerDependencies(sigma)).toEqual({ nodes: "item-state", edges: "item-state" });
    expect(sigma.internals.nodeStyleAnalysis.xAttribute).toBe("x"); // the rest of the analysis as it was
  });

  it("leaves a Sigma whose fields have moved as it is, and says so", () => {
    const moved = { internals: {}, styleAnalysis: { dependency: "graph-state" } };
    expect(declareReducersItemState(moved)).toBe(false);
    expect(moved.styleAnalysis.dependency).toBe("graph-state");
    expect(reducerDependencies(moved)).toEqual({ nodes: undefined, edges: undefined });
  });

  it("changes neither when only one is graph state (declares nothing less than Sigma found)", () => {
    const sigma = sigmaWithReducers();
    sigma.edgeStyleAnalysis.dependency = "static";
    expect(declareReducersItemState(sigma)).toBe(false);
    expect(reducerDependencies(sigma)).toEqual({ nodes: "graph-state", edges: "static" });
  });
});

describe("refreshEndpoints", () => {
  it("refreshes an added or dropped link's two ends, as Sigma's markNodesDirty does under graph state", () => {
    const asked: unknown[] = [];
    const onLink = refreshEndpoints(() => ({ refresh: (opts) => asked.push(opts) }));
    onLink({ source: "a", target: "b" });
    expect(asked).toEqual([{ partialGraph: { nodes: ["a", "b"] }, schedule: true }]);
  });

  it("does nothing while there is no renderer", () => {
    expect(() => refreshEndpoints(() => undefined)({ source: "a", target: "b" })).not.toThrow();
  });
});
