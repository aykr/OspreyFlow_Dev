/**
 * One glossary governs the words on screen (0.7.5 foundation, slice H1; REQ-050, REQ-051). The glossary is `apps/pages/glossary/`,
 * one file per batch (no two batches edit the same file): each term, what it means, and the words it replaces. The places carry
 * task names (the owner's words until research answers: "Analyse networks", "Load data", "Rules and alerts"); "Pipeline" stays the
 * word inside the Studio.
 *
 * Which test fails if it is broken (rule 12):
 *  - a term given twice, in one file or two                                       -> G1a
 *  - a place named on screen by a word that is not a glossary term                 -> G1b
 *  - a page showing a word the glossary replaces (REQ-050), and not caught         -> G1c
 *  - the frame's places not carrying the task names                                -> G1d
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { PLACE_NAME } from "@ospreyflow/glass-shared";

import { GLOSSARY_DIR, GlossaryError, loadGlossary } from "../../server/glossary.js";
import { closeAll, openPage } from "./page.js";
import { pageRuleProblems } from "./pageRules.js";

afterEach(closeAll);
const made: string[] = [];
afterEach(() => {
  while (made.length > 0) rmSync(made.pop() as string, { recursive: true, force: true });
});

const shell = (main: string): string =>
  `<!DOCTYPE html><html lang="en"><head><title>Cases · Port intelligence</title></head><body><header>Port intelligence</header><main id="main"><h1>Cases</h1>${main}</main></body></html>`;

describe("the glossary", () => {
  it("G1a: loads each batch's file, and refuses a term given twice, naming both files", () => {
    const glossary = loadGlossary(GLOSSARY_DIR);
    expect(glossary.terms.get("Analyse networks")?.means).toBeTruthy();
    const dir = mkdtempSync(join(tmpdir(), "glossary-"));
    made.push(dir);
    writeFileSync(join(dir, "a.json"), JSON.stringify({ terms: [{ term: "Case", means: "A piece of work." }] }));
    writeFileSync(join(dir, "b.json"), JSON.stringify({ terms: [{ term: "Case", means: "Again." }] }));
    expect(() => loadGlossary(dir)).toThrow(GlossaryError);
    expect(() => loadGlossary(dir)).toThrow(/Case is given in a\.json and in b\.json/);
  });

  it("G1b: every place is named on screen by a glossary term, and by none of the words it replaces", () => {
    const glossary = loadGlossary(GLOSSARY_DIR);
    for (const name of Object.values(PLACE_NAME)) {
      expect(glossary.terms.has(name), `${name} is not a glossary term`).toBe(true);
      expect(glossary.replaced.has(name), `${name} is a replaced word`).toBe(false);
    }
    expect(Object.values(PLACE_NAME)).toEqual(expect.arrayContaining(["Analyse networks", "Load data", "Rules and alerts"]));
  });

  it("G1c: REQ-050, a page that shows a word the glossary replaces is flagged, naming the term to use", () => {
    expect(pageRuleProblems(shell("<p>Open the case in The Glass.</p>"))).toContainEqual({ rule: "REQ-050", detail: '"The Glass": say "Analyse networks"' });
    expect(pageRuleProblems(shell("<p>Open the case to analyse its network.</p>")).map((p) => p.rule)).not.toContain("REQ-050");
  });

  it("G1d: the frame's places carry the task names", async () => {
    const page = await openPage("/", { recording: "home" });
    expect(page.html).toMatch(/<nav[^>]*aria-label="Places"[\s\S]*Analyse networks[\s\S]*<\/nav>/);
  });
});
