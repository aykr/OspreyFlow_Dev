/**
 * FE4 (R97; the final prototype's graph screen): Shift-click chooses items on the live graph, 2 to 25 of them, for How are these
 * connected (FC2). A Shift-click adds the item, or takes it out if it was chosen; a 26th is refused in words and nothing changes. The page
 * wires the pointer to this rule (`live-graph.page.ts`'s `clickNode`); the keyboard's own way to choose, Space, is GG2g1's and unchanged.
 *
 * Which test fails if it is broken (rule 12):
 *  - Shift-click replaces the choice instead of adding to it, or does not take a chosen item out          -> SH1
 *  - a 26th item taken, or the refusal not said, or the choice changed by a refusal                         -> SH2
 *  - an item already chosen cannot be taken out at the limit                                                -> SH3
 */
import { describe, expect, it } from "vitest";

import { MAX_CHOSEN, SHIFT_WORDS, shiftChoice } from "../../modules/graph/liveSelection.js";

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `n${i}`);

describe("Shift-click chooses 2 to 25 items (FE4, R97)", () => {
  it("SH1: a Shift-click adds the item to what is chosen; a second takes it out", () => {
    expect(shiftChoice(["a"], "b")).toEqual({ ring: ["a", "b"] });
    expect(shiftChoice(["a", "b"], "a")).toEqual({ ring: ["b"] });
    expect(shiftChoice([], "a")).toEqual({ ring: ["a"] });
  });

  it("SH2: at 25, a 26th is refused in words and the choice stays as it was", () => {
    expect(MAX_CHOSEN).toBe(25);
    const full = ids(25);
    const answer = shiftChoice(full, "z");
    expect(answer).toEqual({ ring: full, refused: "You can choose at most 25 items." });
    expect(SHIFT_WORDS.atMost).toBe("You can choose at most 25 items.");
    expect(shiftChoice(ids(24), "z")).toEqual({ ring: [...ids(24), "z"] });
  });

  it("SH3: at the limit an item already chosen is taken out", () => {
    expect(shiftChoice(ids(25), "n3")).toEqual({ ring: ids(25).filter((id) => id !== "n3") });
  });
});
