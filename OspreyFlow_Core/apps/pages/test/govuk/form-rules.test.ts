/**
 * The review rules' own check (0.7.5 batch 3, REQ-072; `test/support/formRules.ts`), shown red before it is trusted (rule 15): each
 * planted fault is of the shape these pages really wrote before batch 3 moved them to the pack's components.
 *
 * Which test fails if the check is broken:
 *  - two main buttons in one form, or a button of the product's own class             -> FR1
 *  - radios with no fieldset or legend, a field with no label                         -> FR2
 *  - an internal or tool name on the screen                                           -> FR3
 *  - a page that keeps the rules is passed                                            -> FR4
 *  - a group's error taken as kept when the group shows no message of its own           -> FR5
 */
import { describe, expect, it } from "vitest";

import { checkPageWithGroups, formRuleProblems } from "../support/formRules.js";

const page = (main: string): string => `<!doctype html><html lang="en"><head><title>t</title></head><body><main id="main">${main}</main></body></html>`;
const rules = (main: string): string[] => formRuleProblems(page(main)).map((p) => p.rule);

describe("the review rules' check", () => {
  it("FR1: refuses two main buttons in one form, and a button of the product's own class (the findings page's old Accept)", () => {
    expect(rules(`<form method="post"><button class="govuk-button">Save</button><button class="govuk-button">Save and add</button></form>`)).toEqual(["REQ-002"]);
    expect(rules(`<form method="post"><button type="submit" class="btn">Accept as inferred</button></form>`)).toEqual(["REQ-002"]);
    expect(rules(`<form method="post"><button type="submit" class="btn btn--primary">Mark the words</button></form>`)).toEqual(["REQ-002"]);
    // One main and one secondary in a form is the rule kept.
    expect(rules(`<form method="post"><button class="govuk-button">Save</button><button class="govuk-button govuk-button--secondary">Cancel</button></form>`)).toEqual([]);
  });

  it("FR2: refuses radios outside a fieldset with a legend, and a field with no label (the add form's old file box)", () => {
    expect(rules(`<form><div><input type="radio" id="m1" name="m" value="OFFICIAL"> <label for="m1">OFFICIAL</label></div></form>`)).toEqual(["REQ-005"]);
    expect(rules(`<form><fieldset><input type="checkbox" id="c1" name="c" value="x"><label for="c1">x</label></fieldset></form>`)).toEqual(["REQ-005"]);
    expect(rules(`<form><input type="text" id="q" name="q"></form>`)).toEqual(["REQ-005"]);
    expect(rules(`<form><fieldset><legend>Its marking</legend><input type="radio" id="m1" name="m" value="A"><label for="m1">A</label></fieldset><label for="q">Name</label><input type="text" id="q" name="q"></form>`)).toEqual([]);
  });

  it("FR3: refuses an internal name on the screen, as the pages showed them", () => {
    for (const words of ["Times are in UTC, as the Conduit counts them.", "Light these dates on the graph? No: Lit", "MENTIONED_IN", "Person · msisdn", "added to the case as your own, asserted.", "What the recogniser found", "not one this principal may act on", "An Endpoint", "right_required"]) {
      expect(rules(`<p>${words}</p>`), words).toContain("REQ-058");
    }
    // Hidden words for a screen reader and the words of a script are not on the screen.
    expect(rules(`<p>Times are in UTC.</p><script type="application/json">{"page":"right_required"}</script>`)).toEqual([]);
  });

  it("FR4: passes a page that keeps every rule", () => {
    expect(rules(`<h1>The case's timeline</h1><p>Times are in UTC.</p><form method="get"><label for="f">From</label><input type="text" id="f" name="from"><button class="govuk-button">Show</button></form>`)).toEqual([]);
  });

  it("FR5: a summary's link to a group's first choice is kept only when the group's fieldset shows its own message", async () => {
    const group = (shown: string): string =>
      page(
        `<div class="govuk-error-summary"><div role="alert"><h2>There is a problem</h2><ul><li><a href="#marking">Choose the file's marking</a></li></ul></div></div><h1>Add a file</h1>` +
          `<form method="post"><fieldset class="govuk-fieldset" aria-describedby="marking-error"><legend>Its marking</legend>${shown}` +
          `<input type="radio" id="marking" name="classification" value="OFFICIAL"><label for="marking">OFFICIAL</label></fieldset></form>`,
      );
    await expect(checkPageWithGroups({ url: "/kept", html: group(`<p id="marking-error">Choose the file's marking</p>`) })).resolves.toBeUndefined();
    await expect(checkPageWithGroups({ url: "/planted", html: group("") })).rejects.toThrow(/REQ-008/);
  });
});
