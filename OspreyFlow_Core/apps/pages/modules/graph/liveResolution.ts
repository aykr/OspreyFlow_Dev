// A person's own same-as decisions on the live graph, with no DOM in it (slice GG2h3; ADR-080 and ADR-124; scenario GW140 to GW152):
// *Link as the same* and *Mark as not the same* on two selected items, and *Confirm as the same* and *Mark as not the same* on a same-as
// link reached by L, each asking why before it sends (ADR-080: "every write from the link menu says why"). *Confirm as the same* is a
// manual link of the link's two ends, *Mark as not the same* a manual split, as the workspace sends them (`canvas/linkMenu.ts`).
//
// Each is one `POST …/resolution/link` or `…/split` with `{node_a, node_b, reason}` through the page service's `/v1` forwarder and the
// page's token. Nothing is merged in storage (rule 6): the route writes a `SAME_AS` or `NOT_SAME_AS` link, and every reader's stream is
// sent a marker on which the page asks for its own fresh snapshot (GG4i3's `onReproject`). A manual link is a person's assertion; it
// promotes nothing that was inferred (rule 5). The routes check each end as the reader: an item the reader may not see is the route's
// one 404, said as "It could not be done." with nothing more (rule 3).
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
