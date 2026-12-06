/**
 * No page hands off to the React workspace (0.7.5 foundation, slice D5): the workspace is deleted (D3), so a link built to it
 * (`/?investigation=…&view=ingest`, the Studio's Model tab opened through session storage, "open the Studio in the workspace")
 * would land on Home. A place with no page of its own opens the GOV.UK Studio for the case; a pipeline the pages show read-only
 * says so in words, with no link (listed for the Ingest Studio batch).
 *
 * Which test fails if it is broken: D5a by the file and line that still builds a hand-off (shown red on the tree before D5);
 * D5b by the fallback's address.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { placeHref, studioHomeHref } from "../../server/views/studioWords.js";

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOTS = ["server", "modules", "tree-govuk", "views"].map((d) => join(PAGES, d));
const HANDOFF = /\?investigation=|view=ingest|data-opens-model|opensModel|openInWorkspace|workspaceStudioHref|workspaceHref/;

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (/\.(ts|njk)$/.test(name)) yield path;
  }
}

const code = (text: string): string[] =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "))
    .replace(/\{#[\s\S]*?#\}/g, (c) => c.replace(/[^\n]/g, " "))
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""));

describe("no page hands off to the React workspace", () => {
  it("D5a: no code or template of the page service builds a hand-off to the workspace", () => {
    const found = ROOTS.flatMap((root) =>
      [...files(root)].flatMap((file) =>
        code(readFileSync(file, "utf8"))
          .map((line, i) => [line, i + 1] as const)
          .filter(([line]) => HANDOFF.test(line))
          .map(([, n]) => `${relative(PAGES, file)}:${n}`),
      ),
    );
    expect(found).toEqual([]);
  });

  it("D5b: a place with no page of its own opens the GOV.UK Studio on the dataset", () => {
    // Keyed by the dataset, never a case (R102, FC14).
    expect(studioHomeHref("ds-harbour 1")).toBe("/studio?dataset=ds-harbour%201");
    expect(placeHref(undefined, "ds-harbour")).toBe("/studio?dataset=ds-harbour");
    expect(placeHref("/studio/sources", "ds-harbour")).toBe("/studio/sources?dataset=ds-harbour");
  });
});
