/**
 * The query builder's readers take a pattern whose parts are named in words (the S4 re-check's S-R1): a sentence rule's drawn pattern
 * names its parts `subject` and `other` (`services/api/rule_sentences.py`), and the builder names parts by a single letter, so each is
 * named again by letter in the order drawn, its links with it (`patternsWords.ts`'s `wireDefinition`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the writer's saved list unreadable when it holds a sentence rule's drawn pattern     -> PW1
 *  - a proposal with word-named parts dropped, or its link pointing at the wrong part   -> PW2
 * (`keyboard/rule-editor.spec.ts`'s RW16 holds the load itself, end to end.)
 */
import { describe, expect, it } from "vitest";

import { proposalOf, savedRowsOf } from "../../server/views/patternsWords.js";

const DRAWN = {
  nodes: [
    { var: "subject", entity_type: "Person", node_id: null, where: { family_name: "Okafor" } },
    { var: "other", entity_type: "Phone", node_id: null, where: {} },
  ],
  edges: [{ edge_type: "CALLED", from_var: "subject", to_var: "other" }],
  limit: 50000,
};

describe("a pattern whose parts are named in words (S-R1)", () => {
  it("PW1: the writer's saved list holding a sentence rule's drawn pattern is read, the pattern listed", () => {
    const rows = savedRowsOf({ patterns: [{ id: "sp-1", pattern_id: "pat-ed-1", version: 1, name: "Rule: Okafor's calls", owner_id: "sub-writer", created_at: "2026-12-06T09:00:00Z", definition: DRAWN }] }, "case-b4");
    expect(rows?.map((r) => r.name)).toEqual(["Rule: Okafor's calls"]);
  });

  it("PW2: a proposal with parts named subject and other is drawn with letters, its link from the first to the second", () => {
    const proposed = proposalOf({ pattern: DRAWN, explanation: "Okafor called a phone.", estimated_count: 3, is_floor: false, engine: "local", model: null });
    expect(proposed?.state.nodes.map((n) => [n.var, n.entityType])).toEqual([["a", "Person"], ["b", "Phone"]]);
    expect(proposed?.state.edges.map((e) => [e.fromVar, e.toVar, e.edgeType])).toEqual([["a", "b", "CALLED"]]);
  });
});
