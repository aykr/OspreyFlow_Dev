/**
 * Batch 2 (0.7.5, the graph family): the graph page, `/cases/graph`, opened with the kit against recorded Conduit answers
 * (`test/recorded/graph.json`).
 *
 * Which test fails if it is broken (rule 12):
 *  - the page, as served, says a read failed before any read was made (the F1 look's "The types of item could not be read
 *    just now", 2 December 2026: the over-cap form's placeholder, served on every load)                          -> B2G1
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";

afterEach(closeAll);

const GRAPH = "/cases/graph?case=c-harbour";

/** Every word in the served page, hidden parts included: what a crawler, or a reader whose script has not run, is given. */
const allWords = (html: string): string => (new JSDOM(html).window.document.body.textContent ?? "").replace(/\s+/g, " ");

describe("the graph page", () => {
  it("B2G1: as served, it claims no read has failed: no read has been made yet", async () => {
    const page = await openPage(GRAPH, { recording: "graph" });
    expect(page.status).toBe(200);
    expect(allWords(page.html)).not.toMatch(/could not be read/i);
  });
});
