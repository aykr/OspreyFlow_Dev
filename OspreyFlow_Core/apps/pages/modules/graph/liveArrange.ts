// Arranging and clearing the live graph on the GOV.UK page, with no browser in it (slice GG2g2; scenario GW74 to GW81; GG2g questions 3
// and 4 (a)): the layouts (the shared `arrange` and `settleLayout`, as the workspace lays out), the previous positions they leave, and
// taking items off the case's graph (`DELETE …/nodes`, Editor) through the `/v1` forwarder. Positions are this reader's alone: a drag
// or a layout sends nothing (a selection saved as a view sends its places: `liveSelection.ts`, GG2g1). A drawn item (`provenance.drawn`, ADR-143 C15) is never taken off by the page: Remove and Clear leave it.
import { LAYOUT_MODES, arrange, settleLayout } from "@ospreyflow/glass-shared";
import type { LayoutMode } from "@ospreyflow/glass-shared";

const COUNT = new Intl.NumberFormat("en-GB");

export const ARRANGE_WORDS = {
  // Batch 2: the list's name, as the page's legend says it (`server/views/liveGraphWords.ts`).
  layout: "Layout",
  remove: "Remove from view",
  clearAll: (n: number): string => `Clear all ${COUNT.format(n)}`,
  wasAt: (name: string): string => `Where ${name} was`,
  tooLarge: "This layout is not drawn for a graph this large; the items stay where they are.",
  removeRefused: "You need the Editor level on this case to change its graph. Nothing was removed.",
  removeFailed: (status: number): string => `Removing failed (${status}). Nothing was removed. Try again.`,
} as const;

export const LAYOUT_CHOICES: readonly { mode: LayoutMode; label: string }[] = LAYOUT_MODES;

interface Placed {
  id: string;
  type: string;
  x: number;
  y: number;
}

/** The places a layout gives, by id; `null` when the graph is past the layout's own size. */
export function layoutOf(mode: LayoutMode, nodes: readonly Placed[], edges: readonly [string, string][], centre: string | null, groupOf?: (id: string) => string): Map<string, { x: number; y: number }> | null {
  if (mode === "organic") return settleLayout(nodes.map((n) => ({ id: n.id, x: n.x, y: n.y })), edges);
  return arrange(mode, { nodes: [...nodes], edges: [...edges] }, { centre, ...(groupOf ? { groupOf } : {}) });
}

/** Whether an item was drawn on a board (ADR-143 decision 4): never taken off the graph by the page. */
export function isDrawn(node: { provenance?: unknown } | undefined): boolean {
  const provenance = node?.provenance as { drawn?: unknown } | undefined;
  return provenance?.drawn !== undefined && provenance.drawn !== null;
}

/** One `DELETE …/nodes` with exactly these ids; what it adds is the stream's to draw. */
export async function removeNodes(caseId: string, csrf: string, nodeIds: readonly string[], fetcher: (url: string, init: RequestInit) => Promise<Response> = (u, i) => fetch(u, i)): Promise<string | null> {
  if (nodeIds.length === 0) return null;
  try {
    const answer = await fetcher(`/v1/investigations/${encodeURIComponent(caseId)}/nodes`, {
      method: "DELETE",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({ node_ids: [...nodeIds] }),
    });
    if (answer.ok) return null;
    return answer.status === 403 ? ARRANGE_WORDS.removeRefused : ARRANGE_WORDS.removeFailed(answer.status);
  } catch {
    return ARRANGE_WORDS.removeFailed(0);
  }
}
