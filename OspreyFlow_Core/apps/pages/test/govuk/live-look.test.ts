// The owner's look of 6 December 2026, 17:08, item 2: an item's look from the ontology (`modules/graph/liveLook.ts`).
// Which test fails if it is broken (rule 12):
//  - a type drawn in a colour or shape other than its ontology's, or a channel outside the nine drawn          -> LK1
//  - a hexagon, a page or a pin folded into another shape (C-2039, revised): hue left the only encoding         -> LK2
//  - a hub not larger than a leaf, a size outside its bounds, an item with no link not the least                -> LK3
import { describe, expect, it } from "vitest";

import { LOOK_SIZE_LEAST, LOOK_SIZE_MOST, canvasShapeOf, lookOf, sizeByLinks } from "../../modules/graph/liveLook.js";

const TYPES = [
  { name: "Establishment", channel: "azure", shape: "circle" },
  { name: "Location", channel: "ochre", shape: "pin" },
  { name: "Person", channel: "indigo", shape: "square" },
  { name: "Odd", channel: "magenta", shape: "star" },
];

describe("an item's look", () => {
  it("LK1: the type's channel and shape from the ontology; an unknown channel or type is no channel, drawn a circle", () => {
    expect(lookOf("Establishment", TYPES)).toEqual({ channel: "azure", shape: "circle" });
    expect(lookOf("Person", TYPES)).toEqual({ channel: "indigo", shape: "square" });
    expect(lookOf("Odd", TYPES)).toEqual({ channel: null, shape: "circle" });
    expect(lookOf("Visit", TYPES)).toEqual({ channel: null, shape: "circle" });
    expect(lookOf("Person", [])).toEqual({ channel: null, shape: "circle" });
  });

  it("LK2: each of the shared loader's seven shapes drawn as itself (C-2039, revised); any other a circle", () => {
    expect(["circle", "square", "diamond", "hexagon", "triangle", "page", "pin", "Pin", "ring", "rounded square", 3].map(canvasShapeOf)).toEqual([
      "circle",
      "square",
      "diamond",
      "hexagon",
      "triangle",
      "page",
      "pin",
      "pin",
      "circle",
      "circle",
      "circle",
    ]);
  });

  it("LK3: size by links, from the least for none to the most for the most connected, growing with each link", () => {
    expect(sizeByLinks(0, 6)).toBe(LOOK_SIZE_LEAST);
    expect(sizeByLinks(6, 6)).toBe(LOOK_SIZE_MOST);
    expect(sizeByLinks(9, 6)).toBe(LOOK_SIZE_MOST);
    expect(sizeByLinks(3, 0)).toBe(LOOK_SIZE_LEAST);
    const sizes = [1, 2, 3, 4, 5, 6].map((n) => sizeByLinks(n, 6));
    for (let i = 1; i < sizes.length; i += 1) expect(sizes[i]).toBeGreaterThan(sizes[i - 1] as number);
    expect(sizes[0]).toBeGreaterThan(LOOK_SIZE_LEAST);
  });
});
