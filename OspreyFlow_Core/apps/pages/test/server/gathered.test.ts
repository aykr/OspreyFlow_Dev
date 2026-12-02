/**
 * The shared lists, gathered (0.7.5 foundation, slices L1 and L2): each later batch adds its pages in files of its own, and no two
 * batches edit the same file. Beside each list's base file is a folder of batch files, read after it:
 *  - the page table: `server/pageList.ts`'s list, then every module in `server/pages.d/` (`server/allPages.ts`);
 *  - the GOV.UK tree's routes: `tree-govuk/routes.yaml`, then `tree-govuk/routes.d/*.yaml`;
 *  - the function ids a page may name: `FUNCTIONS.yaml`, then `functions.d/*.yaml`.
 *
 * Which test fails if the gathering is broken (rule 15):
 *  - a batch file's entries not read                                                     -> L2a, L1a
 *  - an entry given twice, in the base and a batch file or in two batch files, accepted   -> L2b
 *  - a missing batch folder taken for an error                                           -> L2c
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { gatherPages } from "../../server/allPages.js";
import { GatheredListError } from "../../server/gathered.js";
import { functionIdsFromFile } from "../../server/pages.js";
import { servedRoutes } from "../../server/places.js";

const made: string[] = [];
afterEach(() => {
  while (made.length > 0) rmSync(made.pop() as string, { recursive: true, force: true });
});

function tree(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "gathered-"));
  made.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

describe("the shared lists, gathered from each batch's own file", () => {
  it("L2a: the routes and the function ids of a batch's file are read after the base file's", () => {
    const dir = tree({
      "routes.yaml": "routes:\n  - /cases\n",
      "routes.d/studio.yaml": "routes:\n  - /studio/sources\n",
      "routes.d/rules.yaml": "routes:\n  - /rules\n",
      "FUNCTIONS.yaml": "functions:\n  - id: case-list\n",
      "functions.d/rules.yaml": "functions:\n  - id: rule-list\n",
    });
    expect([...servedRoutes(dir)].sort()).toEqual(["/cases", "/rules", "/studio/sources"]);
    expect([...functionIdsFromFile(join(dir, "FUNCTIONS.yaml"))].sort()).toEqual(["case-list", "rule-list"]);
  });

  it("L2b: an entry given twice is refused, naming both files", () => {
    const twice = tree({ "routes.yaml": "routes:\n  - /cases\n", "routes.d/cases.yaml": "routes:\n  - /cases\n" });
    expect(() => servedRoutes(twice)).toThrow(GatheredListError);
    expect(() => servedRoutes(twice)).toThrow(/\/cases is given in routes\.yaml and in routes\.d\/cases\.yaml/);
    const batches = tree({ "FUNCTIONS.yaml": "functions:\n  - id: a\n", "functions.d/one.yaml": "functions:\n  - id: b\n", "functions.d/two.yaml": "functions:\n  - id: b\n" });
    expect(() => functionIdsFromFile(join(batches, "FUNCTIONS.yaml"))).toThrow(/b is given in functions\.d\/one\.yaml and in functions\.d\/two\.yaml/);
  });

  it("L2c: no batch folder is no batch files", () => {
    const dir = tree({ "routes.yaml": "routes:\n  - /cases\n" });
    expect([...servedRoutes(dir)]).toEqual(["/cases"]);
  });

  it("L1a: a page module in a batch's file is added to the page table", async () => {
    const dir = tree({
      "studio.ts": `export const pages = [{ id: "studio-x", path: "/studio/x", methods: ["GET"], trees: ["govuk"], handler: () => undefined }];`,
      "notes.md": "not a module",
    });
    const pages = await gatherPages(dir);
    expect(pages.map((p) => p.path)).toEqual(["/studio/x"]);
    expect(await gatherPages(join(dir, "absent"))).toEqual([]);
  });
});
