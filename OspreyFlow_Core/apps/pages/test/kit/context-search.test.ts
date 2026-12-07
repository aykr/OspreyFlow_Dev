/**
 * The context bar's Search outside a case (0.7.5 group 4; FRAME_SKETCH_v3, layer 5: "Search (grey secondary button) on every page"; the
 * owner's ruling (a) of 5 December 2026, 10:38). Outside a case it is a search of your cases: a GET to the case list with the words (`q`),
 * which the page passes to the Conduit's own filter (`GET /v1/investigations?q=`, which narrows the caller's own list by name: spec 03, its
 * route test `test_investigation_list_search.py`). The page narrows nothing itself (ADR-152 decision 5) and reads nothing more than the list
 * page always reads. What the list keeps is said in words, with a way back to all of them, so nothing is left out unsaid (rule 2).
 *
 * Which test fails if it is broken (rule 12):
 *  - the bar's Search outside a case not a GET to the case list with `q`, its label unseen, or its button not secondary -> CQ1
 *  - the words not sent to the Conduit's filter, the page narrowing on its own, or a second read                        -> CQ2
 *  - what the filter kept not said, or no way back to all your cases                                                    -> CQ2
 *  - no case matching drawn as an empty table rather than said                                                          -> CQ3
 *  - `q` read on a case's own page, given twice, or over 200 characters, rather than refused with nothing asked         -> CQ4
 */
import { afterEach, describe, expect, it } from "vitest";

import { JSDOM } from "jsdom";

import { closeAll, openPage, recording } from "./page.js";
import type { Recording } from "./page.js";

afterEach(closeAll);

/** The case list's own recording (one case, Quay lights), its list answered whole, and for `q` as the Conduit's filter answers it. With
 * `whole: false` the unfiltered list is not recorded at all, so a page that asked it, rather than the filter, finds no answer and fails. */
function withSearch(words: string, kept: string[], whole = true): Recording {
  const rec = recording("batch8-cases-list");
  const list = rec.answers.find((a) => a.request === "GET /v1/investigations");
  const rows = (list?.body as Record<string, unknown>[]) ?? [];
  const one = rows[0] as Record<string, unknown>;
  const all = [one, { ...one, id: "c-harbour", name: "Harbour inquiry" }, { ...one, id: "c-moor", name: "Moor inquiry" }];
  rows.splice(0, rows.length, ...all);
  rec.answers.push({ request: `GET /v1/investigations?q=${encodeURIComponent(words)}`, status: 200, body: all.filter((r) => kept.includes(r["name"] as string)) });
  if (!whole) rec.answers.splice(rec.answers.indexOf(list as (typeof rec.answers)[number]), 1);
  return rec;
}
const dom = (html: string): Document => new JSDOM(html).window.document;
const clean = (text: string | null | undefined): string => (text ?? "").replace(/\s+/g, " ").trim();
const rowsOf = (doc: Document): string[] => Array.from(doc.querySelectorAll("main table tbody tr")).map((tr) => clean(tr.querySelector("th, td")?.querySelector("a")?.textContent));

describe("Search outside a case: a search of your cases", () => {
  it("CQ1: Home's service navigation searches your cases (FE1, R96): a GET to /cases, its words box labelled where it is seen, its button secondary", async () => {
    const doc = dom((await openPage("/", { recording: "home" })).html);
    const form = doc.querySelector(".govuk-service-navigation form[role='search']");
    expect(form?.getAttribute("action")).toBe("/cases");
    expect((form?.getAttribute("method") ?? "").toLowerCase()).toBe("get");
    const input = form?.querySelector("input[name='q']");
    const label = doc.querySelector(`label[for='${input?.id}']`);
    expect(clean(label?.textContent)).toBe("Search your cases");
    expect(label?.className ?? "").not.toContain("govuk-visually-hidden");
    expect(form?.querySelector("button")?.className).toContain("govuk-button--secondary");
  });

  it("CQ2: the words go to the Conduit's filter, what it keeps is said with a way back to all, and nothing more is asked", async () => {
    const all = await openPage("/cases", { recording: withSearch("LIGHTS", ["Quay lights"]) });
    expect(rowsOf(dom(all.html))).toEqual(["Quay lights", "Harbour inquiry", "Moor inquiry"]);
    // The unfiltered list is not recorded: had the page asked it (and narrowed the rows itself), it would find no answer and fail.
    const page = await openPage("/cases?q=LIGHTS", { recording: withSearch("LIGHTS", ["Quay lights"], false) });
    expect(page.status).toBe(200);
    const doc = dom(page.html);
    expect(rowsOf(doc)).toEqual(["Quay lights"]);
    expect(clean(doc.querySelector("[data-cases-searched]")?.textContent)).toBe("1 case has “LIGHTS” in its name.");
    expect(doc.querySelector("main a[href='/cases']")?.textContent).toBe("Show all your cases");
    // One list read (the kit logs a call by its path), the filtered one: the page narrows nothing itself (ADR-152 decision 5).
    expect(page.calls.filter((c) => c.startsWith("GET /v1/investigations"))).toEqual(["GET /v1/investigations"]);
    expect(page.calls.length).toBe(all.calls.length);
    // The frame's search keeps the words, so the person sees what was searched.
    expect(doc.querySelector<HTMLInputElement>(".govuk-service-navigation input[name='q']")?.getAttribute("value")).toBe("LIGHTS");
  });

  it("CQ3: words no case holds are said in a sentence, with no table", async () => {
    const doc = dom((await openPage("/cases?q=lighthouse", { recording: withSearch("lighthouse", [], false) })).html);
    expect(doc.querySelector("main table")).toBeNull();
    expect(clean(doc.querySelector("[data-cases-searched]")?.textContent)).toBe("None of your cases has “lighthouse” in its name.");
    expect(doc.querySelector("main a[href='/cases']")?.textContent).toBe("Show all your cases");
  });

  it("CQ4: q on a case's own page, given twice, or over 200 characters is a page that is not there, and nothing is asked", async () => {
    for (const path of ["/cases?case=c-quay&q=quay", "/cases?q=a&q=b", `/cases?q=${"x".repeat(201)}`]) {
      const page = await openPage(path, { recording: withSearch("x", []) });
      expect(page.status, path).toBe(404);
      expect(page.calls.filter((c) => c.startsWith("GET /v1/investigations")), path).toEqual([]);
    }
  });
});
