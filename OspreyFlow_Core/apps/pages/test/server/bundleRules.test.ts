/**
 * Slice IS5a0, round 3: the bundle's "no drawing library" refusal (ADR-152 decision 9; the brief's item 4 says no React and
 * no drawing library in a pages bundle). `apps/pages/scripts/assets.mjs`'s rules plugin refuses `sigma`, `@sigma/*` and `maplibre-gl`
 * until a slice that draws names the library in `ALLOWED_DRAWING`. `no_react_check.mjs` has no drawing rule, and the shared
 * package's own isolation check does not read `modules/`, so this is the only test that would fail if the refusal were removed.
 *
 * The planted modules are written here, at the shape a module has (a `.ts` file in `modules/` importing the package as a
 * browser module does), and built through `buildAssets`, the call the build step really makes. The allowance case shows the
 * refusal is by name: with the library's name on the list the same module is no longer refused for being a drawing library.
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

type Built = { manifest: Record<string, string>; outDir: string };
interface Builder {
  buildAssets: (options: { outDir: string; modulesDir?: string }) => Promise<Built>;
  buildDrawingModule: (options: { name: string; outDir: string; modulesDir?: string }) => Promise<Built>;
  ALLOWED_DRAWING: string[];
  DRAWING_MODULES: Record<string, string[]>;
}

const PAGES = join(import.meta.dirname, "..", "..");
const GRAPH_MODULE = join(PAGES, "modules", "graph", "index.ts");

const WORDS = /a drawing library is not bundled until a slice that draws allows it by name.*ADR-152 decision 9/s;

let root = "";
let assets: Builder;

/** A modules folder holding one module with this body. */
function plant(name: string, body: string): string {
  const folder = join(root, `modules-${name}`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}.ts`), body);
  return folder;
}

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "pages-bundle-rules-"));
  assets = (await import("../../scripts/assets.mjs")) as Builder;
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("the bundle refuses a drawing library", () => {
  it.each([
    ["maplibre", "maplibre-gl", 'import maplibregl from "maplibre-gl";\ndocument.title = String(maplibregl.version);\n'],
    ["maplibreSub", "maplibre-gl/dist/maplibre-gl.js", 'import "maplibre-gl/dist/maplibre-gl.js";\n'],
    ["sigma", "sigma", 'import Sigma from "sigma";\ndocument.title = String(Sigma);\n'],
    ["sigmaScoped", "@sigma/node-border", 'import { NodeBorderProgram } from "@sigma/node-border";\ndocument.title = String(NodeBorderProgram);\n'],
  ])("a module importing %s (%s) fails the build, in words naming the importer", async (name, specifier, body) => {
    const modulesDir = plant(name, body);
    const attempt = assets.buildAssets({ outDir: join(root, `out-${name}`), modulesDir });
    await expect(attempt).rejects.toThrow(WORDS);
    await expect(attempt).rejects.toThrow(new RegExp(specifier.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")));
    await expect(attempt).rejects.toThrow(new RegExp(`${name}\\.ts`));
  }, 60_000);

  it("starts with no library allowed, so the refusals above are the default and not a test's setting", () => {
    expect(assets.ALLOWED_DRAWING).toEqual([]);
  });

  it("refuses by name: with the names on the allowance list the same import is not refused as a drawing library", async () => {
    const modulesDir = plant("allowed", 'import { NodeBorderProgram } from "@sigma/node-border";\ndocument.title = String(NodeBorderProgram);\n');
    // The scoped package itself imports `sigma/rendering`, so a slice that draws names both, by the first path segment.
    assets.ALLOWED_DRAWING.push("@sigma", "sigma");
    try {
      let message = "";
      try {
        await assets.buildAssets({ outDir: join(root, "out-allowed"), modulesDir });
      } catch (error) {
        message = String((error as Error).message);
      }
      expect(message).not.toMatch(/drawing library/);
    } finally {
      assets.ALLOWED_DRAWING.splice(0);
    }
    // And with the list empty again the same module is refused, so the allowance, not the module, made the difference.
    await expect(assets.buildAssets({ outDir: join(root, "out-allowed-again"), modulesDir })).rejects.toThrow(WORDS);
  }, 60_000);
});

/**
 * Slice GG2a, case 6: `sigma` is allowed in the budget page's own bundle (`modules/graph/`, built by `buildDrawingModule`) and
 * nowhere else. Each refusal is planted at the shape the build meets it: a page module importing the drawing module's real
 * source (so Sigma would arrive in a page's bundle through it), a drawing module importing past its allowance, and a folder
 * the allowance list does not name.
 */
describe("the budget page's bundle alone may carry Sigma", () => {
  it("names exactly one drawing module, and for it only what it imports", () => {
    expect(assets.DRAWING_MODULES).toEqual({ graph: ["sigma", "@sigma/export-image"] });
    const source = readFileSync(GRAPH_MODULE, "utf8");
    const imported = [...source.matchAll(/^import\s[^;]*?from\s+"([^"]+)";/gms)].map((match) => match[1]);
    expect(imported.sort()).toEqual(["graphology", "sigma"]);
    // Slice AE3: the chart's capture, beside the live renderer, is the one importer of `@sigma/export-image` (when a chart is captured).
    const capture = readFileSync(join(dirname(GRAPH_MODULE), "liveChartCapture.ts"), "utf8");
    expect(capture).toContain('await import("@sigma/export-image")');
  });

  it("builds the real graph module with Sigma in its bundle", async () => {
    const { manifest, outDir } = await assets.buildDrawingModule({ name: "graph", outDir: join(root, "out-graph") });
    const file = manifest["modules/graph/index.ts"];
    expect(file).toMatch(/^graph-[A-Z0-9]+\.js$/);
    // Sigma's own mouse layer's class name: the library is in the bundle, not left as an import.
    const bundle = readFileSync(join(outDir, file!), "utf8");
    expect(bundle).toContain("sigma-mouse");
    expect(bundle).not.toMatch(/from\s*["']sigma["']/);
  }, 60_000);

  it("refuses Sigma in a page's bundle that imports the graph module's source", async () => {
    const modulesDir = plant("pageImportingGraph", `import { mountGraph } from ${JSON.stringify(GRAPH_MODULE)};\ndocument.title = String(mountGraph);\n`);
    const attempt = assets.buildAssets({ outDir: join(root, "out-page-graph"), modulesDir });
    await expect(attempt).rejects.toThrow(WORDS);
    await expect(attempt).rejects.toThrow(/sigma is imported by apps\/pages\/modules\/graph\/index\.ts/);
  }, 60_000);

  it.each([
    ["maplibre-gl", 'import maplibregl from "maplibre-gl";\ndocument.title = String(maplibregl);\n'],
    ["@sigma/node-border", 'import { NodeBorderProgram } from "@sigma/node-border";\ndocument.title = String(NodeBorderProgram);\n'],
  ])("refuses %s in the graph module's bundle: only what the module imports is allowed", async (specifier, body) => {
    const tag = specifier.replace(/\W/g, "");
    const modulesDir = join(root, `drawing-${tag}`);
    mkdirSync(join(modulesDir, "graph"), { recursive: true });
    writeFileSync(join(modulesDir, "graph", "index.ts"), `import Sigma from "sigma";\n${body}document.body.dataset["s"] = String(Sigma);\n`);
    const attempt = assets.buildDrawingModule({ name: "graph", outDir: join(root, `out-drawing-${tag}`), modulesDir });
    await expect(attempt).rejects.toThrow(WORDS);
    await expect(attempt).rejects.toThrow(new RegExp(specifier.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")));
  }, 60_000);

  it("refuses to build a drawing module the allowance list does not name", async () => {
    const modulesDir = join(root, "drawing-unnamed");
    mkdirSync(join(modulesDir, "map"), { recursive: true });
    writeFileSync(join(modulesDir, "map", "index.ts"), 'import Sigma from "sigma";\ndocument.title = String(Sigma);\n');
    await expect(assets.buildDrawingModule({ name: "map", outDir: join(root, "out-unnamed"), modulesDir })).rejects.toThrow(/map is not a drawing module/);
  });

  // Slice GG2b (the owner's O1 (a)): the pages' own build carries the drawing module's page entries (`*.page.ts`), each under the folder's
  // allowance, and never the module's own `index.ts` bundle, which is the perf harness's.
  it("builds only the drawing module's page entries into the pages' own build, with Sigma in those bundles alone", async () => {
    const { manifest, outDir } = await assets.buildAssets({ outDir: join(root, "out-production") });
    const graphEntries = Object.keys(manifest).filter((key) => /graph/.test(key));
    // Each graph page's own entry (the saved view's, GG2b; the live graph's, GG2e1), never the module's `index.ts`.
    expect(graphEntries).toEqual(["modules/graph/live-graph.page.ts", "modules/graph/saved-view.page.ts"]);
    const written = readdirSync(outDir, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js"));
    expect(written.length).toBeGreaterThan(1);
    const withSigma = written.filter((name) => readFileSync(join(outDir, name), "utf8").includes("sigma-mouse"));
    expect(withSigma).toEqual(graphEntries.map((key) => manifest[key]));
  }, 60_000);

  it("refuses a drawing library past the folder's allowance in a page entry of the drawing module", async () => {
    const modulesDir = join(root, "drawing-page-entry");
    mkdirSync(join(modulesDir, "graph"), { recursive: true });
    writeFileSync(join(modulesDir, "graph", "index.ts"), 'import Sigma from "sigma";\nexport const S = Sigma;\n');
    writeFileSync(join(modulesDir, "graph", "planted.page.ts"), 'import maplibregl from "maplibre-gl";\nimport { S } from "./index.js";\ndocument.title = String(maplibregl) + String(S);\n');
    const attempt = assets.buildAssets({ outDir: join(root, "out-drawing-page-entry"), modulesDir });
    await expect(attempt).rejects.toThrow(WORDS);
    await expect(attempt).rejects.toThrow(/maplibre-gl is imported by .*planted\.page\.ts/);
  }, 60_000);
});
