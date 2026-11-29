// Groups on the live graph, with no browser in it (slice GG2g3; ADR-066; scenario GW82 to GW89): the words, the bubbles' names, and the
// worker's questions, each answered only when it is still the latest (the workspace's `communityAssigner.ts` keeps only the latest answer
// too). The groups are the shared `findCommunities`' (in `glass-shared` since this slice), found in `modules/communities-worker.ts` over this
// reader's own canvas; folding is the shared `collapseView`. Nothing here is sent anywhere.
import type { Community } from "@ospreyflow/glass-shared";

export const GROUP_WORDS = {
  fold: (label: string): string => `Fold ${label}`,
  open: (label: string): string => `Open ${label}`,
  finding: "Finding groups…",
  none: "No groups: no items here are closely linked.",
  found: (n: number): string => `${n} ${n === 1 ? "group" : "groups"} found.`,
  failed: "The groups could not be found just now.",
  bubble: (name: string, n: number): string => `${name} (${n})`,
  community: (i: number): string => `Community ${i}`,
} as const;

export type BubblesBy = "type" | "community";

/** What each item's bubble is called: its type, or its community's number in the order the groups were found (largest first). */
export function bubbleOf(by: BubblesBy, communities: readonly Community[], typeOf: (id: string) => string): (id: string) => string {
  if (by === "type") return typeOf;
  const index = new Map<string, number>();
  communities.forEach((c, i) => c.members.forEach((id) => index.set(id, i + 1)));
  let next = communities.length;
  const solo = new Map<string, number>();
  return (id) => {
    const at = index.get(id);
    if (at !== undefined) return GROUP_WORDS.community(at);
    if (!solo.has(id)) solo.set(id, (next += 1));
    return GROUP_WORDS.community(solo.get(id) as number);
  };
}

/** The bubbles' list: each name once with how many it holds, in the order the names first come, communities by number. */
export function bubblesSaid(ids: readonly string[], nameOf: (id: string) => string): string[] {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(nameOf(id), (counts.get(nameOf(id)) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], "en-GB", { numeric: true })).map(([name, n]) => GROUP_WORDS.bubble(name, n));
}

/** A worker's questions, each answer kept only while it is the latest one asked. */
export function latestAnswers(post: (message: unknown) => void) {
  let asked = 0;
  const waiting = new Map<number, (groups: Community[]) => void>();
  return {
    ask(nodes: string[], links: [string, string][]): Promise<Community[] | null> {
      asked += 1;
      const mine = asked;
      return new Promise((resolve) => {
        waiting.set(mine, (groups) => resolve(mine === asked ? groups : null));
        post({ asked: mine, nodes, links });
      });
    },
    answered(reply: { asked: number; groups: Community[] }): void {
      const then = waiting.get(reply.asked);
      waiting.delete(reply.asked);
      then?.(reply.groups);
    },
  };
}
