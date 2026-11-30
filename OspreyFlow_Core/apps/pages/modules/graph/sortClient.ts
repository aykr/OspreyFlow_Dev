// The live Matrix's sort by connection strength and by its links' ends' rarity (slice GG2e2; ADR-139 decision 6; scenario GW22 to GW25),
// through the shared client the workspace uses (`packages/glass-shared/src/strength/api.ts`), on the page's own origin: the `/v1`
// forwarder sends the person's token itself, so no credential is sent from here, and the page's anti-forgery token goes as `X-CSRF-Token`
// (each call is a `POST`). The two routes answer for the links the reader may see in the case's working set, which is what this page draws.
// It asks the way the workspace's Matrix asks (`MatrixView.tsx`): the drawn links' ids for strength; each pair of ends once, in a stable
// order, for rarity, each link then taking its pair's score.
import { fetchConnectionStrengths, fetchRarity } from "@ospreyflow/glass-shared";
import type { LinkValues, WorkingSetGraph } from "@ospreyflow/glass-shared";

import { LIVE_ACTION_WORDS } from "./liveActions.js";

export type SortKind = "strength" | "rarity";
export type SortAnswer = { values: LinkValues } | { refused: string };

/** The shared client's error, in the page's words: a refused right (403) and a case gone (404) said plainly, the route's own words else. */
function said(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  // The page service's own refusals, said in its own words (GRAPH1 review): a session ended (401) and a failed anti-forgery check (403
  // with the forwarder's plain words) are not a missing right.
  const { status, plainDetail } = (error ?? {}) as { status?: unknown; plainDetail?: unknown };
  if (typeof plainDetail === "string" && plainDetail !== "" && (status === 401 || status === 403)) return plainDetail;
  if (status === 401) return LIVE_ACTION_WORDS.sortFailed;
  if (/\(403\)/.test(message)) return LIVE_ACTION_WORDS.sortRefused;
  if (/\(404\)/.test(message)) return LIVE_ACTION_WORDS.caseGone;
  return message !== "" ? message : LIVE_ACTION_WORDS.sortFailed;
}

/** One call for the sort asked, over the links the graph holds now; the figures by link id, or the refusal in words (never zeros). */
export async function askSort(kind: SortKind, caseId: string, graph: WorkingSetGraph, deps: { csrf: string }): Promise<SortAnswer> {
  const headers = { "X-CSRF-Token": deps.csrf };
  try {
    if (kind === "strength") {
      const found = await fetchConnectionStrengths("", null, caseId, graph.edges(), headers);
      const strength: Record<string, number> = {};
      for (const link of found.links) strength[link.edge_id] = link.strength;
      return { values: { strength } };
    }
    const pairs = new Map<string, [string, string]>();
    const byPair = new Map<string, string[]>();
    graph.forEachEdge((id, _attributes, source, target) => {
      const [a, b] = source < target ? [source, target] : [target, source];
      const key = `${a}\u0000${b}`;
      pairs.set(key, [a, b]);
      byPair.set(key, [...(byPair.get(key) ?? []), id]);
    });
    const found = await fetchRarity("", null, caseId, "dataset", [...pairs.values()], headers);
    const rarity: Record<string, number> = {};
    for (const pair of found.pairs) {
      if (pair.score === null || pair.score === undefined) continue;
      const [a, b] = pair.a < pair.b ? [pair.a, pair.b] : [pair.b, pair.a];
      for (const id of byPair.get(`${a}\u0000${b}`) ?? []) rarity[id] = pair.score;
    }
    return { values: { rarity } };
  } catch (error) {
    return { refused: said(error) };
  }
}
