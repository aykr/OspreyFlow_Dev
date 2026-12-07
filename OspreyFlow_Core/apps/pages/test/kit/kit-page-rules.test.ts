/**
 * The kit's every-page check (0.7.5 foundation, slice S5): the rows that hold on every page, checked from what the page served.
 * A batch calls `checkPage(page)` once per page; it runs the accessibility check and these rules.
 *
 * Which test fails if a rule is broken (rule 15, a planted page of the shape each rule refuses):
 *  - REQ-010 no main heading, or two                                                         -> S5a
 *  - REQ-006 a select of fewer than seven choices                                            -> S5b
 *  - REQ-009 monospace text not marked as a raw value                                        -> S5c
 *  - REQ-008 an error summary link to a field with no message of its own, or the reverse     -> S5d
 *  - REQ-062 the product's name in the page title or the header                              -> S5e
 *  - a clean page, and the raw value marked as one, refused                                  -> S5f
 *  - REQ-020 an action's result not announced                                                -> S5g
 */
import { describe, expect, it } from "vitest";

import { announced, pageRuleProblems } from "./pageRules.js";

const page = (main: string, options: { title?: string; header?: string } = {}): string =>
  `<!DOCTYPE html><html lang="en"><head><title>${options.title ?? "Cases · Port intelligence"}</title></head><body>` +
  `<header>${options.header ?? "Port intelligence"}</header><main id="main">${main}</main></body></html>`;

const rules = (html: string): string[] => pageRuleProblems(html).map((p) => p.rule);

describe("the kit's every-page check", () => {
  it("S5a: REQ-010, one main heading", () => {
    expect(rules(page("<p>No heading</p>"))).toContain("REQ-010");
    expect(rules(page("<h1>One</h1><h1>Two</h1>"))).toContain("REQ-010");
  });

  it("S5b: REQ-006, a short list of choices is radios, not a select", () => {
    const options = (n: number): string => Array.from({ length: n }, (_, i) => `<option value="${i}">Choice ${i}</option>`).join("");
    expect(rules(page(`<h1>Form</h1><label for="s">Pick</label><select id="s" name="s">${options(3)}</select>`))).toContain("REQ-006");
    expect(rules(page(`<h1>Form</h1><label for="s">Pick</label><select id="s" name="s">${options(8)}</select>`))).not.toContain("REQ-006");
    // B2 FC13 (Admin › Menu's grid of levels): a short choice in a table's cell is allowed, its row and column saying it; one outside
    // a cell, even beside a table, is not.
    const grid = (where: string): string => `<h1>Menu</h1><table><tbody><tr><th>Board</th>${where === "in" ? `<td><label for="g">Board for Lead</label><select id="g" name="g">${options(2)}</select></td>` : "<td>Work</td>"}</tr></tbody></table>${where === "out" ? `<label for="g">Board</label><select id="g" name="g">${options(2)}</select>` : ""}`;
    expect(rules(page(grid("in")))).not.toContain("REQ-006");
    expect(rules(page(grid("out")))).toContain("REQ-006");
  });

  it("S5c: REQ-009, no monospace text unless it is a raw value marked as one", () => {
    expect(rules(page("<h1>Case</h1><p>Opened <code>2 March</code></p>"))).toContain("REQ-009");
    expect(rules(page(`<h1>Case</h1><p style="font-family: monospace">Quay watch</p>`))).toContain("REQ-009");
    expect(rules(page(`<h1>Case</h1><p>Key <code data-raw>a1b2c3</code></p>`))).not.toContain("REQ-009");
  });

  it("S5d: REQ-008, each error in the summary marks its field with the field's own message, and the reverse", () => {
    const summary = `<div role="alert"><h2>There is a problem</h2><ul><li><a href="#name">Enter a name</a></li></ul></div>`;
    const marked = `<label for="name">Name</label><p id="name-error">Enter a name</p><input id="name" name="name" aria-describedby="name-error">`;
    const unmarked = `<label for="name">Name</label><input id="name" name="name">`;
    expect(rules(page(`<h1>Form</h1>${summary}${unmarked}`))).toContain("REQ-008");
    expect(rules(page(`<h1>Form</h1>${marked}`))).toContain("REQ-008");
    expect(rules(page(`<h1>Form</h1>${summary}${marked}`))).not.toContain("REQ-008");
  });

  it("S5d2: REQ-008 for radios, as GOV.UK Frontend draws them: the message is named by the fieldset that holds the first radio (batch 1)", () => {
    // The pack's `radios` (govukRadios) puts `aria-describedby` on the fieldset, and the summary links to the first radio's id.
    const summary = `<div class="govuk-error-summary"><h2>There is a problem</h2><ul><li><a href="#pole_class">Choose the class</a></li></ul></div>`;
    const radios = (described: string, message: string) =>
      `<div class="govuk-form-group"><fieldset class="govuk-fieldset"${described}><legend class="govuk-fieldset__legend">Class</legend><div id="pole_class-hint" class="govuk-hint">Which kind</div>${message}<div class="govuk-radios" data-module="govuk-radios"><div class="govuk-radios__item"><input class="govuk-radios__input" id="pole_class" name="pole_class" type="radio" value="person"><label class="govuk-label govuk-radios__label" for="pole_class">Person</label></div><div class="govuk-radios__item"><input class="govuk-radios__input" id="pole_class-2" name="pole_class" type="radio" value="object"><label class="govuk-label govuk-radios__label" for="pole_class-2">Object</label></div></div></fieldset></div>`;
    const message = `<p id="pole_class-error" class="govuk-error-message"><span class="govuk-visually-hidden">Error:</span> Choose the class</p>`;
    expect(rules(page(`<h1>Form</h1>${summary}${radios(` aria-describedby="pole_class-hint pole_class-error"`, message)}`))).not.toContain("REQ-008");
    // The fieldset names only its hint, so the radios show no message of their own: still refused.
    expect(rules(page(`<h1>Form</h1>${summary}${radios(` aria-describedby="pole_class-hint"`, "")}`))).toContain("REQ-008");
  });

  it("S5e: REQ-062, the product's name in neither the title nor the header", () => {
    expect(rules(page("<h1>Cases</h1>", { title: "Cases · OspreyFlow" }))).toContain("REQ-062");
    expect(rules(page("<h1>Cases</h1>", { header: "OspreyFlow" }))).toContain("REQ-062");
  });

  it("S5f: a clean page passes", () => {
    expect(rules(page("<h1>Cases</h1><p>Two cases are open to you.</p>"))).toEqual([]);
  });

  it("S5g: REQ-020, the result of an action is announced", () => {
    expect(announced(page(`<h1>Board</h1><div role="alert"><p>The board was saved</p></div>`))).toBe("The board was saved");
    expect(announced(page(`<h1>Board</h1><p aria-live="polite">Saved</p>`))).toBe("Saved");
    expect(announced(page(`<h1>Board</h1><p>The board was saved</p>`))).toBe("");
  });
});
