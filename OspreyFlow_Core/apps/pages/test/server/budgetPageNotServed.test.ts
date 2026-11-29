/**
 * Slice GG2a, case 8: the budget page is not served in production (the owner's ruling 1(a) of 25 November 2026: "served only by
 * the perf harness, in neither tree's route list and never in a production render"). The graph module is built only by
 * `buildDrawingModule`, which the perf spec (`test/perf/graph.spec.ts`) calls; this holds the other side:
 *
 *   * neither tree's route list names it: `server/pageList.ts`'s one table of both trees' pages, and `tree-govuk/routes.yaml`;
 *   * the build the image runs (`apps/pages/scripts/build.mjs`, run here into a scratch folder) writes no file of it and no Sigma at all;
 *   * the service started on that build's assets answers 404 for the module's own hashed file, whose name is the one
 *     `buildDrawingModule` really writes, while it serves the stylesheet the same build wrote (a control: the route works).
 *
 * The deployment renders are the other half of "every profile", held by the harness's pages-setting tests
 * (`tests/harness/test_pages_setting.py`, outside the product folder): the renders route `/assets/pages` and the pages' own paths
 * to this service, and so reach only what this build wrote.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PAGES as PAGE_LIST } from "../../server/pageList.js";
import { buildDrawingModule } from "../../scripts/assets.mjs";
import { build } from "../support/build.js";
import { request } from "../support/http.js";

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCRATCH_PARENT = join(PAGES, "node_modules", ".cache");
/** What would name the budget page: its module's folder, the perf harness's folder or the page's own name. */
const NAMES_IT = /graph|budget|perf/i;

let root = "";
let out = "";
let graphFile = "";

beforeAll(async () => {
  mkdirSync(SCRATCH_PARENT, { recursive: true });
  root = mkdtempSync(join(SCRATCH_PARENT, "budget-page-not-served-"));
  out = join(root, "dist");
  execFileSync(process.execPath, [join(PAGES, "scripts", "build.mjs"), "--out", out], { cwd: PAGES, stdio: "pipe" });
  const drawn = await buildDrawingModule({ name: "graph", outDir: join(root, "graph") });
  graphFile = drawn.manifest["modules/graph/index.ts"]!;
}, 180_000);

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe("the budget page is in no tree's route list", () => {
  it("the one table of both trees' pages has no page at a path that names it", () => {
    expect(PAGE_LIST.length).toBeGreaterThan(0);
    expect(PAGE_LIST.filter((page) => NAMES_IT.test(page.path) || NAMES_IT.test(page.id)).map((page) => page.path)).toEqual([]);
  });

  it("the GOV.UK tree's route list names no path to it", () => {
    const routes = readFileSync(join(PAGES, "tree-govuk", "routes.yaml"), "utf8")
      .split("\n")
      .map((line) => /^\s*-\s*(\S+)\s*$/.exec(line)?.[1])
      .filter((route): route is string => route !== undefined);
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.filter((route) => NAMES_IT.test(route))).toEqual([]);
  });
});

describe("the build the image runs carries none of it", () => {
  it("writes no entry for it, no file of it and no Sigma in any file", () => {
    const manifest = JSON.parse(readFileSync(join(out, "assets", "manifest.json"), "utf8")) as Record<string, string>;
    expect(Object.keys(manifest).filter((key) => NAMES_IT.test(key))).toEqual([]);
    const files = readdirSync(out, { recursive: true, encoding: "utf8" });
    expect(files.filter((name) => /modules\/graph|test\/perf|budget/.test(name))).toEqual([]);
    const scripts = files.filter((name) => /\.(m?js|cjs)$/.test(name));
    expect(scripts.length).toBeGreaterThan(0);
    // Sigma's own mouse layer's class name, which its bundle carries (`bundleRules.test.ts`).
    expect(scripts.filter((name) => readFileSync(join(out, name), "utf8").includes("sigma-mouse"))).toEqual([]);
  });

  it("the service on that build's assets answers 404 for the module's own file, and serves the stylesheet it wrote", async () => {
    const manifest = JSON.parse(readFileSync(join(out, "assets", "manifest.json"), "utf8")) as Record<string, string>;
    const { app } = build({ assets: { dir: join(out, "assets"), manifest } });
    expect(graphFile).toMatch(/^graph-[A-Z0-9]+\.js$/);
    expect((await request(app).get(`/assets/pages/${graphFile}`)).status).toBe(404);
    expect((await request(app).get(`/assets/pages/modules/graph/index.ts`)).status).toBe(404);
    const stylesheet = await request(app).get(`/assets/pages/${manifest["pages.css"]}`);
    expect(stylesheet.status).toBe(200);
  });
});
