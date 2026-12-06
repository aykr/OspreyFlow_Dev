/**
 * Batch 8 (0.7.5; the owner's ruling R50 C, the words only; slices B8W, so that B8C stays "Draw your graph"'s): the drawing boards
 * are "Whiteboards" on screen, and the glossary says so (`glossary/0.7.5-batch8.json`), so the kit's every-page check (REQ-050) flags "drawing board" wherever a page still shows it. The
 * "Draw your graph" button on the graph page is the batch's builder's, not this slice's.
 *
 * Not renamed: `places.json`'s section "Drawing board" (`packages/glass-shared/src/shell/`), which no page shows (the Conduit's
 * place-routes test reads that table), and the boards' route id `drawing-boards` (FUNCTIONS.yaml), which is never on screen.
 *
 * Which test fails if it is broken (rule 12):
 *  - the boards' page or its table still titled "Drawing boards"                                        -> B8W1
 *  - the case's list of parts, or its saved views' part, still saying drawing boards                     -> B8W2
 *  - no glossary entry, or one that does not replace the old words, so a page saying them passes          -> B8W3
 *  - any words module of the pages still saying drawing board                                            -> B8W4
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loadGlossary } from "../../server/glossary.js";
import { ADMIN_OPERATIONS_WORDS } from "../../server/views/adminOperationsWords.js";
import { BOARDS_WORDS } from "../../server/views/boardsWords.js";
import { casePartLinks } from "../../server/views/casePartsWords.js";
import { VIEWS_WORDS } from "../../server/views/caseViewsWords.js";
import { CASES_WORDS } from "../../server/views/casesWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage, pageRuleProblems } from "../kit/pageRules.js";

afterEach(closeAll);
vi.setConfig({ testTimeout: 30_000 });

const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("Whiteboards (R50 C, words only)", () => {
  it("B8W1: the boards' page is titled Whiteboards, its heading and its table's caption", async () => {
    const page = await openPage("/cases/boards?case=c-quay", { recording: "batch8-boards" });
    const d = new JSDOM(page.html).window.document;
    // FE1 (the owner's ruling (b)): the case's name is the view's h1; the page's own name its h2, after the case's header.
    expect(words(d.querySelector("main .app-case-header ~ h2"))).toBe("Whiteboards in this case");
    expect(d.title.startsWith("Whiteboards in this case")).toBe(true);
    expect(page.text).not.toMatch(/drawing board/i);
    await checkPage(page);
  });

  it("B8W2: the case's parts list and its saved views' part say whiteboards", () => {
    expect(casePartLinks("c-quay", new Set(["/cases/boards"])).flatMap((g) => g.links)).toEqual([expect.objectContaining({ href: "/cases/boards?case=c-quay", text: "Whiteboards in this case" })]);
    expect(CASES_WORDS.boards).toBe("Whiteboards in this case");
    expect(VIEWS_WORDS.boards).toBe("Whiteboards are not listed here.");
    expect(VIEWS_WORDS.boardsLink).toBe("See this case's whiteboards");
    expect(BOARDS_WORDS.newTitle).toBe("New whiteboard");
  });

  it("B8W3: the glossary's Whiteboard replaces drawing board, so a page still saying it is flagged", () => {
    const glossary = loadGlossary();
    expect(glossary.terms.get("Whiteboard")?.file).toBe("0.7.5-batch8.json");
    for (const old of ["drawing board", "drawing boards", "Drawing board", "Drawing boards"]) expect(glossary.replaced.get(old), old).toBe("Whiteboard");
    const page = `<!DOCTYPE html><html lang="en"><head><title>Boards</title></head><body><main><h1>Drawing boards in this case</h1></main></body></html>`;
    expect(pageRuleProblems(page).map((p) => p.rule)).toContain("REQ-050");
  });

  it("B8W4: no words module of the boards, the case or Admin's operations says drawing board", () => {
    for (const [name, module] of Object.entries({ BOARDS_WORDS, CASES_WORDS, VIEWS_WORDS, ADMIN_OPERATIONS_WORDS })) {
      const said = JSON.stringify(module, (_key, value: unknown) => (typeof value === "function" ? String((value as () => unknown).toString()) : value));
      expect(said, name).not.toMatch(/drawing board/i);
    }
  });
});
