// The live page's community worker (slice GG2g3; ADR-066; `spec/02` §5: metrics off the main thread): a plain module the production
// build writes as its own file, loaded by `modules/graph/live-graph.page.ts` with `new Worker(<its own address>, { type: "module" })`
// from the page's own origin (the policy's `worker-src 'self'`, `server/headers.ts`; never a `blob:` address). It runs the shared
// `findCommunities` (moved to `glass-shared` from the workspace) over the items and links the page sends, which are that reader's own
// stream-fed canvas and nothing else (rule 3), and answers with the groups, tagged with the question they answer.
import { findCommunities } from "@ospreyflow/glass-shared";

interface Asked {
  asked: number;
  nodes: string[];
  links: [string, string][];
}

const scope = self as unknown as { onmessage: ((event: MessageEvent<Asked>) => void) | null; postMessage: (message: unknown) => void };
// How many questions this worker has answered: read by the page's browser test (GW82) to prove the groups were found here, off the main
// thread, and not on the page itself.
let answered = 0;
scope.onmessage = (event) => {
  const { asked, nodes, links } = event.data;
  answered += 1;
  (self as unknown as { answered: number }).answered = answered;
  scope.postMessage({ asked, groups: findCommunities(nodes, links) });
};
