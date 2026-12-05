/**
 * Home through the pack (0.7.5 foundation, slice H2; REQ-060, REQ-061, REQ-040, REQ-050), run with the kit against recorded answers.
 *
 * Which test fails if it is broken (rule 12):
 *  - Home breaks an every-page rule, or is inaccessible, or shows a replaced word         -> H2a
 *  - a tile missing for a place the rights open, or one offered for a place they do not    -> H2b
 *  - no cases and no next step for a person who may start one; a next step offered to one
 *    who may not                                                                            -> H2c
 *  - "Needs you" not said in the glossary's words, or its items not drawn                  -> H2d
 *  - the page drawn from a template that names a design system's class (views/home.njk)    -> seam.test.ts S2e
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "./page.js";
import type { Recording } from "./page.js";
import { checkPage } from "./pageRules.js";

afterEach(closeAll);

const withRights = (rights: string[]): Recording => {
  const home = recording("home");
  return { ...home, answers: home.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights } } : a)) };
};
const tileLinks = (html: string): [string, string | null][] =>
  Array.from(new JSDOM(html).window.document.querySelectorAll("main section[aria-labelledby^='tile-'] h2"))
    .map((h): [string, string | null] => [(h.textContent ?? "").trim(), h.querySelector("a")?.getAttribute("href") ?? null])
    // The places' tiles: Needs you is a card of its own (R79 ruling 6), H2d's.
    .filter(([name]) => name !== "Needs you");

describe("Home, through the pack", () => {
  it("H2a: Home keeps every every-page rule", async () => {
    await checkPage(await openPage("/", { recording: "home" }));
  });

  it("H2b: one tile per place the person's rights open, each its task name and a link", async () => {
    const page = await openPage("/", { recording: "home" });
    expect(tileLinks(page.html)).toEqual([["Analyse networks", "/cases"]]);
  });

  it("H2c: with no cases, the next step is offered only to a person who may start a case", async () => {
    const may = await openPage("/", { recording: withRights(["investigate", "create_case"]) });
    expect(may.html).toMatch(/No cases to show yet\.\s*<a[^>]*href="\/cases\?new=1"[^>]*>Start a case<\/a>/);
    const mayNot = await openPage("/", { recording: "home" });
    expect(new JSDOM(mayNot.html).window.document.querySelector("main")?.textContent ?? "").toContain("No cases to show yet.");
    expect(mayNot.html).not.toContain("/cases?new=1");
  });

  it("H2d: Needs you, in the glossary's words, with what waits", async () => {
    const page = await openPage("/", { recording: "home" });
    // A card of the tiles' grid, after the places' (R79 ruling 6: Home as the sketch draws it).
    expect(page.html).toMatch(/<h2 class="govuk-heading-m" id="tile-\d+">Needs you<\/h2>/);
    // In the page's own `<main>`, not anywhere the frame could say it (rule 15).
    expect(new JSDOM(page.html).window.document.querySelector("main")?.textContent ?? "").toContain("Harbour records");
  });
});
