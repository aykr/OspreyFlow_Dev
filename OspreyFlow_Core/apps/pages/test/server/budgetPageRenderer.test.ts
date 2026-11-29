// The budget page's perf runner and the renderer that draws its figures (slice GG2a, round 4; the owner's question 4, (a)).
// Playwright's default Chromium draws WebGL in software, so a figure from it measures the software renderer, not the machine.
// `PAGES_PERF_GPU=1` opens a Chromium that uses the GPU, and refuses a software renderer before any figure is recorded.
// The perf spec runs by its own target only; the reader, the refusal and the launch options are held here, on every run.
import { afterEach, describe, expect, it, vi } from "vitest";

// As Chromium 156.0.8078.4 (Playwright 1.64.1) reported them to `WEBGL_debug_renderer_info` and `RENDERER` on macOS, 26
// November 2026: the first with Playwright's default launch, the last with the full Chromium and the GPU.
const SWIFTSHADER = "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)";
const MASKED = "WebKit WebGL";
const APPLE_GPU = "ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)";
// Not seen here: the two other software names the row names, in the shape those drivers report.
const LLVMPIPE = "ANGLE (Mesa, llvmpipe (LLVM 15.0.7 256 bits), OpenGL 4.5)";
const APPLE_SOFTWARE = "Apple Software Renderer";

const UNMASKED_RENDERER_WEBGL = 0x9246;
const RENDERER = 0x1f01;

interface Browser {
  /** What the unmasked name reads, or null where the browser has no `WEBGL_debug_renderer_info`. */
  unmasked: string | null;
  /** The context kinds it gives; none at all is a browser without WebGL. */
  contexts?: readonly string[];
}

/** A page whose `evaluate` runs the function against a stand-in `document`. */
function pageOf({ unmasked, contexts = ["webgl2", "webgl"] }: Browser): { evaluate<T>(read: () => T): Promise<T> } {
  let enabled = false;
  const gl = {
    RENDERER,
    getExtension: (name: string) => {
      if (name !== "WEBGL_debug_renderer_info" || unmasked === null) return null;
      enabled = true;
      return { UNMASKED_RENDERER_WEBGL };
    },
    // As WebGL does: the unmasked name is refused (null) until the extension has been asked for and given.
    getParameter: (parameter: number) => {
      if (parameter === RENDERER) return MASKED;
      return parameter === UNMASKED_RENDERER_WEBGL && enabled ? unmasked : null;
    },
  };
  return {
    evaluate: async <T>(read: () => T) => {
      vi.stubGlobal("document", { createElement: () => ({ getContext: (kind: string) => (contexts.includes(kind) ? gl : null) }) });
      return read();
    },
  };
}

async function rendererForRun(browser: Browser, gpu: boolean) {
  const { webglRendererForRun } = await import("../perf/renderer.js");
  return webglRendererForRun(pageOf(browser), gpu);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("the renderer written into every figure", () => {
  it("is the unmasked name, and says it was read from UNMASKED_RENDERER_WEBGL", async () => {
    expect(await rendererForRun({ unmasked: SWIFTSHADER }, false)).toEqual({ webglRenderer: SWIFTSHADER, webglRendererFrom: "UNMASKED_RENDERER_WEBGL" });
  });

  it("is RENDERER where the extension is absent, and says so", async () => {
    expect(await rendererForRun({ unmasked: null }, false)).toEqual({ webglRenderer: MASKED, webglRendererFrom: "RENDERER" });
  });

  it("is read from a WebGL 1 context where there is no WebGL 2", async () => {
    expect((await rendererForRun({ unmasked: APPLE_GPU, contexts: ["webgl"] }, true)).webglRenderer).toBe(APPLE_GPU);
  });

  it("without the switch is recorded and never refused, software or none (CI's run is unchanged)", async () => {
    expect((await rendererForRun({ unmasked: SWIFTSHADER }, false)).webglRenderer).toBe(SWIFTSHADER);
    expect(await rendererForRun({ unmasked: null, contexts: [] }, false)).toEqual({ webglRenderer: "no WebGL context", webglRendererFrom: "none" });
  });
});

describe("under PAGES_PERF_GPU=1", () => {
  it.each([
    ["SwiftShader, as Playwright's default Chromium reports it", SWIFTSHADER],
    ["llvmpipe", LLVMPIPE],
    ["a renderer that calls itself software", APPLE_SOFTWARE],
  ])("refuses %s, with the renderer string in the message", async (_name, renderer) => {
    await expect(rendererForRun({ unmasked: renderer }, true)).rejects.toThrow(`a software renderer. WebGL renderer: "${renderer}"`);
  });

  it("refuses a browser with no WebGL context at all", async () => {
    await expect(rendererForRun({ unmasked: null, contexts: [] }, true)).rejects.toThrow('WebGL renderer: "no WebGL context"');
  });

  it("refuses the masked RENDERER name, which does not say what draws", async () => {
    await expect(rendererForRun({ unmasked: null }, true)).rejects.toThrow(`does not say what draws. WebGL renderer: "${MASKED}"`);
  });

  it("passes a GPU's name", async () => {
    expect(await rendererForRun({ unmasked: APPLE_GPU }, true)).toEqual({ webglRenderer: APPLE_GPU, webglRendererFrom: "UNMASKED_RENDERER_WEBGL" });
  });
});

async function runnerUse(value: string | undefined): Promise<unknown> {
  vi.stubEnv("PAGES_PERF_GPU", value);
  return (await import("../perf/playwright.config.js")).default.use;
}

describe("the perf runner's launch", () => {
  it.each([undefined, "", "0"])("with PAGES_PERF_GPU %j is the default launch, as CI runs it: no channel, no launch option", async (value) => {
    expect(await runnerUse(value)).toEqual({ locale: "en-GB", browserName: "chromium" });
  });

  it("with PAGES_PERF_GPU=1 is the full Chromium, without Playwright's software WebGL flag", async () => {
    expect(await runnerUse("1")).toEqual({
      locale: "en-GB",
      browserName: "chromium",
      channel: "chromium",
      launchOptions: { ignoreDefaultArgs: ["--enable-unsafe-swiftshader"] },
    });
  });
});
