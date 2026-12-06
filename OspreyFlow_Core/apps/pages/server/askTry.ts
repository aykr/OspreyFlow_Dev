// FC3 (R97; the conductor's ruling C-2108): Ask AI runs the same Analyse tools. Under Ask's latest answer beside the graph, the page offers
// "Try: How is A connected to B?" for up to three pairs of the items the answer itself cites on the graph (`graph_citations`, which the
// questions route has already filtered for the reader), both on the reader's graph as the members route sends it. Each is the Analyse
// panel's own address with both ends filled and `&via=ai`, which changes only the label over the tool's answer. The page writes the
// question; the model named the items. No id is ever said in words (rule 7): ids stand only in the address, as the panel's own form puts
// them there.
import { labelOf } from "./analyse.js";
import { ANALYSE_WORDS } from "./views/analyseWords.js";

/** At most this many pairs are offered. */
export const TRY_MOST = 3;

export interface AskTry {
  words: string;
  href: string;
  /** The pair's ends, for the label's check (the FC3 review, S2); never drawn. */
  source: string;
  target: string;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The ids the answer cites on the graph, in the order it cites them, each once. */
function citedIds(answer: unknown): string[] {
  const citations = isObject(answer) && Array.isArray(answer["graph_citations"]) ? (answer["graph_citations"] as unknown[]) : [];
  const ids: string[] = [];
  for (const citation of citations) {
    const nodeIds = isObject(citation) && Array.isArray(citation["node_ids"]) ? (citation["node_ids"] as unknown[]) : [];
    for (const id of nodeIds) if (typeof id === "string" && id !== "" && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** The graph's items as the members route answered this reader (a 200's `nodes`), by id with their names; `undefined` when unread. */
export function graphNames(members: { status: number; json: unknown } | undefined): Map<string, string> | undefined {
  if (members?.status !== 200 || !isObject(members.json) || !Array.isArray(members.json["nodes"])) return undefined;
  const names = new Map<string, string>();
  for (const node of members.json["nodes"] as unknown[]) if (isObject(node) && typeof node["id"] === "string") names.set(node["id"], labelOf(node));
  return names;
}

/** Up to three pairs of the answer's cited items that are both on the reader's graph: the first with each later one, then the second's,
 * in the order the answer cites them. None where fewer than two are on the graph, or the graph's items are unread. */
export function askTries(caseId: string, answer: unknown, onGraph: Map<string, string> | undefined): AskTry[] {
  if (onGraph === undefined) return [];
  const ids = citedIds(answer).filter((id) => onGraph.has(id));
  const tries: AskTry[] = [];
  for (let i = 0; i < ids.length && tries.length < TRY_MOST; i += 1) {
    for (let j = i + 1; j < ids.length && tries.length < TRY_MOST; j += 1) {
      const source = ids[i] as string;
      const target = ids[j] as string;
      tries.push({
        source,
        target,
        words: `How is ${onGraph.get(source) ?? ""} connected to ${onGraph.get(target) ?? ""}?`,
        href: `/cases/graph?case=${encodeURIComponent(caseId)}&analyse=connected&source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}&steps=${ANALYSE_WORDS.stepsDefault}&via=ai#analyse`,
      });
    }
  }
  return tries;
}
