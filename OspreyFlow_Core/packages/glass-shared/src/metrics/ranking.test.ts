import { describe, expect, it } from "vitest";

import {
  RANK_CHOICES,
  RANK_PAGE,
  RANK_SYNC_LIMIT,
  RANK_WORDS,
  figureOf,
  memberOfAll,
  mentionsOf,
  offeredChoices,
  pageOfRanking,
  rankCaption,
  rankingOf,
} from "./ranking";

// Scenario MT (slice GG4i2): the ranking's pure part, shared by the live graph page. Each case is titled by the scenario row it proves.

const label = (id: string): string => ({ a: "Rowan Hale", b: "Ash Cole", c: "Bea Lund" })[id] ?? `Item ${id}`;

describe("the ranking", () => {
  it("MT2: a value for an id the store does not hold is dropped, and the rest ordered by figure, then name", () => {
    const held = new Set(["a", "b", "c"]);
    const ranked = rankingOf({ a: 2, gone: 9, b: 5, c: 5 }, (id) => held.has(id), label);
    expect(ranked.map((r) => r.id)).toEqual(["b", "c", "a"]);
    expect(ranked.map((r) => r.place)).toEqual([1, 2, 3]);
    expect(ranked.some((r) => r.id === "gone")).toBe(false);
  });

  it("MT2: a figure that is not a finite number is never ranked, and items with no figure are said as a count", () => {
    const ranked = rankingOf({ a: Number.NaN, b: 1 } as Record<string, number>, () => true, label);
    expect(ranked.map((r) => r.id)).toEqual(["b"]);
    expect(RANK_WORDS.noFigure(3)).toBe("3 items in view have no figure for this measure.");
    expect(RANK_WORDS.noFigure(1)).toBe("1 item in view has no figure for this measure.");
  });

  it("MT3: every item is ranked, in pages of 20, and the caption says which and of how many", () => {
    const values = Object.fromEntries(Array.from({ length: 1204 }, (_, i) => [`n${i}`, 1204 - i]));
    const ranked = rankingOf(values, () => true, label);
    expect(ranked).toHaveLength(1204);
    expect(RANK_PAGE).toBe(20);
    const first = pageOfRanking(ranked, 1);
    expect(first.rows).toHaveLength(20);
    expect(rankCaption(first)).toBe("Ranked 1 to 20 of 1,204 in view");
    const second = pageOfRanking(ranked, 2);
    expect(second.rows[0]?.id).toBe("n20");
    expect(rankCaption(second)).toBe("Ranked 21 to 40 of 1,204 in view");
    const last = pageOfRanking(ranked, 999);
    expect(rankCaption(last)).toBe("Ranked 1,201 to 1,204 of 1,204 in view");
    expect(last.pages).toBe(61);
    expect(RANK_WORDS.next).toBe("Show the next 20");
    expect(rankCaption(pageOfRanking([], 1))).toBe(RANK_WORDS.nothing);
  });

  it("MT4: Mentions counts each item's MENTIONED_IN links alone, at either end", () => {
    const edges = [
      { type: "MENTIONED_IN", source: "a", target: "d1" },
      { type: "MENTIONED_IN", source: "a", target: "d2" },
      { type: "ASSOCIATE_OF", source: "a", target: "b" },
      { type: "ASSOCIATE_OF", source: "b", target: "c" },
      { type: "MENTIONED_IN", source: "b", target: "d1" },
    ];
    expect(mentionsOf(["a", "b", "c", "d1", "d2"], edges)).toEqual({ a: 2, b: 1, c: 0, d1: 2, d2: 1 });
    expect(RANK_WORDS.mentionsNote).toBe("Expand an item along Mentioned in to count every mention of it.");
  });

  it("MT5: Member of names each item's organisations by its MEMBER_OF links", () => {
    const edges = [
      { type: "MEMBER_OF", source: "b", target: "o" },
      { type: "MEMBER_OF", source: "c", target: "o" },
      { type: "MEMBER_OF", source: "c", target: "p" },
      { type: "ASSOCIATE_OF", source: "a", target: "o" },
    ];
    const types: Record<string, string> = { o: "Organisation", p: "Organisation", a: "Person", b: "Person", c: "Person" };
    const names: Record<string, string> = { o: "Night crew", p: "Yard club" };
    const of = memberOfAll(edges, (id) => types[id] ?? "", (id) => names[id] ?? "");
    expect(of.get("b")).toEqual(["Night crew"]);
    expect(of.get("c")).toEqual(["Night crew", "Yard club"]);
    expect(of.get("a")).toBeUndefined();
  });

  it("MT8: the seven network measures need run_analysis; strength, rarity and Mentions need investigate", () => {
    const seven = ["degree", "weighted_degree", "betweenness", "eigenvector", "pagerank", "clustering_coefficient", "clique_metric"];
    expect(offeredChoices(["investigate", "run_analysis"]).map((c) => c.metric)).toEqual([...seven, "connection_strength", "shared_attribute_rarity", "mentions"]);
    expect(offeredChoices(["investigate"]).map((c) => c.metric)).toEqual(["connection_strength", "shared_attribute_rarity", "mentions"]);
    expect(offeredChoices(["run_analysis"]).map((c) => c.metric)).toEqual([]);
    expect(offeredChoices([])).toEqual([]);
    expect(RANK_CHOICES.some((c) => (c.metric as string) === "communities")).toBe(false);
    expect(RANK_CHOICES.find((c) => c.metric === "clique_metric")?.says).toContain("4 links or fewer");
    expect(RANK_WORDS.needsRight).toContain("You need the right to run analyses");
  });

  it("MT7: the network measures stop at the route's own sync limit", () => {
    expect(RANK_SYNC_LIMIT).toBe(20_000);
    expect(RANK_WORDS.tooLarge).toBe("This graph is too large to rank here: 20,000 items or more. Narrow it, or save a view of part of it.");
  });

  it("MT2: a figure is said to three places at most, a whole number as it is", () => {
    expect(figureOf(12)).toBe("12");
    expect(figureOf(0.0638736)).toBe("0.064");
    expect(figureOf(1204)).toBe("1,204");
  });
});
