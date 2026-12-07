/**
 * A removed case's layer on the GOV.UK tree's Analyst promotions page (slice IS5d3b; FUNCTIONS row `studio-runs-promotions`, page
 * `/studio/runs/promotions`; scenario RP, rows RP13 to RP23, written from `apps/workspace/src/ingest/runs/promotions.tsx`'s
 * `RemovedCaseLayersPanel`). `tests/glass_trees/test_govuk_studio_promotions_scenario.py` holds each row to a test of its id here.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a layer's contents drawn in the list                                                       -> RP13
 *  - a read grant opened by a render, a reload or a link (only the button's own POST opens one)   -> RP14
 *  - Cancel leaving the grant open                                                                -> RP15
 *  - the merge's body, an item that fails a check sent, the banner                               -> RP16
 *  - Delete offered or sent before its dry run; the banner not saying promoted items are untouched -> RP17
 *  - `no_layer` not said in its words                                                             -> RP18
 *  - the section drawn from the person's rights; a forged write not refused                       -> RP19
 *  - a write not checked for its anti-forgery token                                               -> RP20
 *  - the row's route not written                                                                  -> RP23
 * The fake Conduit refuses as the routes do, in their order (`./removedLayersConduit.ts`, rule 15).
 */
import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it } from "vitest";

import { ALL_RIGHTS, CASE_ID, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { promotion, seedPromotions } from "./promotionsConduit.js";
import { DELETED_WORDS, NOT_AN_AUTHOR_LAYER_WORDS, NO_LAYER_WORDS, seedRemovedLayers } from "./removedLayersConduit.js";
import type { RemovedLayersSeed } from "./removedLayersConduit.js";

const RIGHTS = [...ALL_RIGHTS, "review_promotions", "investigate"];

function SEED(): RemovedLayersSeed {
  return {
    author: true,
    datasetName: "Harbour prison extract (synthetic)",
    policy: "author_promotes",
    cases: [
      { investigation_id: "case-old", name: "Old wing review", items: 3, links: 1, size_bytes: 2048, mergeable: true, why_not: null, layer: true },
      { investigation_id: "case-bare", name: "Closed gate review", items: 0, links: 0, size_bytes: 0, mergeable: true, why_not: null, layer: false },
    ],
    items: {
      "case-old": [
        { item_id: "o1", element_id: "eo1", kind: "node", type: "Person", label: "Sam Example", marking: "OFFICIAL", follows: false, source: null, target: null, problems: [] },
        { item_id: "o2", element_id: "eo2", kind: "node", type: "Person", label: "Kit Example", marking: "SECRET", follows: false, source: null, target: null, problems: ["It is marked SECRET, above the dataset's highest allowed marking."] },
      ],
    },
    grants: [],
    deleted: [],
  };
}

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, seed: RemovedLayersSeed = SEED()): Promise<World> {
  const w = await world(person({ rights: RIGHTS, ...over }), [], { tree: "govuk" });
  seedPromotions(w.me, { author: true, promotions: [promotion()] });
  seedRemovedLayers(w.me, seed);
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const LIST = `/studio/runs/promotions?dataset=${DATASET}`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const sectionOf = (html: string): string => /<section class="studio-removed-layers"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? "";
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const layerCalls = (w: World, method: string, tail: RegExp) => w.conduit.calls.filter((c) => c.method === method && c.path.startsWith(`/v1/datasets/${DATASET}/`) && tail.test(c.path));
const act = (w: World, action: string, fields: Record<string, string | string[]> = {}, csrf?: string | false) => {
  const pairs: [string, string][] = [["dataset", DATASET], ["action", action]];
  for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) pairs.push([k, x]);
  return w.postPairs("/studio/runs/promotions", pairs, csrf);
};
const opened = (w: World) => layerCalls(w, "POST", /\/removed-cases\/[^/]+\/merge-sheet$/);
/** The button's POST, then the sheet the 303 leads to (catch-up, 29 November 2026: the sheet is a GET, so a reload opens nothing). */
const openSheet = async (w: World, removed: string) => {
  const press = await act(w, "layer-open", { removed });
  return press.status === 303 ? w.get(String(press.headers["location"])) : press;
};

