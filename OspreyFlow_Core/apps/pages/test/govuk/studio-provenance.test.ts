/**
 * Load data's provenance report on the GOV.UK tree (FC15; the prototype of 5 December 2026, `provrep`; FUNCTIONS row
 * `studio-provenance`; scenario PR): step 5 of the strip, `GET /studio/provenance?dataset=…&period=…`, read as the person from
 * `GET /v1/datasets/{id}/provenance` (items by source, the period's runs) and `GET /v1/datasets/{id}/promotions` (what changed through
 * submitted data, decided in the period). The fake Conduit refuses as the real routes do, in their order (rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a source's row, its share or its words lost, or a kind drawn as its code                              -> PR1
 *  - the period not the one asked, or its choice not a GET form                                             -> PR1
 *  - the runs drawn with counts the reader may not see, or a run's starter drawn as an id                  -> PR2
 *  - a run's links updated and rows withdrawn missing, a run from before them drawn as 0, a withheld run's drawn, "withdrawn"
 *    left to read as "deleted", or a count that is not one read as if it were                               -> PR7
 *  - a submission not decided in the period listed, or one decided in it left out                          -> PR3
 *  - a refusal of the report drawn as its route's words, or anything of another unit's dataset shown      -> PR4 (rules 3 and 4)
 *  - the promotions read refused said as nothing changed                                                   -> PR4
 *  - the CSV not the page's numbers, or not a download                                                     -> PR5
 *  - the strip's step 5 left as words now its page is served                                               -> PR6
 */
import { afterEach, describe, expect, it } from "vitest";

import { ALL_PAGES } from "../../server/allPages.js";
import { ALL_RIGHTS, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { promotion, seedPromotions } from "./promotionsConduit.js";

const NOW = Date.now();
const iso = (daysAgo: number): string => new Date(NOW - daysAgo * 86_400_000).toISOString();

const REPORT = {
  "30d": {
    period: "30d",
    since: iso(30),
    total_items: 21,
    sources: [
      { kind: "pipeline", name: "Visit bookings", items: 10, last_loaded: iso(1) },
      { kind: "pipeline", name: "PIN phone calls", items: 4, last_loaded: null },
      { kind: "merged", name: null, items: 5, last_loaded: null },
      { kind: "other", name: null, items: 1, last_loaded: null },
      { kind: "none", name: null, items: 1, last_loaded: null },
    ],
    runs: [
      { pipeline: "Visit bookings", run: { run_id: "run-2", trigger: "schedule", started_at: iso(1), finished_at: iso(1), outcome: "succeeded", run_as: "eng-1", withheld: false, rows_read: 10, nodes_created: 12, nodes_referenced: 29, edges_created: 3, rows_rejected: 0, links_merged: 4, rows_withdrawn: 6 } },
      { pipeline: "PIN phone calls", run: { run_id: "run-1", trigger: "manual", started_at: iso(2), finished_at: iso(2), outcome: "succeeded", run_as: "eng-1", withheld: true } },
      // FC15 part 2: a run recorded before the ledger kept links updated and rows withdrawn.
      { pipeline: "Visit bookings", run: { run_id: "run-0", trigger: "schedule", started_at: iso(9), finished_at: iso(9), outcome: "succeeded", run_as: "eng-1", withheld: false, rows_read: 9, nodes_created: 8, nodes_referenced: 1, edges_created: 2, rows_rejected: 0, links_merged: null, rows_withdrawn: null } },
    ],
  },
};

// The promotions read asks review_promotions, which ALL_RIGHTS leaves out.
const RIGHTS = [...ALL_RIGHTS, "review_promotions"];
const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}): Promise<World> {
  const w = await world(person({ rights: RIGHTS, provenance: REPORT, ...over }), [], { tree: "govuk", pages: ALL_PAGES });
  seedPromotions(w.me, {
    author: true,
    promotions: [
      promotion({ id: "p-new", status: "committed", proposed_by_name: "Priya Shah", reviewed_by_name: "Alex Morgan", reviewed_at: iso(2), case_name: "Fenwick Moor throw-overs", nodes: 2, links: 1 }),
      promotion({ id: "p-no", status: "rejected", proposed_by_name: "Alex Morgan", reviewed_by_name: "Priya Shah", reviewed_at: iso(3), case_name: "Fenwick Moor throw-overs", nodes: 1, links: 0 }),
      promotion({ id: "p-old", status: "committed", reviewed_by_name: "Old Reviewer", reviewed_at: iso(60) }),
      promotion({ id: "p-wait", status: "awaiting_review" }),
    ],
  });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PAGE = `/studio/provenance?dataset=${DATASET}`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const tableRows = (html: string, caption: string): string[][] => {
  const at = html.indexOf(caption);
  const table = at === -1 ? "" : (/<tbody[\s\S]*?<\/tbody>/.exec(html.slice(at))?.[0] ?? "");
  return [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...(m[1] as string).matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => textOf(c[1] as string).replace(/\s+/g, " ").trim()));
};

