/**
 * Batch 2 (0.7.5): `/cases/risk` and `/cases/views` with a case alone. The F1 look (2 December 2026) found both "registered, but 404
 * even with a case": each needed an item (`&node=`) or a view (`&view=`) that no page a person reaches gives it. With the case alone,
 * the risk page finds the item and the views page lists the case's saved views. Opened with the kit against recorded answers.
 *
 * Which test fails if it is broken (rule 12):
 *  - the risk page with a case alone is a 404, or offers no way to find the item                               -> B2R1
 *  - a reader without the right is told "Page not found", not which right they lack (REQ-044, F1 finding 3)      -> B2R2
 *  - the item found is not a link to its own risk, or a refused case is said as anything but a path not served  -> B2R3, B2R5
 *  - a search too short is not said in the summary and at the field (REQ-008)                                   -> B2R4
 *  - the scored page, moved to the pack, breaks an every-page rule                                              -> B2R6
 *  - the views page with a case alone is a 404, or its views are not links to their own pages                   -> B2V1
 *  - no saved view, and no next step (REQ-040)                                                                  -> B2V2
 *  - a refused case is said as anything but a path not served                                                    -> B2V3
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer, Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

afterEach(closeAll);

/** The graph's recording with `answers` put first, so they are matched before its own. */
const graphWith = (...answers: Answer[]): Recording => {
  const base = recording("graph");
  return { ...base, answers: [...answers, ...base.answers] };
};
const rights = (...held: string[]): Answer => ({ request: "GET /v1/me/rights", status: 200, body: { rights: held } });
const caseRefused: Answer = { request: "GET /v1/investigations/c-harbour", status: 404, body: { detail: "Not Found" } };
const mainOf = (html: string): Element => new JSDOM(html).window.document.querySelector("main") as Element;
const linksIn = (html: string): [string, string][] => Array.from(mainOf(html).querySelectorAll("a")).map((a) => [(a.textContent ?? "").trim(), a.getAttribute("href") ?? ""]);
const SUGGESTED = {
  request: "POST /v1/investigations/c-harbour/suggest",
  status: 200,
  body: {
    nodes: [
      { id: "n-ada", type: "Person", properties: { name: "Ada Quay" } },
      { id: "n-quay-co", type: "Organisation", properties: { name: "Quay Holdings" } },
    ],
    more: false,
    source: "graph",
    limited: false,
    limited_why: null,
  },
};

describe("the risk page with a case alone", () => {
  it("B2R1: answers 200 and asks for the item, in a form that works with scripts off", async () => {
    const page = await openPage("/cases/risk?case=c-harbour", { recording: "graph" });
    expect(page.status).toBe(200);
    await checkPage(page);
    // The page's own form: the case bar above it is the frame's (0.7.5 batch 8).
    const form = mainOf(page.html).querySelector("form:not([data-case-bar])");
    expect(form?.getAttribute("method")).toBe("get");
    expect(form?.getAttribute("action")).toBe("/cases/risk");
    expect(form?.querySelector("input[name='q']")).not.toBeNull();
    expect(form?.querySelector("input[type='hidden'][name='case']")?.getAttribute("value")).toBe("c-harbour");
    expect(linksIn(page.html)).toContainEqual(["Back to the case's live graph", "/cases/graph?case=c-harbour"]);
  });

  it("B2R2: a reader without the right is told which right, with a 403, never 'Page not found'", async () => {
    const page = await openPage("/cases/risk?case=c-harbour", { recording: graphWith(rights("investigate")) });
    expect(page.status).toBe(403);
    await checkPage(page);
    expect(mainOf(page.html).textContent).toContain("You need the right to trace ownership to see a neighbourhood's risk.");
    expect(page.text).not.toContain("Page not found");
    expect(mainOf(page.html).querySelector("form")).toBeNull();
  });

  it("B2R3: what the search finds is a list of links, each to that item's own risk", async () => {
    const page = await openPage("/cases/risk?case=c-harbour&q=quay", { recording: graphWith(SUGGESTED) });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(page.calls).toContain("POST /v1/investigations/c-harbour/suggest");
    expect(linksIn(page.html)).toEqual(
      expect.arrayContaining([
        ["Ada Quay (Person)", "/cases/risk?case=c-harbour&node=n-ada&name=Ada%20Quay"],
        ["Quay Holdings (Organisation)", "/cases/risk?case=c-harbour&node=n-quay-co&name=Quay%20Holdings"],
      ]),
    );
  });

  it("B2R4: a search of fewer than two characters is said in the summary and at the field, and nothing is asked", async () => {
    const page = await openPage("/cases/risk?case=c-harbour&q=q", { recording: "graph" });
    expect(page.status).toBe(400);
    await checkPage(page);
    expect(page.calls).not.toContain("POST /v1/investigations/c-harbour/suggest");
    expect(mainOf(page.html).querySelector("#q-error")?.textContent).toMatch(/at least 2 characters/);
  });

  it("B2R5: a case the reader may not open is the page of a path nothing serves, and nothing more is asked", async () => {
    const page = await openPage("/cases/risk?case=c-harbour", { recording: graphWith(caseRefused) });
    expect(page.status).toBe(404);
    expect(page.calls).toEqual(["GET /v1/investigations/c-harbour"]);
  });

  it("B2R6: an item's scored page keeps every every-page rule", async () => {
    const scored: Answer = {
      request: "GET /v1/investigations/c-harbour/risk/n-ada",
      status: 200,
      body: { node_id: "n-ada", score: 1.5, max_hops: 2, decay: 0.5, window_days: 90, as_of: "2026-11-30", contributions: [{ node_id: "n-quay-co", name: "Quay Holdings", hops: 1, contribution: 1, alert_ids: ["a-1"], summaries: ["Large cash deposit"] }] },
    };
    const page = await openPage("/cases/risk?case=c-harbour&node=n-ada&name=Ada%20Quay", { recording: graphWith(scored) });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(mainOf(page.html).textContent).toContain("Quay Holdings");
  });
});

describe("the saved views page with a case alone", () => {
  it("B2V1: answers 200 with the case's saved views, each a link to its own page", async () => {
    const page = await openPage("/cases/views?case=c-harbour", { recording: "graph" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(linksIn(page.html)).toEqual(
      expect.arrayContaining([
        ["Quay contacts", "/cases/views?case=c-harbour&view=v-quay"],
        ["Spring window", "/cases/views?case=c-harbour&view=v-spring"],
      ]),
    );
  });

  it("B2V2: with no saved view, it says so and where to save one", async () => {
    const page = await openPage("/cases/views?case=c-harbour", { recording: graphWith({ request: "GET /v1/investigations/c-harbour/views", status: 200, body: [] }) });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(linksIn(page.html)).toContainEqual(["Save a view on the case's page", "/cases?case=c-harbour#saved-views"]);
  });

  it("B2V3: a case the reader may not open is the page of a path nothing serves", async () => {
    const page = await openPage("/cases/views?case=c-harbour", { recording: graphWith(caseRefused) });
    expect(page.status).toBe(404);
    expect(page.calls).toEqual(["GET /v1/investigations/c-harbour"]);
  });
});
