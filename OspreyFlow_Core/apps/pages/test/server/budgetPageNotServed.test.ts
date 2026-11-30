/**
 * Slice GG2a, case 8, narrowed by slice GG2b (the owner's O1 (a), 28 November 2026): the budget page and the perf harness are not served in
 * production (the owner's ruling 1(a) of 25 November 2026: "served only by the perf harness, in neither tree's route list and never in a
 * production render"). GG2a held it with two broad checks: no page or route-list path matching `/graph|budget|perf/i`, and no Sigma in
 * any file the production build writes. GG2b's saved view page draws with the same graph module, so the module's page bundle is now in the
 * production build; this holds the ruling's object, the budget page and its harness (`test/support/budgetPage.ts`):
 *
 *   * neither tree's route list names the budget page or the perf harness: `server/pageList.ts`'s one table of both trees' pages, and
 *     `tree-govuk/routes.yaml`;
 *   * the build the image runs (`apps/pages/scripts/build.mjs`, run here into a scratch folder) writes no file of the perf harness, no
 *     entry for the graph module's own bundle (the one `buildDrawingModule` makes for the harness), and Sigma in no file but the graph
 *     module's page bundles;
 *   * the service started on that build's assets answers 404 for the graph module's own hashed file, whose name is the one
 *     `buildDrawingModule` really writes, while it serves the stylesheet the same build wrote (a control: the route works).
 *
 * Each check is shown red with its fault planted at its real call site by `test/govuk/saved-view.test.ts` GV16. The deployment renders are
 * the other half of "every profile", held by the harness's pages-setting tests (`tests/harness/test_pages_setting.py`, outside the product
 * folder): the renders route `/assets/pages` and the pages' own paths to this service, and so reach only what this build wrote.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PAGES as PAGE_LIST } from "../../server/pageList.js";
import { buildDrawingModule } from "../../scripts/assets.mjs";
import { budgetPageProblems } from "../support/budgetPage.js";
import { build } from "../support/build.js";
import { request } from "../support/http.js";

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCRATCH_PARENT = join(PAGES, "node_modules", ".cache");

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

describe("the budget page and the perf harness are not served (O1 (a))", () => {
  it("no page, route or built file names them, the graph module's own bundle is no entry, and Sigma is only in its page bundles", () => {
    expect(PAGE_LIST.length).toBeGreaterThan(0);
    const routes = readFileSync(join(PAGES, "tree-govuk", "routes.yaml"), "utf8")
      .split("\n")
      .map((line) => /^\s*-\s*(\S+)\s*$/.exec(line)?.[1])
      .filter((route): route is string => route !== undefined);
    expect(routes.length).toBeGreaterThan(0);
    const manifest = JSON.parse(readFileSync(join(out, "assets", "manifest.json"), "utf8")) as Record<string, string>;
    const files = readdirSync(join(out, "assets"), { recursive: true, encoding: "utf8" });
    expect(files.filter((name) => /\.(m?js|cjs)$/.test(name)).length).toBeGreaterThan(0);
    expect(budgetPageProblems({ pages: PAGE_LIST, routes, files, manifest, read: (file) => readFileSync(join(out, "assets", file), "utf8") })).toEqual([]);
    // And outside the assets: the server files and the templates the image copies hold no file of the harness.
    expect(readdirSync(out, { recursive: true, encoding: "utf8" }).filter((name) => /test\/perf|budget/.test(name))).toEqual([]);
  });

  it("the service on that build's assets answers 404 for the graph module's own file, and serves the stylesheet it wrote", async () => {
    const manifest = JSON.parse(readFileSync(join(out, "assets", "manifest.json"), "utf8")) as Record<string, string>;
    const { app } = build({ assets: { dir: join(out, "assets"), manifest } });
    expect(graphFile).toMatch(/^graph-[A-Z0-9]+\.js$/);
    expect((await request(app).get(`/assets/pages/${graphFile}`)).status).toBe(404);
    expect((await request(app).get(`/assets/pages/modules/graph/index.ts`)).status).toBe(404);
    const stylesheet = await request(app).get(`/assets/pages/${manifest["pages.css"]}`);
    expect(stylesheet.status).toBe(200);
  });
});
