/**
 * The boards pages' templates move from `tree-govuk/` to `views/`, on the pack's components (0.7.5 batch 3; the owner's ruling of
 * 1 December 2026 that `tree-govuk/` shrinks to nothing, and the seam check S2 that covers `views/`). Each template moves in a slice of
 * its own; each case below is that slice's.
 *
 * Which test fails if this is broken (rule 15): a boards template left in `tree-govuk/`, or one in `views/` that names a design system's
 * class or writes a raw control -> the template's own case (the seam check itself is shown red in `test/kit/seam.test.ts`).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { VIEWS_DIR, seamProblems } from "../../scripts/packSeam.mjs";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Where a template is, and what the seam check finds in it there. */
function placed(name: string): { views: boolean; tree: boolean; problems: string[] } {
  return {
    views: existsSync(join(VIEWS_DIR, name)),
    tree: existsSync(join(PAGES_DIR, "tree-govuk", name)),
    problems: (seamProblems(VIEWS_DIR) as { file: string; rule: string }[]).filter((p) => p.file === name).map((p) => p.rule),
  };
}

/** The boards page's own template, the shell that includes each part: in `views/` once moved (M6), in `tree-govuk/` before. */
function shell(): string {
  const moved = join(VIEWS_DIR, "boards.njk");
  return readFileSync(existsSync(moved) ? moved : join(PAGES_DIR, "tree-govuk", "boards.njk"), "utf8");
}

describe("the boards templates are in views/, on the pack's components", () => {
  it("M1: the board's picture", () => {
    expect(placed("board-picture.njk")).toEqual({ views: true, tree: false, problems: [] });
  });

  it("M2: the case's list of boards (its table, its empty state, the new-board form and the delete's banner)", () => {
    expect(placed("boards/list.njk")).toEqual({ views: true, tree: false, problems: [] });
  });

  it("M3: the pages that ask before a write, the choice of type, and the refusals", () => {
    expect(placed("boards/pages.njk")).toEqual({ views: true, tree: false, problems: [] });
  });

  it("M4: the drawing forms and a drawn item's picture page, drawn by the boards page from views/", () => {
    expect(placed("boards/forms.njk")).toEqual({ views: true, tree: false, problems: [] });
    // Drawn from there: the boards page includes it, and writes no drawing field of its own.
    const tree = shell();
    expect(tree).toContain('{% include "boards/forms.njk" %}');
    expect(tree).not.toMatch(/macro drawField|govuk-file-upload/);
  });

  it("M5: one board's page, drawn by the boards page from views/", () => {
    expect(placed("boards/board.njk")).toEqual({ views: true, tree: false, problems: [] });
    const tree = shell();
    expect(tree).toContain('{% include "boards/board.njk" %}');
    // None of the board's own parts is drawn there: its tables, its suggestions, the reader's own items.
    expect(tree).not.toMatch(/view\.drawn|view\.loaded|matches\.suggestions|view\.draw\.mine/);
  });

  it("M6: the boards page itself is in views/; the promotion sheet alone stays in tree-govuk/, for want of a disabled box in the pack", () => {
    expect(placed("boards.njk")).toEqual({ views: true, tree: false, problems: [] });
    // The sheet shows an item that cannot go as a disabled box with its reason (the owner's standing (a) on GG4f3's draft, BD87);
    // the pack's checkboxes take no `disabled`, and `packages/` is not this batch's to change, so the sheet waits for the pack.
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "boards", "promote.njk"))).toBe(true);
    expect(readFileSync(join(PAGES_DIR, "tree-govuk", "boards", "promote.njk"), "utf8")).toMatch(/\sdisabled\b/);
    expect(shell()).toContain('{% include "boards/promote.njk" %}');
  });
});
