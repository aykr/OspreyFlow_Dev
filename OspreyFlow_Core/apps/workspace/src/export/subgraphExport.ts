// Subgraph export — Phase 8 Stage 4h, `02_GLASS_FRONTEND.md` §10.1 and §10.3. The builder itself
// is `packages/glass-shared/src/export/subgraphArtefact.ts` (moved there by slice AE2, so the GOV.UK
// assessment page builds the same bytes); this file reads the working set's graph into its lists.
import type Graph from "graphology";

import {
  buildSubgraphArtefact as buildFromLists,
  serialiseSubgraphArtefact,
  type ElementSnapshot,
  type ExportManifest,
  type ExportMark,
  type SubgraphArtefact,
} from "@ospreyflow/glass-shared";

export { serialiseSubgraphArtefact };
export type { SubgraphArtefact };

/** Pure: the working set's own `data` attribute on every node/edge is already the real
 * `Node`/`Edge` wire shape (the same attribute `ExportPanel.tsx`'s own `selectionItems` already
 * reads for the handling-gate selection) — read in the graph's own order and handed to the shared
 * builder, which only wraps that snapshot with the mark and manifest. */
export function buildSubgraphArtefact(
  graph: Graph,
  mark: ExportMark,
  manifest: ExportManifest,
): SubgraphArtefact {
  const nodes: ElementSnapshot[] = [];
  graph.forEachNode((id) => {
    nodes.push({ id, data: graph.getNodeAttribute(id, "data") as Record<string, unknown> | undefined });
  });
  const edges: ElementSnapshot[] = [];
  graph.forEachEdge((id) => {
    edges.push({ id, data: graph.getEdgeAttribute(id, "data") as Record<string, unknown> | undefined });
  });
  return buildFromLists(nodes, edges, mark, manifest);
}