describe("A removed case's layer on the GOV.UK tree (Scenario RP)", () => {
  it("RP13: the removed cases are a table of names and counts only, with nothing of their contents", async () => {
    const w = await make();
    const s = sectionOf((await w.get(LIST)).text);
    expect(s).toContain('<h2 class="govuk-heading-m" id="removed-layers-title">Removed cases\' layers</h2>'.replace("'", "&#39;"));
    expect(textOf(s)).toContain("What analysts drew in a case that has been removed, kept read-only.");
    const rows = [...s.matchAll(/<tr class="govuk-table__row">([\s\S]*?)<\/tr>/g)].slice(1).map((m) => [...(m[1] as string).matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)));
    expect(rows.map((r) => r.slice(0, 2))).toEqual([["Old wing review", "4 items"], ["Closed gate review", "0 items"]]);
    for (const content of ["Sam Example", "Kit Example", "Person"]) expect(s).not.toContain(content);
  });

  it("RP14: no grant is opened by a render, a reload or a link: only the button's own POST opens one", async () => {
    const w = await make();
    for (let i = 0; i < 3; i += 1) await w.get(LIST);
    await w.get(`${LIST}&layer=case-old`);
    expect(opened(w)).toEqual([]);
    const s = sectionOf((await w.get(LIST)).text);
    // Merge into the dataset is a POST button in a form, never a link.
    expect(s).toMatch(/<button type="submit" class="govuk-button govuk-button--secondary" name="action" value="layer-open">Merge into the dataset<span class="govuk-visually-hidden"> from Old wing review<\/span><\/button>/);
    expect(s).not.toMatch(/<a [^>]*merge-sheet/);
    const press = await act(w, "layer-open", { removed: "case-old" });
    // Catch-up, 29 November 2026 (kind 2): the press answers 303 to the sheet as a GET, so a reload or Back reads it through the
    // grant again and opens no second one.
    expect(press.status).toBe(303);
    const at = String(press.headers["location"]);
    expect(at).not.toContain("case-old");
    const shown = await w.get(at);
    await w.get(at);
    expect(opened(w)).toHaveLength(1);
    expect(textOf(placeOf(shown.text))).toContain("Merge Old wing review");
    // The sheet holds no link that leaves the grant open: Cancel, a POST, is the one way out.
    expect(placeOf(shown.text)).not.toMatch(/<a class="govuk-link" href="[^"]*promotions[^"]*">/);
    expect(textOf(placeOf(shown.text))).toContain("Opening this sheet let you read this one layer, for this merge alone; it is recorded in the audit and ends when the merge closes.");
  });

  it("RP15: Merge into the dataset, then Cancel: one grant opened, then closed by its DELETE; nothing merged", async () => {
    const w = await make();
    const sheet = placeOf((await openSheet(w, "case-old")).text);
    expect(sheet).toContain("Merge Old wing review&#39;s layer into Harbour prison extract (synthetic)");
    expect(sheet).toMatch(/<button type="submit" class="govuk-button govuk-button--secondary" name="action" value="layer-cancel">Cancel<\/button>/);
    const cancelled = await act(w, "layer-cancel", { grant: "grant-1" });
    expect(cancelled.status).toBe(303);
    expect(layerCalls(w, "DELETE", /\/layer-merges\/grant-1$/)).toHaveLength(1);
    expect(layerCalls(w, "POST", /\/layer-merges\//)).toEqual([]);
    expect(bannerOf((await w.get(LIST)).text)).toBe("The merge was cancelled: nothing was merged, and the layer is closed to you again.");
  });

  it("RP16: Merge posts the ticked items that may go, through the grant, then React's banner", async () => {
    const w = await make();
    const sheet = placeOf((await openSheet(w, "case-old")).text);
    expect(sheet).toMatch(/value="o1" checked>/);
    expect(sheet).toMatch(/value="o2" disabled aria-describedby="layer-merge-item-o2-why">/);
    const done = await act(w, "layer-merge", { grant: "grant-1", item: ["o1", "o2"] });
    expect(done.status).toBe(303);
    expect(layerCalls(w, "POST", /\/layer-merges\/grant-1$/).map((c) => JSON.parse(c.body))).toEqual([{ item_ids: ["o1"] }]);
    expect(bannerOf((await w.get(LIST)).text)).toBe("Merged from Old wing review: Committed.");
    // Nothing ticked: said, and nothing sent.
    const again = await make();
    await openSheet(again, "case-old");
    const none = await act(again, "layer-merge", { grant: "grant-1" });
    expect(none.status).toBe(400);
    expect(summaryOf(none.text)).toBe("Tick at least one item to go.");
    expect(layerCalls(again, "POST", /\/layer-merges\//)).toEqual([]);
  });

  it("RP17: Delete… posts its dry run and shows what it would do; only then Delete the layer; the banner says promoted items are untouched", async () => {
    const w = await make();
    const list = sectionOf((await w.get(LIST)).text);
    expect(list).not.toContain("Delete the layer");
    const asked = await act(w, "layer-delete-ask", { removed: "case-old" });
    expect(asked.status).toBe(200);
    expect(layerCalls(w, "POST", /\/removed-cases\/case-old\/delete\/dry-run$/)).toHaveLength(1);
    const s = sectionOf(asked.text);
    expect(textOf(s)).toContain("Old wing review's layer holds 3 items and 1 links (2048 bytes). Deleting it withdraws those not promoted; promoted items are never touched. Nothing has been written. Delete it? Its items are withdrawn and kept in the audit.");
    expect(s).toMatch(/<button type="submit" class="govuk-button govuk-button--warning" name="action" value="layer-delete">Delete the layer<\/button>/);
    expect(s).toContain(`<a class="govuk-link" href="/studio/runs/promotions?dataset=${DATASET}">Keep it</a>`);
    // Delete the layer without its dry run (another case's): refused on the page, nothing sent.
    const unasked = await act(w, "layer-delete", { removed: "case-bare" });
    expect(unasked.status).toBe(409);
    expect(summaryOf(unasked.text)).toBe("Ask to delete it first: Delete… shows what deleting the layer would do.");
    const done = await act(w, "layer-delete", { removed: "case-old" });
    expect(done.status).toBe(303);
    expect(layerCalls(w, "DELETE", /\/removed-cases\/[^/]+\/layer$/).map((c) => c.path)).toEqual([`/v1/datasets/${DATASET}/removed-cases/case-old/layer`]);
    expect(bannerOf((await w.get(LIST)).text)).toBe(`Old wing review: ${DELETED_WORDS}`);
  });

  it("RP18: a case that holds no layer is said in the route's words", async () => {
    const w = await make();
    const res = await act(w, "layer-open", { removed: "case-bare" });
    expect(res.status).toBe(404);
    expect(summaryOf(res.text)).toBe(NO_LAYER_WORDS);
    const asked = await act(w, "layer-delete-ask", { removed: "case-bare" });
    expect(summaryOf(asked.text)).toBe(NO_LAYER_WORDS);
  });

  it("RP19: a non-Author sees no section; their forged writes are posted, refused in the route's words, and nothing is granted", async () => {
    const seed = SEED();
    seed.author = false;
    const w = await make({}, seed);
    const res = await w.get(LIST);
    expect(sectionOf(res.text)).toBe("");
    expect(res.text).not.toContain("Old wing review");
    for (const [action, fields] of [["layer-open", { removed: "case-old" }], ["layer-delete-ask", { removed: "case-old" }], ["layer-merge", { grant: "grant-1", item: "o1" }], ["layer-cancel", { grant: "grant-1" }]] as const) {
      const forged = await act(w, action, fields);
      expect(forged.status, action).toBe(403);
      expect(textOf(placeOf(forged.text)), action).toContain(NOT_AN_AUTHOR_LAYER_WORDS);
    }
    expect(seed.grants).toEqual([]);
    // Without the right to write (investigate): one sentence, and nothing granted.
    const noRight = await make({ rights: [...ALL_RIGHTS, "review_promotions"] });
    const refused = await act(noRight, "layer-open", { removed: "case-old" });
    expect(refused.status).toBe(403);
    expect(textOf(placeOf(refused.text))).toBe("Changing this layer is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    // A grant that is not open (another's, closed, or made up): the route's words.
    const w2 = await make();
    const closed = await act(w2, "layer-merge", { grant: "grant-9", item: "o1" });
    expect(closed.status).toBe(403);
    expect(textOf(placeOf(closed.text))).toContain("This merge is closed: open Merge into the dataset again to read the layer.");
  });

  it("RP20: each layer write without its anti-forgery token is refused, and the Conduit is never asked", async () => {
    const w = await make();
    for (const [action, fields] of [["layer-open", { removed: "case-old" }], ["layer-cancel", { grant: "grant-1" }], ["layer-merge", { grant: "grant-1", item: "o1" }], ["layer-delete-ask", { removed: "case-old" }], ["layer-delete", { removed: "case-old" }]] as const) {
      expect((await act(w, action, fields, false)).status, action).toBe(403);
    }
    expect(w.conduit.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  it("RP23: the row closes: studio-runs-promotions' route is the page's path, which the GOV.UK route list holds once", async () => {
    const functions = readFileSync(new URL("../../FUNCTIONS.yaml", import.meta.url), "utf8");
    const row = /\n  - id: studio-runs-promotions\n(?:    [^\n]*\n)*?    route: "([^"]*)"/.exec(functions);
    expect(row?.[1]).toBe("/studio/runs/promotions");
    const routes = readFileSync(new URL("../../tree-govuk/routes.yaml", import.meta.url), "utf8");
    expect(routes.split("\n").filter((line) => line.trim() === "- /studio/runs/promotions")).toHaveLength(1);
  });
});
