/**
 * The page service stands without the React workspace (0.7.5 foundation, slice D1): no code of the service, its build or the GOV.UK
 * theme imports or reads a file of `apps/workspace`. A comment saying where a page's words were first written is history, not a
 * dependency, and is not counted.
 *
 * Which test fails if it is broken: D1a, by the file and line that reaches into the workspace (shown red with the theme's import
 * of the workspace's asset script, before it moved to `packages/themes/govuk/govukCss.mjs`).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES, "..", "..");
const ROOTS = [join(PAGES, "server"), join(PAGES, "scripts"), join(PAGES, "modules"), join(PAGES, "views"), join(CORE, "packages", "themes")];
const CODE = /\.(ts|mts|mjs|js|njk)$/;

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (CODE.test(name)) yield path;
  }
}

/** The lines of code (not comments) that name the workspace's folder. */
export function reachesIntoWorkspace(text: string): number[] {
  const withoutComments = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).replace(/\{#[\s\S]*?#\}/g, (c) => c.replace(/[^\n]/g, " "));
  return withoutComments
    .split("\n")
    .map((line, i) => [line.replace(/\/\/.*$/, ""), i + 1] as const)
    .filter(([line]) => /apps\/workspace|["'][./]*\.\.\/workspace\//.test(line))
    .map(([, n]) => n);
}

describe("the page service without the React workspace", () => {
  it("D1a: no code of the service, its build or the theme reaches into apps/workspace", () => {
    const found = ROOTS.flatMap((root) => [...files(root)].flatMap((file) => reachesIntoWorkspace(readFileSync(file, "utf8")).map((n) => `${relative(CORE, file)}:${n}`)));
    expect(found).toEqual([]);
  });

  it("D1b: the finder counts an import and a path, not a comment", () => {
    expect(reachesIntoWorkspace('import { a } from "../../../apps/workspace/scripts/x.mjs";')).toEqual([1]);
    expect(reachesIntoWorkspace('const p = join(root, "apps/workspace/public");')).toEqual([1]);
    expect(reachesIntoWorkspace("// words from apps/workspace/src/x.tsx\n/** and apps/workspace here */\nconst a = 1;")).toEqual([]);
  });
});