describe("Load data's provenance report (Scenario PR)", () => {
  it("PR1: the sources are a table, each its words, items, share and last loaded; the period is a GET form, the one asked chosen", async () => {
    const w = await make();
    const res = await w.get(PAGE);
    expect(res.status).toBe(200);
    expect(textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "").trim()).toBe("Provenance report");
    const place = placeOf(res.text);
    expect(textOf(place)).toContain("Where a dataset's items came from, what changed them, and who.");
    const rows = tableRows(place, "Where the items come from");
    expect(rows.map((r) => r.slice(0, 3))).toEqual([
      ["Visit bookings", "10", "48%"],
      ["PIN phone calls", "4", "19%"],
      ["Merged from cases", "5", "24%"],
      ["Other loads", "1", "5%"],
      ["Drawn or typed, not loaded", "1", "5%"],
    ]);
    expect(rows[1]?.[3]).toBe("Not yet");
    expect(place).toMatch(/<form method="get" action="\/studio\/provenance"/);
    expect(place).toMatch(/<input[^>]*name="period"[^>]*value="30d"[^>]*checked/);
    expect(w.conduit.calls.map((c) => c.path)).toContain(`/v1/datasets/${DATASET}/provenance`);
  });

  it("PR2: the runs of the period, a withheld run's counts said as withheld, the starter said by the trigger, never an id", async () => {
    const w = await make();
    const rows = tableRows(placeOf((await w.get(PAGE)).text), "Pipeline runs");
    expect(rows.map((r) => [r[1], r[3], r[4], r[5], r[8]])).toEqual([
      ["Visit bookings", "12", "29", "3", "The schedule"],
      ["PIN phone calls", "Withheld", "Withheld", "Withheld", "Run now"],
      ["Visit bookings", "8", "1", "2", "The schedule"],
    ]);
    expect(placeOf((await w.get(PAGE)).text)).not.toContain("eng-1");
  });

  it("PR3: what changed through submitted data is the submissions decided in the period, each what, from which case, who added, who verified and the outcome", async () => {
    const w = await make();
    const place = placeOf((await w.get(PAGE)).text);
    expect(textOf(place)).toContain("2 submissions reached a decision in the period.");
    expect(tableRows(place, "What changed through submitted data")).toEqual([
      ["2 items and 1 link", "Fenwick Moor throw-overs", "Priya Shah", "Alex Morgan", "Committed"],
      ["1 item", "Fenwick Moor throw-overs", "Alex Morgan", "Priya Shah", "Rejected"],
    ]);
  });

  it("PR4: access (rules 3 and 4): no Edit pipelines is the report's refusal in words; another unit's dataset is the frame's words; a refused promotions read is said, not drawn as nothing", async () => {
    const noEdit = await make({ rights: RIGHTS.filter((r) => r !== "edit_pipelines") });
    const refused = await noEdit.get(PAGE);
    expect(refused.status).toBe(403);
    expect(textOf(placeOf(refused.text))).toContain("The provenance report is not available to you");
    expect(refused.text).not.toContain("right_required");
    expect(placeOf(refused.text)).not.toContain("<table");
    const denied = await make({ datasetsDenied: [DATASET] });
    const theirs = await denied.get(PAGE);
    expect(theirs.status).toBe(404);
    expect(theirs.text).not.toContain("Visit bookings");
    const noReview = await make({ rights: RIGHTS.filter((r) => r !== "review_promotions") });
    const part = placeOf((await noReview.get(PAGE)).text);
    expect(textOf(part)).toContain("The submissions are not available to you");
    expect(tableRows(part, "Where the items come from")).toHaveLength(5);
  });

  it("PR5: Download the report (CSV) is the page's numbers as a file, the period's", async () => {
    const w = await make();
    const place = placeOf((await w.get(PAGE)).text);
    expect(place).toContain(`href="/studio/provenance?dataset=${DATASET}&amp;period=30d&amp;format=csv"`);
    const csv = await w.get(`${PAGE}&period=30d&format=csv`);
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toMatch(/^text\/csv/);
    expect(csv.headers["content-disposition"]).toMatch(/^attachment; filename="provenance-[^"]+\.csv"$/);
    expect(csv.text).toContain("Source,Items,Share");
    expect(csv.text).toContain("Visit bookings,10,48%");
    expect(csv.text).toContain("Merged from cases,5,24%");
  });

  it("PR6: the strip's step 5 is this page, marked open", async () => {
    const w = await make();
    expect((await w.get(PAGE)).text).toMatch(/<a href="\/studio\/provenance\?dataset=[^"]*" aria-current="step">Provenance report<\/a>/);
  });
});

