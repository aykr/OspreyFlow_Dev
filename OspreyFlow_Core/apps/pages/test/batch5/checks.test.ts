/**
 * Batch 5's own checks shown red (rule 15): each planted fault takes the shape a page on the pack really serves (GOV.UK Frontend's own
 * markup, or the tree's old raw markup it replaces), and each passing case is the pack's markup for the same thing.
 *
 * Which test fails if a check is broken:
 *  - REQ-002 a raw button, a form of grey buttons alone, two green buttons in one form                    -> CK1
 *  - REQ-074 a raw checkbox, or a GOV.UK-classed one outside a GOV.UK group                               -> CK2
 *  - REQ-012 a link or button with no words; REQ-003 a disabled GOV.UK button                            -> CK3
 *  - markup drawn as words (Themes' link lists, before `fieldGroup` marked its html safe)                -> CK4
 *  - the fact readers reading the wrong field, row or banner                                              -> CK5
 */
import { describe, expect, it } from "vitest";

import { buttonProblems, checkboxProblems, escapedMarkup, labelProblems } from "./support/controls.js";
import { bannerWords, buttonsIn, choicesOf, errorSummaryOf, fieldError, fieldOf, rowsIn } from "./support/read.js";
import { rightRefusalProblems } from "./support/refusal.js";

const page = (body: string): string => `<!DOCTYPE html><html lang="en"><head><title>t</title></head><body><main>${body}</main></body></html>`;
const green = `<button type="submit" class="govuk-button" data-module="govuk-button">Save</button>`;
const grey = `<button type="submit" class="govuk-button govuk-button--secondary" data-module="govuk-button">Cancel</button>`;
const red = `<button type="submit" class="govuk-button govuk-button--warning" data-module="govuk-button">Remove</button>`;

