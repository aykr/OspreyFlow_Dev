/**
 * From the graph's inspector to a board, with scripts off (B6, C3, FC9; the owner's R94 (2); spec 02 §2.0b, "From the graph or the map"):
 * an item open in the inspector offers *Add to a board* and *Attach evidence…*, a link *Add to a board* alone (C-0525 Q2: evidence on
 * items only in 0.7.5), each to a holder of the rights a board's writes need, and each to FC9's chooser. Through the kit, against the
 * recorded graph with its rights answered first.
 *
 * Which test fails if the invariant is broken (rules 12 and 13):
 *  - an item's card without the two ways to a board, or either leading anywhere but the chooser      -> GB1
 *  - a link's card offering evidence, or not Add to a board                                         -> GB2
 *  - either offered to a person without Submit data                                                  -> GB3
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

afterEach(async () => {
  await closeAll();
});

const withRights = (rights: string[]): Recording => ({
  answers: [{ request: "GET /v1/me/rights", status: 200, body: { rights } }, ...recording("graph").answers],
});
const linksOf = (html: string): [string, string | null][] =>
  Array.from(new JSDOM(html).window.document.querySelectorAll("a")).map((a) => [(a.textContent ?? "").replace(/\s+/g, " ").trim(), a.getAttribute("href")]);
const SUBMITS = ["investigate", "edit_graph", "trace_ownership", "submit_data"];

describe("from the graph's inspector to a board (R94 (2); FC9)", () => {
  it("GB1: an item's card offers Add to a board and Attach evidence…, each to FC9's chooser for that item", async () => {
    const card = await openPage("/cases/graph?case=c-harbour&node=b7-v-van", { recording: withRights(SUBMITS) });
    expect(card.status).toBe(200);
    const links = linksOf(card.html);
    expect(links).toContainEqual(["Add to a board", "/cases/boards?case=c-harbour&place=b7-v-van"]);
    expect(links).toContainEqual(["Attach evidence…", "/cases/boards?case=c-harbour&evidence=b7-v-van"]);
    await checkPage(card);
  }, 30_000);

  it("GB2: a link's card offers Add to a board for the link, and no evidence (items only in 0.7.5)", async () => {
    // The link's own reads, answered as not found: the offer is the address's, and the inspector says it could not read the link.
    const linkReads: Recording = {
      answers: [
        ...withRights(SUBMITS).answers,
        ...["history", "events?offset=0&limit=50", "notes"].map((part) => ({ request: `GET /v1/investigations/c-harbour/links/e-quay/${part}`, status: 404, body: { error: "link_not_found" } })),
      ],
    };
    const card = await openPage("/cases/graph?case=c-harbour&link=e-quay", { recording: linkReads });
    expect(card.status).toBe(200);
    const links = linksOf(card.html);
    expect(links).toContainEqual(["Add to a board", "/cases/boards?case=c-harbour&place-link=e-quay"]);
    expect(links.some(([text]) => text === "Attach evidence…")).toBe(false);
  }, 30_000);

  it("GB3: neither is offered to a person without Submit data", async () => {
    const card = await openPage("/cases/graph?case=c-harbour&node=b7-v-van", { recording: "graph" });
    expect(card.status).toBe(200);
    const texts = linksOf(card.html).map(([text]) => text);
    expect(texts).not.toContain("Add to a board");
    expect(texts).not.toContain("Attach evidence…");
  }, 30_000);
});
