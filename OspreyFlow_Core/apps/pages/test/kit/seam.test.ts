/**
 * The design-system seam's check (0.7.5 foundation, slice S2): no page template names a design system's class or file; only the
 * pack does. It covers the pack-neutral pages, `apps/pages/views/`, where each batch moves its pages as it converts them (the
 * owner's ruling of 1 December: `tree-govuk/` shrinks to nothing). It also refuses, in a page, the raw controls the components
 * supply (REQ-001 and REQ-011: one template per repeated component): a button, a visible input, a select, a textarea, a table.
 *
 * Which test fails if the check is broken (rule 15, planted templates of the shapes a page really writes):
 *  - a GOV.UK class in a class attribute, alone or among others                    -> S2a
 *  - a GOV.UK Frontend template imported by its path                                 -> S2b
 *  - a raw button, a visible input, a select, a textarea or a table                 -> S2c
 *  - a hidden input, a component import and plain HTML refused                       -> S2d
 *  - the real views folder breaking the rule                                         -> S2e
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { VIEWS_DIR, seamProblems } from "../../scripts/packSeam.mjs";

const made: string[] = [];
afterEach(() => {
  while (made.length > 0) rmSync(made.pop() as string, { recursive: true, force: true });
});

function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "seam-"));
  made.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

const rules = (dir: string): string[] => (seamProblems(dir) as { file: string; rule: string }[]).map((p) => `${p.file}: ${p.rule}`);

describe("the seam check", () => {
  it("S2a: refuses a GOV.UK class, alone or among others", () => {
    const dir = folder({
      "a.njk": `<p class="govuk-body">Hello</p>`,
      "b/c.njk": `<div class="app-thing  govuk-!-margin-top-4">x</div>`,
    });
    expect(rules(dir)).toEqual(["a.njk: names a design system's class (govuk-body)", "b/c.njk: names a design system's class (govuk-!-margin-top-4)"]);
  });

  it("S2b: refuses a GOV.UK Frontend template imported by its path", () => {
    const dir = folder({ "a.njk": `{% from "govuk/components/button/macro.njk" import govukButton %}{{ govukButton({ text: "Go" }) }}` });
    expect(rules(dir)).toContain("a.njk: names a design system's file (govuk/components/button/macro.njk)");
  });

  it("S2c: refuses the raw controls the components supply", () => {
    const dir = folder({
      "a.njk": `<form method="post"><button type="submit">Go</button><input type="text" name="q"><select name="s"></select><textarea name="t"></textarea></form><table></table><input name="bare">`,
    });
    expect(rules(dir)).toEqual([
      "a.njk: writes a raw <button> (use the button component)",
      "a.njk: writes a raw <input> (use a field component)",
      "a.njk: writes a raw <select> (use the select or radios component)",
      "a.njk: writes a raw <textarea> (use the textarea component)",
      "a.njk: writes a raw <table> (use the table component)",
      "a.njk: writes a raw <input> (use a field component)",
    ]);
  });

  it("S2d: passes a hidden input, a component import and plain HTML", () => {
    const dir = folder({
      "a.njk": `{% from "ui/button.njk" import button %}<h1>Cases</h1><p>Text <a href="/x">a link</a></p><form method="post"><input type="hidden" name="_csrf" value="{{ csrfToken }}">{{ button({ text: "Save" }) }}</form>`,
    });
    expect(rules(dir)).toEqual([]);
  });

  it("S2e: the real views folder keeps the rule", () => {
    expect(rules(VIEWS_DIR)).toEqual([]);
  });
});
