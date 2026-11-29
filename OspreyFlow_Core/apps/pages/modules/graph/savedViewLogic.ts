// The saved view page's graph logic with no browser in it (slice GG2b): the latest-answer-wins guard, the keyboard's walks and what is
// said of the focused item. Plain functions over plain data, so the pages' Vitest suite runs them as they are
// (`test/govuk/saved-view.test.ts` GV8 and GV13), and the page module (`saved-view.page.ts`) only wires them to the DOM and to Sigma.

/**
 * ADR-152 decision 3's latest-answer-wins guard: each request takes a ticket, and only the newest ticket's answer is drawn. An answer that
 * arrives after a later request was made is dropped, whichever order the two arrive in.
 */
export interface AnswerGuard {
  begin(): number;
  isLatest(ticket: number): boolean;
}

export function latestAnswerWins(): AnswerGuard {
  let newest = 0;
  return {
    begin: () => (newest += 1),
    isLatest: (ticket) => ticket === newest,
  };
}

/** The next (or, going back, the previous) of `list` after `current`, round the end; the first (or last) when `current` is not in it. */
export function cycle(list: readonly string[], current: string | null, back: boolean): string | null {
  if (list.length === 0) return null;
  const at = current === null ? -1 : list.indexOf(current);
  if (at === -1) return (back ? list[list.length - 1] : list[0]) ?? null;
  return list[(at + (back ? -1 : 1) + list.length) % list.length] ?? null;
}

/** Each item linked to `id`, once, in the order of the links the route sent (an item linked to itself is not its own neighbour). */
export function neighboursOf(edges: readonly { source: string; target: string }[], id: string): string[] {
  const out: string[] = [];
  for (const edge of edges) {
    const other = edge.source === id ? edge.target : edge.target === id ? edge.source : null;
    if (other !== null && other !== id && !out.includes(other)) out.push(other);
  }
  return out;
}

/** The arrow walk, as the workspace canvas walks (`GlassCanvas.tsx`): forward to the first neighbour, back to the last; nowhere when it has none. */
export function arrowStep(edges: readonly { source: string; target: string }[], focused: string, back: boolean): string | null {
  const neighbours = neighboursOf(edges, focused);
  if (neighbours.length === 0) return null;
  return (back ? neighbours[neighbours.length - 1] : neighbours[0]) ?? null;
}

/** What the live region says of the focused item: its label, its type and how many links it has on this view, as the canvas says it. */
export function announcement(label: string, type: string, links: number, words: { link: string; links: string }): string {
  return `${label}, ${type}, ${links} ${links === 1 ? words.link : words.links}`;
}

/** How many links the route sent that touch `id`. */
export function linkCount(edges: readonly { source: string; target: string }[], id: string): number {
  return edges.filter((edge) => edge.source === id || edge.target === id).length;
}
