// Subgraph export — Phase 8 Stage 4h, `02_GLASS_FRONTEND.md` §10.1 ("Subgraph — JSON, the working
// set's own `Node`/`Edge` wire shape... a subgraph export is a snapshot in the same shape the
// Glass already receives over the wire") and §10.3 (the mark "as a top-level structured field
// with no visual rendering").
//
// Moved here from `apps/workspace/src/export/subgraphExport.ts` by slice AE2, taking plain lists in
// place of a graphology graph, so the React panel (which passes its graph's own lists, built by
// `subgraphExport.ts`) and the GOV.UK assessment page (which passes a saved view's nodes and links
// as the view route sent them) build the same bytes from the same lists. Behaviour unchanged.

import type { ExportManifest, ExportMark } from "./api";

export interface SubgraphArtefact {
  mark: ExportMark;
  manifest: ExportManifest;
  nodes: Array<{ id: string; [key: string]: unknown }>;
  edges: Array<{ id: string; [key: string]: unknown }>;
}

/** One element of the selection: its id, and its own `data` (the real `Node`/`Edge` wire shape). */
export interface ElementSnapshot {
  id: string;
  data?: Record<string, unknown>;
}

/** Pure: each element's own `data` is already the real `Node`/`Edge` wire shape — this function
 * only wraps that snapshot with the mark and manifest, it does not re-derive or reshape the graph
 * content itself. Each element is its id first, then its data, in the order given. */
export function buildSubgraphArtefact(
  nodes: readonly ElementSnapshot[],
  edges: readonly ElementSnapshot[],
  mark: ExportMark,
  manifest: ExportManifest,
): SubgraphArtefact {
  return {
    mark,
    manifest,
    nodes: nodes.map(({ id, data }) => ({ id, ...(data ?? {}) })),
    edges: edges.map(({ id, data }) => ({ id, ...(data ?? {}) })),
  };
}

/** The downloadable form — a single JSON string, the artefact itself, not only the in-memory
 * shape. Stable key order (`mark`, `manifest`, `nodes`, `edges`) so two exports of the same
 * selection diff cleanly. */
export function serialiseSubgraphArtefact(artefact: SubgraphArtefact): string {
  return JSON.stringify(artefact, null, 2);
}

export type ArtefactKind = "chart" | "subgraph" | "report";

/** The downloadable file's own name — one per shape, timestamped so repeat exports of the same
 * investigation do not collide in a Downloads folder. (Moved from `ExportPanel.tsx` by slice AE2,
 * unchanged, so both trees name the file alike.) */
export function artefactFilename(kind: ArtefactKind, mark: Pick<ExportMark, "exported_at" | "investigation_id">): string {
  const extension = kind === "chart" ? "png" : kind === "subgraph" ? "json" : "html";
  const stamp = mark.exported_at.replace(/[:.]/g, "-");
  return `osprey-${kind}-${mark.investigation_id}-${stamp}.${extension}`;
}
