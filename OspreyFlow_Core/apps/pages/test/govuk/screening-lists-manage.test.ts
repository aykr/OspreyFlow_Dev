/**
 * The screening lists managed on the GOV.UK tree (slice IS5c2; FUNCTIONS row `studio-screening-lists`, page `/studio/screening-lists`;
 * scenario SL, rows SL13 to SL25, written from `apps/workspace/src/ingest/sources/ScreeningLists.tsx`'s three forms).
 * `tests/glass_trees/test_govuk_screening_lists_scenario.py` holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an import's body not exactly `{name, template, location, mapping}`; `dataset` or `use` sent; the first import not made      -> SL13
 *  - the blank template posted without its mapping, rather than React's "Still to give"; the mapping not React's                 -> SL14
 *  - `list_refused` not said, or the form lost                                                                                    -> SL15
 *  - Refresh now not one POST, or its words not said                                                                              -> SL16
 *  - a schedule's body not React's, or by hand only not the schedule left out                                                    -> SL17
 *  - `schedule_refused` not said, or something changed                                                                            -> SL18
 *  - an own list's import not exactly `DatasetOwnListImportInput`                                                                -> SL19
 *  - a control drawn, or a forged post skipped, on the page's guess of the rights                                                -> SL20
 *  - the Conduit's detail, or the id, said for an unknown list                                                                    -> SL21
 *  - a form sent without its anti-forgery token                                                                                   -> SL22
 *  - the row's route not the page's own path                                                                                      -> SL25
 */
import { readFileSync } from "node:fs";

import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { MAPPED, WEEKDAYS, importGaps, importFormFrom, mappingOf } from "../../server/views/screeningManageWords.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { LISTS, NO_SUCH_LIST, listsWorldOf, seedLists } from "./screeningConduit.js";
import { NOT_OFFERED_WORDS, OUTSIDE_WORDS, WEEKLY_WORDS } from "./screeningManageConduit.js";
import { FILES_CONNECTION, seedRegister } from "./sourceRegisterConduit.js";

/** React's section's own module, loaded when the test runs: its exported forms are not called, only its file read for its constants. */
const REACT_SOURCE = new URL("../react-record/ScreeningLists.tsx.txt", import.meta.url);
let reactText: string;
beforeAll(() => {
  reactText = readFileSync(REACT_SOURCE, "utf8");
});

