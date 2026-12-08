/**
 * Load rules (the Checks step) as a page of the GOV.UK tree (slice CK1; FUNCTIONS row `studio-checks`, route `/studio/load-rules`;
 * scenario CH, written from the React screen `apps/workspace/src/ingest/checks/ChecksScreen.tsx`).
 * `tests/glass_trees/test_govuk_studio_load_rules_scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the not-chosen sentence dropped, a column dropped, a rule not ticked while nothing is chosen -> CH1
 *  - a hold sent for a rule that cannot hold, a rule left off sent all the same                  -> CH2
 *  - a whole-deployment rule left off, or sent when its hit is an alert                          -> CH3
 *  - a table or Save drawn with no rule                                                           -> CH4
 *  - a refusal said as "try again", the ticks lost                                                -> CH5
 *  - a rule shown to someone the Conduit refused, two refusals told apart                         -> CH6
 *  - the registry shown unfiltered                                                                 -> CH7
 *  - a save not checked for its anti-forgery token                                                 -> CH8
 *  - a pattern rule said to run "after each load commits", not R117's "after each load is saved"           -> CH9
 * The fake Conduit refuses as the routes do, in their order (`./loadRulesConduit.ts`, rule 15).
 */
import { afterEach, describe, expect, it } from "vitest";

