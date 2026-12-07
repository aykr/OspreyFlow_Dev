/**
 * Merge a drawn dataset on the GOV.UK tree (slice IS5d4; FUNCTIONS row `studio-runs-drawn-merge`, page `/studio/runs/drawn-merge`;
 * scenario DW, written from the React screen `apps/workspace/src/ingest/runs/drawnMerge.tsx`). `tests/glass_trees/test_govuk_studio_
 * drawn_merge_scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a target the route did not offer drawn, or the targets as anything but radios                         -> DW1
 *  - an empty choice where the route said why none                                                           -> DW2
 *  - the mapping not sent with the sheet's read, or `not_a_mapping` lost                                     -> DW3
 *  - a match ticked by default (rule 5), or `more_matches` cut silently                                      -> DW4
 *  - an item that fails a check offered or sent (the rights check)                                           -> DW5
 *  - the dry run's body or words                                                                             -> DW6
 *  - Merge offered before a dry run, or its body not exactly `DrawnMergeInput`                               -> DW7
 *  - Send for review not said under a second person's review                                                 -> DW8
 *  - a refusal drawn with what it refused; a target offered from the page's own guess                       -> DW9
 *  - the held dry run not compared with the choices merged                                                  -> DW10
 *  - a step not checked for its anti-forgery token                                                          -> DW11
 *  - the row's route not written                                                                             -> DW14
 * The fake Conduit refuses as the routes do, in their order (`./drawnMergeConduit.ts`, rule 15).
 */
import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it } from "vitest";

import { ALL_RIGHTS, CASE_ID, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { NOT_A_TARGET_WORDS, NOT_DRAWN_WORDS, seedDrawnMerge } from "./drawnMergeConduit.js";
import type { DrawnMergeSeed, FakeItem } from "./drawnMergeConduit.js";

const RIGHTS = [...ALL_RIGHTS, "merge_datasets"];
const item = (over: Partial<FakeItem> & Pick<FakeItem, "item_id" | "label">): FakeItem => ({
  element_id: `el-${over.item_id}`,
  kind: "node",
  type: "Vehicle",
  marking: "OFFICIAL",
  follows: false,
  source: null,
  target: null,
  problems: [],
  ...over,
});

function SEED(): DrawnMergeSeed {
  return {
    drawn: true,
    drawnName: "Gate drawing",
    targets: [
      { dataset_id: "harbour-main", name: "Harbour main", highest_marking: "OFFICIAL-SENSITIVE", policy: "author_promotes" },
      { dataset_id: "harbour-review", name: "Harbour reviewed", highest_marking: "OFFICIAL", policy: "second_person_reviews" },
    ],
    mapping: [
      { kind: "node", drawn_type: "Vehicle", target_type: "Vehicle", items: 2, why_not: null, choices: ["Vehicle", "Asset"], drawn_properties: ["colour", "plate"] },
      { kind: "node", drawn_type: "Note", target_type: null, items: 1, why_not: "Harbour main's model has no type Note.", choices: ["Vehicle", "Asset"], drawn_properties: ["text"] },
    ],
    targetTypes: [
      { kind: "node", name: "Vehicle", properties: ["colour", "plate"], required: [] },
      { kind: "node", name: "Asset", properties: ["description", "plate"], required: ["description"] },
    ],
    items: [
      item({ item_id: "i1", label: "Blue van" }),
      item({ item_id: "i2", label: "Red car", marking: "SECRET", problems: ["It is marked SECRET, above Harbour main's highest allowed marking, OFFICIAL-SENSITIVE.", "Its source is not one this dataset may hold."] }),
      item({ item_id: "i3", label: "Seen twice", type: "Note" }),
    ],
    matches: [{ drawn: "el-i1", drawn_label: "Blue van", loaded: "n9", loaded_label: "Blue Transit van", loaded_type: "Vehicle", score: 0.87, why: "same plate" }],
    moreMatches: true,
    checks: [
      { name: "ceiling", passed: false, words: "One item is marked above Harbour main's highest allowed marking." },
      { name: "unit", passed: true, words: "Every item is of the drawing's unit." },
    ],
  };
}

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, seed: DrawnMergeSeed = SEED()): Promise<World> {
  const w = await world(person({ rights: RIGHTS, ...over }), [], { tree: "govuk" });
  seedDrawnMerge(w.me, seed);
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PAGE = `/studio/runs/drawn-merge?dataset=${DATASET}`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const calls = (w: World, route: string) => w.conduit.calls.filter((c) => c.path === `/v1/datasets/${DATASET}/${route}`);
const MAPPED = { "type:node:Vehicle": "Vehicle", "type:node:Note": "" };
const step = (w: World, action: string, fields: Record<string, string | string[]> = {}, csrf?: string | false) => {
  const pairs: [string, string][] = [["dataset", DATASET], ["action", action]];
  for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) pairs.push([k, x]);
  return w.postPairs("/studio/runs/drawn-merge", pairs, csrf);
};
const MATCH = JSON.stringify(["el-i1", "n9"]);
const choices = (over: Record<string, string | string[]> = {}) => ({ target: "harbour-main", ...MAPPED, item: ["i1"], ...over });

