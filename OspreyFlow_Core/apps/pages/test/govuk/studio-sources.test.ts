/**
 * The Studio's Sources as a page of the GOV.UK tree (slice IS5b1; FUNCTIONS row `studio-sources`, page `/studio/sources`; scenario
 * SN, written from the React place `apps/workspace/src/ingest/studio/SourcesTab.tsx`). `tests/glass_trees/test_govuk_studio_sources_scenario.py`
 * holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a column dropped, a name not the row's header, a marking or basis left blank       -> SN1
 *  - an empty table drawn for none, or a read made with no dataset                       -> SN2, SN3
 *  - a source, a count, or the right or role the Conduit named shown to a refused person -> SN4
 *  - a failure drawn as none, a partial row drawn                                        -> SN5, SN6
 *  - a read per source                                                                    -> SN7
 *  - the Default tree's tab changed                                                        -> SN8
 * The fake Conduit refuses as the route does, in its order: the right, the dataset's gate, the Source author role
 * (`./studioSourcesConduit.ts`, rule 15).
 */
import { afterEach, describe, expect, it } from "vitest";

import { CASE_ID, DATASET, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World, WorldOptions } from "../support/studioWorld.js";
import { ROLE_WORDS, SOURCES, source } from "./studioSourcesConduit.js";

