// Chart export — Phase 8 Stage 4h, `02_GLASS_FRONTEND.md` §10.1 ("Chart — PNG,
// `@sigma/export-image`'s own native output for the canvas case") and §10.3 ("a chart gets a
// visible footer/watermark plus embedded machine-readable image metadata carrying the same
// fields").
//
// **Split into two functions on purpose, not merged into one.** `embedChartMark` is pure —
// PNG bytes in, marked PNG bytes out — and is what `chartExport.test.ts` proves against a real,
// fixed PNG fixture (the same one `pngMark.test.ts` already uses). `captureChartImage` is the real
// browser integration: a live `Sigma` instance, `@sigma/export-image`'s own `toBlob`, and
// `OffscreenCanvas`/`createImageBitmap` to composite the visible watermark onto the captured
// pixels before the machine-readable mark is embedded. **`captureChartImage` cannot be exercised
// in this project's own vitest environment** — `vitest.config.ts`'s own default `node` environment
// has no WebGL context for Sigma to render into, and no existing test in this codebase mounts a
// real `GlassCanvas`/`Sigma` instance at all (checked directly: `src/canvas/*.test.ts` are pure
// data-transform tests, never a render); `OffscreenCanvas`/`createImageBitmap` are real browser
// APIs `jsdom` does not implement either. This is the same class of disclosed gap `GlassCanvas.tsx`
// already carries for `highlightNodes` (real-renderer-dependent, proven by contract not by a
// vitest render) — trusted to the real, already-tested `@sigma/export-image` library and to a
// human/Playwright check against the real app, not asserted here as if it were unit-tested.
// `@sigma/export-image`/`sigma` are imported dynamically inside `captureChartImage`, not at
// module top level — `sigma`'s own module body references `WebGL2RenderingContext` at import
// time (confirmed directly: a static import here throws `ReferenceError:
// WebGL2RenderingContext is not defined` in vitest's `node` environment, before any test in
// this file runs), which would make `embedChartMark`/`chartMarkFields` — the pure, tested half
// of this module — untestable too. A dynamic import confines that requirement to the one
// function that is genuinely real-browser-only.
import type { Attributes } from "graphology-types";
import type Sigma from "sigma";
import type { EdgeReducer, NodeReducer } from "sigma/types";

import { embedPngTextChunks } from "./pngMark";
import type { ExportMark } from "@ospreyflow/glass-shared";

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

/** What the canvas draws that `@sigma/export-image` 4 does not carry over to the renderer it draws the picture with
 * (D281, item 1; slice WS4b-look). */
export interface CanvasDrawing<
  N extends Attributes = Attributes,
  E extends Attributes = Attributes,
  G extends Attributes = Attributes,
> {
  /** The canvas's reducers. `drawOnCanvas` makes its renderer from the canvas's primitives, styles and settings only,
   * and the reducers are where every node's and link's layers, colour, pattern, size and label are chosen: without
   * them the export drew no link at all (the owner's finding) and every node as Sigma's default disc. */
  nodeReducer: NodeReducer<N, E, G>;
  edgeReducer: EdgeReducer<N, E, G>;
  /** Drawn over the stage on a 2D canvas of the picture's size, in CSS pixels, for `renderer` (the export's own): the
   * canvas's own layers over the stage, such as its link labels (`linkLabelLayer.ts`). */
  drawOver?: (context: CanvasRenderingContext2D, renderer: Sigma<N, E, G>) => void;
}

/** Gives `renderer` the canvas's reducers and draws it again. Sigma 4 takes reducers only when a renderer is made, and
 * keeps them in fields its types call private; `@sigma/export-image` 4.0.0 makes its renderer without them and hands it
 * to `withTempRenderer` before drawing its stage, so they are put there. The full refresh that follows re-runs both
 * reducers over every item and draws (`refresh()` draws at once, unscheduled). Sigma's constructor also marks a
 * renderer with reducers as depending on the graph's state, for its partial refreshes (`sigma.esm.js` 4321–4325);
 * that is skipped here, and harmless, since this renderer is drawn once, fully, and taken down.
 *
 * The canvas's reducers read the live canvas (its camera's ratio, where a node is drawn, its width for a label's side).
 * They answer for this renderer too only because `captureChartImage` asks for no other size or camera: the export is
 * the canvas's own size, under its camera. A caller that passed `width`, `height` or `cameraState` would get reducers
 * answering for the wrong view. */
function adoptReducers<N extends Attributes, E extends Attributes, G extends Attributes>(
  renderer: Sigma<N, E, G>,
  drawing: CanvasDrawing<N, E, G>,
): void {
  const fields = renderer as unknown as { nodeReducer: unknown; edgeReducer: unknown };
  fields.nodeReducer = drawing.nodeReducer;
  fields.edgeReducer = drawing.edgeReducer;
  renderer.refresh();
}

/** The real capture path: `drawOnCanvas` (a live `Sigma` renderer → its stage on a canvas, `@sigma/export-image`'s
 * own job, not reimplemented here), with the canvas's reducers given to the renderer it draws with and the canvas's
 * own layers drawn over it (`drawing`) → PNG bytes → a visible watermark composited via `OffscreenCanvas` →
 * `embedChartMark`'s own machine-readable metadata. Returns a `Blob` ready to download. */
export async function captureChartImage<
  N extends Attributes = Attributes,
  E extends Attributes = Attributes,
  G extends Attributes = Attributes,
>(sigma: Sigma<N, E, G>, mark: ExportMark, drawing?: CanvasDrawing<N, E, G>): Promise<Blob> {
  const { drawOnCanvas } = await import("@sigma/export-image");
  let over: HTMLCanvasElement | null = null;
  // `drawOnCanvas`'s own signature only cares about the generic `Sigma` (default `Attributes` type
  // params) — it never reads a caller's own node/edge attribute shape, so this cast is safe: it
  // widens, it does not lie about what the renderer actually holds.
  const stage = await drawOnCanvas(sigma as unknown as Sigma, {
    withTempRenderer: (generic) => {
      if (!drawing) return;
      const renderer = generic as unknown as Sigma<N, E, G>;
      adoptReducers(renderer, drawing);
      if (drawing.drawOver) {
        const { width, height } = renderer.getDimensions();
        const ratio = window.devicePixelRatio || 1;
        over = document.createElement("canvas");
        over.width = width * ratio;
        over.height = height * ratio;
        const context = over.getContext("2d");
        if (context) {
          context.scale(ratio, ratio);
          drawing.drawOver(context, renderer);
        }
      }
    },
  });
  if (over) stage.getContext("2d")?.drawImage(over, 0, 0);
  const rawBlob = await new Promise<Blob>((resolve, reject) =>
    stage.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("captureChartImage: no PNG from the canvas"))), "image/png"),
  );
  const bitmap = await createImageBitmap(rawBlob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("captureChartImage: 2D canvas context unavailable");
  }
  ctx.drawImage(bitmap, 0, 0);
  ctx.font = "12px sans-serif";
  ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.fillText(chartWatermarkText(mark), bitmap.width - 8, bitmap.height - 8);
  const watermarked = await canvas.convertToBlob({ type: "image/png" });
  const bytes = new Uint8Array(await watermarked.arrayBuffer());
  const marked = embedChartMark(bytes, mark);
  return new Blob([marked.slice().buffer], { type: "image/png" });
}
