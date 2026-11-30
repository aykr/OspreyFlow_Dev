/**
 * Verify (the pipeline's Test) on the GOV.UK tree, as tables (slice IS5g1; FUNCTIONS row `studio-verify`, page `/studio/verify`; scenario
 * VF, written from `apps/workspace/src/ingest/verify/VerifyScreen.tsx` and `WouldRaisePanel.tsx`). The graph is IS5g2's.
 * `tests/glass_trees/test_govuk_studio_verify_scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the counts not in React's words, a table with no caption or headers                      -> VF1
 *  - the rejections not a table of cause, count and samples                                   -> VF2
 *  - a hold said as an alert; a check not judged left out                                      -> VF3
 *  - React's sentences for none raised, and for no rule at all                                 -> VF4
 *  - a GET that runs the Test (it marks the pipeline verified, which Deploy gates on)          -> VF5
 *  - a refusal's code not in React's sentence                                                  -> VF6
 *  - the Test offered without the right; a refusal drawn with what it refused; two told apart  -> VF7
 *  - a node or link id in the page, or a node said in the page's words (the graph's data block aside) -> VF8
 *  - the Test not checked for its anti-forgery token                                           -> VF9
 */
import { afterEach, describe, expect, it } from "vitest";

import { ALL_RIGHTS, CASE_ID, DATASET, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { RULES, seedLoadRules } from "./loadRulesConduit.js";
import { draft, seedOf, seedPublish } from "./publishConduit.js";
import { seedVerify, verifyReport } from "./verifyConduit.js";

const RIGHTS = [...ALL_RIGHTS, "verify_pipelines"];
const PIPELINES = [
  { recipe_id: "r1", version: 3, status: "draft", label: "Calls into events", dataset_id: DATASET },
  { recipe_id: "r2", version: 2, status: "published", label: "Subscribers", dataset_id: DATASET },
];

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, reports: Record<string, unknown> = {}, refuse: Record<string, { status: number; body: unknown }> = {}): Promise<World> {
  const w = await world(person({ pipelines: PIPELINES, rights: RIGHTS, ...over }), [], { tree: "govuk" });
  seedPublish(w.me, { drafts: [draft({ verified_at: null }), draft({ recipe_id: "r2", label: "Subscribers", version: 2, status: "published" })] });
  seedVerify(w.me, { reports, refuse });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const page = (id: string): string => `/studio/verify?case=${CASE_ID}&pipeline=${id}`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<\/main>/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const test = (w: World, pipeline: string, csrf?: string | false) => w.post("/studio/verify", { case: CASE_ID, pipeline, action: "test" }, csrf);
const runs = (w: World) => w.conduit.calls.filter((c) => c.path.endsWith("/verify"));
/** A table by its caption: its header cells and its body rows' cells, as words. */
function tableOf(html: string, caption: string): { heads: string[]; rows: string[][] } {
  const t = [...html.matchAll(/<table class="govuk-table">([\s\S]*?)<\/table>/g)].map((m) => m[1] as string).find((x) => textOf(/<caption[^>]*>([\s\S]*?)<\/caption>/.exec(x)?.[1] ?? "") === caption) ?? "";
  const heads = [...(/<thead[\s\S]*?<\/thead>/.exec(t)?.[0] ?? "").matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1] as string));
  const rows = [...(/<tbody[\s\S]*?<\/tbody>/.exec(t)?.[0] ?? "").matchAll(/<tr class="govuk-table__row">([\s\S]*?)<\/tr>/g)].map((m) =>
    [...(m[1] as string).matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)),
  );
  return { heads, rows };
}