const open: World[] = [];
async function make(me = person({ sources: SOURCES() }), options: WorldOptions = {}): Promise<World> {
  const w = await world(me, [], { tree: "govuk", ...options });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PAGE = `/studio/sources?dataset=${DATASET}`;
const WORKSPACE = `/?investigation=${CASE_ID}&amp;from=case&amp;view=ingest`;
const REFUSED = "Reading the sources is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const NONE = "No source is registered for this dataset yet.";
const UNREADABLE = "The sources could not be read. Try again in a few minutes.";

interface Table {
  caption: string;
  headers: string[];
  rows: { header: string; cells: string[] }[];
}
function tableOf(html: string): Table | null {
  const table = /<table class="govuk-table"[^>]*>([\s\S]*?)<\/table>/.exec(html)?.[1];
  if (table === undefined) return null;
  const body = /<tbody class="govuk-table__body">([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "";
  return {
    caption: textOf(/<caption class="govuk-table__caption[^"]*">([\s\S]*?)<\/caption>/.exec(table)?.[1] ?? ""),
    headers: [...(/<thead[^>]*>([\s\S]*?)<\/thead>/.exec(table)?.[1] ?? "").matchAll(/<th scope="col" class="govuk-table__header">([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1] as string)),
    rows: [...body.matchAll(/<tr class="govuk-table__row">([\s\S]*?)<\/tr>/g)].map((m) => ({
      header: textOf(/<th scope="row" class="govuk-table__header">([\s\S]*?)<\/th>/.exec(m[1] as string)?.[1] ?? ""),
      cells: [...(m[1] as string).matchAll(/<td class="govuk-table__cell">([\s\S]*?)<\/td>/g)].map((c) => textOf(c[1] as string)),
    })),
  };
}
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const reads = (w: World) => w.conduit.calls.filter((c) => c.method === "GET" && /^\/v1\/datasets\/[^/]+\/sources$/.test(c.path));

describe("the Studio's Sources on the GOV.UK tree (Scenario SN)", () => {
  it("SN1: the registered sources are a table captioned Source tables, six columns (Refresh since batch 1, slice 7), a row each, the name the row's header", async () => {
    const w = await make();
    const res = await w.get(PAGE);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/<html lang="en-GB" class="govuk-template" data-tree="govuk" data-brand="govuk">/);
    const table = tableOf(res.text) as Table;
    expect(table.caption).toBe("Source tables");
    // The design's "every source shows its columns, marking and refresh in one table" (batch 1, slice 7): the refresh is a column;
    // the columns themselves are each source's profile, on its own page (a profile read for every row would read every file).
    expect(table.headers).toEqual(["Source", "File", "Marking", "Legal basis", "Version", "Refresh"]);
    expect(table.rows).toEqual([
      { header: "Call records 2026", cells: ["calls_2026.csv", "OFFICIAL", "Synthetic test basis", "2", "By hand"] },
      { header: "Subscribers", cells: ["subscribers.csv", "not marked", "not given", "1", "By hand"] },
    ]);
    expect(textOf(res.text)).toContain("Each source is registered once, with its marking, legal basis and refresh; every pipeline that reads it inherits them.");
    // Sources is the open place.
    expect(res.text).toContain('<strong class="app-side-nav__current" aria-current="page">Sources</strong>');
    // Each name links to the source's own page (slice IS5b2); below the table, Register a source links to its first step (IS5b4).
    expect([...placeOf(res.text).matchAll(/<th scope="row" class="govuk-table__header"><a class="govuk-link" href="([^"]*)">/g)].map((m) => m[1])).toEqual([
      "/studio/sources?dataset=harbour-extract&amp;source=src-calls",
      "/studio/sources?dataset=harbour-extract&amp;source=src-subscribers",
    ]);
    expect(placeOf(res.text)).toContain('<a class="govuk-link" href="/studio/sources?dataset=harbour-extract&amp;register=1&amp;step=connection">Register a source</a>');
  });

  it("SN2: a dataset with no source registered says so, with no table", async () => {
    const w = await make(person({ sources: [] }));
    const res = await w.get(PAGE);
    expect(res.status).toBe(200);
    expect(textOf(placeOf(res.text))).toContain(NONE);
    expect(res.text).not.toContain("<table");
  });

  it("SN3: a unit with no dataset says so, and the sources are never read", async () => {
    const w = await make(person({ cases: [caseRow({ datasets: [], dataset_ids: [] })], sources: SOURCES() }));
    const res = await w.get("/studio/sources");
    expect(res.status).toBe(200);
    expect(textOf(res.text)).toContain("Your unit has no dataset to load data into yet.");
    expect(res.text).not.toContain("<table");
    expect(reads(w)).toEqual([]);
    expect(w.conduit.calls.some((c) => c.path.includes("/datasets/null") || c.path.includes("/datasets/undefined"))).toBe(false);
  });

  it("SN4: without the right, without the Source author role, for a dataset not theirs and one that does not exist, one sentence and nothing of a source", async () => {
    const noRight = await make(person({ rights: ["edit_pipelines", "edit_target_model"], sources: SOURCES() }));
    const noRole = await make(person({ rights: ["add_ingest_files", "edit_target_model"], sources: SOURCES() }));
    const denied = await make(person({ datasetsDenied: [DATASET], sources: SOURCES() }));
    const ghost = await make(person({ cases: [caseRow({ dataset_ids: ["no-such-ds"] })], datasetsDenied: ["no-such-ds"], sources: SOURCES() }));
    const pages = {
      noRight: await noRight.get(PAGE),
      noRole: await noRole.get(PAGE),
      theirs: await denied.get(PAGE),
      // A dataset its unit's list holds, which the Conduit refuses as one that does not exist (R102: one not in the list is the frame's).
      nowhere: await ghost.get(PAGE.replace(DATASET, "no-such-ds")),
    };
    expect([pages.noRight.status, pages.noRole.status, pages.theirs.status, pages.nowhere.status]).toEqual([403, 403, 404, 404]);
    for (const page of Object.values(pages)) {
      expect(textOf(placeOf(page.text))).toBe(REFUSED);
      expect(page.text).not.toContain("<table");
      for (const word of ["Call records 2026", "calls_2026.csv", "Subscribers", "subscribers.csv", "Synthetic test basis", "2 sources"]) expect(page.text).not.toContain(word);
      // Never the right or the role the Conduit named (the frame's help lists the person's own rights, by name, as on every Studio page).
      for (const word of ["add_ingest_files", "Missing right", ROLE_WORDS, "Data Engineer", "not_found"]) expect(page.text).not.toContain(word);
    }
    // The role's refusal was the Conduit's, after the right and the dataset's gate: the page asked, and was told no.
    expect(reads(noRole).map((c) => c.headers["authorization"])).toContain(`Bearer ${noRole.me.token}`);
    // Byte for byte but for the nonce, the session's own token, and the id each case names for its dataset.
    const plain = (html: string): string =>
      html
        .replace(/nonce="[^"]*"/g, "")
        .replace(/<meta name="csrf-token" content="[^"]*">/, "")
        .replace(/name="_csrf" value="[^"]*"/g, "")
        .split("no-such-ds")
        .join(DATASET);
    expect(plain(pages.theirs.text)).toBe(plain(pages.nowhere.text));
  });

  it("SN5: a read that fails, or a Conduit not reached, is an alert and never says none is registered", async () => {
    const failing = await make();
    failing.conduit.failing.add("/sources");
    const failed = await failing.get(PAGE);
    expect(failed.status).toBe(502);
    expect(placeOf(failed.text)).toMatch(/role="alert"/);
    expect(textOf(placeOf(failed.text))).toContain(UNREADABLE);
    expect(failed.text).not.toContain(NONE);
    expect(failed.text).not.toContain("<table");
    expect(failed.text).not.toContain("Internal Server Error");
    const down = await make();
    await down.conduit.stop();
    const unreached = await down.get(PAGE);
    expect(unreached.text).toMatch(/role="alert"/);
    expect(unreached.text).not.toContain(NONE);
    expect(unreached.text).not.toContain("<table");
  });

  it("SN6: an answer that is not a list of sources whole is said in words, never drawn in part", async () => {
    const notAList = await make(person({ sources: { sources: SOURCES() } as unknown as Record<string, unknown>[] }));
    const said = await notAList.get(PAGE);
    expect(said.status).toBe(502);
    expect(textOf(placeOf(said.text))).toContain(UNREADABLE);
    for (const field of ["id", "name", "location", "handling", "legal_basis", "version"]) {
      const broken = SOURCES();
      delete (broken[1] as Record<string, unknown>)[field];
      const w = await make(person({ sources: broken }));
      const res = await w.get(PAGE);
      expect(res.status, field).toBe(502);
      expect(textOf(placeOf(res.text)), field).toContain(UNREADABLE);
      expect(res.text, field).not.toContain("<table");
      expect(res.text, field).not.toContain("Call records 2026");
      expect(res.text, field).not.toContain(NONE);
    }
    const wrongKind = SOURCES();
    (wrongKind[0] as Record<string, unknown>)["version"] = "2";
    const w = await make(person({ sources: wrongKind }));
    expect((await w.get(PAGE)).status).toBe(502);
  });

  it("SN7: one view is one read of the sources beyond the frame's own, made as the person, however many there are", async () => {
    const many = Array.from({ length: 30 }, (_, i) => source({ id: `src-${i}`, name: `Source ${i}`, location: `ingest/file_${i}.csv` }));
    for (const seeded of [SOURCES(), many]) {
      const w = await make(person({ sources: seeded }));
      const res = await w.get(PAGE);
      expect(tableOf(res.text)?.rows).toHaveLength(seeded.length);
      // The frame's strip reads them once and the page once: never a read per source.
      expect(reads(w)).toHaveLength(2);
      for (const call of reads(w)) {
        expect(call.path).toBe(`/v1/datasets/${DATASET}/sources`);
        expect(call.headers["authorization"]).toBe(`Bearer ${w.me.token}`);
      }
      expect(w.conduit.calls.filter((c) => /\/sources\/[^/]+/.test(c.path))).toEqual([]);
    }
  });

  it("SN8: on the GOV.UK tree the strip's step 2 and the Sources leaf are this page, marked open (FE9)", async () => {
    const govuk = await make();
    const frame = await govuk.get(`/studio?dataset=${DATASET}`);
    expect(frame.text).toMatch(/<a href="\/studio\/sources\?dataset=harbour-extract">Sources and pipelines<\/a>/);
    expect(frame.text).toMatch(/<a class="govuk-link" href="\/studio\/sources\?dataset=harbour-extract">Sources<\/a>/);
    const own = await govuk.get(PAGE);
    expect(own.text).toContain('<strong class="app-side-nav__current" aria-current="page">Sources</strong>');
    expect(own.text).toContain('href="/studio/sources?dataset=harbour-extract" aria-current="step">Sources and pipelines</a>');
    // In the page itself: the frame's header marks its own place, the Ingest Studio, as current too (FRM1: HM2).
    expect((own.text.slice(own.text.indexOf("<main")).match(/aria-current="page"/g) ?? []).length).toBe(1);
  });
});

describe("Sources' refresh column (batch 1, slice 7)", () => {
  it("SN-B1: a watched source says when it refreshes, and a paused one says it is paused and why", async () => {
    const w = await make();
    const sources = w.me.sources as Record<string, unknown>[];
    sources[0] = { ...sources[0], refresh: { trigger: "watch", pattern: "calls_*.csv", mode: "snapshot", dropped_rows: "keep", watermark_column: null, owner: "eng-1", set_at: null, paused: false, paused_reason: null } };
    sources[1] = { ...sources[1], refresh: { trigger: "watch", pattern: "subs_*.csv", mode: "snapshot", dropped_rows: "keep", watermark_column: null, owner: "eng-1", set_at: null, paused: true, paused_reason: "supplier outage" } };
    const table = tableOf((await w.get(PAGE)).text) as Table;
    expect(table.rows.map((r) => r.cells.at(-1))).toEqual(["When a file matching calls_*.csv arrives", "Paused: supplier outage"]);
  });
});
