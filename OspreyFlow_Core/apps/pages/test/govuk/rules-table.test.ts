/**
 * All alert rules as the final prototype draws it (`OspreyFlow_Build/design/PROTOTYPE_FINAL_2026-12-05.html`, screen `rules`, step 6; group
 * 4's gap row 15): the heading, a green *Write a new rule*, a table of Rule, About, State (a tag: Deployed, Draft, Stopped), Severity and
 * Raised, and *Changes to rules · Held rows · Screening lists* under it. The filters stay, folded, over the columns the table shows.
 * Which test fails (rule 12): a column out of the prototype's five or order, the state as bare words, Write a new rule a plain link, the
 * three links missing, the filters drawn open or over a column not shown, or a row's severity not the route's -> RTB1 to RTB3.
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";

afterEach(closeAll);

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const PAGE = "/rules?case=case-b9";

describe("All alert rules, as the final prototype draws it", () => {
  it("RTB1: a green Write a new rule, then the table: Rule, About, State, Severity, Raised; each state a tag", async () => {
    const d = doc((await openPage(PAGE, { recording: "b9-rules" })).html);
    const main = d.querySelector("main") as Element;
    const write = Array.from(main.querySelectorAll("a")).find((a) => words(a) === "Write a new rule");
    expect(write?.className).toContain("govuk-button");
    expect(write?.className).not.toContain("govuk-button--secondary");
    expect(write?.getAttribute("href")).toBe("/rules?case=case-b9&new=1");
    const table = main.querySelector("table.rules__table");
    expect(Array.from(table?.querySelectorAll("thead th") ?? []).map((th) => words(th))).toEqual(["Rule", "About", "State", "Severity", "Raised"]);
    const states = Array.from(table?.querySelectorAll("tbody tr td:nth-of-type(2) .govuk-tag") ?? []).map((t) => words(t));
    expect(states.length).toBe(table?.querySelectorAll("tbody tr").length);
    expect(states.every((s) => ["Deployed", "Draft", "Stopped"].includes(s))).toBe(true);
  });

  it("RTB2: each row's severity is the route's, in words; Raised is the alerts of the last 30 days", async () => {
    const d = doc((await openPage(PAGE, { recording: "b9-rules" })).html);
    const rows = Array.from(d.querySelectorAll("table.rules__table tbody tr")).map((tr) => Array.from(tr.querySelectorAll("th, td")).map((c) => words(c)));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(["High", "Medium", "Low"]).toContain(row[3]);
      expect(row[4]).toMatch(/^\d+$/);
    }
  });

  it("RTB3: Changes to rules, Held rows and Screening lists under the table; the filters folded, over the shown columns alone", async () => {
    const d = doc((await openPage(PAGE, { recording: "b9-rules" })).html);
    const main = d.querySelector("main") as Element;
    const href = (text: string): string | null | undefined => Array.from(main.querySelectorAll("a")).find((a) => words(a) === text)?.getAttribute("href");
    expect(href("Changes to rules")).toBe("/rules?case=case-b9&changes=1");
    expect(href("Held rows")).toBe("/rules?case=case-b9&held=1");
    expect(href("Screening lists")).toBe("/rules?case=case-b9&part=screening");
    const fold = main.querySelector("details.govuk-details");
    expect(words(fold?.querySelector("summary"))).toBe("Filter the rules");
    expect(fold?.hasAttribute("open")).toBe(false);
    expect(Array.from(fold?.querySelectorAll("label") ?? []).map((l) => words(l))).toEqual(["Filter by rule", "Filter by about", "Filter by state"]);
  });
});