describe("batch 5's checks", () => {
  it("CK1 (REQ-002): a raw button, a page of grey forms alone, two greys together and two greens are each found; a main action passes", () => {
    expect(buttonProblems(page(`<form><button type="submit" class="btn">Save</button></form>`))).toEqual(['"Save" is not a GOV.UK button', "a page whose forms have no main action: Save"]);
    expect(buttonProblems(page(`<form>${grey}</form>`))).toEqual(["a page whose forms have no main action: Cancel"]);
    expect(buttonProblems(page(`<form>${grey}${grey}</form><form>${green}</form>`))).toEqual(["a form with no main action: Cancel, Cancel"]);
    expect(buttonProblems(page(`<form>${green}${green}</form>`))).toEqual(["a form with 2 main actions: Save, Save"]);
    expect(buttonProblems(page(`<form>${green}${grey}</form>`))).toEqual([]);
    expect(buttonProblems(page(`<form>${red}</form>`))).toEqual([]);
    // A lone grey form is a secondary action of the page (a row's Test connection, a check's Cancel it) beside a main one.
    expect(buttonProblems(page(`<form>${green}</form><table><tbody><tr><td><form>${grey}</form></td></tr></tbody></table><form>${grey}</form>`))).toEqual([]);
    // A list whose only forms are its rows' own actions needs no green button; the same grey form outside the table is found.
    expect(buttonProblems(page(`<table><tbody><tr><td><form>${grey}</form></td></tr></tbody></table>`))).toEqual([]);
  });

  it("CK2 (REQ-074): a raw checkbox, or one outside a GOV.UK group, is found; GOV.UK's passes", () => {
    expect(checkboxProblems(page(`<input type="checkbox" name="rights" value="a">`))).toEqual(['the checkbox "rights" is not a GOV.UK checkbox']);
    expect(checkboxProblems(page(`<input class="govuk-checkboxes__input" type="checkbox" name="rights" value="a">`))).toEqual(['the checkbox "rights" is not a GOV.UK checkbox']);
    expect(checkboxProblems(page(`<div class="govuk-checkboxes"><div class="govuk-checkboxes__item"><input class="govuk-checkboxes__input" id="r" name="rights" type="checkbox" value="a"><label class="govuk-label govuk-checkboxes__label" for="r">A</label></div></div>`))).toEqual([]);
  });

  it("CK3 (REQ-012, REQ-003): a control of a symbol alone, and a disabled button, are found; words pass", () => {
    expect(labelProblems(page(`<a href="/x">×</a><button class="govuk-button">✎</button>`))).toEqual(['a a with no visible words ("×")', 'a button with no visible words ("✎")']);
    expect(labelProblems(page(`<button type="submit" disabled aria-disabled="true" class="govuk-button" data-module="govuk-button">Save</button>`))).toEqual(['the button "Save" is drawn disabled']);
    expect(labelProblems(page(`<a href="/x">Remove Alex</a>${green}`))).toEqual([]);
  });

  it("CK4: markup a component escaped is found; the same markup drawn passes", () => {
    expect(escapedMarkup(page(`<fieldset>&lt;input class="govuk-input" id="header_links-1-text"&gt;</fieldset>`))).toEqual(['markup drawn as words: "<input class="govuk-input" id="header_links-1-"']);
    expect(escapedMarkup(page(`<fieldset><input class="govuk-input" id="header_links-1-text" name="header_links-1-text" type="text"></fieldset>`))).toEqual([]);
  });

  it("CK5: the fact readers read the pack's markup, and only the field, table, banner and summary asked for", () => {
    const served = page(
      `<div class="govuk-notification-banner govuk-notification-banner--success" role="alert"><div class="govuk-notification-banner__header"><h2 class="govuk-notification-banner__title">Success</h2></div><div class="govuk-notification-banner__content">Saved.</div></div>` +
        `<div class="govuk-error-summary"><div role="alert"><h2 class="govuk-error-summary__title">There is a problem</h2><div class="govuk-error-summary__body"><ul class="govuk-list govuk-error-summary__list"><li><a href="#name">Enter a name</a></li></ul></div></div></div>` +
        `<div class="govuk-form-group govuk-form-group--error"><label class="govuk-label" for="name">Name</label><p id="name-error" class="govuk-error-message"><span class="govuk-visually-hidden">Error:</span> Enter a name</p><input class="govuk-input" id="name" name="name" type="text" value="Alex" aria-describedby="name-error"></div>` +
        `<input class="govuk-radios__input" id="p" name="phase" type="radio" value="beta" checked><label for="p">Beta</label><input class="govuk-radios__input" id="p-2" name="phase" type="radio" value="live"><label for="p-2">Live</label>` +
        `<table class="govuk-table"><caption>First</caption><tbody class="govuk-table__body"><tr class="govuk-table__row"><th class="govuk-table__header">a</th><td class="govuk-table__cell">1</td></tr></tbody></table>` +
        `<table class="govuk-table"><caption>Second</caption><tbody><tr><td>b</td></tr></tbody></table>${red}`,
    );
    expect(bannerWords(served)).toEqual(["Saved."]);
    expect(errorSummaryOf(served)).toEqual({ title: "There is a problem", items: [{ words: "Enter a name", href: "#name" }] });
    expect(fieldError(served, "name")).toBe("Enter a name");
    expect(fieldOf(served, "name")).toEqual({ name: "name", value: "Alex", label: "Name", type: "text" });
    expect(fieldOf(served, "nothing")).toBeNull();
    expect(choicesOf(served, "phase")).toEqual([{ value: "beta", label: "Beta", checked: true, disabled: false }, { value: "live", label: "Live", checked: false, disabled: false }]);
    expect(rowsIn(served)).toEqual([["a", "1"]]);
    expect(rowsIn(served, "Second")).toEqual([["b"]]);
    expect(buttonsIn(served)).toEqual([{ words: "Remove", kind: "warning" }]);
    expect(errorSummaryOf(page("<p>Fine</p>"))).toBeNull();
  });

  it("CK6: the right's refusal reader finds a 404, an unnamed or other right, a drawn side navigation, and the 404 page's words", () => {
    const good = { status: 403, text: "<h1>Admin: Datasets</h1><p>You need the right Administer system to open Admin: Datasets.</p>" };
    expect(rightRefusalProblems(good, "administer_system")).toEqual([]);
    expect(rightRefusalProblems({ ...good, status: 404 }, "administer_system")).toEqual(["answered 404, not 403"]);
    expect(rightRefusalProblems(good, "manage_people")).toEqual(["does not name the right Manage people"]);
    expect(rightRefusalProblems({ ...good, text: `${good.text}<nav class="admin-nav"></nav>` }, "administer_system")).toEqual(["draws the side navigation"]);
    expect(rightRefusalProblems({ status: 404, text: "<h1>Page not found</h1>" }, "administer_system")).toEqual(["answered 404, not 403", "does not name the right Administer system", 'says "Page not found"']);
  });
});
