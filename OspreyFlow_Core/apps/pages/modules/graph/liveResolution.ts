// A person's own same-as decisions on the live graph, with no DOM in it (slice GG2h3; ADR-080 and ADR-124; scenario GW160 to GW152):
// *Mark as not the same* on two selected items, and *Confirm as the same* and *Mark as not the same* on a same-as link reached by L,
// each asking why before it sends (ADR-080: "every write from the link menu says why"). *Confirm as the same* is a manual link of the
// link's two ends, *Mark as not the same* a manual split. The selection's *Link as the same* went to the board as *Same as…* (C-2309).
//
// Each is one `POST …/resolution/link` or `…/split` with `{node_a, node_b, reason}` through the page service's `/v1` forwarder and the
// page's token. Nothing is merged in storage (rule 6): the route writes a `SAME_AS` or `NOT_SAME_AS` link, and every reader's stream is
// sent a marker on which the page asks for its own fresh snapshot (GG4i3's `onReproject`). A manual link is a person's assertion; it
// promotes nothing that was inferred (rule 5). The routes read as the reader (rule 3): a link confirms only a pair the reader sees
// joined by a scored SAME_AS, any other its one 422 (C-2309); a split's end the reader may not see is its one 404. Either is said as
// "It could not be done." with nothing more.
import { RESOLVE_WORDS, refusalSaid } from "../../server/views/resolutionWords.js";
import type { ResolveKind } from "../../server/views/resolutionWords.js";

export { MAX_REASON, RESOLVE_WORDS, reasonProblem, refusalSaid } from "../../server/views/resolutionWords.js";
export type { ResolveKind } from "../../server/views/resolutionWords.js";

/** Whether a link is a same-as link, which alone has the resolution entries of the link menu. */
export const isSameAs = (type: string | undefined): boolean => type === "SAME_AS";

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export function resolutionCalls(caseId: string, csrf: string, fetcher: Fetcher = (u, i) => fetch(u, i)) {
  return {
    /** Sends one link or split with its trimmed reason: `null`, or the refusal in words. */
    async send(kind: ResolveKind, nodeA: string, nodeB: string, reason: string): Promise<string | null> {
      try {
        const answer = await fetcher(`/v1/investigations/${encodeURIComponent(caseId)}/resolution/${kind}`, {
          method: "POST",
          credentials: "same-origin",
          headers: { Accept: "application/json", "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({ node_a: nodeA, node_b: nodeB, reason: reason.trim() }),
        });
        return answer.ok ? null : refusalSaid(answer.status);
      } catch {
        return RESOLVE_WORDS.failed;
      }
    },
  };
}