const PAGE = `/studio/screening-lists?dataset=${DATASET}`;
const MANAGER = [...ALL_RIGHTS, "load_screening_lists"];
const FILES = [{ name: "own_establishments.csv", source_location: "ingest/own_establishments.csv" }];
const OFFERED = [
  { id: "establishments", name: "Establishments", kind: "reference", version: 2, deployment_wide: false },
  { id: "list-sanctions-a", name: "Sanctions sample A", kind: "screening", version: 3, deployment_wide: true },
];
const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}): Promise<World> {
  const w = await world(person({ rights: MANAGER, ...over }), [], { tree: "govuk" });
  seedLists(w.me, { lists: LISTS(), subscribed: { [DATASET]: ["list-sanctions-a"] }, files: { [DATASET]: FILES }, offered: OFFERED });
  // The dataset's folder, as the source-files read answers it (the same files the own import offers).
  seedRegister(w.me, { connections: [FILES_CONNECTION], files: { [DATASET]: FILES } });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const sent = (w: World, method: string, fragment: string) => w.conduit.calls.filter((c) => c.method === method && c.path.includes(fragment));
const post = (w: World, fields: Record<string, string>, csrf?: string | false) => w.post("/studio/screening-lists", { dataset: DATASET, ...fields }, csrf);
const TEMPLATE_IMPORT = { action: "import", template: "ofac_sdn", name: "Sanctions sample C", location: "lists/sample_sanctions.csv" };
const BLANK = {
  action: "import",
  template: "blank",
  name: "Watch list D",
  location: "lists/watch_d.csv",
  col_ref: "ref",
  col_primary_name: "full_name",
  col_aliases: "",
  col_date_of_birth: "born",
  col_nationality: "",
  col_identifiers: "",
  col_programme: "",
  separator: ";",
  party: "column",
  party_column: "party",
};

describe("Managing the screening lists on the GOV.UK tree (Scenario SL)", () => {
  it("SL13: importing a template list is one POST of exactly name, template and location (and mapping), then its first import; the banner names it", async () => {
    const w = await make();
    const list = placeOf((await w.get(PAGE)).text);
    expect(list).toContain(`<a class="govuk-link" href="/studio/screening-lists?dataset=${DATASET}&amp;import=1">Import a list</a>`);
    const first = placeOf((await w.get(`${PAGE}&import=1`)).text);
    expect([...first.matchAll(/name="template" type="radio" value="([^"]+)"/g)].map((m) => m[1])).toEqual(["ofac_sdn", "uk_sanctions_list", "ofsi_consolidated", "un_consolidated", "eu_consolidated", "opensanctions", "blank"]);
    expect(first).not.toContain('name="location"');
    expect(first).toContain(">Continue</button>");
    const fields = placeOf((await w.get(`${PAGE}&import=1&template=ofac_sdn`)).text);
    expect(fields).toMatch(/<label class="govuk-label" for="import-name">List name<\/label>/);
    expect(fields).toMatch(/<label class="govuk-label" for="import-location">File in the ingest folder<\/label>/);
    expect(fields).not.toContain("col_ref");
    const done = await post(w, TEMPLATE_IMPORT);
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(PAGE);
    expect(sent(w, "POST", "/v1/studio/screening-lists").map((c) => [c.path, c.body === "" ? null : JSON.parse(c.body)])).toEqual([
      ["/v1/studio/screening-lists", { name: "Sanctions sample C", template: "ofac_sdn", location: "lists/sample_sanctions.csv", mapping: null }],
      ["/v1/studio/screening-lists/list-3/refresh", null],
    ]);
    expect(bannerOf((await w.get(PAGE)).text)).toBe("Added and imported: Sanctions sample C is now version 1: 12 entries; 12 added, 0 changed, 0 delisted");
  });

  it("SL14: the blank template with no mapping is React's Still to give, and nothing is sent; its mapping is React's", async () => {
    // React's own gaps and fields, read from its file.
    expect(reactText).toContain('!name.trim() && "a name"');
    expect(reactText).toContain('blank && party === "column" && !partyColumn.trim() && "the column that says person or organisation"');
    for (const m of MAPPED) expect(reactText).toContain(`{ key: "${m.key}", label: "${m.label}"${m.required ? ", required: true" : ""} }`);
    expect(reactText).toContain(`const WEEKDAYS = [${WEEKDAYS.map((d) => `"${d}"`).join(", ")}];`);
    const w = await make();
    const fields = placeOf((await w.get(`${PAGE}&import=1&template=blank`)).text);
    expect(textOf(fields)).toContain("The list's own columns, one for each screening field");
    expect(fields).toMatch(/<label class="govuk-label" for="import-col-aliases">Aliases column \(optional\)<\/label>/);
    const short = await post(w, { ...BLANK, col_ref: "", col_primary_name: "", party_column: "" });
    expect(short.status).toBe(400);
    expect(summaryOf(short.text)).toBe("Still to give: the reference column, the name column, the column that says person or organisation.");
    expect(sent(w, "POST", "/v1/studio/screening-lists")).toHaveLength(0);
    expect(importGaps(importFormFrom({ template: "ofac_sdn" }))).toEqual(["a name", "the file"]);
    const done = await post(w, BLANK);
    expect(done.status).toBe(303);
    expect(JSON.parse(sent(w, "POST", "/v1/studio/screening-lists")[0]?.body ?? "{}")).toEqual({
      name: "Watch list D",
      template: "blank",
      location: "lists/watch_d.csv",
      mapping: mappingOf(importFormFrom(BLANK)),
    });
    expect(mappingOf(importFormFrom(BLANK))).toEqual({
      ref: "ref",
      primary_name: "full_name",
      aliases: null,
      date_of_birth: "born",
      nationality: null,
      identifiers: null,
      programme: null,
      separator: ";",
      entity_type: null,
      entity_type_column: "party",
      listing: "sanction",
    });
    // With scripts off the party column's field is always drawn: text left in it when each row is a person is not sent, as React
    // sends none, so the route's "one way to type" is met.
    const person = await post(w, { ...BLANK, name: "Watch list E", party: "Person", party_column: "party" });
    expect(person.status).toBe(303);
    const mapping = (JSON.parse(sent(w, "POST", "/v1/studio/screening-lists").at(-2)?.body ?? "{}") as { mapping?: Record<string, unknown> }).mapping;
    expect([mapping?.["entity_type"], mapping?.["entity_type_column"]]).toEqual(["Person", null]);
  });

  it("SL15: list_refused is said in its words in an error summary, the form kept", async () => {
    const w = await make();
    const res = await post(w, { ...TEMPLATE_IMPORT, location: "../outside.csv" });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toBe(OUTSIDE_WORDS);
    expect(res.text).toMatch(/id="import-name" name="name" type="text" spellcheck="false" value="Sanctions sample C"/);
    expect(sent(w, "POST", "/refresh")).toHaveLength(0);
  });

  it("SL16: Refresh now is one POST, a 303 and the import's outcome in words", async () => {
    const w = await make();
    const place = placeOf((await w.get(PAGE)).text);
    expect(place).toMatch(/name="action" value="refresh">Refresh now<span class="govuk-visually-hidden">: Sanctions sample A<\/span><\/button>/);
    const res = await post(w, { action: "refresh", list: "list-sanctions-a" });
    expect(res.status).toBe(303);
    expect(sent(w, "POST", "/refresh").map((c) => [c.path, c.body])).toEqual([["/v1/studio/screening-lists/list-sanctions-a/refresh", ""]]);
    expect(bannerOf((await w.get(PAGE)).text)).toBe("Refreshed: Sanctions sample A is now version 4: 12 entries; 12 added, 0 changed, 0 delisted");
  });

  it("SL16: an import the route answers refused or failed is said as a problem in its words, never as done", async () => {
    // Catch-up, 29 November 2026: the page drew any 200's words in the success banner, as "Refreshed: …" or "Added and imported: …".
    const missing = "there is no file at lists/sample_sanctions.csv in the ingest folder";
    for (const outcome of ["refused", "failed"] as const) {
      const w = await make();
      listsWorldOf(w.me).importOutcome = { outcome, words: missing };
      const refreshed = await post(w, { action: "refresh", list: "list-sanctions-a" });
      const after = refreshed.status === 303 ? (await w.get(PAGE)).text : refreshed.text;
      expect(bannerOf(after)).toBe("");
      expect(summaryOf(after)).toBe(missing);
      const added = await post(w, TEMPLATE_IMPORT);
      const page = added.status === 303 ? (await w.get(PAGE)).text : added.text;
      expect(bannerOf(page)).toBe("");
      expect(summaryOf(page)).toBe(`Added Sanctions sample C, but its first import did not go through: ${missing}`);
    }
  });

  it("SL17: a weekly schedule on Monday at 06:00 is one PUT with the schedule; by hand only is the schedule left out", async () => {
    const w = await make();
    const place = placeOf((await w.get(PAGE)).text);
    expect(place).toContain(`href="/studio/screening-lists?dataset=${DATASET}&amp;schedule=list-sanctions-a">Schedule<span class="govuk-visually-hidden"> Sanctions sample A</span></a>`);
    const form = placeOf((await w.get(`${PAGE}&schedule=list-sanctions-a`)).text);
    expect(form).toContain('<h2 class="govuk-heading-l">Schedule Sanctions sample A</h2>');
    expect(form).toMatch(/<label class="govuk-label" for="schedule-hour">At \(UK time\)<\/label>/);
    const weekly = await post(w, { action: "schedule", list: "list-sanctions-a", every: "weekly", weekday: "1", hour: "6" });
    expect(weekly.status).toBe(303);
    expect(bannerOf((await w.get(PAGE)).text)).toBe("Sanctions sample A: refreshed every Monday at 06:00 (Europe/London).");
    const off = await post(w, { action: "schedule-off", list: "list-sanctions-a", every: "weekly", weekday: "1", hour: "6" });
    expect(off.status).toBe(303);
    expect(sent(w, "PUT", "/schedule").map((c) => JSON.parse(c.body))).toEqual([{ schedule: { every: "weekly", hour: 6, weekday: 1 } }, {}]);
    expect(bannerOf((await w.get(PAGE)).text)).toBe("Sanctions sample A: refreshed by hand only.");
    // A daily one names no day, whatever the form held.
    await post(w, { action: "schedule", list: "list-sanctions-a", every: "daily", weekday: "3", hour: "5" });
    expect(JSON.parse(sent(w, "PUT", "/schedule")[2]?.body ?? "{}")).toEqual({ schedule: { every: "daily", hour: 5, weekday: null } });
  });

  it("SL18: schedule_refused is said in its words, with nothing changed", async () => {
    const w = await make();
    const res = await post(w, { action: "schedule", list: "list-sanctions-a", every: "weekly", weekday: "", hour: "6" });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toBe(WEEKLY_WORDS);
    expect(res.text).toMatch(/id="schedule-weekly" name="every" type="radio" value="weekly" checked/);
    expect(textOf(placeOf((await w.get(PAGE)).text))).not.toContain("(Europe/London)");
  });

  it("SL19: an own list's first import is one POST of exactly location, name and key_column; the lists it reads are React's lines", async () => {
    const w = await make();
    expect(placeOf((await w.get(PAGE)).text)).toContain(`<a class="govuk-link" href="/studio/screening-lists?dataset=${DATASET}&amp;own=1">Import rows for one of this dataset&#39;s lists</a>`);
    const form = placeOf((await w.get(`${PAGE}&own=1`)).text);
    expect(textOf(form)).toContain("Establishments, version 2 (this dataset's own)");
    expect(textOf(form)).toContain("Sanctions sample A, version 3 (deployment-wide, subscribed)");
    expect(form).toMatch(/<label class="govuk-label" for="own-list-id">The list&#39;s id, as the domain model names it<\/label>/);
    const res = await post(w, { action: "own-import", list_id: "establishments", location: "ingest/own_establishments.csv", name: "Establishments", key_column: "code" });
    expect(res.status).toBe(303);
    expect(sent(w, "POST", "/reference-lists/").map((c) => [c.path, JSON.parse(c.body)])).toEqual([
      [`/v1/datasets/${DATASET}/reference-lists/establishments/import`, { location: "ingest/own_establishments.csv", name: "Establishments", key_column: "code" }],
    ]);
    expect(bannerOf((await w.get(PAGE)).text)).toBe("Imported: Establishments is now version 1.");
    // A later import sends no name and no key: null, as React sends them.
    await post(w, { action: "own-import", list_id: "establishments", location: "ingest/own_establishments.csv", name: " ", key_column: "" });
    expect(JSON.parse(sent(w, "POST", "/reference-lists/")[1]?.body ?? "{}")).toEqual({ location: "ingest/own_establishments.csv", name: null, key_column: null });
    // A file not offered: the route's words, the form kept.
    const refused = await post(w, { action: "own-import", list_id: "establishments", location: "ingest/elsewhere.csv" });
    expect([refused.status, summaryOf(refused.text)]).toEqual([422, NOT_OFFERED_WORDS]);
    const short = await post(w, { action: "own-import", list_id: "", location: "" });
    expect([short.status, summaryOf(short.text)]).toEqual([400, "Still to give: the list's id, the file."]);
  });

  it("SL20: without the right to load lists no import, refresh or schedule control is drawn, and forged posts are refused by the Conduit and said", async () => {
    const author = await make({ rights: ALL_RIGHTS });
    const place = placeOf((await author.get(PAGE)).text);
    for (const control of ["Import a list", "Refresh now", "&amp;schedule="]) expect(place).not.toContain(control);
    for (const at of [`${PAGE}&import=1`, `${PAGE}&import=1&template=ofac_sdn`, `${PAGE}&schedule=list-sanctions-a`]) {
      const res = await author.get(at);
      expect(res.status).toBe(403);
      expect(placeOf(res.text)).not.toContain("<form");
    }
    for (const forged of <Record<string, string>[]>[TEMPLATE_IMPORT, { action: "refresh", list: "list-sanctions-a" }, { action: "schedule", list: "list-sanctions-a", every: "daily", hour: "5" }]) {
      const res = await post(author, forged);
      expect(res.status).toBe(403);
      expect(textOf(placeOf(res.text))).toMatch(/is not available to you: it needs rights you do not hold, or the dataset is not one of yours\.$/);
    }
    expect(author.conduit.calls.filter((c) => c.method !== "GET").map((c) => c.method + " " + c.path)).toEqual([
      "POST /v1/studio/screening-lists",
      "POST /v1/studio/screening-lists/list-sanctions-a/refresh",
      "PUT /v1/studio/screening-lists/list-sanctions-a/schedule",
    ]);
    // Without the right to edit pipelines, the lists the dataset reads are not shown, and the page itself is refused.
    const noEdit = await make({ rights: ["add_ingest_files", "load_screening_lists"] });
    const ownRes = await noEdit.get(`${PAGE}&own=1`);
    expect(placeOf(ownRes.text)).not.toContain("Establishments");
    // A dataset not theirs and one that does not exist read alike.
    const denied = await make({ datasetsDenied: [DATASET] });
    const gone = await make({ cases: [caseRow({ dataset_ids: ["ds-gone"], datasets: ["Gone"] })], datasetsDenied: ["ds-gone"] });
    const a = await denied.get(`${PAGE}&own=1`);
    // (Each asks for a dataset its unit's list holds, which the Conduit refuses: one not in the list is the frame's, R102.)
    const b = await gone.get(`${PAGE.replace(DATASET, "ds-gone")}&own=1`);
    expect([a.status, placeOf(a.text)]).toEqual([b.status, placeOf(b.text)]);
    expect(a.status).toBe(404);
    // A forged own import without the right is sent, refused and said.
    const noAdd = await make({ rights: ["edit_pipelines", "load_screening_lists"] });
    const forged = await post(noAdd, { action: "own-import", list_id: "establishments", location: "ingest/own_establishments.csv" });
    expect(forged.status).toBe(403);
    expect(sent(noAdd, "POST", "/reference-lists/")).toHaveLength(1);
  });

  it("SL21: an unknown list's refresh or schedule is the words for a list that does not exist, never its id", async () => {
    const w = await make();
    for (const fields of <Record<string, string>[]>[{ action: "refresh", list: "list-made-up" }, { action: "schedule", list: "list-made-up", every: "daily", hour: "5" }]) {
      const res = await post(w, fields);
      expect(res.status).toBe(404);
      expect(summaryOf(res.text)).toBe(NO_SUCH_LIST);
      expect(res.text).not.toContain("list-made-up");
    }
    const asked = await w.get(`${PAGE}&schedule=list-made-up`);
    expect([asked.status, summaryOf(asked.text)]).toEqual([404, NO_SUCH_LIST]);
  });

  it("SL22: each form without its anti-forgery token is refused, and nothing is sent", async () => {
    const w = await make();
    for (const fields of <Record<string, string>[]>[TEMPLATE_IMPORT, { action: "refresh", list: "list-sanctions-a" }, { action: "schedule-off", list: "list-sanctions-a" }, { action: "own-import", list_id: "establishments", location: "ingest/own_establishments.csv" }]) {
      expect((await post(w, fields, false)).status).toBe(403);
    }
    expect(w.conduit.calls.filter((c) => c.method !== "GET")).toHaveLength(0);
  });

  it("SL25: the row's route is the page's own path, listed once on the GOV.UK tree", async () => {
    const functions = readFileSync(new URL("../../FUNCTIONS.yaml", import.meta.url), "utf8");
    const row = /- id: studio-screening-lists\n([\s\S]*?)\n {2}(?:- id: |# )/.exec(functions)?.[1] ?? "";
    expect(/\n {4}route: "([^"]*)"/.exec(row)?.[1]).toBe("/studio/screening-lists");
    const routes = readFileSync(new URL("../../tree-govuk/routes.yaml", import.meta.url), "utf8");
    expect(routes.split("\n").filter((line) => line.trim() === "- /studio/screening-lists")).toHaveLength(1);
  });
});
