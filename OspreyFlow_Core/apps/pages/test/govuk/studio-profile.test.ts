/**
 * Connect's Profile step on the GOV.UK tree (slice IS5f2; FUNCTIONS row `studio-connect`, page `/studio/connect`; scenario CN, rows CN15
 * to CN22, written from `apps/workspace/src/ingest/ProfileScreen.tsx`). `tests/glass_trees/test_govuk_studio_connect_scenario.py` holds
 * each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a column dropped, a column header not React's, a share rounded otherwise; the page's copies drifting -> CN15
 *  - values drawn other than the route's, or the masked notice not said                                  -> CN16
 *  - a 409 said as "try again", or no way back                                                            -> CN17
 *  - a profiler's refusal not React's sentence                                                            -> CN18
 *  - the draft's label in a refusal; another unit's draft and none answering differently                -> CN19
 *  - a profile missing a field drawn in part                                                              -> CN20
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { ERROR_MESSAGES, percent } from "../../server/views/profileWords.js";
import { ALL_RIGHTS, CASE_ID, caseRow, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { connectWorldOf, draft, seedConnect, sourceProfile } from "./connectConduit.js";

/** React's own `percent`, loaded when the test runs; its `ERROR_MESSAGES` read from its file (the constant is not exported). */
const REACT_PERCENT = new URL("../react-record/percent.ts", import.meta.url).href;
const REACT_PROFILE = new URL("../react-record/ProfileScreen.tsx.txt", import.meta.url);
let reactPercent: (rate: number) => string;
let reactText: string;
beforeAll(async () => {
  reactPercent = ((await import(/* @vite-ignore */ REACT_PERCENT)) as { percent: (r: number) => string }).percent;
  const { readFileSync } = await import("node:fs");
  reactText = readFileSync(REACT_PROFILE, "utf8");
});

