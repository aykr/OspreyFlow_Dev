/**
 * P2 of the 0.7.5 patterns (the owner's R223): the top bands. Presentation of the frame's own parts; the walks are the browser specs
 * owed in the hand-back (the header's one row at 1024 and wider, the Search link at 390).
 *
 * Which test fails if the invariant is broken (rules 12 and 15):
 *  - a page of the case outside /cases (Reports, Rules and alerts, Connection strength) whose "Where you are" names the page and not the
 *    case, or that has no Ask AI (R109: an open case flows through)                                                   -> TB1 to TB3
 *  - that page drawing the case's own navigation (P3's, not P2's)                                                    -> TB4
 *  - the frame's Search with no plain "Search" link to the search page for a narrow window, or the link a script's    -> TB5, TB6
 *  - the search page, at any width, with no box (the link's destination shows it)                                    -> TB7
 *  - the sentence that answers are suggested by AI drawn to the eye on a case page where Ask AI is not open          -> TB8
 *    (each answer's own label: `batch8/ai-mark.test.ts` B8F3 and `batch8/graph-ask.test.ts`)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";

afterEach(closeAll);

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const where = (html: string): string => words(doc(html).querySelector(".app-context-bar__where"));
const asks = (html: string): string[] => Array.from(doc(html).querySelectorAll(".app-context-bar a")).map((a) => words(a)).filter((t) => t.includes("Ask AI"));

const FLOW = "case-flow-walk";
const CASE = "case-b4";
const NAME = "Harbour inquiry";

describe("the case flows through the pages outside /cases (R109; R223 P2)", () => {
  it("TB1: Reports with a case chosen: Where you are names the case, and Ask AI is offered", async () => {
    const page = await openPage(`/reports?case=${CASE}`, { recording: FLOW });
    expect(page.status).toBe(200);
    expect(where(page.html)).toContain(NAME);
    expect(asks(page.html)).toHaveLength(1);
  });

  it("TB2: Rules and alerts (the alert queue) with a case chosen: the same", async () => {
    const page = await openPage(`/alert-queue?case=${CASE}`, { recording: FLOW });
    expect(page.status).toBe(200);
    expect(where(page.html)).toContain(NAME);
    expect(asks(page.html)).toHaveLength(1);
  });

  it("TB3: Connection strength with a case chosen: the same", async () => {
    const rec = connectionStrength();
    const page = await openPage("/connection-strength?case=case-strength", { recording: rec });
    expect(page.status).toBe(200);
    const name = ((rec.answers.find((a) => a.request === "GET /v1/investigations")?.body as { id: string; name: string }[]).find((c) => c.id === "case-strength") as { name: string }).name;
    expect(where(page.html)).toContain(name);
    expect(asks(page.html)).toHaveLength(1);
  });

  it("TB4: those pages draw no case navigation (the tabs are P3's): the bar's case and Ask only", async () => {
    for (const path of [`/reports?case=${CASE}`, `/alert-queue?case=${CASE}`]) {
      const page = await openPage(path, { recording: FLOW });
      expect(doc(page.html).querySelector(".app-case-header"), path).toBeNull();
      expect(doc(page.html).querySelector("main.app-main--view"), path).toBeNull();
    }
  });

  it("TB4b: with no case chosen they carry no Ask AI and name the page, as before (access control: nothing is said of a case not asked for)", async () => {
    const page = await openPage("/alert-queue", { recording: FLOW });
    expect(asks(page.html)).toHaveLength(0);
    expect(where(page.html)).not.toContain(NAME);
  });
});

describe("the frame's Search (R223 P2)", () => {
  it("TB5: inside a case, beside the box, a plain Search link to the case's search page (no script)", async () => {
    const page = await openPage(`/reports?case=${CASE}`, { recording: FLOW });
    const link = doc(page.html).querySelector("a.app-nav-search-link");
    expect(words(link)).toBe("Search");
    expect(link?.getAttribute("href")).toBe(`/cases/search?case=${CASE}`);
    // The box and its label stay, with their landmark.
    expect(doc(page.html).querySelector("form.app-nav-search[role=search] label")?.textContent).toContain("Search");
  });

  it("TB6: outside a case, the link goes to the cases' list; on the list itself the box is shown and there is no link to itself", async () => {
    const elsewhere = await openPage("/alert-queue", { recording: FLOW });
    expect(doc(elsewhere.html).querySelector("a.app-nav-search-link")?.getAttribute("href")).toBe("/cases");
    expect(doc(elsewhere.html).querySelector("form.app-nav-search")?.classList.contains("app-nav-search--here")).toBe(false);
    const list = await openPage("/cases", { recording: "case-page" });
    expect(doc(list.html).querySelector("a.app-nav-search-link")).toBeNull();
    expect(doc(list.html).querySelector("form.app-nav-search")?.classList.contains("app-nav-search--here")).toBe(true);
  });

  it("TB7: on the search page itself the box is the page's own, shown at every width, and there is no link to itself", async () => {
    const page = await openPage(`/cases/search?case=${CASE}&q=harbour`, { recording: FLOW });
    expect(doc(page.html).querySelector("a.app-nav-search-link")).toBeNull();
    expect(doc(page.html).querySelector("form.app-nav-search")?.classList.contains("app-nav-search--here")).toBe(true);
  });

  it("TB8: where Ask AI is not open, the sentence that answers are suggested by AI is for a screen reader alone", async () => {
    const page = await openPage(`/reports?case=${CASE}`, { recording: FLOW });
    const said = doc(page.html).querySelector("#ask-ai-said");
    expect(said?.classList.contains("govuk-visually-hidden")).toBe(true);
    expect(doc(page.html).querySelector("a[aria-describedby=ask-ai-said]")).not.toBeNull();
  });
});

/** The strength route's golden as a recording, with the frame's own reads the golden does not hold (as `strength-case-datasets.test.ts`). */
function connectionStrength(): Recording {
  const golden = join(dirname(fileURLToPath(import.meta.url)), "..", "goldens", "strength-routes", "adder.strength-adder.json");
  const read = JSON.parse(readFileSync(golden, "utf8")) as { answers: { method: string; path: string; status: number; body?: unknown }[] };
  const answers = read.answers.filter((a) => a.method === "GET").map((a) => ({ request: `GET ${a.path}`, status: a.status, body: a.body }));
  answers.push({ request: "GET /v1/handling-scheme", status: 200, body: { name: "synthetic", classification: ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] } });
  return { answers };
}
