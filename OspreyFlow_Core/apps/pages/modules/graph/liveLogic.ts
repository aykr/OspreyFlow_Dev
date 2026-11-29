// The live graph page's logic with no browser in it (slice GG2e1; scenario GW): the shared delta client over a socket the page makes, the
// shared working-set store, the cap frame said in words, and a socket's end said truly. Plain functions over the shared package, so the
// pages' Vitest suite runs them over a fake socket (`test/govuk/live-graph.test.ts`), and the page module (`live-graph.page.ts`) only wires
// them to the browser's WebSocket, a session check and the drawing.
//
// A socket's end: the proxy closes every refusal before accept as 1008 and a Conduit it cannot reach as 1013, and a browser cannot read a
// refused handshake at all (`apps/pages/server/stream.ts`). So the close itself never says whether the session has ended. On any end the
// module asks the page service once (`sessionStands`): only a session that has ended is told to sign in again; otherwise the live graph
// could not be reached, and it tries once more, never in a loop.
import { connectDeltaClient, createWorkingSet } from "@ospreyflow/glass-shared";
import type { DeltaClient, LimitExceeded, SocketLike, WorkingSet } from "@ospreyflow/glass-shared";

export type { SocketLike };

export interface LiveWords {
  ended: string;
  retrying: string;
  unreachable: string;
  kinds: { nodes: string; edges: string };
  nothingChanged: string;
  options: { save_as_view: string; filter: string; promote_to_batch: string };
}

export type LiveState =
  | { kind: "live" }
  | { kind: "too-large"; says: string; options: string[] }
  | { kind: "ended"; says: string }
  | { kind: "unreachable"; says: string };

export interface LiveDeps {
  createSocket: () => SocketLike;
  /** Whether the person's session still stands (the page service's own answer); `false` only when it has ended. */
  sessionStands: () => Promise<boolean>;
  onState: (state: LiveState) => void;
  /** The store's graph changed: the drawing follows it. */
  onChange: () => void;
  words: LiveWords;
}

export interface LiveHandle {
  readonly workingSet: WorkingSet;
  stop(): void;
}

const COUNT = new Intl.NumberFormat("en-GB");

/** The cap's refusal in the canvas's words (`ViewOverCapDialog.tsx`'s `figure`), and that the graph is as it was. */
export function tooLarge(wouldBe: LimitExceeded, words: LiveWords): { kind: "too-large"; says: string; options: string[] } {
  const kind = wouldBe.cap_kind === "nodes" ? words.kinds.nodes : words.kinds.edges;
  return {
    kind: "too-large",
    says: `Too many for the canvas: ${COUNT.format(wouldBe.would_be)} ${kind} against a limit of ${COUNT.format(wouldBe.cap)}. ${words.nothingChanged}`,
    options: wouldBe.options.map((option) => words.options[option]),
  };
}

/** The live working set over `deps.createSocket`: one retry after an end while the session stands, never more. */
export function startLive(deps: LiveDeps): LiveHandle {
  const workingSet = createWorkingSet();
  let stopped = false;
  let retried = false;
  let live = false;
  let client: DeltaClient;

  const connect = (lastSeq: number | null): void => {
    let ended = false;
    client = connectDeltaClient(
      deps.createSocket,
      {
        onDelta: (delta) => {
          workingSet.store.getState().applyDelta(delta);
          deps.onChange();
          if (!live) {
            live = true;
            deps.onState({ kind: "live" });
          }
        },
        // The graph is left as it was: nothing cleared, nothing drawn in part (rule 2).
        onViewOverCap: (wouldBe) => {
          workingSet.store.getState().setViewOverCap(wouldBe);
          live = false;
          deps.onState(tooLarge(wouldBe, deps.words));
        },
        onClose: () => {
          if (ended || stopped) return;
          ended = true;
          live = false;
          void deps.sessionStands().then(
            (stands) => {
              if (stopped) return;
              if (!stands) return deps.onState({ kind: "ended", says: deps.words.ended });
              if (retried) return deps.onState({ kind: "unreachable", says: deps.words.unreachable });
              retried = true;
              deps.onState({ kind: "unreachable", says: deps.words.retrying });
              connect(lastSeq ?? client.lastSeq);
            },
            () => deps.onState({ kind: "unreachable", says: deps.words.unreachable }),
          );
        },
      },
      lastSeq,
    );
  };
  connect(null);
  return {
    workingSet,
    stop: () => {
      stopped = true;
      client.close();
    },
  };
}
