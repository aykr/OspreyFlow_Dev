/**
 * One source's page on the GOV.UK tree (slice IS5b2; FUNCTIONS row `studio-sources`, page `/studio/sources?source=…`; scenario SN11
 * to SN20, written from the React page `apps/workspace/src/ingest/sources/SourcePage.tsx`). `tests/glass_trees/test_govuk_studio_sources_scenario.py`
 * holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the lineage, the profile or the governance left out                             -> SN11
 *  - the masked line dropped, or a sample value drawn                                -> SN12
 *  - a field of the source shown to a refused person, or two refusals told apart     -> SN13
 *  - Re-profile a POST, or a read too many                                            -> SN14
 *  - Refresh now offered on a file source, or its outcome in the address             -> SN15
 *  - a refusal said as "try again"                                                    -> SN16
 *  - a pause's body with anything but its reason, the anti-forgery token sent on      -> SN17
 *  - the post skipped on the page's guess of the person's rights                       -> SN18
 *  - a refresh form not checked for its token                                          -> SN19
 *  - a failed read drawn as none                                                        -> SN20
 * The fake Conduit refuses as the routes do, in their order (`./studioSourcesConduit.ts`, rule 15).
 */
import { afterEach, describe, expect, it } from "vitest";

import { COMPOSITE_WORDS } from "../support/fakeConduit.js";
import { ALL_RIGHTS, CASE_ID, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { FILE_READ_WORDS, ROLE_WORDS, profile, seed, source } from "./studioSourcesConduit.js";

const open: World[] = [];
async function make(me = person({ rights: RIGHTS, sources: SEEDED() })): Promise<World> {
  const w = await world(me, [], { tree: "govuk" });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const RIGHTS = [...ALL_RIGHTS, "schedule_pipelines"];
const LIST = `/studio/sources?dataset=${DATASET}`;
const page = (id: string): string => `${LIST}&source=${id}`;
const WORKSPACE = `/?investigation=${CASE_ID}&amp;from=case&amp;view=ingest`;
const REFUSED_READ = "Reading the sources is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const REFUSED_REFRESH = "Changing this source's refresh is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";
const WATCH = { trigger: "watch", pattern: "calls_*.csv", mode: "snapshot", dropped_rows: "keep", watermark_column: null, owner: "alice-1", paused: false, paused_reason: null };

/** A file source with a profile and two pipelines reading it; a SQL source; a watched source; a source of another dataset. */
function SEEDED(): Record<string, unknown>[] {
  return [
    seed(source({ default_marking: "OFFICIAL", default_marking_set_by: "dave-4", default_marking_set_at: "2026-11-22T09:00:00Z", handling: { classification: "OFFICIAL", handling_code: "H1" } }), {
      profile: profile(),
      lineage: [
        { recipe_id: "r1", label: "Calls into events", version: 3, status: "published" },
        { recipe_id: "r2", label: "Calls, a second look", version: 1, status: "draft" },
      ],
    }),
    seed(source({ id: "src-sql", name: "Exchange table", location: "exchange_calls.csv", connection_id: "conn-sql", read: { kind: "sql", table: "calls", columns: [] } }), {
      read: { file: "exchange_calls.csv", rows: 4, cursor: null, words: "4 rows read into exchange_calls.csv" },
    }),
    seed(source({ id: "src-watch", name: "Watched calls", location: "ingest/calls_watch.csv", refresh: WATCH }), {}),
    source({ id: "src-elsewhere", dataset_id: "second-ds", name: "Not this dataset's", location: "ingest/elsewhere.csv" }),
  ];
}

const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const rowsOf = (html: string, caption: string): string[][] => {
  const table = [...html.matchAll(/<table class="govuk-table"[^>]*>([\s\S]*?)<\/table>/g)].map((m) => m[1] as string).find((t) => t.includes(`>${caption}</caption>`));
  if (table === undefined) return [];
  const body = /<tbody class="govuk-table__body">([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "";
  return [...body.matchAll(/<tr class="govuk-table__row">([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)));
};
const summaryList = (html: string, id: string): [string, string][] => {
  const list = new RegExp(`<dl class="govuk-summary-list" id="${id}">([\\s\\S]*?)</dl>`).exec(html)?.[1] ?? "";
  return [...list.matchAll(/<dt class="govuk-summary-list__key">([\s\S]*?)<\/dt><dd class="govuk-summary-list__value">([\s\S]*?)<\/dd>/g)].map((m) => [textOf(m[1] as string), textOf(m[2] as string)]);
};
const sourceCalls = (w: World, method = "GET") => w.conduit.calls.filter((c) => c.method === method && /^\/v1\/datasets\/[^/]+\/sources\/.+/.test(c.path));
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const act = (w: World, fields: Record<string, string>, csrf?: string | false) => w.post("/studio/sources", { dataset: DATASET, ...fields }, csrf);

describe("one source's page on the GOV.UK tree (Scenario SN, IS5b2)", () => {
  it("SN11: opened from its name, the source's page shows its governance, default marking, profile and lineage", async () => {
    const w = await make();
    const list = await w.get(LIST);
    expect(list.text).toContain(`<th scope="row" class="govuk-table__header"><a class="govuk-link" href="/studio/sources?dataset=${DATASET}&amp;source=src-calls">Call records 2026</a></th>`);
    const res = await w.get(page("src-calls"));
    expect(res.status).toBe(200);
    const place = placeOf(res.text);
    expect(place).toMatch(/<h2 class="govuk-heading-l" id="source-heading">Call records 2026 <span class="govuk-caption-m">version 2<\/span><\/h2>/);
    expect(place).toContain(`<a class="govuk-link" href="/studio/sources?dataset=${DATASET}">Back to sources</a>`);
    expect(summaryList(place, "source-governance")).toEqual([
      ["Marking", "OFFICIAL · H1"],
      ["Legal basis", "Synthetic test basis"],
      ["Refresh", "by hand"],
    ]);
    expect(textOf(place)).toContain("OFFICIAL, declared by dave-4 on 22 November 2026.");
    expect(textOf(place)).toContain("A table with no marking column of its own is unmarked");
    expect(textOf(place)).toContain("120 rows (the whole source).");
    expect(rowsOf(place, "Profile")).toEqual([
      ["caller", "string", "0", "41"],
      ["started_at", "datetime", "3", "117"],
    ]);
    expect(rowsOf(place, "Lineage")).toEqual([
      ["Calls into events", "3", "deployed"],
      ["Calls, a second look", "1", "draft"],
    ]);
    // A watched refresh says who it runs as and whether it is paused.
    const watched = await w.get(page("src-watch"));
    expect(summaryList(placeOf(watched.text), "source-governance")).toEqual([
      ["Marking", "OFFICIAL"],
      ["Legal basis", "Synthetic test basis"],
      ["Refresh", "when a file matching calls_*.csv arrives, reading the whole file and keeping what rows it no longer carries had loaded"],
      ["Runs as", "alice-1"],
      ["State", "running"],
    ]);
    expect(textOf(placeOf(watched.text))).toContain("No pipeline reads this source yet.");
    expect(textOf(placeOf(watched.text))).toContain("None declared: this source's table, when it has no marking column, is unmarked and is never joined to a marked one.");
  });

  it("SN12: a masked profile says so, and no sample value is anywhere in the page", async () => {
    const masked = profile({
      values_masked: true,
      columns: [{ name: "caller", sample_size: 120, null_count: 0, distinct_count: 41, inferred_type: "string", type_confidence: 1, sample_values: ["XXXXX XXXXXX", "07700 900999"], pattern_matches: [] }],
      anomalies: [{ kind: "duplicate_row", column: null, count: 2, sample: "07700 900888,2026" }],
    });
    const w = await make(person({ rights: RIGHTS, sources: [seed(source(), { profile: masked })] }));
    const res = await w.get(page("src-calls"));
    expect(textOf(placeOf(res.text))).toContain("120 rows (the whole source); values above your clearance are masked.");
    for (const value of ["XXXXX XXXXXX", "07700 900999", "07700 900888"]) expect(res.text).not.toContain(value);
  });

  it("SN13: without the right, for a dataset not theirs, a source of another dataset and one that does not exist, one sentence and no field of the source", async () => {
    const noRight = await make(person({ rights: ["edit_pipelines"], sources: SEEDED() }));
    const noRole = await make(person({ rights: ["add_ingest_files"], sources: SEEDED() }));
    const denied = await make(person({ rights: RIGHTS, datasetsDenied: [DATASET], sources: SEEDED() }));
    const both = await make();
    const pages = {
      noRight: await noRight.get(page("src-calls")),
      noRole: await noRole.get(page("src-calls")),
      theirs: await denied.get(page("src-calls")),
      elsewhere: await both.get(page("src-elsewhere")),
      nowhere: await both.get(page("src-none")),
    };
    expect(Object.values(pages).map((p) => p.status)).toEqual([403, 403, 404, 404, 404]);
    for (const p of Object.values(pages)) {
      expect(textOf(placeOf(p.text))).toBe(REFUSED_READ);
      for (const word of ["Call records 2026", "Not this dataset's", "elsewhere.csv", "Synthetic test basis", "Calls into events", "caller", "Missing right", ROLE_WORDS, "not_found"]) {
        expect(p.text).not.toContain(word);
      }
    }
    // Each of the three reads was asked, as the person; a refused one stops the page.
    expect(sourceCalls(both).every((c) => c.headers["authorization"] === `Bearer ${both.me.token}`)).toBe(true);
    // The three past the right are alike in the place, and another dataset's and none byte for byte but for the nonce and token.
    const plain = (html: string): string =>
      html.replace(/nonce="[^"]*"/g, "").replace(/<meta name="csrf-token" content="[^"]*">/, "").replace(/name="_csrf" value="[^"]*"/g, "");
    expect(placeOf(pages.theirs.text)).toBe(placeOf(pages.elsewhere.text));
    expect(plain(pages.elsewhere.text)).toBe(plain(pages.nowhere.text));
  });

  it("SN14: Re-profile is a GET form drawing the page again with its three reads, writing nothing; Open in a pipeline goes to the Pipelines place", async () => {
    const w = await make();
    const first = await w.get(page("src-calls"));
    const place = placeOf(first.text);
    expect(place).toMatch(
      /<form method="get" action="\/studio\/sources" novalidate>\s*<input type="hidden" name="dataset" value="harbour-extract">\s*<input type="hidden" name="source" value="src-calls">\s*<button type="submit" class="govuk-button govuk-button--secondary" name="reprofile" value="1">Re-profile<\/button>/,
    );
    // The Pipelines place is a page of the GOV.UK tree since IS4a, so the link opens it (EDIT1's catch-up, 30 November 2026).
    expect(place).toContain(`<a class="govuk-link" href="/studio/pipelines?dataset=${DATASET}">Open in a pipeline</a>`);
    w.conduit.calls.length = 0;
    const again = await w.get(`${page("src-calls")}&reprofile=1`);
    expect(again.status).toBe(200);
    expect(sourceCalls(w).map((c) => c.path).sort()).toEqual([
      `/v1/datasets/${DATASET}/sources/src-calls`,
      `/v1/datasets/${DATASET}/sources/src-calls/lineage`,
      `/v1/datasets/${DATASET}/sources/src-calls/profile`,
    ]);
    expect(w.conduit.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  it("SN15: Refresh now posts one read for a connection's source, and the banner says what was read; a file source has none", async () => {
    const w = await make();
    const file = await w.get(page("src-calls"));
    expect(placeOf(file.text)).not.toContain("Refresh now");
    const sql = await w.get(page("src-sql"));
    expect(placeOf(sql.text)).toMatch(/<button type="submit" class="govuk-button" name="action" value="read">Refresh now<\/button>/);
    const done = await act(w, { source: "src-sql", action: "read" });
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(`/studio/sources?dataset=${DATASET}&source=src-sql`);
    const reads = sourceCalls(w, "POST");
    expect(reads.map((c) => c.path)).toEqual([`/v1/datasets/${DATASET}/sources/src-sql/read`]);
    expect(reads[0]?.body).toBe("");
    expect(reads[0]?.headers["authorization"]).toBe(`Bearer ${w.me.token}`);
    const after = await w.get(page("src-sql"));
    expect(after.text).toMatch(/<div class="govuk-notification-banner govuk-notification-banner--success" role="alert"/);
    expect(bannerOf(after.text)).toBe("Read again: 4 rows read into exchange_calls.csv.");
    // Said once, never in the address.
    expect(bannerOf((await w.get(page("src-sql"))).text)).toBe("");
    expect(done.headers["location"]).not.toMatch(/rows|read/i);
  });

  it("SN16: a read the Conduit refuses is said in its own words, never as a fault to try again", async () => {
    const w = await make(
      person({
        rights: RIGHTS,
        sources: [
          ...SEEDED(),
          seed(source({ id: "src-capped", name: "Capped table", read: { kind: "sql", table: "calls", columns: [] } }), {
            readRefused: { status: 422, body: { detail: { error: "read_over_cap", detail: "This read is over the deployment's cap of rows; narrow it and try again." } } },
          }),
        ],
      }),
    );
    const forged = await act(w, { source: "src-calls", action: "read" });
    expect(forged.status).toBe(422);
    expect(summaryOf(forged.text)).toBe(FILE_READ_WORDS);
    expect(textOf(forged.text)).not.toContain("Nothing was changed. Try again");
    // The source's page is still drawn under it.
    expect(placeOf(forged.text)).toContain('id="source-heading"');
    const capped = await act(w, { source: "src-capped", action: "read" });
    expect(capped.status).toBe(422);
    expect(summaryOf(capped.text)).toBe("This read is over the deployment's cap of rows; narrow it and try again.");
  });

  it("SN17: a watched refresh is paused with an optional reason sent as exactly that, and resumed; each says so in a banner", async () => {
    const w = await make();
    const res = await w.get(page("src-watch"));
    const place = placeOf(res.text);
    expect(place).toContain('<label class="govuk-label" for="pause-reason">Why pause it (optional)</label>');
    expect(place).toContain('<input class="govuk-input" id="pause-reason" name="reason" type="text" maxlength="500" value="">');
    expect(place).toMatch(/<button type="submit" class="govuk-button" name="action" value="pause">Pause the refresh<\/button>/);
    const paused = await act(w, { source: "src-watch", action: "pause", reason: "  Supplier is late  " });
    expect(paused.status).toBe(303);
    const posts = () => sourceCalls(w, "POST");
    expect(posts().map((c) => [c.path, c.body])).toEqual([[`/v1/datasets/${DATASET}/sources/src-watch/refresh/pause`, JSON.stringify({ reason: "Supplier is late" })]]);
    const after = await w.get(page("src-watch"));
    expect(bannerOf(after.text)).toBe("The refresh is paused; its files wait until it is resumed.");
    expect(summaryList(placeOf(after.text), "source-governance")).toContainEqual(["State", "paused: Supplier is late"]);
    expect(placeOf(after.text)).toMatch(/<button type="submit" class="govuk-button" name="action" value="resume">Resume the refresh<\/button>/);
    expect(placeOf(after.text)).not.toContain("Pause the refresh");
    const resumed = await act(w, { source: "src-watch", action: "resume" });
    expect(resumed.status).toBe(303);
    expect(posts()[1]?.path).toBe(`/v1/datasets/${DATASET}/sources/src-watch/refresh/resume`);
    expect(posts()[1]?.body).toBe("");
    expect(bannerOf((await w.get(page("src-watch"))).text)).toBe("The refresh is resumed.");
    // Left empty, the pause is sent with no body, and the Conduit names who paused it.
    await act(w, { source: "src-watch", action: "pause", reason: "   " });
    expect(posts()[2]?.body).toBe("");
    expect(summaryList(placeOf((await w.get(page("src-watch"))).text), "source-governance")).toContainEqual(["State", "paused: paused by analyst-1"]);
    // A reason over 500 characters is said, with what was typed kept, and nothing is sent.
    await act(w, { source: "src-watch", action: "resume" });
    const long = "x".repeat(501);
    const tooLong = await act(w, { source: "src-watch", action: "pause", reason: long });
    expect(tooLong.status).toBe(422);
    expect(summaryOf(tooLong.text)).toBe("Say why in 500 characters or fewer.");
    expect(tooLong.text).toContain(`value="${long}"`);
    expect(posts()).toHaveLength(4);
  });

  it("SN18: without the right to schedule pipelines, Pause is disabled with the reason, and a pause posted all the same is sent and refused", async () => {
    const w = await make(person({ rights: ALL_RIGHTS, sources: SEEDED() }));
    const res = await w.get(page("src-watch"));
    expect(placeOf(res.text)).toMatch(
      /<button type="submit" class="govuk-button" name="action" value="pause" disabled aria-describedby="why-pause">Pause the refresh<\/button>\s*<p id="why-pause" class="govuk-hint" data-why-not>You need Schedule pipelines\. Ask an administrator to give it to you\.<\/p>/,
    );
    const forged = await act(w, { source: "src-watch", action: "pause", reason: "Forged" });
    expect(sourceCalls(w, "POST")).toHaveLength(1);
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toBe(REFUSED_REFRESH);
    for (const word of ["Watched calls", "Missing right", "schedule_pipelines"]) expect(forged.text).not.toContain(word);
    // A composite's refresh is refused in the Conduit's words, past the gate.
    const composite = await make(person({ rights: RIGHTS, datasetKind: "composite", sources: SEEDED() }));
    const refused = await act(composite, { source: "src-watch", action: "pause" });
    expect(refused.status).toBe(409);
    expect(summaryOf(refused.text)).toBe(COMPOSITE_WORDS);
  });

  it("SN18: without the right to schedule pipelines, Resume on a paused refresh is disabled with the reason, and a resume posted all the same is sent and refused", async () => {
    // Catch-up, 29 November 2026: the brief's SN18 names Pause and Resume; the case above holds Pause alone.
    const paused = [seed(source({ id: "src-watch", name: "Watched calls", location: "ingest/calls_watch.csv", refresh: { ...WATCH, paused: true, paused_reason: "Supplier is late" } }), {})];
    const w = await make(person({ rights: ALL_RIGHTS, sources: paused }));
    const res = await w.get(page("src-watch"));
    expect(placeOf(res.text)).toMatch(
      /<button type="submit" class="govuk-button" name="action" value="resume" disabled aria-describedby="why-resume">Resume the refresh<\/button>\s*<p id="why-resume" class="govuk-hint" data-why-not>You need Schedule pipelines\. Ask an administrator to give it to you\.<\/p>/,
    );
    const forged = await act(w, { source: "src-watch", action: "resume" });
    expect(sourceCalls(w, "POST").map((c) => c.path)).toEqual([`/v1/datasets/${DATASET}/sources/src-watch/refresh/resume`]);
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toBe(REFUSED_REFRESH);
    for (const word of ["Watched calls", "Missing right", "schedule_pipelines"]) expect(forged.text).not.toContain(word);
  });

  it("SN19: a refresh form without its anti-forgery token is refused, and the Conduit is never asked", async () => {
    const w = await make();
    for (const action of ["read", "pause", "resume"]) {
      const res = await act(w, { source: action === "read" ? "src-sql" : "src-watch", action }, false);
      expect(res.status).toBe(403);
    }
    expect(sourceCalls(w, "POST")).toEqual([]);
  });

  it("SN20: a read that fails is an alert: never an empty profile, and never no pipeline reads the source", async () => {
    const profileFails = await make();
    profileFails.conduit.failing.add("/profile");
    const noProfile = await profileFails.get(page("src-calls"));
    expect(placeOf(noProfile.text)).toMatch(/role="alert"[^>]*>[\s\S]*The profile could not be read\. Try again in a few minutes\./);
    expect(rowsOf(noProfile.text, "Profile")).toEqual([]);
    expect(rowsOf(noProfile.text, "Lineage")).toHaveLength(2);
    const lineageFails = await make();
    lineageFails.conduit.failing.add("/lineage");
    const noLineage = await lineageFails.get(page("src-watch"));
    expect(textOf(placeOf(noLineage.text))).toContain("The lineage could not be read. Try again in a few minutes.");
    expect(noLineage.text).not.toContain("No pipeline reads this source yet.");
    const brokenProfile = await make(person({ rights: RIGHTS, sources: [seed(source(), { profile: { rows_sampled: 3, columns: [] } })] }));
    expect(textOf(placeOf((await brokenProfile.get(page("src-calls"))).text))).toContain("The profile could not be read.");
    const sourceFails = await make();
    sourceFails.conduit.failing.add("/sources/src-calls");
    const none = await sourceFails.get(page("src-calls"));
    expect(none.status).toBe(502);
    expect(summaryOf(none.text)).toBe("The source could not be read. Try again in a few minutes.");
    expect(none.text).not.toContain("<table");
    expect(none.text).not.toContain("No pipeline reads this source yet.");
    expect(none.text).not.toContain("Internal Server Error");
  });
});

