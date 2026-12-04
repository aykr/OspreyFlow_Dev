/**
 * One item's documents, the dossier, as a page (0.7.5 batch 3, slice DS; the F1 look of 2 December 2026: "the dossier has no page").
 *
 *   GET /cases/dossier?case=<case>&node=<item>    one read: `GET /v1/investigations/{case}/nodes/{node}/documents`
 *
 * The read path is new (`2026-12-02_batch3-dossier-route.diff`, beside the batch's report): no route gives a server page an item's
 * documents today (the workspace read the item's sources from the live working set in the browser). It is listed for the security
 * batch with A12, the dossier route's leak; until it lands the page is built against recorded answers in its proposed shape.
 *
 * Which test fails if the page is broken (rule 15):
 *  - a passage drawn whole, or without the item's words marked, or another item's words marked          -> DS1, DS3
 *  - a model's suggestion shown as a fact, or an internal word ("inferred", "asserted") on screen        -> DS2
 *  - a mark moved by a character outside the basic plane (JS counts UTF-16, the Conduit code points)    -> DS3
 *  - withheld sources, no document, or more documents than sent, said as nothing                       -> DS4, DS5, DS6
 *  - a refusal for want of a right said as "Page not found" (REQ-044), or a not-found that leaks          -> DS7
 *  - more than the one read, or a read for a malformed address                                          -> DS8
 */
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { announced, checkPage } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";
import { withoutCaseBar } from "../support/caseBar.js";

afterEach(closeAll);

const PATH = "/cases/dossier?case=c-quay&node=n-crane";
const READ = "GET /v1/investigations/c-quay/nodes/n-crane/documents";

/** The frame's own reads (the layout's places and marking), as `dossier-item.json` records them. */
const FRAME = recording("dossier-item").answers.filter((a) => a.request !== READ);

/** The recording with the read's answer replaced. */
function answering(status: number, body?: unknown): Recording {
  return { answers: [{ request: READ, status, body }, ...FRAME] };
}

/** The item's answer with its body changed. */
function withBody(change: (body: Record<string, unknown>) => void): Recording {
  const rec = recording("dossier-item");
  const body = JSON.parse(JSON.stringify(rec.answers[0]?.body)) as Record<string, unknown>;
  change(body);
  return answering(200, body);
}

function dom(html: string): Document {
  return new JSDOM(html).window.document;
}

// The page's own content: the case bar is the frame's (0.7.5 batch 8).
const mainOf = (html: string): Element => dom(withoutCaseBar(html)).querySelector("main") as Element;