import { ALL_RIGHTS, CASE_ID, DATASET, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { COMPOSITE_CASE_WORDS, RULES, seedLoadRules } from "./loadRulesConduit.js";
import type { FakeRule } from "./loadRulesConduit.js";

const PIPELINES = [
  { recipe_id: "r1", version: 3, status: "published", label: "Calls into events", dataset_id: DATASET },
  { recipe_id: "r2", version: 1, status: "draft", label: "Subscribers", dataset_id: DATASET },
  { recipe_id: "r-old", version: 2, status: "superseded", label: "Calls, an older version", dataset_id: DATASET },
  { recipe_id: "r-other", version: 1, status: "draft", label: "Another dataset's pipeline", dataset_id: "second-ds" },
];

const open: World[] = [];
async function make(
  over: Parameters<typeof person>[0] = {},
  rules: FakeRule[] = RULES(),
  record: Parameters<typeof seedLoadRules>[3] = null,
  atSave?: FakeRule[],
): Promise<World> {
  const w = await world(person({ pipelines: PIPELINES, ...over }), [], { tree: "govuk" });
  seedLoadRules(w.me, "r1", rules, record, atSave);
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const LIST = `/studio/load-rules?dataset=${DATASET}`;
const PAGE = `${LIST}&pipeline=r1`;
const REFUSED = "Reading the load rules is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const SAVED = (n: number): string => `Saved: ${n} rule(s) attached to this pipeline. Run Test to see the alerts its sample would raise.`;

const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const puts = (w: World) => w.conduit.calls.filter((c) => c.method === "PUT" && c.path.endsWith("/checks"));
const reads = (w: World) => w.conduit.calls.filter((c) => c.method === "GET" && c.path.endsWith("/checks"));
const save = (w: World, pairs: [string, string][], csrf?: string | false) =>
  w.postPairs("/studio/load-rules", [["dataset", DATASET], ["pipeline", "r1"], ...pairs], csrf);

interface Row {
  html: string;
  name: string;
  cells: string[];
}
function rowsOf(html: string): Row[] {
  const body = /<tbody class="govuk-table__body">([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? "";
  return [...body.matchAll(/<tr class="govuk-table__row">([\s\S]*?)<\/tr>/g)].map((m) => {
    const row = m[1] as string;
    return {
      html: row,
      name: textOf(/<span class="load-rule-name">([\s\S]*?)<\/span>/.exec(row)?.[1] ?? ""),
      cells: [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)),
    };
  });
}
const box = (row: Row): string => /<input class="govuk-checkboxes__input"[^>]*>/.exec(row.html)?.[0] ?? "";
const radio = (row: Row, value: string): string => new RegExp(`<input class="govuk-radios__input"[^>]*value="${value}"[^>]*>`).exec(row.html)?.[0] ?? "";

describe("load rules on the GOV.UK tree (Scenario CH)", () => {
  it("CH1: the intro, the not-chosen sentence, and a table with four columns and a row a rule, every rule ticked while nothing is chosen", async () => {
    const w = await make();
    const res = await w.get(PAGE);
    expect(res.status).toBe(200);
    const place = placeOf(res.text);
    // One heading, as the prototype draws it (C-2314 review S3): the page is Load rules, the pipeline named under it, not "Load rules"
    // again.
    expect(res.text.match(/>\s*Load rules\s*(?:<span[^>]*>[^<]*<\/span>)?\s*<\/h[1-6]>/g)).toHaveLength(1);
    expect(place).toMatch(/<h2 class="govuk-heading-l">Calls into events<\/h2>/);
    expect(textOf(place)).toContain(
      "Choose which rules judge this pipeline's loads and what a hit does here. Rules are written by analysts in Monitoring; here you attach them. A rule for the whole deployment applies to every pipeline. Nothing has been chosen yet, so every rule offered here judges these loads.",
    );
    expect([...place.matchAll(/<th scope="col" class="govuk-table__header">([^<]*)<\/th>/g)].map((m) => m[1])).toEqual(["Apply", "Rule", "Runs", "A hit here"]);
    const rows = rowsOf(place);
    expect(rows.map((r) => r.name)).toEqual(["Repeated caller", "Late-night calls", "Blocked numbers"]);
    expect(rows[0]?.cells.slice(1)).toEqual([
      "Repeated caller This case · medium severity A caller seen more than 20 times in one load",
      "before each load commits",
      "A hit of Repeated caller loads with an alert holds the rows for review",
    ]);
    expect(rows[1]?.cells.slice(2)).toEqual(["after each load commits", "loads with an alert (it runs after commit)"]);
    expect(rows[2]?.cells[1]).toBe(
      "Blocked numbers Whole deployment · applies to every pipeline · high severity · waiting for a second person's approval: it does not run yet A number on the deployment's blocked list",
    );
    for (const row of rows) expect(box(row)).toContain(" checked");
    expect(radio(rows[0] as Row, "alert")).toContain(" checked");
    expect(radio(rows[0] as Row, "hold")).not.toContain(" checked");
    expect(place).toContain('<label class="govuk-label govuk-checkboxes__label" for="apply-rule-dupe"><span class="govuk-visually-hidden">Apply Repeated caller</span></label>');
    // Once something is chosen, the sentence goes and only what was chosen is ticked.
    const chosen = await make({}, RULES(), { checks: [{ rule_id: "rule-dupe", on_hit: "hold" }], set_by: "dave-4", set_at: "2026-11-20T09:00:00Z" });
    const after = placeOf((await chosen.get(PAGE)).text);
    expect(textOf(after)).not.toContain("Nothing has been chosen yet");
    const afterRows = rowsOf(after);
    expect(afterRows.map((r) => box(r).includes(" checked"))).toEqual([true, false, true]);
    expect(radio(afterRows[0] as Row, "hold")).toContain(" checked");
  });

  it("CH9 (R117; the S4 review's S1): a pattern rule runs after each load is saved, in R117's words, never 'after each load commits'", async () => {
    const pattern: FakeRule = { rule_id: "rule-ring", name: "The ring", words: "Matches of the drawn pattern, up to 200 items, after each load is saved.", scope: "this_case", trigger: "post_commit", severity: "high", status: "active", can_hold: false, always_applies: false, authors_on_hit: "alert", kind: "pattern" };
    const w = await make({}, [...RULES(), pattern]);
    const rows = rowsOf(placeOf((await w.get(PAGE)).text));
    const ring = rows.find((r) => r.name === "The ring");
    expect(ring?.cells[2]).toBe("after each load is saved");
    // Every other rule after commit keeps its words.
    expect(rows.find((r) => r.name === "Late-night calls")?.cells[2]).toBe("after each load commits");
  });

  it("CH2: saving sends exactly the ticked rules and their hits, an after-commit rule as an alert, and the banner says how many", async () => {
    const w = await make();
    const done = await save(w, [["apply", "rule-dupe"], ["hit-rule-dupe", "hold"], ["hit-rule-late", "hold"]]);
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(PAGE);
    expect(puts(w).map((c) => [c.path, JSON.parse(c.body)])).toEqual([
      [`/v1/datasets/${DATASET}/ingest/recipes/r1/checks`, { checks: [{ rule_id: "rule-dupe", on_hit: "hold" }] }],
    ]);
    expect(puts(w)[0]?.headers["authorization"]).toBe(`Bearer ${w.me.token}`);
    const after = await w.get(PAGE);
    expect(after.text).toMatch(/<div class="govuk-notification-banner govuk-notification-banner--success" role="alert"/);
    expect(bannerOf(after.text)).toBe(SAVED(1));
    expect(bannerOf((await w.get(PAGE)).text)).toBe("");
    // An after-commit rule ticked is sent as an alert, whatever hit was posted for it.
    await save(w, [["apply", "rule-late"], ["hit-rule-late", "hold"]]);
    expect(JSON.parse(puts(w)[1]?.body ?? "{}")).toEqual({ checks: [{ rule_id: "rule-late", on_hit: "alert" }] });
  });

  it("CH3: a whole-deployment rule is a ticked, disabled box with its reason, sent only when its hit is to hold here; an author's hold is kept", async () => {
    const w = await make();
    const rows = rowsOf(placeOf((await w.get(PAGE)).text));
    const wide = rows[2] as Row;
    expect(box(wide)).toMatch(/ checked disabled aria-describedby="scope-rule-wide"/);
    expect(wide.html).toContain('<span class="govuk-body-s" id="scope-rule-wide">Whole deployment · applies to every pipeline');
    // Left off by the form (a disabled box sends nothing), it applies all the same; with an alert it is not sent.
    await save(w, [["apply", "rule-dupe"]]);
    expect(JSON.parse(puts(w)[0]?.body ?? "{}")).toEqual({ checks: [{ rule_id: "rule-dupe", on_hit: "alert" }] });
    // With a hold chosen here, it is sent.
    await save(w, [["hit-rule-wide", "hold"]]);
    expect(JSON.parse(puts(w)[1]?.body ?? "{}")).toEqual({ checks: [{ rule_id: "rule-wide", on_hit: "hold" }] });
    // A whole-deployment rule its author set to hold keeps the hold: its radios are disabled, and it is sent as a hold.
    const authored = RULES().map((r) => (r.rule_id === "rule-wide" ? { ...r, authors_on_hit: "hold" as const } : r));
    const held = await make({}, authored);
    const heldRow = rowsOf(placeOf((await held.get(PAGE)).text))[2] as Row;
    expect(radio(heldRow, "hold")).toMatch(/ checked disabled/);
    expect(radio(heldRow, "alert")).toMatch(/ disabled/);
    await save(held, [["hit-rule-wide", "alert"]]);
    expect(JSON.parse(puts(held)[0]?.body ?? "{}")).toEqual({ checks: [{ rule_id: "rule-wide", on_hit: "hold" }] });
  });

  it("CH4: a pipeline no rule judges says so, with no table and no Save", async () => {
    const w = await make({}, []);
    const place = placeOf((await w.get(PAGE)).text);
    expect(textOf(place)).toContain("No rule of the deployment judges loads yet.");
    expect(place).not.toContain("<table");
    expect(place).not.toContain("Save the load rules");
  });

  it("CH5: a save the Conduit refuses is said in its words with the ticks and hits kept, and nothing is written; a composite's case in its words", async () => {
    // The step's rules changed after the page read them (a rule retired meanwhile): the Conduit refuses the save, in its words.
    const racing = await make({}, RULES(), null, RULES().filter((r) => r.rule_id !== "rule-dupe"));
    const refused = await save(racing, [["apply", "rule-dupe"], ["hit-rule-dupe", "hold"]]);
    expect(puts(racing)).toHaveLength(1);
    expect(refused.status).toBe(422);
    expect(summaryOf(refused.text)).toBe("There is no rule “rule-dupe” to attach to this pipeline.");
    expect(textOf(refused.text)).not.toContain("Try again");
    const kept = rowsOf(placeOf(refused.text));
    expect(kept.map((r) => box(r).includes(" checked"))).toEqual([true, false, true]);
    expect(radio(kept[0] as Row, "hold")).toContain(" checked");
    // Nothing was written: the step still says nothing has been chosen.
    expect(textOf(placeOf((await racing.get(PAGE)).text))).toContain("Nothing has been chosen yet");
    // A rule the page was not offered is never sent: the page sends only the rules the step offers.
    const w = await make();
    await save(w, [["apply", "rule-dupe"], ["apply", "rule-gone"], ["hit-rule-gone", "hold"]]);
    expect(JSON.parse(puts(w)[0]?.body ?? "{}")).toEqual({ checks: [{ rule_id: "rule-dupe", on_hit: "alert" }] });
    // A case reading a composite is refused in the Conduit's words, the ticks kept.
    const composite = await make({ datasetKind: "composite" });
    const no = await save(composite, [["apply", "rule-dupe"], ["hit-rule-dupe", "hold"]]);
    expect(no.status).toBe(409);
    expect(summaryOf(no.text)).toBe(COMPOSITE_CASE_WORDS);
    expect(rowsOf(placeOf(no.text)).map((r) => box(r).includes(" checked"))).toEqual([true, false, true]);
  });

  it("CH6: without the right, for a dataset the Conduit no longer opens, another unit's pipeline and none, one sentence and no rule; a save posted is refused", async () => {
    const noRight = await make({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") });
    // Through the dataset's own route no case level is asked (R102, FC14): a viewer's level is not a refusal any more.
    const denied = await make({ datasetsDenied: [DATASET] });
    const both = await make();
    const pages = {
      noRight: await noRight.get(PAGE),
      theirs: await denied.get(PAGE),
      otherUnit: await both.get(`${LIST}&pipeline=r-elsewhere`),
      nowhere: await both.get(`${LIST}&pipeline=r-none`),
    };
    expect(Object.values(pages).map((p) => p.status)).toEqual([403, 404, 404, 404]);
    for (const p of Object.values(pages)) {
      expect(textOf(placeOf(p.text))).toContain(REFUSED);
      expect(p.text).not.toContain("<table");
      for (const word of ["Repeated caller", "Blocked numbers", "Missing right", "edit_pipelines", "not_found", "studio_recipe_not_found"]) {
        expect(p.text).not.toContain(word);
      }
    }
    const plain = (html: string): string =>
      html
        .replace(/nonce="[^"]*"/g, "")
        .replace(/<meta name="csrf-token" content="[^"]*">/, "")
        .replace(/name="_csrf" value="[^"]*"/g, "")
        .split("r-elsewhere")
        .join("r-none");
    expect(plain(pages.otherUnit.text)).toBe(plain(pages.nowhere.text));
    // A save posted without the right is asked of the Conduit (never skipped on the page's guess of the rights), and its refusal is
    // the one sentence: the step's read for the save is the Conduit's to refuse, once.
    noRight.conduit.calls.length = 0;
    const forged = await save(noRight, [["apply", "rule-dupe"]]);
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toContain(REFUSED);
    expect(reads(noRight)).toHaveLength(1);
    expect(reads(noRight)[0]?.headers["authorization"]).toBe(`Bearer ${noRight.me.token}`);
    expect(forged.text).not.toContain("Repeated caller");
  });

  it("CH7: with no pipeline chosen, the dataset's pipelines are links, none of another dataset and no previous version", async () => {
    const w = await make({ registryScope: "none" });
    const res = await w.get(LIST);
    expect(res.status).toBe(200);
    const links = [...placeOf(res.text).matchAll(/<li><a class="govuk-link" href="([^"]*)">([^<]*)<\/a><\/li>/g)].map((m) => [m[1], m[2]]);
    expect(links).toEqual([
      [`/studio/load-rules?dataset=${DATASET}&amp;pipeline=r1`, "Calls into events"],
      [`/studio/load-rules?dataset=${DATASET}&amp;pipeline=r2`, "Subscribers"],
    ]);
    expect(res.text).not.toContain("Another dataset's pipeline");
    expect(res.text).not.toContain("Calls, an older version");
    expect(reads(w)).toEqual([]);
    // Pipelines is the open place.
    expect(res.text).toContain('<strong class="app-side-nav__current" aria-current="page">Load rules</strong>');
    // One heading (C-2314 review S3): the frame's "Load rules", not again over the list.
    expect(res.text.match(/>\s*Load rules\s*<\/h[1-6]>/g)).toHaveLength(1);
  });

  it("CH8: a save without its anti-forgery token is refused, and the Conduit is never asked", async () => {
    const w = await make();
    const res = await save(w, [["apply", "rule-dupe"]], false);
    expect(res.status).toBe(403);
    expect(puts(w)).toEqual([]);
  });
});