describe("FC15 part 2: links updated and rows withdrawn (the owner's ruling (a) of 6 December 2026, 09:09)", () => {
  it("PR7: each run's five counts, a run from before said as not recorded (never 0), a withheld run's withheld, what withdrawn means said, in the page and the CSV; a count that is not one is the report's unreadable words", async () => {
    const w = await make();
    const place = placeOf((await w.get(PAGE)).text);
    const head = /<thead[\s\S]*?<\/thead>/.exec(place.slice(place.indexOf("Pipeline runs")))?.[0] ?? "";
    expect([...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => (m[1] as string).trim())).toEqual(["Result", "Pipeline", "When", "Added", "Matched", "Links added", "Links updated", "Rows withdrawn", "Started by"]);
    expect(tableRows(place, "Pipeline runs").map((r) => [r[1], r[6], r[7]])).toEqual([
      ["Visit bookings", "4", "6"],
      ["PIN phone calls", "Withheld", "Withheld"],
      ["Visit bookings", "Not recorded", "Not recorded"],
    ]);
    // "Withdrawn" is not "deleted": the items stay until their load is reverted.
    expect(place).toContain("Rows withdrawn are rows a full refresh no longer found: their timeline events are taken back, and their items stay until their load is reverted.");
    const csv = (await w.get(PAGE + "&period=30d&format=csv")).text;
    expect(csv).toContain("Result,Pipeline,When,Added,Matched,Links added,Links updated,Rows withdrawn,Started by");
    expect(csv).toMatch(/Visit bookings,[^\n]*,12,29,3,4,6,The schedule/);
    expect(csv).toMatch(/Visit bookings,[^\n]*,8,1,2,Not recorded,Not recorded,The schedule/);
    // A strict reader: a count that is not a count makes the report unreadable, never a guessed number.
    // The fixture answers by period (`REPORT["30d"]`), as the route does for the period asked.
    const bad = structuredClone(REPORT) as unknown as Record<string, { runs: { run: Record<string, unknown> }[] }>;
    ((bad["30d"] as { runs: { run: Record<string, unknown> }[] }).runs[0] as { run: Record<string, unknown> }).run["rows_withdrawn"] = "6";
    const refused = await make({ provenance: bad as unknown as typeof REPORT });
    expect(placeOf((await refused.get(PAGE)).text)).toContain("The provenance report could not be read just now.");
  });
});
