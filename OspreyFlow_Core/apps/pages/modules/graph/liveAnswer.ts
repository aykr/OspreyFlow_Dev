// An Ask & Chat answer's items selected on the live graph after *Show all on graph* (slice GA1e; v0.6.0 #5 as the workspace built it,
// `App.tsx`'s *Show all on graph*: "then selected and brought into view"; scenario AC71), with no browser in it. The Ask & Chat page's
// server half puts the answer's items on the case's graph and lands here with the answer's own id in the address (`answer=`), and never a
// node's or a link's (rule 7); the live page's module reads the case's conversation once, through the page service's forwarder, as the
// person, and asks this file which of that answer's nodes to select: its items as the shared package works them out (`answerIds`), those
// on this reader's canvas now, in the answer's order. An answer not in the reader's conversation, or a body that is not one, selects nothing.
import { answerIds } from "@ospreyflow/glass-shared";
import type { AnswerMarkers } from "@ospreyflow/glass-shared";

/** The answer named in the page's address: one plain value, named once; `undefined` for none, or anything else. */
export function answerParam(search: string): string | undefined {
  const named = new URLSearchParams(search).getAll("answer");
  if (named.length !== 1) return undefined;
  const id = named[0] as string;
  return id !== "" && id !== "." && id !== ".." && !id.includes("/") ? id : undefined;
}

const texts = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === "string");

/** The markers of one answer of the conversation, when they are the route's shape; `undefined` when they are not. */
function markersOf(entry: Record<string, unknown>): AnswerMarkers | undefined {
  const facts = entry["graph_citations"];
  const sources = entry["search_citations"];
  if (!Array.isArray(facts) || !Array.isArray(sources)) return undefined;
  const fact = (f: unknown): boolean => typeof f === "object" && f !== null && texts((f as Record<string, unknown>)["node_ids"]) && texts((f as Record<string, unknown>)["link_ids"]);
  const source = (s: unknown): boolean => typeof s === "object" && s !== null && texts((s as Record<string, unknown>)["node_ids"]);
  return facts.every(fact) && sources.every(source) ? (entry as AnswerMarkers) : undefined;
}

/** The answer's nodes to select: those `onCanvas` holds, in the answer's order, each once; none for an answer not in `conversation`. */
export function answerSelection(conversation: unknown, answerId: string, onCanvas: (id: string) => boolean): string[] {
  if (!Array.isArray(conversation)) return [];
  for (const entry of conversation as unknown[]) {
    if (typeof entry !== "object" || entry === null || (entry as Record<string, unknown>)["id"] !== answerId) continue;
    const markers = markersOf(entry as Record<string, unknown>);
    return markers === undefined ? [] : answerIds(markers).nodeIds.filter(onCanvas);
  }
  return [];
}

/** The case's conversation, read once through the page service's forwarder as the person; `undefined` when it cannot be read. */
export async function readConversation(caseId: string, fetcher: (url: string, init: RequestInit) => Promise<Response> = (u, i) => fetch(u, i)): Promise<unknown> {
  try {
    const answer = await fetcher(`/v1/investigations/${encodeURIComponent(caseId)}/questions`, { credentials: "same-origin", headers: { Accept: "application/json" } });
    return answer.ok ? await answer.json() : undefined;
  } catch {
    return undefined;
  }
}
