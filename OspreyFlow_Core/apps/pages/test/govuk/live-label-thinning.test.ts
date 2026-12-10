// Which test fails if it is broken (rule 12): the chosen item unnamed, two drawn labels overlapping, or a label outside the room -> LT1 to LT4;
// the sentence missing or wrong -> LT5.
import { describe, expect, it } from "vitest";

import { chooseLabels, labelsShownSays } from "../../modules/graph/liveLabelThinning.js";
import type { Box, LabelCandidate } from "../../modules/graph/liveLabelThinning.js";

const room: Box = { l: 0, t: 0, r: 800, b: 400 };
const at = (id: string, x: number, y: number, links: number, w = 200): LabelCandidate => ({ id, links, box: { l: x, t: y - 7, r: x + w, b: y + 7 } });
const overlap = (a: Box, b: Box): boolean => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

// The shape the page gives: many long labels in one small room, the way 47 names are.
const crowd = Array.from({ length: 47 }, (_, i) => at(`n${i}`, (i * 37) % 560, (i * 53) % 380, i % 7));

describe("chooseLabels", () => {
  it("LT1: no two drawn labels overlap", () => {
    const shown = chooseLabels(crowd, new Set(), new Set(), new Set(), room);
    const boxes = crowd.filter((c) => shown.has(c.id)).map((c) => c.box as Box);
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.length).toBeLessThan(crowd.length);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i]!, boxes[j]!)).toBe(false);
  });
  it("LT2: the most linked are named before the less linked", () => {
    const pair = [at("few", 10, 10, 1), at("many", 10, 12, 9)];
    expect([...chooseLabels(pair, new Set(), new Set(), new Set(), room)]).toEqual(["many"]);
  });
  it("LT3: the chosen item is named, and its neighbours before the most linked", () => {
    const items = [at("hub", 10, 10, 50), at("pal", 10, 12, 1), at("me", 10, 14, 0)];
    const shown = chooseLabels(items, new Set(["me"]), new Set(), new Set(["pal"]), room);
    expect(shown.has("me")).toBe(true);
    expect(shown.has("pal")).toBe(false); // overlaps the chosen item's label
    const apart = [at("hub", 10, 10, 50), at("pal", 10, 100, 1), at("me", 10, 300, 0)];
    expect([...chooseLabels(apart, new Set(["me"]), new Set(), new Set(["pal"]), room)].sort()).toEqual(["hub", "me", "pal"]);
  });
  it("LT4: a label that runs past the room's edge is not drawn", () => {
    expect(chooseLabels([at("edge", 700, 10, 9)], new Set(), new Set(), new Set(), room).size).toBe(0);
  });
});

describe("chooseLabels, the items always named", () => {
  it("LT6: a chosen item is named even where its label runs past the room's edge or lies over another chosen one", () => {
    const items = [at("a", 700, 10, 0), at("b", 10, 100, 0), at("c", 10, 102, 0)];
    expect([...chooseLabels(items, new Set(["a", "b", "c"]), new Set(), new Set(), room)].sort()).toEqual(["a", "b", "c"]);
  });
  it("LT7: an item on a found path is named where it would otherwise be thinned: past the room's edge, under a more linked item's label, and over a chosen item's", () => {
    // `edge` is past the room's edge; `low` is under `hub`'s label; `near` lies over the chosen item's label.
    const items = [at("hub", 10, 200, 90), at("low", 10, 202, 0), at("edge", 700, 300, 0), at("me", 10, 60, 5), at("near", 10, 62, 0)];
    const path = new Set(["low", "edge", "near"]);
    const withPath = chooseLabels(items, new Set(["me"]), path, new Set(), room);
    for (const id of path) expect(withPath.has(id), id).toBe(true);
    const withoutPath = chooseLabels(items, new Set(["me"]), new Set(), new Set(), room);
    for (const id of path) expect(withoutPath.has(id), `${id} is thinned when it is not on a path`).toBe(false);
  });
  it("LT8: the order is chosen, path, neighbours, then the most linked", () => {
    const one = [at("hub", 10, 10, 90), at("nb", 10, 12, 1), at("pt", 10, 14, 0), at("me", 10, 16, 0)];
    // All four overlap: the chosen and the path are pinned, so only they are named; the neighbour and the hub are thinned.
    expect([...chooseLabels(one, new Set(["me"]), new Set(["pt"]), new Set(["nb"]), room)].sort()).toEqual(["me", "pt"]);
    const two = [at("hub", 10, 10, 90), at("nb", 10, 12, 1)];
    expect([...chooseLabels(two, new Set(), new Set(), new Set(["nb"]), room)]).toEqual(["nb"]);
  });
});

describe("labelsShownSays", () => {
  it("LT5: says how many of how many, and nothing when all are named", () => {
    expect(labelsShownSays(25, 47)).toBe("Labels shown for 25 of 47 items. Hover or choose an item to see its name.");
    expect(labelsShownSays(47, 47)).toBe("");
  });
});
