// The chart's mark (`02_GLASS_FRONTEND.md` §10.3: "a chart gets a visible footer/watermark plus embedded machine-readable image metadata
// carrying the same fields"), the pure half of the React workspace's `export/chartExport.ts`, moved here unchanged (slice AE3) so the
// GOV.UK live graph page and the workspace mark a chart alike. The capture itself (a live Sigma renderer, `@sigma/export-image`, a
// browser canvas) stays with each tree's drawing: this package imports no `sigma` or `@sigma/*` (ADR-152 invariant I13).
import type { ExportMark } from "./api";
import { embedPngTextChunks } from "./pngMark";

/** The mark's own fields, flattened to the string keyword/text pairs a PNG `tEXt` chunk can carry
 * — every `ExportMark` field, `resolution_threshold` stringified since PNG text chunks are text
 * only. */
export function chartMarkFields(mark: ExportMark): Record<string, string> {
  return {
    osprey_mark: mark.osprey_mark,
    investigation_id: mark.investigation_id,
    exported_at: mark.exported_at,
    resolution_threshold: String(mark.resolution_threshold),
    handling_level: mark.handling_level,
  };
}

/** Pure: embeds the mark's own fields into `pngBytes` as `tEXt` chunks
 * (`02_GLASS_FRONTEND.md` §10.3's "embedded machine-readable image metadata"). Throws if
 * `pngBytes` is not a real PNG — `embedPngTextChunks`'s own "fail loudly, never dropped silently"
 * posture, unchanged here. */
export function embedChartMark(pngBytes: Uint8Array, mark: ExportMark): Uint8Array {
  return embedPngTextChunks(pngBytes, chartMarkFields(mark));
}

/** The visible watermark text — one line, bottom-right, the same fields the embedded metadata
 * carries so a human reading the image and a system reading its metadata agree on what the mark
 * says (`02_GLASS_FRONTEND.md` §10.3's own "carrying the same fields"). */
export function chartWatermarkText(mark: ExportMark): string {
  return `${mark.osprey_mark} · ${mark.investigation_id} · ${mark.handling_level} · ${mark.exported_at}`;
}
