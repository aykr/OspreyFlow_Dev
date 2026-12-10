/**
 * The Reports pages' own reads (`test/support/reportsRules.ts`, 0.7.5 batch 4), shown red before they are trusted (rule 15): each planted
 * page is of the shape the Reports pages really write (the places' navigation, the pack's `emptyState` and `problem`, the error page).
 *
 * Which test fails if a read is broken:
 *  - the places read from outside the main landmark, under another name or group, or a current place read as a link -> RR1
 *  - an empty state's words taken without its link, or a sentence that is no empty state      -> RR2
 *  - a refusal that names no right, names another, or is the not-found page, taken as named   -> RR3
 *  - a page that names a right, or a page with another heading, taken as the not-found page    -> RR4
 */
import { describe, expect, it } from "vitest";

import { emptyNext, isNotFound, reportsPlaces, rightRefusal } from "../support/reportsRules.js";

const page = (main: string, outside = ""): string => `<!doctype html><html lang="en"><head><title>t</title></head><body>${outside}<main id="main">${main}</main></body></html>`;
// The case's Reports tab row (owner, 5 December 2026, 14:55: Reports is the case's, no longer the last group of Rules and alerts' tree).
const NAV =
  `<nav class="app-sub-tabs" aria-label="Reports"><ul class="app-sub-tabs__list"><li class="app-sub-tabs__item"><a class="govuk-link" href="/reports?case=c">Figures</a></li>` +
  `<li class="app-sub-tabs__item app-sub-tabs__item--current"><strong aria-current="page">Data feeds</strong></li></ul></nav>`;

describe("the Reports pages' reads", () => {
  it("RR1: reads the places in the main landmark, the place the person is on with no link", () => {
    expect(reportsPlaces(page(NAV))).toEqual([{ text: "Figures", href: "/reports?case=c" }, { text: "Data feeds", href: null }]);
    expect(reportsPlaces(page("<h1>Data feeds</h1>", NAV))).toEqual([]);
    // Only the tab row named Reports: Rules and alerts' tree, or another navigation, is not read as the places.
    expect(reportsPlaces(page(NAV.replace('aria-label="Reports"', 'aria-label="Rules and alerts"')))).toEqual([]);
    expect(reportsPlaces(page(NAV.replace('class="app-sub-tabs"', 'class="app-side-nav"')))).toEqual([]);
    expect(reportsPlaces(page(`<nav aria-label="Period"><ul><li><a href="/x">Last 4 weeks</a></li></ul></nav>`))).toEqual([]);
  });

  it("RR2: finds an empty state's link by its words, and says when it has none", () => {
    const linked = page(`<p class="govuk-body app-empty">No pipeline loads into this case's data yet. <a class="govuk-link" href="/studio?case=c">Load data for this case</a></p>`);
    expect(emptyNext(linked, "No pipeline loads")).toBe("/studio?case=c");
    expect(emptyNext(page(`<p class="govuk-body app-empty">No pipeline loads into this case's data yet.</p>`), "No pipeline loads")).toBeNull();
    // The old page's bare sentence is no empty state at all.
    expect(emptyNext(page(`<p>No pipeline loads into this case's data yet.</p>`), "No pipeline loads")).toBeUndefined();
    expect(emptyNext(linked, "No packs")).toBeUndefined();
  });

  it("RR3: takes a refusal as naming the right only when it names that right and says to ask an administrator", () => {
    const problem = (h: string, p: string): string => page(`<h1>You cannot do this</h1><div class="app-problem" role="alert"><h2>${h}</h2><p>${p}</p></div>`);
    expect(rightRefusal(problem("You need the right “Read data feeds” to see this case's data feeds.", "Ask an administrator to give you the right, then try again."), "Read data feeds")).toBe(true);
    expect(rightRefusal(problem("You need the right “Read reports” to see this.", "Ask an administrator to give you the right, then try again."), "Read data feeds")).toBe(false);
    expect(rightRefusal(problem("You need the right “Read data feeds” to see this.", "Try again later."), "Read data feeds")).toBe(false);
    expect(rightRefusal(page(`<h1>Page not found</h1><p>If you typed the web address, check it is correct.</p>`), "Read data feeds")).toBe(false);
  });

  it("RR4: takes only the not-found page, saying nothing of a right, as not found", () => {
    expect(isNotFound(page(`<h1>Page not found</h1><p>If you typed the web address, check it is correct.</p>`))).toBe(true);
    expect(isNotFound(page(`<h1>Case not found</h1><p>This case is not one you can open.</p>`))).toBe(true);
    expect(isNotFound(page(`<h1>Page not found</h1><p>You need the right “Read reports”.</p>`))).toBe(false);
    expect(isNotFound(page(`<h1>Data feeds</h1><p>No pipeline loads into this case's data yet.</p>`))).toBe(false);
  });
});