const PROFILE = `/studio/connect?dataset=${DATASET}&pipeline=rcp-calls&step=profile`;
const CONNECT = `/studio/connect?dataset=${DATASET}&pipeline=rcp-calls`;
const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, drafts: Record<string, Record<string, unknown>> = { "rcp-calls": draft() }, profiles: Record<string, { status: number; body: unknown }> = {}): Promise<World> {
  const w = await world(person({ rights: [...ALL_RIGHTS], ...over }), [], { tree: "govuk" });
  seedConnect(w.me, { files: [{ name: "calls_2026.csv", source_location: "ingest/calls_2026.csv", size_bytes: 2048 }], drafts, profiles });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const headersOf = (html: string): string[] => [...html.matchAll(/<th scope="col" class="govuk-table__header">([^<]*)<\/th>/g)].map((m) => m[1] as string);
const rowsOf = (html: string): string[][] =>
  [...html.matchAll(/<tr class="govuk-table__row"><th scope="row" class="govuk-table__header">([^<]*)<\/th>([\s\S]*?)<\/tr>/g)].map((m) => [
    m[1] as string,
    ...[...(m[2] as string).matchAll(/<td class="govuk-table__cell">([\s\S]*?)<\/td>/g)].map((c) => textOf((c[1] as string).replace(/<br>/g, " | "))),
  ]);

describe("Connect's Profile step on the GOV.UK tree (Scenario CN)", () => {
  it("CN15: Continue to Profile opens the profile: React's five columns, a row a field, React's shares, and what will hurt later", async () => {
    for (const r of [0, 0.0004, 0.5, 0.9958, 0.9996, 1]) expect(percent(r)).toBe(reactPercent(r));
    for (const [code, words] of Object.entries(ERROR_MESSAGES)) {
      expect(reactText).toContain(`${code}:`);
      expect(reactText.replace(/\s+/g, " ")).toContain(words);
    }
    const w = await make();
    const connect = placeOf((await w.get(CONNECT)).text);
    expect(connect).toContain(`<a class="govuk-link" href="/studio/connect?dataset=${DATASET}&amp;pipeline=rcp-calls&amp;step=profile">Continue to Profile</a>`);
    const res = await w.get(PROFILE);
    expect(res.status).toBe(200);
    const place = placeOf(res.text);
    expect(place).toContain('<h2 class="govuk-heading-l">Profile — Carrier A calls</h2>');
    expect(headersOf(place)).toEqual(["Field", "Inferred type", "Nulls / distinct", "Sample values", "Pattern matches"]);
    expect(rowsOf(place)).toEqual([
      ["caller", "string (100%)", "0 / 41 of 240", "07700 900123 | 07700 900456", "uk_phone 99.6%"],
      ["called_at", "datetime (98%)", "3 / 237 of 240", "2026-01-04T10:00:00Z", "—"],
      ["duration_s", "integer (100%)", "0 / 120 of 240", "62 | 15", "—"],
    ]);
    expect(textOf(place)).toContain("240 row(s) sampled — the whole source.");
    expect(textOf(place)).toContain("What will hurt later Mixed timestamp formats — column called_at — 4 row(s) 04/01/2026 10:00 Apparent duplicate record — 2 row(s)");
    expect(place).toContain(`<a class="govuk-link" href="/studio/connect?dataset=${DATASET}&amp;pipeline=rcp-calls">Back to Connect</a>`);
  });

  it("CN16: masked values are said in React's words, and the values drawn are exactly the route's", async () => {
    const masked = sourceProfile({ values_masked: true, columns: [{ name: "caller", sample_size: 10, null_count: 0, distinct_count: 3, inferred_type: "string", type_confidence: 1, sample_values: ["##### ######"], pattern_matches: [] }], anomalies: [] });
    const w = await make({}, { "rcp-calls": draft() }, { "rcp-calls": { status: 200, body: masked } });
    const place = placeOf((await w.get(PROFILE)).text);
    expect(textOf(place)).toContain("You aren't cleared for this source's handling marking, so sample values are shown shape-masked — letters as A, digits as #, everything else shown as-is.");
    expect(rowsOf(place)[0]?.[3]).toBe("##### ######");
    expect(place).not.toContain("07700");
    // Read once, as the person: the page reads no file of its own.
    expect(w.conduit.calls.filter((c) => c.path.endsWith("/profile"))).toHaveLength(1);
  });

  it("CN17: a draft not ready for Profile is React's sentence with the way back, never try again", async () => {
    const w = await make({}, { "rcp-calls": draft({ legal_basis: null }) });
    const res = await w.get(PROFILE);
    expect(res.status).toBe(409);
    expect(summaryOf(res.text)).toBe(ERROR_MESSAGES["recipe_not_ready_for_profile"]);
    expect(placeOf(res.text)).toContain(">Back to Connect</a>");
    expect(textOf(res.text)).not.toContain("Try again");
    // And Connect draws no way on to Profile for it.
    expect(placeOf((await w.get(CONNECT)).text)).not.toContain("Continue to Profile");
  });

  it("CN18: a connector with no reader, a source unreadable, and an incomplete marking are each React's sentence", async () => {
    for (const [status, code] of [[422, "connector_not_available"], [422, "source_unreadable"], [409, "source_handling_incomplete"]] as const) {
      const w = await make({}, { "rcp-calls": draft() }, { "rcp-calls": { status, body: { error: code, detail: "the profiler's own words, for the log" } } });
      const res = await w.get(PROFILE);
      expect([res.status, summaryOf(res.text)]).toEqual([status, ERROR_MESSAGES[code]]);
      expect(res.text).not.toContain("the profiler's own words");
    }
  });

  it("CN19: the profile is the person's: no right, a case not theirs, another unit's draft and none are one sentence, naming nothing", async () => {
    const sentence = "Profile is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
    const noRight = await make({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") });
    const notTheirs = await make({ datasetsDenied: [DATASET] });
    const w = await make({}, { "rcp-calls": draft(), "rcp-other": draft({ recipe_id: "rcp-other", label: "Other unit's calls", owning_unit: "unit-9" }) });
    for (const x of [noRight, notTheirs]) {
      const res = await x.get(PROFILE);
      expect([403, 404]).toContain(res.status);
      expect(textOf(placeOf(res.text))).toBe(sentence);
    }
    const other = await w.get(`/studio/connect?dataset=${DATASET}&pipeline=rcp-other&step=profile`);
    const none = await w.get(`/studio/connect?dataset=${DATASET}&pipeline=rcp-none&step=profile`);
    expect([other.status, placeOf(other.text)]).toEqual([none.status, placeOf(none.text)]);
    expect(other.status).toBe(404);
    expect(textOf(placeOf(other.text))).toBe(sentence);
    expect(other.text).not.toContain("Other unit");
    expect(connectWorldOf(w.me).drafts["rcp-other"]).toBeDefined();
  });

  it("CN20: a profile missing a field it must carry is said, never drawn in part", async () => {
    const whole = sourceProfile();
    const fields: [string, (p: Record<string, unknown>) => void][] = [
      ["rows_sampled", (p) => delete p["rows_sampled"]],
      ["sample_is_whole_source", (p) => delete p["sample_is_whole_source"]],
      ["values_masked", (p) => delete p["values_masked"]],
      ["columns", (p) => delete p["columns"]],
      ...(["name", "sample_size", "null_count", "distinct_count", "inferred_type", "type_confidence", "sample_values", "pattern_matches"] as const).map(
        (k): [string, (p: Record<string, unknown>) => void] => [`columns[0].${k}`, (p) => delete ((p["columns"] as Record<string, unknown>[])[0] as Record<string, unknown>)[k]],
      ),
    ];
    for (const [name, cut] of fields) {
      const body = JSON.parse(JSON.stringify(whole)) as Record<string, unknown>;
      cut(body);
      const w = await make({}, { "rcp-calls": draft() }, { "rcp-calls": { status: 200, body } });
      const res = await w.get(PROFILE);
      expect([name, res.status, summaryOf(res.text)]).toEqual([name, 502, "The profile could not be read. Try again in a few minutes."]);
      expect(res.text).not.toContain("<table");
    }
  });
});
