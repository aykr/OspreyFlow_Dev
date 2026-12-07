// FC4 (the conductor's ruling C-2135; ADR-112 Amendment 15): one item's Provenance page, `/cases/provenance?case=…&node=…`, drawn by
// the server from `GET /v1/investigations/{case}/nodes/{node}/provenance`, whole with no script.
//
// Which test fails if it is broken (rule 12):
//  - a part of the prototype's drawer missing, or its words other than the page's own                         -> PV1
//  - sources said per fact, as if stored so, rather than per item (as stored), or the sentence missing          -> PV2
//  - a model-made item not said to stay inferred until a person confirms it (rule 5)                           -> PV3
//  - how the item was loaded said where the route says nothing of it (another unit's pipeline is not said to
//    exist, M3: one sentence true of that and of no run on record); an id or an internal word on the page      -> PV4
//  - the other cases cut by the cap and not said to be cut (rule 2), or said with a count                      -> PV5
//  - an item drawn by a person said to have a loading not shown (it was never loaded)                         -> PV8
//  - the route's refusals said as anything but what they are: the right (403), the item or case (404), a fault  -> PV6
//  - the address taking any other shape than one case and one item                                             -> PV7
//  - the page not gathered by name: not in the page table, the tree's routes, the function ids or the case's places   -> PV9
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { withoutCaseBar } from "../support/caseBar.js";
import { fileURLToPath } from "node:url";
import { ALL_PAGES } from "../../server/allPages.js";
import { functionIdsFromFile } from "../../server/pages.js";
import { servedRoutes } from "../../server/places.js";
import { classify } from "../../server/views/casePartsWords.js";

afterEach(closeAll);

const PATH = "/cases/provenance?case=c-quay&node=n-crane";
const READ = "GET /v1/investigations/c-quay/nodes/n-crane/provenance";
const FRAME = recording("item-provenance").answers.filter((a) => a.request !== READ);

function answering(status: number, body?: unknown): Recording {
  return { answers: [{ request: READ, status, body }, ...FRAME] };
}
function withBody(change: (body: Record<string, unknown>) => void): Recording {
  const body = JSON.parse(JSON.stringify(recording("item-provenance").answers[0]?.body)) as Record<string, unknown>;
  change(body);
  return answering(200, body);
}
const mainOf = (html: string): Element => new JSDOM(withoutCaseBar(html)).window.document.querySelector("main") as Element;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const partOf = (main: Element, heading: string): Element | null => main.querySelector(`[data-provenance-part="${heading}"]`);