describe("Verify on the GOV.UK tree, as tables (Scenario VF)", () => {
  it("VF1: the Test's counts in React's words, and Entities and Edges as tables with captions and headers", async () => {
    const w = await make();
    const before = placeOf((await w.get(page("r1"))).text);
    expect(before).toContain('<h2 class="govuk-heading-l">Test <span class="govuk-caption-m">Calls into events</span></h2>');
    expect(textOf(before)).toContain("A dry run over the profiled sample. Nothing is written, but an entity set to reference an existing one is looked up in the live graph, at your own clearance. Nothing is deployed until Test passes.");
    expect(before).toMatch(/<button type="submit" class="govuk-button" name="action" value="test">Run the test<\/button>/);
    const res = await test(w, "r1");
    expect(res.status).toBe(200);
    const p = placeOf(res.text);
    expect(textOf(p)).toContain("120 row(s) read — the whole source. · 4 deduplicated");
    expect(tableOf(p, "Entities")).toEqual({ heads: ["Entity type", "Would create", "Would reference"], rows: [["Person", "30", "5"], ["Vehicle", "12", "0"]] });
    expect(tableOf(p, "Edges")).toEqual({ heads: ["Edge type", "Would create"], rows: [["DROVE", "18"]] });
    expect(p).toMatch(/<th scope="row" class="govuk-table__header">Person<\/th>/);
    // A sample that is not the whole source, rows already loaded, and masked values, each in React's words.
    const partial = await make({}, { r1: verifyReport({ sample_is_whole_source: false, rows_already_loaded: 7, values_masked: true }) });
    const pp = textOf(placeOf((await test(partial, "r1")).text));
    expect(pp).toContain("120 row(s) read — the source has more rows than were verified. · 4 deduplicated");
    expect(pp).toContain("7 rows already loaded into this case, would be skipped");
    expect(pp).toContain("You aren't cleared for this source's handling marking, so every value this run would create is shown shape-masked");
  });

  it("VF2: the rejected rows are a table of cause, count and samples", async () => {
    const w = await make({}, {
      r1: verifyReport({ rejections: [{ reason: "a date it could not read", count: 3, samples: [{ row_index: 8, sample: "31/02/2026" }] }, { reason: "no name", count: 1, samples: [] }] }),
    });
    const p = placeOf((await test(w, "r1")).text);
    expect(tableOf(p, "Rejected rows, by cause")).toEqual({
      heads: ["Cause", "Rows", "Samples"],
      rows: [["a date it could not read", "3", "row 9: 31/02/2026"], ["no name", "1", ""]],
    });
  });

  it("VF3: the alerts the sample would raise, an alert and a hold each in React's words, and the checks a dry run cannot judge", async () => {
    const w = await make({}, {
      r1: verifyReport({
        checks_judged: 2,
        would_raise: [
          { rule_id: "u1", rule_name: "Repeated caller", severity: "medium", on_hit: "alert", entity_id: "x1", entity_type: "Person", entity_name: "Sam Example" },
          { rule_id: "u2", rule_name: "Blocked plate", severity: "high", on_hit: "hold", entity_id: "x2", entity_type: "Vehicle", entity_name: "AB12 CDE" },
        ],
        checks_not_judged: [{ rule_id: "u3", rule_name: "Cross-case link", why: "it reads other cases, which a dry run does not" }],
      }),
    });
    const p = placeOf((await test(w, "r1")).text);
    const section = /<section class="studio-would-raise"[^>]*>([\s\S]*?)<\/section>/.exec(p)?.[1] ?? "";
    expect(textOf(section)).toContain("2 check(s) judged the rows you may read in full, as they would at the load. Nothing was raised, held or written.");
    const items = [...section.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1] as string));
    expect(items).toEqual([
      "Repeated caller · medium severity · Sam Example (Person) would load with an alert",
      "Blocked plate · high severity · AB12 CDE (Vehicle) would hold its rows for review",
      "Cross-case link: it reads other cases, which a dry run does not",
    ]);
    expect(textOf(section)).toContain("Checks a dry run cannot judge");
  });

  it("VF4: none raised is React's sentence; and no rule at all is React's", async () => {
    const judged = await make({}, { r1: verifyReport({ checks_judged: 1 }) });
    expect(textOf(placeOf((await test(judged, "r1")).text))).toContain("The sample would raise no alert.");
    const none = await make();
    const t = textOf(placeOf((await test(none, "r1")).text));
    expect(t).toContain("No rule checks this pipeline's loads. Attach rules in Load rules.");
    expect(t).not.toContain("The sample would raise no alert.");
  });

  it("VF5: the Test runs only on the button's POST, never on a GET, a reload or a link", async () => {
    const w = await make();
    for (let i = 0; i < 3; i += 1) await w.get(page("r1"));
    await w.get(`${page("r1")}&action=test`);
    expect(runs(w)).toEqual([]);
    expect(seedOf(w.me).drafts.find((d) => d.recipe_id === "r1")?.verified_at).toBeNull();
    await test(w, "r1");
    expect(runs(w).map((c) => [c.method, c.body])).toEqual([["POST", ""]]);
    expect(seedOf(w.me).drafts.find((d) => d.recipe_id === "r1")?.verified_at).not.toBeNull();
    // Linked from Deploy's draft, and from the load rules' saved banner ("Run Test to see the alerts …").
    const link = `<a class="govuk-link" href="/studio/verify?case=${CASE_ID}&amp;pipeline=r1">Test this pipeline</a>`;
    expect(placeOf((await w.get(`/studio/publish?case=${CASE_ID}&pipeline=r1`)).text)).toContain(link);
    seedLoadRules(w.me, "r1", RULES());
    const saved = await w.postPairs("/studio/load-rules", [["case", CASE_ID], ["pipeline", "r1"], ["apply", "rule-dupe"], ["hit-rule-dupe", "alert"]]);
    expect(saved.status).toBe(303);
    expect(placeOf((await w.get(`/studio/load-rules?case=${CASE_ID}&pipeline=r1`)).text)).toContain(link);
  });

  it("VF6: each refusal the Test names by its code is React's sentence", async () => {
    const cases: [string, number, Record<string, string>, string][] = [
      ["row_template_missing", 409, {}, "This source has no mapping yet — go to Map and save a row template before verifying."],
      ["recipe_not_ready_for_profile", 409, {}, "This source isn't ready for Test yet — go back to Connect and answer the location, handling marking and legal basis."],
      ["connector_not_available", 422, { detail: "no reader" }, "This source's connector has no reader yet, so it can't be verified."],
      ["source_unreadable", 422, { detail: "gone" }, "The source couldn't be read — check it's still at the location Connect recorded."],
      ["source_handling_incomplete", 422, { detail: "x" }, "This source's handling marking is incomplete — go back to Connect."],
      ["ontology_violation", 422, { detail: "x" }, "This pipeline doesn't match the active ontology — open it in Map and check the affected element's type and properties."],
    ];
    for (const [code, status, extra, words] of cases) {
      const w = await make({}, {}, { r1: { status, body: { error: code, ...extra } } });
      const res = await test(w, "r1");
      expect(res.status, code).toBe(status);
      expect(summaryOf(res.text), code).toBe(words);
    }
    // Catch-up, 29 November 2026: a refusal said in `problems` (`recipe_rule`, which is how the Test refuses a sample holding rows
    // above the person's clearance) or in `message` (`deduplicate_changed`) is said in its words with the route's status, as React's
    // `causeOf` says it, never as "try again".
    const withheld = "Some rows of the sample are marked above your clearance, so the test cannot be run as you.";
    for (const [status, body, words] of [
      [422, { error: "recipe_rule", problems: [withheld, "A second synthetic problem."] }, `${withheld} A second synthetic problem.`],
      [409, { error: "deduplicate_changed", loads: 2, message: "The key changed since 2 loads were made under it." }, "The key changed since 2 loads were made under it."],
    ] as const) {
      const w = await make({}, {}, { r1: { status, body } });
      const res = await test(w, "r1");
      expect([res.status, summaryOf(res.text)]).toEqual([status, words]);
    }
    // A failing Conduit: the Test did not run, and nothing was marked.
    const failing = await make();
    failing.conduit.failing.add("/verify");
    const failed = await test(failing, "r1");
    expect(failed.status).toBe(502);
    expect(summaryOf(failed.text)).toBe("The test could not be carried out just now. Nothing was changed. Try again in a few minutes.");
  });

  it("VF7: the Test is the person's: without the right, disabled with the reason and refused when posted; another unit's pipeline and none alike", async () => {
    const noRight = await make({ rights: ALL_RIGHTS });
    const p = placeOf((await noRight.get(page("r1"))).text);
    expect(p).toMatch(/value="test" disabled aria-describedby="why-test">Run the test<\/button>\s*<p id="why-test" class="govuk-hint" data-why-not>You need Verify pipelines\./);
    const forged = await test(noRight, "r1");
    expect(runs(noRight)).toHaveLength(1);
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toBe("Testing this pipeline is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    // A viewer of the case: posted, refused.
    const viewer = await make({ cases: [caseRow({ level: "viewer" })] });
    expect((await test(viewer, "r1")).status).toBe(403);
    // Another unit's pipeline and none: one sentence, alike, and nothing run; one posted for either is refused by the Conduit.
    const w = await make();
    const plain = (html: string): string =>
      html.replace(/nonce="[^"]*"/g, "").replace(/<meta name="csrf-token" content="[^"]*">/, "").replace(/name="_csrf" value="[^"]*"/g, "").split("r-elsewhere").join("r-none");
    const elsewhere = await w.get(page("r-elsewhere"));
    const nowhere = await w.get(page("r-none"));
    for (const r of [elsewhere, nowhere]) {
      expect(r.status).toBe(404);
      expect(textOf(placeOf(r.text))).toBe("Reading this pipeline is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    }
    expect(plain(elsewhere.text)).toBe(plain(nowhere.text));
    const forgedElsewhere = await test(w, "r-elsewhere");
    expect(forgedElsewhere.status).toBe(404);
    expect(textOf(placeOf(forgedElsewhere.text))).toBe("Testing this pipeline is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
  });

  it("VF8: the dry run's nodes and edges reach the page only in the graph module's data block, re-keyed: no id in the page, nothing of a node in its words", async () => {
    const w = await make();
    const html = (await test(w, "r1")).text;
    // No node or link id anywhere, the data block included (slice IS5g2 re-keys them).
    for (const leak of ["node-secret-7", "edge-secret-9", "node-secret-8"]) expect(html).not.toContain(leak);
    // A node's words are only in the data block, for the canvas; the page's own words say nothing of a node beyond the tables' counts.
    const block = /<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(block).toContain("Sam Example");
    expect(textOf(html.replace(/<script[\s\S]*?<\/script>/g, ""))).not.toContain("Sam Example");
  });

  it("VF9: the Test without its anti-forgery token is refused, and the Conduit is never asked", async () => {
    const w = await make();
    expect((await test(w, "r1", false)).status).toBe(403);
    expect(runs(w)).toEqual([]);
  });
});