describe("one item's documents, the dossier (slice DS)", () => {
  it("DS1: each document mentioning the item, its passages with the item's words marked, and a link to read it whole", async () => {
    const page = await openPage(PATH, { recording: "dossier-item" });
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(main.querySelector("h1")?.textContent?.trim()).toBe("Documents that mention Quay crane 4");
    expect(Array.from(main.querySelectorAll("h2")).map((h) => h.textContent?.trim())).toEqual(["Harbour log, 3 March", "A document with no title"]);
    // The passages are the sentences that mention the item, not the whole text.
    expect(page.text).toContain("Quay crane 4 lifted two containers for the Marlin Star.");
    expect(page.text).toContain("The foreman logged the lifts at 23:10 and said Quay crane 4 would stand idle until dawn.");
    expect(page.text).not.toContain("Night shift began");
    // The item's words are marked; another item's are not.
    expect(Array.from(main.querySelectorAll("mark")).map((m) => m.textContent)).toEqual(["Quay crane 4", "Quay crane 4", "Quay crane 4"]);
    const reads = Array.from(main.querySelectorAll("a")).filter((a) => (a.textContent ?? "").startsWith("Read the whole document"));
    expect(reads.map((a) => a.getAttribute("href"))).toEqual(["/cases/document?case=c-quay&document=doc-log", "/cases/document?case=c-quay&document=doc-note"]);
    expect(reads.map((a) => a.textContent?.replace(/\s+/g, " ").trim())).toEqual(["Read the whole document: Harbour log, 3 March", "Read the whole document: A document with no title"]);
    // Back to the case opens the case's graph, which every reader of the case may open (the sweep, B8S1).
    expect(Array.from(main.querySelectorAll("a")).map((a) => a.getAttribute("href"))).toContain("/cases/graph?case=c-quay");
    await checkPage(page);
  });

  it("DS2: a mention a model suggested says so in plain words, and no internal word is on the page", async () => {
    const page = await openPage(PATH, { recording: "dossier-item" });
    expect(page.text).toContain("Suggested by a model, not yet confirmed by a person");
    expect(page.text.match(/Suggested by a model/g)).toHaveLength(1);
    for (const word of ["inferred", "asserted", "Asserted", "Inferred", "n-crane", "doc-log", "provenance", "Asset"]) expect(page.text, word).not.toContain(word);
  });

  it("DS3: a long sentence is cut either side of the mention, said with an ellipsis; marks are placed by code points", async () => {
    const long = `${"Cargo was moved along the eastern quay in the early hours while the tide was low and the lights were dim ".repeat(4)}and Quay crane 4 was seen ${"lifting crates onto a lorry that left by the south gate before anyone on the night shift could take its number ".repeat(4)}.`;
    const start = Array.from(long).indexOf("Q");
    const emoji = "\u{1F6A2} Quay crane 4 was on the list.";
    const page = await openPage(PATH, {
      recording: withBody((body) => {
        body["documents"] = [
          { document_id: "doc-long", title: "Long report", text: long, spans: [{ start, end: start + 12, node_id: "n-crane", entity_type: "Asset", provenance_state: "asserted" }] },
          { document_id: "doc-ship", title: "Ship list", text: emoji, spans: [{ start: 2, end: 14, node_id: "n-crane", entity_type: "Asset", provenance_state: "asserted" }] },
        ];
      }),
    });
    const passages = Array.from(mainOf(page.html).querySelectorAll("blockquote")).map((b) => (b.textContent ?? "").replace(/\s+/g, " ").trim());
    expect(passages).toHaveLength(2);
    expect(passages[0]?.startsWith("…")).toBe(true);
    expect(passages[0]?.endsWith("…")).toBe(true);
    expect(passages[0]?.length).toBeLessThan(long.length / 2);
    expect(passages[0]).toContain("Quay crane 4 was seen");
    expect(Array.from(mainOf(page.html).querySelectorAll("mark")).map((m) => m.textContent)).toEqual(["Quay crane 4", "Quay crane 4"]);
    expect(passages[1]).toBe(emoji);
  });

  it("DS4: an item whose documents are in data the case does not read says so, and draws no document", async () => {
    const page = await openPage(PATH, { recording: withBody((body) => { body["sources_withheld"] = true; body["documents"] = []; }) });
    expect(page.status).toBe(200);
    expect(page.text).toContain("The documents behind Quay crane 4 are in data this case does not read, so none can be shown here.");
    expect(mainOf(page.html).querySelectorAll("h2")).toHaveLength(0);
    await checkPage(page);
  });

  it("DS5: no document mentions the item: it says so, and what to do next (REQ-040)", async () => {
    const page = await openPage(PATH, { recording: withBody((body) => { body["documents"] = []; }) });
    expect(page.text).toContain("No document in this case mentions Quay crane 4.");
    expect(Array.from(mainOf(page.html).querySelectorAll("a")).map((a) => a.getAttribute("href"))).toContain("/cases/search?case=c-quay");
    await checkPage(page);
  });

  it("DS6: more documents than were sent: the page says how many more, and where to find them (rule 2)", async () => {
    const page = await openPage(PATH, { recording: withBody((body) => { body["more"] = 3; }) });
    expect(page.text).toContain("3 more documents mention Quay crane 4 and are not shown here.");
    expect(Array.from(mainOf(page.html).querySelectorAll("a")).map((a) => a.getAttribute("href"))).toContain("/cases/search?case=c-quay");
    const one = await openPage(PATH, { recording: withBody((body) => { body["more"] = 1; }) });
    expect(one.text).toContain("1 more document mentions Quay crane 4 and is not shown here.");
  });

  it("DS7: refusals: not found is the page of a path nothing serves; a missing right says which (REQ-044); the rest say what to do", async () => {
    const nowhere = await openPage("/cases/no-such-page", { recording: { answers: FRAME } });
    const notFound = await openPage(PATH, { recording: answering(404, { error: "node_not_found" }) });
    expect(notFound.status).toBe(404);
    expect(notFound.text).toBe(nowhere.text);

    const right = await openPage(PATH, { recording: answering(403, { detail: { error: "right_required", right: "investigate" } }) });
    expect(right.status).toBe(403);
    expect(right.text).toContain("You need the right to investigate to see an item's documents.");
    expect(right.text).toContain("Ask your administrator");
    expect(right.text).not.toContain("Page not found");
    expect(announced(right.html)).toContain("You need the right to investigate");
    await checkPage(right);

    const level = await openPage(PATH, { recording: answering(403, { detail: "Forbidden" }) });
    expect(level.status).toBe(404);
    expect(level.text).toBe(nowhere.text);

    const ended = await openPage(PATH, { recording: answering(401, { detail: "Not authenticated" }) });
    expect(ended.status).toBe(401);
    expect(ended.text).toMatch(/sign in again/i);

    for (const failed of [answering(500, { detail: "boom" }), answering(200, { node: "nonsense" }), answering(429, { detail: "slow down" })]) {
      const page = await openPage(PATH, { recording: failed });
      expect(page.status).toBe(502);
      expect(page.text).toContain("The documents could not be read just now.");
      expect(page.text).toContain("Try again in a few minutes.");
      expect(page.text).not.toContain("boom");
      await checkPage(page);
    }
  });

  it("DS8: one render asks the one read; a malformed address asks nothing and is the page of a path nothing serves", async () => {
    const page = await openPage(PATH, { recording: "dossier-item" });
    expect(page.calls.filter((c) => c.includes("/nodes/"))).toEqual([READ]);
    const nowhere = await openPage("/cases/no-such-page", { recording: { answers: FRAME } });
    for (const bad of ["/cases/dossier?case=c-quay", "/cases/dossier?node=n-crane", "/cases/dossier?case=c-quay&node=..", "/cases/dossier?case=c-quay&node=a&node=b", "/cases/dossier?case=&node=n-crane"]) {
      const res = await openPage(bad, { recording: { answers: FRAME } });
      expect(res.status, bad).toBe(404);
      expect(res.text, bad).toBe(nowhere.text);
      expect(res.calls.filter((c) => c.includes("/investigations/")), bad).toEqual([]);
    }
  });

  it("DS10: each result of the case's search links to its item's documents, and the link opens this page with no script", async () => {
    const results = await openPage("/cases/search?case=c-quay&q=harbour", { recording: "search-results" });
    expect(results.status).toBe(200);
    const links = Array.from(mainOf(results.html).querySelectorAll("a")).filter((a) => (a.textContent ?? "").replace(/\s+/g, " ").trim() === "Documents that mention Harbour office");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/cases/dossier?case=c-quay&node=nd-harbour-office"]);
    await checkPage(results);
    // Followed with scripts off, against the read's recorded answer for that item.
    const rec = recording("search-results");
    const item = recording("dossier-item").answers[0];
    rec.answers.push({ ...item, request: "GET /v1/investigations/c-quay/nodes/nd-harbour-office/documents" } as (typeof rec.answers)[number]);
    const withRead = await openPage("/cases/search?case=c-quay&q=harbour", { recording: rec });
    const opened = await follow(withRead, "Documents that mention Harbour office");
    expect(opened.status).toBe(200);
    expect(opened.url).toBe("/cases/dossier?case=c-quay&node=nd-harbour-office");
    expect(opened.text).toContain("Documents that mention Quay crane 4");
  });

  it("DS9: the page has no script of its own and no form: every way on is a link", async () => {
    const page = await openPage(PATH, { recording: "dossier-item" });
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(main.querySelectorAll("blockquote").length).toBeGreaterThan(0);
    expect(main.querySelectorAll("form, button, input, select, textarea")).toHaveLength(0);
    expect(Array.from(dom(page.html).querySelectorAll("script[src]")).map((s) => s.getAttribute("src")).filter((src) => (src ?? "").includes("dossier"))).toEqual([]);
  });
});
