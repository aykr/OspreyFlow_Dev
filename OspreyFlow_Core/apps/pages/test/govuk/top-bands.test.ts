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
 *  - one of those pages naming, or answering differently for, a case the reader holds no level on, where the page    -> TB9a, TB9b
 *    itself reads nothing of the case and the frame's own list read is the only filter (rules 3 and 4); a case read
 *    refused drawing the bar or Ask AI, or differing from the unknown case's 404 page                                -> TB9c
 *  - an alert's page opened with another case in its address naming that case, or pointing Ask AI at it, rather      -> TB10
 *    than the alert's own case (`frameCase` wins on the page that sets it)
 *  - with the rights read failed, Ask AI withdrawn (or offered where it was not) on a page outside /cases: the policy -> TB11
 *    is `places.ts`'s, rights unread leaves Ask and the case's search offered and the Conduit answers for each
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

describe("a case that is not the reader's, on the pages outside /cases (rules 3 and 4; the P2 review)", () => {
  /** The page as served, its session's token, its nonce and the case's id put out of the way: what is left must not depend on the case. */
  const sameFor = (html: string, id: string): string => {
    const csrf = /name="csrf-token" content="([^"]+)"/.exec(html)?.[1] ?? "no-token";
    return html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"').split(id).join("ID");
  };
  /**
   * The walk's world, with Reports' dashboards list. Its case list is the Conduit's own: only the cases the person holds a level on
   * (`GET /v1/investigations`), so `case-b4` and never `c-other`, which exists but is another's, nor `c-none`, which exists nowhere.
   */
  const world = (list: unknown[] = [{ id: CASE, name: NAME }]): Recording => {
    const rec = recording(FLOW);
    return {
      answers: [
        ...rec.answers.map((a) => (a.request === "GET /v1/investigations" ? { ...a, body: list } : a)),
        { request: "GET /v1/reports/dashboards", status: 200, body: [{ slug: "harbour-weekly", title: "Harbour weekly figures" }] },
      ],
    };
  };
  const OTHER = "Ferry routes";
  const PAGES: [string, string][] = [
    ["/rules?case=ID&part=screening", "Where you are: Rules and alerts › Screening lists"],
    ["/reports/dashboards?case=ID", "Where you are: Analyse networks"],
  ];

  it("TB9a: a page that reads nothing of the case, opened with another's case or one that does not exist, names neither, and the two are the same page", async () => {
    for (const [path, crumb] of PAGES) {
      const other = await openPage(path.replace("ID", "c-other"), { recording: world() });
      const none = await openPage(path.replace("ID", "c-none"), { recording: world() });
      for (const page of [other, none]) {
        expect(page.status, page.url).toBe(200);
        expect(where(page.html), page.url).toBe(crumb);
        expect(page.html, page.url).not.toContain(OTHER);
        expect(page.html, page.url).not.toContain(NAME);
      }
      expect(sameFor(other.html, "c-other"), path).toBe(sameFor(none.html, "c-none"));
    }
  });

  it("TB9b: the crumb's filter is the list's alone: a list that held the case would name it (rule 15, the check shown able to fail)", async () => {
    // The real call's shape, for a reader who does hold a level on c-other: the case is in their own list, and is named.
    const held = world([{ id: CASE, name: NAME }, { id: "c-other", name: OTHER }]);
    for (const [path] of PAGES) {
      const page = await openPage(path.replace("ID", "c-other"), { recording: held });
      expect(where(page.html), path).toContain(OTHER);
    }
  });

  it("TB9c: the alert queue with another's case, its read refused, is the unknown case's 404 page byte for byte: no bar, no Ask AI", async () => {
    const refused = world();
    refused.answers.push(
      { request: "GET /v1/investigations/c-other/alert-queue", status: 404, body: { detail: "Not found" } },
      { request: "GET /v1/investigations/c-none/alert-queue", status: 404, body: { detail: "Not found" } },
    );
    const other = await openPage("/alert-queue?case=c-other", { recording: refused });
    const none = await openPage("/alert-queue?case=c-none", { recording: refused });
    for (const page of [other, none]) {
      expect(page.status, page.url).toBe(404);
      expect(page.html, page.url).not.toContain("data-case-bar");
      expect(page.html, page.url).not.toContain("Ask AI");
      expect(page.html, page.url).not.toContain(OTHER);
    }
    expect(sameFor(other.html, "c-other")).toBe(sameFor(none.html, "c-none"));
  });
});

describe("an alert's own case wins over the address's (the P2 review)", () => {
  it("TB10: an alert of case A opened with case B in its address names A in the crumb, and Ask AI and the place's link point at A", async () => {
    const rec = recording("b9-alert");
    const list = rec.answers.find((a) => a.request === "GET /v1/investigations") as { body: Record<string, unknown>[] };
    // B is a case the reader does hold, so its name is in their list: only the page's own choice keeps it off the alert's page.
    list.body = [...list.body, { ...list.body[0], id: "case-other", name: "Ferry routes" }];
    const page = await openPage("/alerts?alert=alert-b9-s1&case=case-other", { recording: rec });
    expect(page.status).toBe(200);
    expect(where(page.html)).toBe("Where you are: Rules and alerts › Perimeter inquiry");
    expect(page.html).not.toContain("Ferry routes");
    const hrefs = Array.from(doc(page.html).querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.filter((h) => h.includes("case-other"))).toEqual([]);
    expect(hrefs).toContain("/cases/ask?case=case-b9");
  });
});

describe("the rights read failed, on a page outside /cases (places.ts's policy, pinned: the P2 review)", () => {
  it("TB11: Ask AI stays offered, for the case the address names, and the Conduit answers for the Ask page itself", async () => {
    const rec = recording(FLOW);
    const failed = { answers: rec.answers.map((a) => (a.request === "GET /v1/me/rights" ? { request: a.request, status: 500, body: { detail: "unavailable" } } : a)) };
    const page = await openPage(`/alert-queue?case=${CASE}`, { recording: failed });
    expect(page.status).toBe(200);
    expect(page.calls).toContain("GET /v1/me/rights");
    expect(asks(page.html)).toHaveLength(1);
    expect(doc(page.html).querySelector("a.app-ai-button")?.getAttribute("href")).toBe(`/cases/ask?case=${CASE}`);
    // No places with the rights unread, so the crumb names no case either: the list is not read for it.
    expect(where(page.html)).not.toContain(NAME);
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