describe("one item's provenance (FC4; C-2135)", () => {
  it("PV1: the item's heading and its parts in the prototype's order: facts, how it reached the data, this case, dossiers, other cases", async () => {
    const page = await openPage(PATH, { recording: "item-provenance" });
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(words(main.querySelector("h1"))).toBe("Provenance: Quay crane 4");
    expect(Array.from(main.querySelectorAll("h2")).map(words)).toEqual([
      "Where each fact comes from",
      "How it reached the data",
      "In this case",
      "In dossiers",
      "In your other cases",
    ]);
    const reached = partOf(main, "reached");
    expect(Array.from(reached?.querySelectorAll("dt") ?? []).map(words)).toEqual(["Source", "Loaded by", "Run", "First seen", "Matched"]);
    expect(Array.from(reached?.querySelectorAll("dd") ?? []).map(words)).toEqual([
      "Recorded",
      "Harbour log loader",
      "2 March 2026, 06:00 to 06:05 UTC",
      "3 March 2026",
      "Same as Crane four",
    ]);
    expect(Array.from(partOf(main, "case")?.querySelectorAll("li") ?? []).map(words)).toEqual([
      "Added to the case's graph: Seeded, 4 March 2026",
      "Taken off the case's graph: Removed, 5 March 2026",
      "Added to the case's graph: Expanded, 6 March 2026",
    ]);
    expect(words(partOf(main, "dossiers"))).toContain("not built yet");
    expect(Array.from(partOf(main, "other")?.querySelectorAll("li") ?? []).map(words)).toEqual(["Quay review"]);
    expect(page.text).toContain("You see what your clearance and codes allow. Nothing here hints at items you can't see.");
    // The way back is the case's graph with this item open in the Inspector.
    expect(Array.from(main.querySelectorAll("a")).map((a) => a.getAttribute("href"))).toContain("/cases/graph?case=c-quay&node=n-crane");
    await checkPage(page);
  });

  it("PV2: each fact with the item's own source, and the plain sentence that sources are kept per item, not per fact", async () => {
    const page = await openPage(PATH, { recording: "item-provenance" });
    const facts = partOf(mainOf(page.html), "facts");
    expect(Array.from(facts?.querySelectorAll("thead th") ?? []).map(words)).toEqual(["Fact", "Value", "Source"]);
    expect(Array.from(facts?.querySelectorAll("tbody tr") ?? []).map((tr) => Array.from(tr.querySelectorAll("th, td")).map(words))).toEqual([
      ["Name", "Quay crane 4", "The item's own sources"],
      ["Operator", "Harbour Board", "The item's own sources"],
    ]);
    expect(words(facts)).toContain("Sources are kept for the whole item, not for each fact, so every fact here comes from the item's own sources.");
  });

  it("PV3: a model-made item is said to stay inferred until a person confirms it, and which model, how sure", async () => {
    const page = await openPage(PATH, {
      recording: withBody((b) => {
        Object.assign(b, { state: "inferred", stays_inferred: true, extracted_by: "model-x", extraction_confidence: 0.62 });
      }),
    });
    expect(page.status).toBe(200);
    const reached = partOf(mainOf(page.html), "reached");
    expect(words(reached)).toContain("Suggested by a model (model-x, 62% sure). It stays a suggestion until a person confirms it.");
    for (const word of ["inferred", "asserted", "Inferred"]) expect(page.text, word).not.toContain(word);
  });

  it("PV4: where the route says nothing of how the item was loaded, one sentence true whatever the reason; no id, no internal word", async () => {
    const page = await openPage(PATH, {
      recording: withBody((b) => {
        b["loaded"] = null;
      }),
    });
    expect(page.status).toBe(200);
    const reached = partOf(mainOf(page.html), "reached");
    expect(words(reached)).toContain("How this item was loaded isn't shown to you.");
    expect(Array.from(reached?.querySelectorAll("dt") ?? []).map(words)).not.toContain("Loaded by");
    expect(Array.from(reached?.querySelectorAll("dt") ?? []).map(words)).not.toContain("Run");
    for (const word of ["n-crane", "load-", "recipe", "pipeline you cannot open", "sources_withheld", "inferred", "asserted"]) {
      expect(words(mainOf(page.html)).replace("Provenance: ", ""), word).not.toContain(word);
    }
  });

  it("PV8: an item drawn by a person was never loaded, so the sentence that its loading isn't shown is not said; its source is said as drawn (the review of the page, S2)", async () => {
    const page = await openPage(PATH, {
      recording: withBody((b) => {
        Object.assign(b, { drawn: true, loaded: null });
      }),
    });
    expect(page.status).toBe(200);
    const reached = partOf(mainOf(page.html), "reached");
    expect(words(reached)).not.toContain("How this item was loaded isn't shown to you.");
    expect(Array.from(reached?.querySelectorAll("dd") ?? []).map(words)[0]).toBe("Drawn by a person");
    // M3 still holds for an item not drawn: no run on record and another unit's pipeline are both `loaded: null`, said alike.
    const loadedUnsaid = await openPage(PATH, { recording: withBody((b) => void (b["loaded"] = null)) });
    expect(words(partOf(mainOf(loadedUnsaid.html), "reached"))).toContain("How this item was loaded isn't shown to you.");
  });

  it("PV5: the other cases cut by the cap are said to be cut, never counted; none is said as none", async () => {
    const limited = await openPage(PATH, {
      recording: withBody((b) => {
        Object.assign(b, { other_cases: [{ name: "Quay review" }], other_cases_limited: true });
      }),
    });
    const other = partOf(mainOf(limited.html), "other");
    expect(words(other)).toContain("Only the first cases are shown here.");
    expect(words(other)).not.toMatch(/\d+ (more |other )?cases?/);
    const none = await openPage(PATH, {
      recording: withBody((b) => {
        Object.assign(b, { other_cases: [], other_cases_limited: false });
      }),
    });
    expect(words(partOf(mainOf(none.html), "other"))).toContain("None of your other cases holds this item.");
  });

  it("PV6: the route's refusals: the right, the item or case not found, and a fault, each in its own words", async () => {
    const right = await openPage(PATH, { recording: answering(403, { detail: { error: "right_required", right: "investigate" } }) });
    expect(right.status).toBe(403);
    expect(right.text).toContain("investigate cases");
    const gone = await openPage(PATH, { recording: answering(404, { detail: "Not Found" }) });
    expect(gone.status).toBe(404);
    expect(gone.text).toContain("This item could not be found in this case, or you cannot see it.");
    const fault = await openPage(PATH, { recording: answering(500, { detail: "boom" }) });
    expect(fault.status).toBe(502);
    expect(fault.text).toContain("could not be read just now");
    for (const page of [right, gone, fault]) expect(page.text).not.toContain("Where each fact comes from");
  });

  it("PV9: the gathered census names the page: the page table, the GOV.UK tree's routes, the function ids, and a page of one thing in a case (the review of the page, S3)", () => {
    const page = ALL_PAGES.find((p) => p.path === "/cases/provenance");
    expect(page?.id).toBe("item-provenance");
    expect(page?.trees).toEqual(["govuk"]);
    expect(servedRoutes(fileURLToPath(new URL("../../tree-govuk/", import.meta.url))).has("/cases/provenance")).toBe(true);
    expect(functionIdsFromFile().has("item-provenance")).toBe(true);
    expect(classify("/cases/provenance")).toBe("one-thing");
  });

  it("PV7: any other address is the one 404, and nothing is asked", async () => {
    for (const path of ["/cases/provenance?case=c-quay", "/cases/provenance?node=n-crane", "/cases/provenance?case=c-quay&node=n-crane&node=n-other"]) {
      const page = await openPage(path, { recording: { answers: [] } });
      expect(page.status, path).toBe(404);
      expect(page.calls, path).toEqual([]);
    }
  });
});
