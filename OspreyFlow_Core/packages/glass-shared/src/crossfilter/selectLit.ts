// Select what is lit, the plain half (ADR-128 decision 2, B3), moved here from the workspace's `crossfilter/lit.ts` and
// `crossfilter/selectLit.ts` (slice GG3h; I11: one function for both trees), so the React canvas and the GOV.UK live graph page light
// and select by one rule. The workspace's files keep what is theirs (the cross-filter store's filter, the lit tab's words) and re-export
// these.
//
// A link is lit when at least one of its events falls inside the window, the window's own ends included. An undated link (one with no
// event at all) is never lit, which is why the action says "undated links are not included". A node is lit when a lit link touches it.
// The server answers which links have an event in the window (`first_seen`, in its own access-filtered query); this module reads that
// answer against the links the canvas holds, so what it names is always from the view the canvas already has and never from an id the
// server volunteered.

/** A link in the canvas's own view. */
export interface LitLink {
  id: string;
  source: string;
  target: string;
}

export interface LitSet {
  /** Lit nodes, each once, in the order the links give them. */
  nodeIds: string[];
  edgeIds: string[];
}

/** When each node and link was first seen under the filter (`FirstSeenResult`'s two maps, by graph id). */
export interface FirstSeenMaps {
  nodes: Readonly<Record<string, string>>;
  edges: Readonly<Record<string, string>>;
}

/** The window lit: an instant to an instant, its end open when `null`. */
export interface LitWindow {
  validFrom: string;
  validTo: string | null;
}

/** Said beside the result, so the analyst is never left to guess which way undated links went. */
export const UNDATED_NOT_INCLUDED = "undated links are not included";

/**
 * The lit links and nodes among `links`. A link is lit when `firstSeen` gives it an instant and that instant lies in `window`, ends
 * included; the check is repeated here, not left to the server alone, so a window edge is decided in one place a test can name.
 */
export function litSet(firstSeen: FirstSeenMaps, window: LitWindow, links: readonly LitLink[]): LitSet {
  const from = Date.parse(window.validFrom);
  const to = window.validTo === null ? Number.POSITIVE_INFINITY : Date.parse(window.validTo);
  const edgeIds: string[] = [];
  const nodeIds: string[] = [];
  const seen = new Set<string>();
  for (const link of links) {
    const first = firstSeen.edges[link.id];
    if (first === undefined) continue;
    const at = Date.parse(first);
    if (!(at >= from && at <= to)) continue;
    edgeIds.push(link.id);
    for (const end of [link.source, link.target]) {
      if (seen.has(end)) continue;
      seen.add(end);
      nodeIds.push(end);
    }
  }
  return { nodeIds, edgeIds };
}

export type LitRead = { ok: true; lit: LitSet; window: LitWindow } | { ok: false; message: string };

/**
 * `ask` is the first-seen read, given its filter whole (the caller builds it: the workspace with its cross-filter's weekly cells, the page
 * with the case and the window alone). A read that fails is reported and selects nothing; one that finds nothing lit is a result with an
 * empty set, which the caller says in words.
 */
export async function readLitWith<F>(
  ask: (filter: F) => Promise<{ nodes?: Readonly<Record<string, string>> | null; edges?: Readonly<Record<string, string>> | null }>,
  filter: F,
  window: LitWindow,
  links: readonly LitLink[],
): Promise<LitRead> {
  try {
    const answer = await ask(filter);
    return { ok: true, lit: litSet({ nodes: answer.nodes ?? {}, edges: answer.edges ?? {} }, window, links), window };
  } catch (err) {
    return { ok: false, message: `Could not read what is lit: ${err instanceof Error ? err.message : String(err)}` };
  }
}

/** Said when a lit answer is dropped because the selection moved while it was being read. */
export const LIT_ANSWER_LATE =
  "The selection changed while what is lit was being read, so the answer was not applied. The selection is unchanged. Press Select what is lit again.";

/** Said when nothing is lit: the selection is left as it was. */
export const NOTHING_LIT = `Nothing is lit in this window (${UNDATED_NOT_INCLUDED}). The selection is unchanged.`;

/** Whether the live selection is no longer what it was when the press was made. */
export function selectionChangedSince(atPress: readonly string[], now: ReadonlySet<string>): boolean {
  if (atPress.length !== now.size) return true;
  return atPress.some((id) => !now.has(id));
}
