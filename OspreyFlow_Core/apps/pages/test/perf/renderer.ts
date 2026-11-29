// Which renderer draws the perf runner's WebGL, and, under `PAGES_PERF_GPU=1`, the refusal of one that is not the GPU
// (slice GG2a, round 4; the owner's question 4, (a)). Playwright's default Chromium draws WebGL with SwiftShader, in
// software, so its figures measure the software renderer. `graph.spec.ts` reads the name once in every run, writes it into
// every figure, and under the switch fails before any figure. Held on every run by `test/server/budgetPageRenderer.test.ts`.

/** Where the name was read: the debug extension's unmasked name, or `RENDERER` where a browser has no such extension. */
export type RendererSource = "UNMASKED_RENDERER_WEBGL" | "RENDERER" | "none";

export interface FigureRenderer {
  webglRenderer: string;
  webglRendererFrom: RendererSource;
}

const NO_CONTEXT = "no WebGL context";
/** The software renderers the slice names: SwiftShader, llvmpipe, and any that calls itself software. */
const SOFTWARE = /swiftshader|llvmpipe|software/i;

/** Runs in the page (`page.evaluate` sends its source), so it uses nothing from outside itself. */
function readInPage(): { name: string | null; from: RendererSource } {
  const canvas = document.createElement("canvas");
  const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as WebGLRenderingContext | null;
  if (!gl) return { name: null, from: "none" };
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  if (!debug) return { name: String(gl.getParameter(gl.RENDERER)), from: "RENDERER" };
  return { name: String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)), from: "UNMASKED_RENDERER_WEBGL" };
}

/** Why a figure from this renderer is not a GPU's, or null. Chromium's `RENDERER` is a mask ("WebKit WebGL"). */
function notAGpu({ webglRenderer, webglRendererFrom }: FigureRenderer): string | null {
  if (webglRendererFrom === "none") return "no WebGL";
  if (SOFTWARE.test(webglRenderer)) return "a software renderer";
  if (webglRendererFrom === "RENDERER") return "only the RENDERER name, which does not say what draws";
  return null;
}

/** The renderer for one run's figures. With `gpu`, throws, naming it, unless it is a GPU's. */
export async function webglRendererForRun(
  page: { evaluate<T>(read: () => T): Promise<T> },
  gpu: boolean,
): Promise<FigureRenderer> {
  const { name, from } = await page.evaluate(readInPage);
  const renderer: FigureRenderer = { webglRenderer: name ?? NO_CONTEXT, webglRendererFrom: from };
  const why = gpu ? notAGpu(renderer) : null;
  if (why !== null) {
    throw new Error(`PAGES_PERF_GPU=1: refused before any figure: ${why}. WebGL renderer: "${renderer.webglRenderer}" (read from ${from}).`);
  }
  return renderer;
}
