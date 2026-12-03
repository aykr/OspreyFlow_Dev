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
// Batch 9: the Reports leaves are the last group of Rules and alerts' one tree (the pack's `sideNav`), its list labelled by the group's name.
const NAV =
  `<nav aria-label="Rules and alerts"><p id="side-nav-group-1">Alerts</p><ul aria-labelledby="side-nav-group-1"><li><a href="/alert-queue?case=c">Open alerts</a></li></ul>` +
  `<p id="side-nav-group-2">Reports</p><ul aria-labelledby="side-nav-group-2"><li><a href="/reports?case=c">Figures</a></li><li><strong aria-current="page">Data feeds</strong></li></ul></nav>`;

describe("the Reports pages' reads", () => {
  it("RR1: reads the places in the main landmark, the place the person is on with no link", () => {
    expect(reportsPlaces(page(NAV))).toEqual([{ text: "Figures", href: "/reports?case=c" }, { text: "Data feeds", href: null }]);
    expect(reportsPlaces(page("<h1>Data feeds</h1>", NAV))).toEqual([]);
    // One name for the landmark on every page of the place: a navigation named otherwise is not read as the places.
    expect(reportsPlaces(page(NAV.replace("Rules and alerts", "Reports")))).toEqual([]);
    // Only the group named Reports: another group's leaves are not the Reports places.
    expect(reportsPlaces(page(NAV.replace(">Reports</p>", ">Alert rules</p>")))).toEqual([]);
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
    expect(rightRefusal(page(`<h1>Page not found</h1><p>That page could not be found.</p>`), "Read data feeds")).toBe(false);
  });

  it("RR4: takes only the not-found page, saying nothing of a right, as not found", () => {
    expect(isNotFound(page(`<h1>Page not found</h1><p>That page could not be found.</p>`))).toBe(true);
    expect(isNotFound(page(`<h1>Case not found</h1><p>This case is not one you can open.</p>`))).toBe(true);
    expect(isNotFound(page(`<h1>Page not found</h1><p>You need the right “Read reports”.</p>`))).toBe(false);
    expect(isNotFound(page(`<h1>Data feeds</h1><p>No pipeline loads into this case's data yet.</p>`))).toBe(false);
  });
});
