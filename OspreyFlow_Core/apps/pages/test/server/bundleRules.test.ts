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
const MAP_MODULE = join(PAGES, "modules", "map", "index.ts");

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
    // The scoped package itself imports `sigma/rendering`, so a slice that draws names both; a scoped package by its whole name
    // (slice GG5f: its first two segments), so naming the scope `@sigma` alone allows none of its packages.
    assets.ALLOWED_DRAWING.push("@sigma");
    try {
      await expect(assets.buildAssets({ outDir: join(root, "out-scope-alone"), modulesDir })).rejects.toThrow(/@sigma\/node-border is imported by/);
    } finally {
      assets.ALLOWED_DRAWING.splice(0);
    }
    assets.ALLOWED_DRAWING.push("@sigma/node-border", "sigma");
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
  it("names the two drawing modules, and for each only what it imports", () => {
    expect(assets.DRAWING_MODULES).toEqual({ graph: ["sigma", "@sigma/node-image", "@sigma/export-image"], map: ["maplibre-gl"] });
    const source = readFileSync(GRAPH_MODULE, "utf8");
    const imported = [...source.matchAll(/^import\s[^;]*?from\s+"([^"]+)";/gms)].map((match) => match[1]);
    expect(imported.sort()).toEqual(["@sigma/node-image", "graphology", "sigma", "sigma/rendering"]);
    const mapImports = [...readFileSync(MAP_MODULE, "utf8").matchAll(/^import\s[^;]*?from\s+"([^"]+)";/gms)].map((match) => match[1]);
    expect([...new Set(mapImports)].sort()).toEqual(["maplibre-gl", "pmtiles"]);
    // Slice AE3: the chart's capture, beside the live renderer, is the one importer of `@sigma/export-image` (when a chart is captured).
    const capture = readFileSync(join(dirname(GRAPH_MODULE), "liveChartCapture.ts"), "utf8");
    expect(capture).toContain('await import("@sigma/export-image")');
    // Slice GG5f: the map folder's allowance is the drawing libraries its own files import, between them (the case map's page entry
    // draws the graph over the map), and no more.
    const mapFolder = join(PAGES, "modules", "map");
    const folderImports = readdirSync(mapFolder)
      .filter((name) => name.endsWith(".ts"))
      .flatMap((name) => [...readFileSync(join(mapFolder, name), "utf8").matchAll(/^import\s[^;]*?from\s+"([^"]+)";/gms)].map((match) => match[1] as string));
    const drawing = [...new Set(folderImports.filter((path) => /^(sigma|@sigma\/[^/]+|maplibre-gl)$/.test(path)))].sort();
    expect(drawing).toEqual([...(assets.DRAWING_MODULES["map"] ?? [])].sort());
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
    mkdirSync(join(modulesDir, "heat"), { recursive: true });
    writeFileSync(join(modulesDir, "heat", "index.ts"), 'import Sigma from "sigma";\ndocument.title = String(Sigma);\n');
    await expect(assets.buildDrawingModule({ name: "heat", outDir: join(root, "out-unnamed"), modulesDir })).rejects.toThrow(/heat is not a drawing module/);
  });

  // Slice GG2b (the owner's O1 (a)): the pages' own build carries the drawing module's page entries (`*.page.ts`), each under the folder's
  // allowance, and never the module's own `index.ts` bundle, which is the perf harness's.
  it("builds only the drawing module's page entries into the pages' own build, with Sigma in those bundles alone", async () => {
    const { manifest, outDir } = await assets.buildAssets({ outDir: join(root, "out-production") });
    const graphEntries = Object.keys(manifest).filter((key) => /graph/.test(key));
    // Each graph page's own entry (the saved view's, GG2b; the live graph's, GG2e1; Verify's, IS5g2), never the module's `index.ts`.
    // The Map step's drawn row template (slice IS4m2a) and the graph preview (slice PV2) are page entries too.
    expect(graphEntries).toEqual(["modules/graph/live-graph.page.ts", "modules/graph/map-template.page.ts", "modules/graph/preview-graph.page.ts", "modules/graph/saved-view.page.ts", "modules/graph/studio-verify.page.ts"]);
    const written = readdirSync(outDir, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js"));
    expect(written.length).toBeGreaterThan(1);
    const withSigma = written.filter((name) => readFileSync(join(outDir, name), "utf8").includes("sigma-mouse"));
    // Slice GG5f: and the case map's, which draws the graph over the map; the site plan's, which draws none, carries no Sigma.
    // Since 0.7.5 batch 7 (R29) the case map draws with MapLibre alone, so its entry holds no Sigma.
    expect(withSigma.sort()).toEqual(graphEntries.map((key) => manifest[key]).sort());
    expect(withSigma).not.toContain(manifest["modules/map/site-plan.page.ts"]);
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

/**
 * Slice GG5b1, case 11 (the owner's (a) to question 6): `maplibre-gl` is allowed in the map module's own bundle (`modules/map/`,
 * built by `buildDrawingModule("map")`) and nowhere else, and MapLibre's worker is written beside it as a same-origin `.js`
 * (question 5). Planted as for the graph module: a page module importing the map module's real source, the map module importing
 * past its allowance, and the production build.
 */
describe("the map module's bundle alone may carry MapLibre", () => {
  it("builds the real map module with MapLibre in its bundle and MapLibre's own worker beside it, under hashed .js names", async () => {
    const { manifest, outDir } = await assets.buildDrawingModule({ name: "map", outDir: join(root, "out-map") });
    const file = manifest["modules/map/index.ts"];
    const worker = manifest["modules/map/worker.js"];
    expect(file).toMatch(/^map-[A-Z0-9]{8}\.js$/);
    expect(worker).toMatch(/^maplibre-gl-worker-[A-Z0-9]{8}\.js$/);
    const bundle = readFileSync(join(outDir, file!), "utf8");
    // MapLibre's own canvas class: the library is in the bundle, not left as an import.
    expect(bundle).toContain("maplibregl-canvas");
    expect(bundle).not.toMatch(/from\s*["']maplibre-gl["']/);
    // The worker is MapLibre's own file, byte for byte, from the copy the module was built with.
    const shipped = readFileSync(join(PAGES, "..", "..", "node_modules", "maplibre-gl", "dist", "maplibre-gl-worker.mjs"));
    expect(readFileSync(join(outDir, worker!)).equals(shipped)).toBe(true);
    expect(JSON.parse(readFileSync(join(outDir, "manifest.json"), "utf8"))).toEqual(manifest);
  }, 120_000);

  it("refuses MapLibre in a page's bundle that imports the map module's source", async () => {
    const modulesDir = plant("pageImportingMap", `import { mountMap } from ${JSON.stringify(MAP_MODULE)};\ndocument.title = String(mountMap);\n`);
    const attempt = assets.buildAssets({ outDir: join(root, "out-page-map"), modulesDir });
    await expect(attempt).rejects.toThrow(WORDS);
    await expect(attempt).rejects.toThrow(/maplibre-gl is imported by apps\/pages\/modules\/map\/index\.ts/);
  }, 60_000);

  // Narrowed by slice GG5f: the map module may now import Sigma and its MapLibre layer (the case map draws the graph over the map), and
  // a Sigma package it does not name is still refused.
  it("refuses a Sigma package the map module does not name: only what the module imports is allowed", async () => {
    const modulesDir = join(root, "drawing-map-sigma");
    mkdirSync(join(modulesDir, "map"), { recursive: true });
    writeFileSync(join(modulesDir, "map", "index.ts"), 'import maplibregl from "maplibre-gl";\nimport { NodeBorderProgram } from "@sigma/node-border";\ndocument.title = String(maplibregl) + String(NodeBorderProgram);\n');
    const attempt = assets.buildDrawingModule({ name: "map", outDir: join(root, "out-map-sigma"), modulesDir });
    await expect(attempt).rejects.toThrow(WORDS);
    await expect(attempt).rejects.toThrow(/@sigma\/node-border is imported by/);
  }, 60_000);

  // Narrowed by slice GG5b2, as GG2b narrowed GG2a's for the graph: the production build now carries the map module's page entries
  // (`modules/map/*.page.ts`, the case map's) and MapLibre's worker beside them, never the module's own `index.ts` as an entry, and
  // MapLibre in no file but those two.
  it("carries the map module's page entries and worker alone: never its index.ts as an entry, and MapLibre in no other file", async () => {
    const { manifest, outDir } = await assets.buildAssets({ outDir: join(root, "out-production-map") });
    const mapKeys = Object.keys(manifest).filter((key) => key.startsWith("modules/map/")).sort();
    // GG5e1 added the site plan's page entry.
    // RULE-ED part 4 (R113): a rule's area drawn on the map is the map module's third page entry.
    expect(mapKeys).toEqual(["modules/map/case-map.page.ts", "modules/map/rule-area.page.ts", "modules/map/site-plan.page.ts", "modules/map/worker.js"]);
    expect(manifest["modules/map/index.ts"]).toBeUndefined();
    const allowed = new Set([manifest["modules/map/case-map.page.ts"], manifest["modules/map/rule-area.page.ts"], manifest["modules/map/site-plan.page.ts"], manifest["modules/map/worker.js"]]);
    const written = readdirSync(outDir, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js"));
    expect(written.length).toBeGreaterThan(allowed.size);
    for (const name of written) {
      if (allowed.has(name)) continue;
      expect(name).not.toMatch(/maplibre/);
      expect(readFileSync(join(outDir, name), "utf8"), name).not.toContain("maplibregl-canvas");
    }
    expect(readFileSync(join(outDir, manifest["modules/map/case-map.page.ts"] as string), "utf8")).toContain("maplibregl-canvas");
  }, 60_000);
});
