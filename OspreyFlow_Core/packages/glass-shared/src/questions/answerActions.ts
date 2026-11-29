// What an Ask & Chat answer's items are, and the saved view's name offered for them (v0.6.0 #5; ADR-145 Amendment 17), kept once for both
// front ends (ADR-152 decision 6; invariant I11). Moved from the workspace's `questions/AnswerActions.tsx` in slice GA1e with no change of
// behaviour: the workspace's file imports them from here, and the GOV.UK Ask & Chat page's server half (`apps/pages/server/ask.ts`) works
// out an answer's items with `answerIds` from the conversation it reads again after a post, so no node's or link's id is ever on that page
// (rule 7). The parameter names only the two fields read, so the route's own `QuestionAnswer`, and the page's strict reading of it, both fit.

export interface AnswerIds {
  nodeIds: string[];
  linkIds: string[];
}

/** An answer's markers, as far as its items go: each graph fact's nodes and links, and each search record's nodes. */
export interface AnswerMarkers {
  graph_citations?: readonly { node_ids: readonly string[]; link_ids: readonly string[] }[] | null;
  search_citations?: readonly { node_ids: readonly string[] }[] | null;
}

/** Every item the answer's markers stand for, each once, in the order the markers give them: its graph facts, then
 * the records its search found. */
export function answerIds(entry: AnswerMarkers): AnswerIds {
  const nodeIds = new Set<string>();
  const linkIds = new Set<string>();
  for (const fact of entry.graph_citations ?? []) {
    for (const id of fact.node_ids) nodeIds.add(id);
    for (const id of fact.link_ids) linkIds.add(id);
  }
  for (const source of entry.search_citations ?? []) for (const id of source.node_ids) nodeIds.add(id);
  return { nodeIds: [...nodeIds], linkIds: [...linkIds] };
}

/** The saved view's name the form offers: the question it answers, cut at a word if long. */
export function answerViewName(question: string): string {
  const words = question.trim().replace(/\s+/g, " ");
  const cut = words.length > 72 ? `${words.slice(0, 72).replace(/\s+\S*$/, "")}…` : words;
  return cut ? `Answer: ${cut}` : "Answer from Ask & Chat";
}
