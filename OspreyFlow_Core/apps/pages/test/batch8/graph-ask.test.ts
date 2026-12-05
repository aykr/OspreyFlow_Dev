/**
 * Batch 8 (0.7.5; the owner's R50 (B) and (F), sketch 0.3 keys B and F): on the graph page, "Ask AI about this case" opens beside the
 * graph and marks its answer there, as the Ask page does; elsewhere it opens the Ask page (the case bar's own tests, `case-bar.test.ts`).
 * Opened with the kit against `test/recorded/batch8-graph-ask.json` (an Editor holding ask_model; the case's five answers); scripts off
 * is the kit's `submit`.
 *
 * Which test fails if it is broken (rule 12):
 *  - the bar's Ask on the graph page going to the Ask page, not beside the graph                                      -> B8G1
 *  - Ask not beside the graph (outside the side column), or its latest answer not labelled "Suggested by AI"           -> B8G2
 *  - a question asked beside the graph not sent as the Ask page sends it, or not coming back to the graph              -> B8G3
 *  - the answer's "Show on the graph" not marking its items on the graph                                              -> B8G4
 *  - a person without ask_model offered the form, or not told which right it needs (REQ-044)                           -> B8G5
 *  - an address asking anything else of Ask (a typo, twice) quietly drawn                                              -> B8G6
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { ASK_BESIDE_WORDS, checkAgainstCase, suggestedByAi } from "../../server/views/askWords.js";
import { rightName } from "../../server/views/helpWords.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";

afterEach(closeAll);

const GRAPH = "/cases/graph?case=c-harbour";
const OPEN = `${GRAPH}&ask=open`;
const docOf = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const withRights = (...held: string[]): Recording => {
  const base = recording("batch8-graph-ask");
  return { ...base, answers: base.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights: held } } : a)) };
};

describe("Ask beside the graph (R50 B, F)", () => {
  it("B8G1: on the graph page, the bar's 'Ask AI about this case' opens Ask beside the graph", async () => {
    const page = await openPage(GRAPH, { recording: "batch8-graph-ask" });
    const ask = Array.from(docOf(page.html).querySelectorAll("a")).find((a) => words(a).endsWith("Ask AI about this case"));
    expect(ask?.getAttribute("href")).toBe("/cases/graph?case=c-harbour&ask=open#graph-ask");
  });

  it("B8G-AI: opened, the panel draws the sentence that answers are suggested by AI, and the bar's Ask link is described by it (owner, 12:21, point 2)", async () => {
    const page = await openPage(OPEN, { recording: "batch8-graph-ask" });
    expect(page.status).toBe(200);
    const doc = docOf(page.html);
    const link = Array.from(doc.querySelectorAll(".app-context-bar a")).find((a) => words(a).endsWith("Ask AI about this case"));
    const ids = (link?.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((id) => id !== "");
    expect(ids).toHaveLength(1);
    const said = doc.getElementById(ids[0] ?? "");
    expect(said?.closest("#graph-ask"), "the description is the panel's own sentence").not.toBeNull();
    expect(said?.closest(".govuk-visually-hidden"), "the panel's sentence is drawn").toBeNull();
    expect(words(said)).toBe(ASK_BESIDE_WORDS.says);
    // Said once on the page: no hidden copy beside the panel's.
    expect(Array.from(doc.querySelectorAll("p")).filter((el) => words(el) === ASK_BESIDE_WORDS.says)).toHaveLength(1);
  });

  it("B8G2: opened, Ask is in the side column, beside the graph, its latest answer labelled 'Suggested by AI' with the line to check it", async () => {
    const page = await openPage(OPEN, { recording: "batch8-graph-ask" });
    expect(page.status).toBe(200);
    const doc = docOf(page.html);
    const ask = doc.querySelector("#graph-ask");
    expect(ask?.closest('[data-panel-frame="side"]')).not.toBeNull();
    expect(words(ask?.querySelector("h3"))).toBe("AI Ask AI about this case");
    expect(words(ask)).toContain("Where is the Kestrel mentioned?");
    expect(words(ask)).toContain("The Kestrel is in the ledger [S-1].");
    expect(words(ask?.querySelector("[data-ai-label]"))).toBe(`AI ${suggestedByAi}. ${checkAgainstCase}`);
    expect(Array.from(ask?.querySelectorAll("a") ?? []).some((a) => a.getAttribute("href") === "/cases/ask?case=c-harbour")).toBe(true);
    await checkPage(page);
  });

  it("B8G3: with scripts off, a question asked beside the graph is sent as the Ask page sends it, and the page comes back to the graph", async () => {
    const page = await openPage(OPEN, { recording: "batch8-graph-ask" });
    const after = await submit(page, { button: "Ask" }, { question: "Who rented the unit in March?" });
    expect(page.conduit.calls).toContain("POST /v1/investigations/c-harbour/questions");
    expect(after.url).toMatch(/^\/cases\/graph\?case=c-harbour&ask=open/);
    expect(after.status).toBe(200);
  });

  it("B8G4: the answer's 'Show on the graph' marks its items on the graph, as the Ask page's does", async () => {
    const page = await openPage(OPEN, { recording: "batch8-graph-ask" });
    const after = await submit(page, { button: "Show on the graph" }, {});
    expect(page.conduit.calls).toContain("POST /v1/investigations/c-harbour/working-set/add-by-ids");
    expect(after.url).toMatch(/^\/cases\/graph\?case=c-harbour&answer=q-case/);
  });

  it("B8G5: a person without ask_model is offered no question form beside the graph, and told which right it needs", async () => {
    const page = await openPage(OPEN, { recording: withRights("investigate") });
    const ask = docOf(page.html).querySelector("#graph-ask");
    expect(ask?.querySelector("textarea")).toBeNull();
    expect(words(ask)).toContain(rightName("ask_model"));
    await checkPage(page);
  });

  it("B8G6: any other ask of Ask (a typo, or twice) is the one 404, and nothing is opened", async () => {
    for (const asked of ["&ask=yes", "&ask=open&ask=open"]) {
      const page = await openPage(`${GRAPH}${asked}`, { recording: { answers: [] } });
      expect(page.status).toBe(404);
      expect(page.calls).toEqual([]);
    }
  });
});