describe("Merge a drawn dataset on the GOV.UK tree (Scenario DW)", () => {
  it("DW1: the targets the route offers are radios, then Map and match", async () => {
    const w = await make();
    const res = await w.get(PAGE);
    expect(res.status).toBe(200);
    const p = placeOf(res.text);
    expect(p).toContain('<h2 class="govuk-heading-l">Merge into a dataset…</h2>');
    expect(textOf(p)).toContain("Gate drawing is a drawing that is its own dataset.");
    const radios = [...p.matchAll(/<input class="govuk-radios__input" id="[^"]*" name="target" type="radio" value="([^"]*)">\s*<label class="govuk-label govuk-radios__label" for="[^"]*">([^<]*)<\/label>/g)].map((m) => [m[1], m[2]]);
    expect(radios).toEqual([["harbour-main", "Harbour main"], ["harbour-review", "Harbour reviewed"]]);
    expect(p).toMatch(/<button type="submit" class="govuk-button govuk-button--secondary" name="action" value="open">Map and match<\/button>/);
    expect(calls(w, "merge-targets")).toHaveLength(1);
    // The Runs place links here for a drawn dataset.
    expect(placeOf((await w.get(`/studio/runs?dataset=${DATASET}`)).text)).toContain(`<a class="govuk-link" href="/studio/runs/drawn-merge?dataset=${DATASET}">Merge this drawing into a dataset</a>`);
  });

  it("DW2: no target: the route's why-none in React's words, and no further step", async () => {
    const w = await make({}, { ...SEED(), targets: [] });
    const p = placeOf((await w.get(PAGE)).text);
    expect(textOf(p)).toContain("There is no dataset you may merge it into: you must be one of a dataset's Authors, in this drawing's unit.");
    expect(p).not.toContain('name="target"');
    expect(p).not.toContain("Map and match");
    // A dataset that is not drawn: the route's words, and no link from Runs.
    const notDrawn = await make({}, { ...SEED(), drawn: false });
    expect(textOf(placeOf((await notDrawn.get(PAGE)).text))).toContain(NOT_DRAWN_WORDS);
    expect(placeOf((await notDrawn.get(`/studio/runs?dataset=${DATASET}`)).text)).not.toContain("Merge this drawing");
  });

  it("DW3: Map the models: a select per drawn type; the sheet is read again with the mapping; a mapping the route refuses is said on its step", async () => {
    const w = await make();
    const opened = await step(w, "open", { target: "harbour-main" });
    expect(opened.status).toBe(200);
    const p = placeOf(opened.text);
    expect(p).toContain("Merge Gate drawing into Harbour main");
    expect(p).toContain('<h3 class="govuk-heading-m" id="drawn-merge-map">1. Map the models</h3>');
    expect(p).toMatch(/<select class="govuk-select" id="drawn-merge-type-0" name="type:node:Vehicle"><option value="">Leave out<\/option><option value="Vehicle" selected>Vehicle<\/option><option value="Asset">Asset<\/option><\/select>/);
    expect(textOf(p)).toContain("Harbour main's model has no type Note.");
    expect(calls(w, "merge-sheet").map((c) => [c.query.get("target"), c.query.get("mapping")])).toEqual([["harbour-main", null]]);
    // Vehicle mapped onto Asset: read again with the mapping, and each drawn property's place offered.
    const remapped = await step(w, "map", choices({ "type:node:Vehicle": "Asset" }));
    // Each later step reads the sheet as it stands, then again under the mapping posted (the read the matches come from).
    expect(calls(w, "merge-sheet").map((c) => c.query.get("mapping") === null)).toEqual([true, true, false]);
    expect(JSON.parse(calls(w, "merge-sheet")[2]?.query.get("mapping") ?? "null")).toEqual([
      { kind: "node", drawn_type: "Vehicle", target_type: "Asset", properties: [{ drawn_property: "colour", target_property: null }, { drawn_property: "plate", target_property: "plate" }] },
      { kind: "node", drawn_type: "Note", target_type: null, properties: [] },
    ]);
    const rp = placeOf(remapped.text);
    expect(textOf(rp)).toContain("Each goes in as a new Asset, a new item beside its drawn one, which stays on the drawing.");
    expect(rp).toMatch(/<label class="govuk-label" for="drawn-merge-type-0-colour">colour goes into<\/label>\s*<select class="govuk-select" id="drawn-merge-type-0-colour" name="place:node:Vehicle:colour"><option value="" selected>Not carried \(it stays on the drawing\)<\/option><option value="description">description \(required\)<\/option><option value="plate">plate<\/option><\/select>/);
    // A type the target's model has not: the route's words, on step 1, the choices kept.
    const refused = await step(w, "map", choices({ "type:node:Vehicle": "Spaceship" }));
    expect(refused.status).toBe(422);
    expect(summaryOf(refused.text)).toBe("Spaceship is not a type of Harbour main's model: choose from Map again.");
    expect(placeOf(refused.text)).toContain('name="type:node:Vehicle"');
  });

  it("DW4: matches are unticked suggestions, each tagged as not confirmed; more than are listed is said", async () => {
    const w = await make();
    const p = placeOf((await step(w, "open", { target: "harbour-main" })).text);
    expect(p).toContain(
      `<input class="govuk-checkboxes__input" id="drawn-merge-match-0" name="match" type="checkbox" value="${JSON.stringify(["el-i1", "n9"]).replace(/"/g, "&quot;")}">`,
    );
    expect(textOf(p)).toContain("Blue van looks like Blue Transit van (Vehicle): same plate, 87% Suggested: a person confirms it later");
    expect(textOf(p)).toContain("Each one you tick is proposed as the same, for a person to confirm later; neither item is changed.");
    expect(textOf(p)).toContain("More looked alike than are listed here; only these may be chosen in this merge.");
    expect(p).not.toMatch(/name="match"[^>]*checked/);
  });

  it("DW5: the rights check: an item that fails a check is a disabled box with every failing check in words, and never in a body", async () => {
    const w = await make();
    const p = placeOf((await step(w, "open", { target: "harbour-main" })).text);
    expect(p).toMatch(/<input class="govuk-checkboxes__input" id="drawn-merge-item-i2" name="item" type="checkbox" value="i2" disabled aria-describedby="drawn-merge-item-i2-why">/);
    expect(textOf(/<div id="drawn-merge-item-i2-why" class="govuk-hint govuk-checkboxes__hint">([\s\S]*?)<\/div>/.exec(p)?.[1] ?? "")).toBe(
      "Cannot go: It is marked SECRET, above Harbour main's highest allowed marking, OFFICIAL-SENSITIVE. Its source is not one this dataset may hold.",
    );
    // Ticked as the sheet opens: every item that may go.
    expect(p).toMatch(/value="i1" checked>/);
    expect(p).toMatch(/value="i3" checked>/);
    expect(textOf(p)).toContain("Not passed One item is marked above Harbour main's highest allowed marking.");
    // Posted all the same, the page leaves it out of the body: the route never sees it.
    await step(w, "dry-run", choices({ item: ["i1", "i2"] }));
    expect(calls(w, "merges/dry-run").map((c) => JSON.parse(c.body).item_ids)).toEqual([["i1"]]);
  });

  it("DW6: the dry run posts the choices and says what it would do, in words; nothing is written", async () => {
    const w = await make();
    const res = await step(w, "dry-run", choices({ match: [MATCH], item: ["i1", "i3"] }));
    expect(res.status).toBe(200);
    expect(calls(w, "merges/dry-run").map((c) => JSON.parse(c.body))).toEqual([
      {
        target_dataset_id: "harbour-main",
        item_ids: ["i1", "i3"],
        matches: [{ drawn: "el-i1", loaded: "n9" }],
        mapping: [
          { kind: "node", drawn_type: "Vehicle", target_type: "Vehicle", properties: [] },
          { kind: "node", drawn_type: "Note", target_type: null, properties: [] },
        ],
      },
    ]);
    expect(calls(w, "merges")).toEqual([]);
    const said = textOf(/<div class="govuk-inset-text" role="status">([\s\S]*?)<\/div>/.exec(res.text)?.[1] ?? "");
    expect(said).toContain("It would add 1 item and 0 links to Harbour main, and propose 1 match. Nothing has been written.");
    expect(said).toContain("Seen twice: Its type, Note, goes into no type of Harbour main (Map): it stays on the drawing, read-only.");
    // The choices are kept: the match stays ticked.
    expect(placeOf(res.text)).toMatch(/name="match" type="checkbox" value="[^"]*" checked>/);
  });

  it("DW7: Merge is offered only after a dry run of the same choices, and posts exactly DrawnMergeInput; then the banner", async () => {
    const w = await make();
    const before = placeOf((await step(w, "open", { target: "harbour-main" })).text);
    expect(before).toMatch(/<button type="submit" class="govuk-button" name="action" value="merge" disabled aria-describedby="drawn-merge-waits">4\. Merge<\/button>/);
    expect(textOf(before)).toContain("Merge waits for the dry run.");
    const dry = placeOf((await step(w, "dry-run", choices({ match: [MATCH] }))).text);
    expect(dry).toMatch(/<button type="submit" class="govuk-button" name="action" value="merge">4\. Merge<\/button>/);
    const done = await step(w, "merge", choices({ match: [MATCH] }));
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(PAGE);
    expect(calls(w, "merges").map((c) => JSON.parse(c.body))).toEqual([
      {
        target_dataset_id: "harbour-main",
        item_ids: ["i1"],
        matches: [{ drawn: "el-i1", loaded: "n9" }],
        mapping: [
          { kind: "node", drawn_type: "Vehicle", target_type: "Vehicle", properties: [] },
          { kind: "node", drawn_type: "Note", target_type: null, properties: [] },
        ],
      },
    ]);
    const after = await w.get(PAGE);
    expect(bannerOf(after.text)).toBe(
      "Committed: 1 item, load drawn-merge-1. One load into Harbour main (trigger drawn_merge), committed at once (the Author promotes). Each item stays drawn and keeps its marking and grading; it is listed in the Ingest Studio's Analyst promotions and reverted like any load. Each match you chose is kept as a suggestion, for a person to confirm later; neither item is changed.",
    );
    // A merge needs its own dry run again.
    const again = await step(w, "merge", choices({ match: [MATCH] }));
    expect(again.status).toBe(409);
    expect(calls(w, "merges")).toHaveLength(1);
  });

  it("DW8: under a second person's review, the step is Send for review, and the banner says it waits", async () => {
    const w = await make();
    await step(w, "dry-run", choices({ target: "harbour-review" }));
    const sheet = placeOf((await step(w, "map", choices({ target: "harbour-review" }))).text);
    expect(sheet).toMatch(/value="merge">4\. Send for review<\/button>/);
    expect((await step(w, "merge", choices({ target: "harbour-review" }))).status).toBe(303);
    expect(bannerOf((await w.get(PAGE)).text)).toMatch(/^Waiting for review: 1 item, load drawn-merge-1\. One load into Harbour reviewed \(trigger drawn_merge\), sent for review by a second person/);
  });

  it("DW9: every read and write is as the person: refusals one sentence or the route's words; a target the reader may not merge into is refused", async () => {
    const noRight = await make({ rights: ALL_RIGHTS });
    const refused = await noRight.get(PAGE);
    expect(textOf(placeOf(refused.text))).toBe("Merging this drawing is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    expect(refused.text).not.toContain("Missing right");
    const forgedNoRight = await step(noRight, "merge", choices());
    expect(forgedNoRight.status).toBe(403);
    expect(calls(noRight, "merges")).toEqual([]);
    // A dataset not theirs: one sentence.
    const denied = await make({ datasetsDenied: [DATASET] });
    expect(textOf(placeOf((await denied.get(PAGE)).text))).toBe("Merging this drawing is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    // A forged target (an administrator who is no Author of it is offered none): the route's words, nothing written.
    const w = await make({ roles: ["administrator"] });
    const forged = await step(w, "open", { target: "harbour-secret" });
    expect(forged.status).toBe(404);
    expect(summaryOf(forged.text)).toBe(NOT_A_TARGET_WORDS);
    const forgedDry = await step(w, "dry-run", choices({ target: "harbour-secret" }));
    expect(summaryOf(forgedDry.text)).toBe(NOT_A_TARGET_WORDS);
    expect(calls(w, "merges")).toEqual([]);
    // A merge already waiting: the route's words, on the sheet.
    const waiting = await make({}, { ...SEED(), waiting: true });
    await step(waiting, "dry-run", choices());
    const blocked = await step(waiting, "merge", choices());
    expect(blocked.status).toBe(409);
    expect(summaryOf(blocked.text)).toBe("A merge of this drawing is waiting for review: it is decided first.");
    // A failing Conduit: nothing was changed.
    const failing = await make();
    await step(failing, "dry-run", choices());
    failing.conduit.failing.add("/merges");
    const failed = await step(failing, "merge", choices());
    expect(failed.status).toBe(502);
    // A merge the Conduit did not answer may have been written: never said to have changed nothing.
    expect(summaryOf(failed.text)).toBe("The merge could not be confirmed: it may have been sent. Analyst promotions show whether it was; do not merge again until they do.");
    expect(textOf(failed.text)).not.toContain("Nothing was changed");
  });

  it("DW10: a choice changed between the dry run and the merge: Run the dry run again, and nothing is sent", async () => {
    const w = await make();
    await step(w, "dry-run", choices());
    for (const changed of [choices({ item: ["i1", "i3"] }), choices({ match: [MATCH] }), choices({ "type:node:Note": "Asset" }), choices({ target: "harbour-review" })]) {
      const res = await step(w, "merge", changed);
      expect(res.status).toBe(409);
      expect(summaryOf(res.text)).toBe("Run the dry run again: the choices have changed since it ran.");
    }
    expect(calls(w, "merges")).toEqual([]);
    // The same choices merge.
    expect((await step(w, "merge", choices())).status).toBe(303);
  });

  it("DW11: a step without its anti-forgery token is refused, and the Conduit is never asked", async () => {
    const w = await make();
    for (const action of ["open", "map", "dry-run", "merge"]) expect((await step(w, action, choices(), false)).status).toBe(403);
    expect(calls(w, "merge-sheet")).toEqual([]);
    expect(calls(w, "merges/dry-run")).toEqual([]);
    expect(calls(w, "merges")).toEqual([]);
  });

  it("DW14: the row closes: studio-runs-drawn-merge's route is the page's path, which the GOV.UK route list holds once", async () => {
    const functions = readFileSync(new URL("../../FUNCTIONS.yaml", import.meta.url), "utf8");
    const row = /\n  - id: studio-runs-drawn-merge\n(?:    [^\n]*\n)*?    route: "([^"]*)"/.exec(functions);
    expect(row?.[1]).toBe("/studio/runs/drawn-merge");
    const routes = readFileSync(new URL("../../tree-govuk/routes.yaml", import.meta.url), "utf8");
    expect(routes.split("\n").filter((line) => line.trim() === "- /studio/runs/drawn-merge")).toHaveLength(1);
  });
});
