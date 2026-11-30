// The chart's capture (slice AE3; scenario AS38 and AS39), beside the renderer it reads, as the React workspace's `captureChartImage`
// (`apps/workspace/src/export/chartExport.ts`) does it: `@sigma/export-image`'s own `toBlob` over the page's live Sigma renderer (the
// canvas as drawn at the moment of export, and nothing else), the watermark's one line composited on, then the route's mark embedded as
// PNG text chunks by the shared mark code (`packages/glass-shared/src/export/chartMark.ts`). It is called only once the gate has
// cleared the export (`liveChart.ts`). The shared package imports no `sigma` or `@sigma/*` (invariant I13), so this half stays here.
//
// `@sigma/export-image` is imported when a chart is captured, not when the module loads, as the React file does: `sigma`'s module body
// needs WebGL, and the pure half of the export (`liveChart.ts`) and this file's own compositing are tested without a browser by giving
// `captureChartImage` the browser's parts (`CaptureParts`). The ink and the ground are the design's tokens, read from the page, never a
// colour of this file's own.
import { chartWatermarkText, embedChartMark } from "@ospreyflow/glass-shared";
import type { ExportMark } from "@ospreyflow/glass-shared";
import type Sigma from "sigma";

export interface ChartLook {
  /** The watermark's colour: the `--text-primary` token. */
  ink: string;
  /** The picture's ground: the canvas's `--surface-sunken` token. */
  ground: string;
}

interface Drawing {
  font: string;
  fillStyle: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  drawImage(image: unknown, x: number, y: number): void;
  fillText(text: string, x: number, y: number): void;
}

/** The browser's parts the capture uses: given whole in a browser, and as fakes where there is none. */
export interface CaptureParts {
  toBlob(renderer: Sigma, options: { format: "png"; backgroundColor: string }): Promise<Blob>;
  bitmapOf(blob: Blob): Promise<{ width: number; height: number }>;
  canvasOf(width: number, height: number): { getContext(kind: "2d"): Drawing | null; convertToBlob(options: { type: string }): Promise<Blob> };
}

async function browserParts(): Promise<CaptureParts> {
  const { toBlob } = await import("@sigma/export-image");
  return {
    toBlob: (renderer, options) => toBlob(renderer, options),
    bitmapOf: (blob) => createImageBitmap(blob),
    canvasOf: (width, height) => new OffscreenCanvas(width, height) as unknown as ReturnType<CaptureParts["canvasOf"]>,
  };
}

/** The picture: the live renderer's own drawing, the watermark's line, then the mark's text chunks. */
export async function captureChartImage(renderer: Sigma, mark: ExportMark, look: ChartLook, given?: CaptureParts): Promise<Blob> {
  const parts = given ?? (await browserParts());
  const raw = await parts.toBlob(renderer, { format: "png", backgroundColor: look.ground });
  const bitmap = await parts.bitmapOf(raw);
  const canvas = parts.canvasOf(bitmap.width, bitmap.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("captureChartImage: no 2D canvas to draw the watermark on");
  ctx.drawImage(bitmap, 0, 0);
  ctx.font = "12px sans-serif";
  ctx.fillStyle = look.ink;
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.fillText(chartWatermarkText(mark), bitmap.width - 8, bitmap.height - 8);
  const watermarked = await canvas.convertToBlob({ type: "image/png" });
  const marked = embedChartMark(new Uint8Array(await watermarked.arrayBuffer()), mark);
  return new Blob([marked.slice().buffer], { type: "image/png" });
}
