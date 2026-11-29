// An Ask & Chat answer's items and the saved view's name it offers (v0.6.0 #5), moved from the workspace's
// `questions/AnswerActions.tsx` with no change of behaviour (slice GA1e; invariant I11). The cases are the React suite's own
// (`apps/workspace/src/questions/AnswerActions.test.tsx`, which still runs them through the workspace's re-export), plus the
// GOV.UK page's two: an answer that stands for links alone, and one whose fields the route sent empty.
import { describe, expect, it } from "vitest";

import { answerIds, answerViewName } from "./answerActions";

const entry = {
  graph_citations: [
    { number: 1, label: "[G-1]", node_ids: ["n2", "n3"], link_ids: ["e2"], about: "" },
    { number: 2, label: "[G-2]", node_ids: ["n3", "n9"], link_ids: [], about: "" },
  ],
  search_citations: [{ number: 1, label: "[S-1]", name: "N4", type: "Person", why: "", node_ids: ["n4", "n2"] }],
};

describe("an answer's items (moved from the workspace, I11)", () => {
  it("are every id its markers stand for, each once, facts first then sources", () => {
    expect(answerIds(entry)).toEqual({ nodeIds: ["n2", "n3", "n9", "n4"], linkIds: ["e2"] });
  });

  it("are links alone for an answer whose facts name links and no node, and nothing for an answer with no marker", () => {
    expect(answerIds({ graph_citations: [{ node_ids: [], link_ids: ["e1", "e1"] }], search_citations: [] })).toEqual({ nodeIds: [], linkIds: ["e1"] });
    expect(answerIds({ graph_citations: [], search_citations: [] })).toEqual({ nodeIds: [], linkIds: [] });
    expect(answerIds({})).toEqual({ nodeIds: [], linkIds: [] });
  });

  it("name the saved view after the question, cut at a word when long", () => {
    expect(answerViewName("Who knows n2?")).toBe("Answer: Who knows n2?");
    const long = answerViewName("Which of the accounts paid ".repeat(5));
    expect(long.length).toBeLessThanOrEqual("Answer: ".length + 73);
    expect(long.endsWith("…")).toBe(true);
    expect(answerViewName("   ")).toBe("Answer from Ask & Chat");
    expect(answerViewName("  Who   keeps the\nPier office? ")).toBe("Answer: Who keeps the Pier office?");
  });
});
