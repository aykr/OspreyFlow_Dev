import { describe, expect, it } from "vitest";

import { FIXTURE_NODE_COUNT, generateExpansion } from "./fixture";

// The expansion the budget page times (slice GG2a; `spec/02` §5, "Expansion of up to 500 nodes"): each link must run from
// one of the new nodes to a node the fixture holds. A link to anything else is left undrawn by the page's module, and a
// smaller expansion than §5's would be timed.
describe("the performance fixture's expansion", () => {
  for (const existing of [FIXTURE_NODE_COUNT, 10]) {
    it(`links each of its new nodes to one of the ${existing} already there`, () => {
      const { nodes, edges } = existing === FIXTURE_NODE_COUNT ? generateExpansion(500) : generateExpansion(500, existing);
      const added = nodes.map((node) => node.id);
      // The fixture's own ids are `n0` upwards and `e0` upwards: the expansion takes neither.
      expect(added.filter((id) => /^n\d+$/.test(id))).toEqual([]);
      expect(new Set(added).size).toBe(500);
      expect(edges.filter((edge) => /^e\d+$/.test(edge.id))).toEqual([]);
      expect(new Set(edges.map((edge) => edge.id)).size).toBe(500);
      expect(edges.map((edge) => edge.source)).toEqual(added);
      const outside = edges.map((edge) => edge.target).filter((target) => {
        const index = /^n(0|[1-9]\d*)$/.exec(target)?.[1];
        return index === undefined || Number(index) >= existing;
      });
      expect(outside).toEqual([]);
    });
  }
});
