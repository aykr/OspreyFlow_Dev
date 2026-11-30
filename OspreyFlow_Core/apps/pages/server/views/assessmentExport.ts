/**
 * The assessment page's export file (slice AE2; scenario AS23 and AS24): the subgraph's JSON and the report's HTML, built by the React
 * panel's own builders, moved unchanged to `packages/glass-shared/src/export/` so both trees export the same bytes for the same
 * selection, mark and manifest. `apps/pages/scripts/build.mjs` bundles this file with the package, as it does `casesWords.ts`, and the
 * compiled service is checked against `server/types/glassShared.d.ts`. Nothing here is a call: a function from what the routes sent to
 * the file's name, type and bytes. The file is kept nowhere: it is the answer, made once.
 */
import { artefactFilename, buildReportArtefact, buildSubgraphArtefact, caseLabel, serialiseSubgraphArtefact } from "@ospreyflow/glass-shared";
import type { ExportManifest, ExportMark } from "@ospreyflow/glass-shared";

import type { ExportKind, Selection } from "./assessmentWords.js";

export interface ExportFile {
  name: string;
  type: string;
  bytes: string;
}

export interface ReportInput {
  judgements: Record<string, unknown>[];
  gaps: Record<string, unknown>[];
  assumptions: Record<string, unknown>[];
  yardstick: { name: string; bands: { label: string; lower: number; upper: number }[] };
  caseEntry: { name: string; created_at: string } | undefined;
}

/** A file name a `Content-Disposition` header carries as it is: the React panel's name, any other character a hyphen. */
const headerSafe = (name: string): string => name.replace(/[^A-Za-z0-9._-]/g, "-");

/** The file for an accepted export: the route's `mark` and `manifest` as sent, never reshaped. */
export function exportFileOf(kind: ExportKind, result: { mark: Record<string, unknown> & { investigation_id: string; exported_at: string }; manifest: Record<string, unknown> }, selection: Selection, report: ReportInput | undefined): ExportFile {
  const mark = result.mark as unknown as ExportMark;
  const manifest = result.manifest as unknown as ExportManifest;
  const name = headerSafe(artefactFilename(kind, mark));
  if (kind === "subgraph") {
    const artefact = buildSubgraphArtefact(
      selection.nodes.map((node) => ({ id: node["id"] as string, data: node })),
      selection.edges.map((edge) => ({ id: edge["id"] as string, data: edge })),
      mark,
      manifest,
    );
    return { name, type: "application/json; charset=utf-8", bytes: serialiseSubgraphArtefact(artefact) };
  }
  if (report === undefined) throw new Error("a report's file needs the assessment it reports");
  const html = buildReportArtefact({
    caseName: report.caseEntry === undefined ? undefined : caseLabel(report.caseEntry),
    // A cited node in the chosen view is named as the view names it; one not in it, by its id (the React panel's fallback).
    citationLabel: (id) => selection.labels.get(id) ?? id,
    judgements: report.judgements as never,
    gaps: report.gaps as never,
    assumptions: report.assumptions as never,
    yardstick: report.yardstick,
    mark,
    manifest,
  });
  return { name, type: "text/html; charset=utf-8", bytes: html };
}
