// Every package the pages service's own sources import is declared in its own manifest (`apps/pages/package.json`).
//
// Found installing the 0.7.5 preview, 2 December 2026: the image's builder runs `npm ci --workspace apps/pages`, which links
// only what this workspace's manifest declares. `@ospreyflow/glass-shared` was declared by `apps/workspace/package.json`
// alone; slice D3 deleted that workspace, and the image stopped building (`Could not resolve "@ospreyflow/glass-shared"`)
// while every test passed, because a full local `npm ci` links every workspace whatever any one of them declares.
//
// What is read: each `.ts`, `.mts`, `.mjs` and `.js` file under the folders the image builds from (`server/`, `scripts/`,
// `modules/`, `compute-tier1/`), its imports as TypeScript itself finds them (`ts.preProcessFile`: static imports and
// re-exports, `import(…)` and `require(…)`), comments ignored. A bare specifier names a package (`@scope/name` or `name`);
// a Node built-in (with or without `node:`) needs no declaration; a type-only import may be declared through its
// `@types/` package instead.
import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_DIRS = ["server", "scripts", "modules", "compute-tier1"];
const SOURCE = /\.(ts|mts|mjs|js)$/;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(path));
    else if (SOURCE.test(entry.name) && !entry.name.endsWith(".d.ts")) out.push(path);
  }
  return out.sort();
}

/** The package a bare specifier names (`@scope/name/sub` → `@scope/name`, `name/sub` → `name`); null for a relative or
 * absolute path or a Node built-in. */
export function packageOf(specifier: string): string | null {
  if (specifier.startsWith(".") || specifier.startsWith("/") || specifier.startsWith("node:")) return null;
  const parts = specifier.split("/");
  const name = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!;
  return builtinModules.includes(name) ? null : name;
}

/** Each package `code` imports, by name. */
export function importedPackages(code: string): string[] {
  const { importedFiles } = ts.preProcessFile(code, true, true);
  return [...new Set(importedFiles.map((f) => packageOf(f.fileName)).filter((p): p is string => p !== null))].sort();
}

/** The packages `imported` names that `manifest` declares in neither `dependencies` nor `devDependencies`. */
export function undeclared(imported: string[], manifest: Record<string, unknown>): string[] {
  const declared = new Set([
    ...Object.keys((manifest["dependencies"] as Record<string, string> | undefined) ?? {}),
    ...Object.keys((manifest["devDependencies"] as Record<string, string> | undefined) ?? {}),
  ]);
  const typesOf = (name: string) => `@types/${name.startsWith("@") ? name.slice(1).replace("/", "__") : name}`;
  return imported.filter((name) => !declared.has(name) && !declared.has(typesOf(name)));
}

describe("the pages service's imports and its manifest", () => {
  it("reads a bare package, a scoped one and a sub-path, and leaves out paths and built-ins", () => {
    const code = [
      'import express from "express";',
      'import { a } from "@ospreyflow/glass-shared/roles";',
      'import type { B } from "@scope/types-only";',
      'export { c } from "./local.js";',
      'import "node:fs";',
      'import path from "path";',
      'const lazy = await import("maplibre-gl");',
      '// import { d } from "in-a-comment";',
    ].join("\n");
    expect(importedPackages(code)).toEqual(["@ospreyflow/glass-shared", "@scope/types-only", "express", "maplibre-gl"]);
  });

  it("names a package the manifest does not declare (the shape the image's builder met)", () => {
    const manifest = { dependencies: { express: "^5" }, devDependencies: { "@types/node": "^22" } };
    expect(undeclared(["@ospreyflow/glass-shared", "express", "node-only-types"], manifest)).toEqual([
      "@ospreyflow/glass-shared",
      "node-only-types",
    ]);
  });

  it("every package the service's sources import is declared in apps/pages/package.json", () => {
    const manifest = JSON.parse(readFileSync(join(PAGES_DIR, "package.json"), "utf8")) as Record<string, unknown>;
    const missing: string[] = [];
    for (const dir of SOURCE_DIRS) {
      for (const file of sourceFiles(join(PAGES_DIR, dir))) {
        for (const name of undeclared(importedPackages(readFileSync(file, "utf8")), manifest)) {
          missing.push(`${relative(PAGES_DIR, file)}: ${name}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
