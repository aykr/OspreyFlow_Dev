/**
 * Two of R125's Load data leaves, as the prototype draws them (`loaddata`, 6 December 2026; FE9): **A source and its settings** (the
 * record pattern) and **Profile of a source** (a record with findings), each a view of one source's page (`/studio/sources?…&source=…
 * &view=settings|profile`), and each a leaf of the Sources group. With no source in the address the leaf says "Choose a source" and lists
 * the dataset's sources, each a link to the same view: no source is guessed for the reader.
 *
 * Which test fails if it is broken (rule 12):
 *  - a row of the record left out, or its Change not the source's own form                    -> LS1
 *  - a source guessed for a leaf opened without one, or another dataset's source listed       -> LS2
 *  - a field of the source shown to a refused reader, or the refusals told apart              -> LS3
 *  - a column of the profile left out, a share of empty rows wrong, a finding guessed         -> LP1
 *  - a sample value drawn                                                                     -> LP1
 *  - a leaf missing from the Sources group, or not on this dataset   -> SF20 (`studio-frame.test.ts`, spec 08's Scenario S)
 * The fake Conduit refuses as the routes do, in their order (`./studioSourcesConduit.ts`, rule 15).
 */
import { afterEach, describe, expect, it } from "vitest";

import { ALL_RIGHTS, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { profile, seed, source } from "./studioSourcesConduit.js";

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
const view = (v: string, id?: string): string => (id === undefined ? `${LIST}&view=${v}` : `${LIST}&source=${id}&view=${v}`);
const REFUSED_READ = "Reading the sources is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";

function SEEDED(): Record<string, unknown>[] {
  return [
    seed(source({ handling: { classification: "OFFICIAL", handling_code: "H1" } }), {
      profile: profile({
        columns: [
          { name: "caller", sample_size: 120, null_count: 0, distinct_count: 41, inferred_type: "string", type_confidence: 1, sample_values: ["07700 900123"], pattern_matches: [] },
          { name: "started_at", sample_size: 120, null_count: 3, distinct_count: 117, inferred_type: "datetime", type_confidence: 0.98, sample_values: ["2026-01-04T10:00:00Z"], pattern_matches: [] },
          { name: "relationship", sample_size: 120, null_count: 50, distinct_count: 9, inferred_type: "string", type_confidence: 1, sample_values: ["mother"], pattern_matches: [] },
        ],
      }),
      lineage: [
        { recipe_id: "r1", label: "Calls into events", version: 3, status: "published" },
        { recipe_id: "r2", label: "Calls, a second look", version: 1, status: "draft" },
      ],
    }),
    seed(source({ id: "src-sql", name: "Exchange table", location: "exchange_calls.csv", connection_id: "conn-sql", read: { kind: "sql", table: "calls", columns: [] } }), {}),
    source({ id: "src-elsewhere", dataset_id: "second-ds", name: "Not this dataset's", location: "ingest/elsewhere.csv" }),
  ];
}

const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
/** The summary list `id`'s rows: key, value and the action's link (text and address), as drawn. */
function recordOf(html: string, id: string): { key: string; value: string; action: string; href: string }[] {
  const list = new RegExp(`<dl[^>]*id="${id}"[^>]*>([\\s\\S]*?)</dl>`).exec(html)?.[1] ?? "";
  return [...list.matchAll(/<div class="govuk-summary-list__row[^"]*">([\s\S]*?)<\/div>/g)].map((m) => {
    const row = m[1] as string;
    const cell = (cls: string): string => new RegExp(`<d[td] class="govuk-summary-list__${cls}">([\\s\\S]*?)</d[td]>`).exec(row)?.[1] ?? "";
    const link = /<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(cell("actions"));
    return { key: textOf(cell("key")), value: textOf(cell("value")), action: textOf(link?.[2] ?? ""), href: (link?.[1] ?? "").replace(/&amp;/g, "&") };
  });
}
function tableRows(html: string, id: string): string[][] {
  const table = new RegExp(`<div id="${id}">([\\s\\S]*?)</table>`).exec(html)?.[1] ?? "";
  const body = /<tbody[^>]*>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "";
  return [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)));
}
const linksOf = (html: string): { text: string; href: string }[] =>
  [...html.matchAll(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ text: textOf(m[2] as string), href: (m[1] as string).replace(/&amp;/g, "&") }));

describe("A source and its settings, and its profile (R125; the prototype's Sources leaves)", () => {
  it("LS1: a source's settings as the prototype's record: kind, highest marking, legal basis, refresh, the pipelines that read it", async () => {
    const w = await make();
    const res = await w.get(view("settings", "src-calls"));
    expect(res.status).toBe(200);
    const place = placeOf(res.text);
    expect(place).toMatch(/<h2[^>]*>Call records 2026<\/h2>/);
    const edit = `${LIST}&source=src-calls&edit=governance`;
    expect(recordOf(place, "source-settings")).toEqual([
      { key: "Kind", value: "A file you upload: calls_2026.csv", action: "", href: "" },
      { key: "Highest marking", value: "OFFICIAL · H1", action: "Change highest marking", href: edit },
      { key: "Legal basis", value: "Synthetic test basis", action: "Change legal basis", href: edit },
      { key: "Refreshed", value: "by hand", action: "Change refreshed", href: edit },
      { key: "Pipelines that read it", value: "Calls into events, Calls, a second look", action: "", href: "" },
    ]);
    const links = linksOf(place);
    expect(links).toContainEqual({ text: "See its profile", href: view("profile", "src-calls") });
    expect(links).toContainEqual({ text: "Its markings and handling codes", href: view("markings", "src-calls") });
    // A source read through a connection says so.
    const sql = await w.get(view("settings", "src-sql"));
    expect(recordOf(placeOf(sql.text), "source-settings")[0]).toMatchObject({ key: "Kind", value: "A database or service, read through a connection" });
  });

  it("LS2: opened with no source, the leaf says Choose a source and lists this dataset's sources, each to the same view", async () => {
    const w = await make();
    for (const v of ["settings", "profile"]) {
      const res = await w.get(view(v));
      expect(res.status).toBe(200);
      const place = placeOf(res.text);
      expect(textOf(place)).toContain("Choose a source");
      const listed = linksOf(/<ul id="source-choices">([\s\S]*?)<\/ul>/.exec(place)?.[1] ?? "");
      expect(listed).toEqual([
        { text: "Call records 2026", href: view(v, "src-calls") },
        { text: "Exchange table", href: view(v, "src-sql") },
      ]);
      expect(res.text).not.toContain("Not this dataset's");
      // Nothing of a source is read for a page that shows none.
      expect(w.conduit.calls.filter((c) => /\/sources\/[^/]+/.test(c.path))).toEqual([]);
    }
  });

  it("LS3: without the right, or for a dataset not theirs, one sentence and no field of the source, on either view", async () => {
    const noRight = await make(person({ rights: ["edit_pipelines"], sources: SEEDED() }));
    const denied = await make(person({ rights: RIGHTS, datasetsDenied: [DATASET], sources: SEEDED() }));
    for (const v of ["settings", "profile"]) {
      const pages = [await noRight.get(view(v, "src-calls")), await denied.get(view(v, "src-calls"))];
      expect(pages.map((p) => p.status)).toEqual([403, 404]);
      for (const p of pages) {
        expect(textOf(placeOf(p.text))).toBe(REFUSED_READ);
        for (const field of ["Call records 2026", "calls_2026.csv", "Synthetic test basis", "caller"]) expect(p.text).not.toContain(field);
      }
    }
  });

  it("LS4 (rule 4; the leaves review's M2): every view, with a source and without (the chooser), refused alike to a reader without the right, to one whose dataset it is not and to a Reports viewer: no source named, no field of one drawn", async () => {
    // The Reports viewer as the built-in role holds its rights (`schemas/rights.py`'s REPORTS_VIEWER).
    const REPORTS_VIEWER = ["read_alert_queue", "read_cases", "read_data_feeds", "read_report_feed", "read_reports"];
    const readers = {
      noRight: await make(person({ rights: ["edit_pipelines"], sources: SEEDED() })),
      denied: await make(person({ rights: RIGHTS, datasetsDenied: [DATASET], sources: SEEDED() })),
      reportsViewer: await make(person({ rights: REPORTS_VIEWER, roles: ["reports_viewer"], sources: SEEDED() })),
    };
    for (const [who, w] of Object.entries(readers)) {
      for (const v of ["settings", "profile", "markings"]) {
        for (const path of [view(v), view(v, "src-calls")]) {
          const res = await w.get(path);
          expect([403, 404], `${who} ${path}: ${res.status}`).toContain(res.status);
          for (const field of ["Call records 2026", "Exchange table", "calls_2026.csv", "Synthetic test basis", "caller"]) {
            expect(res.text, `${who} ${path}`).not.toContain(field);
          }
          if (who !== "reportsViewer") expect(textOf(placeOf(res.text)), `${who} ${path}`).toBe(REFUSED_READ);
        }
      }
    }
  });

  it("LP1: Profile of a source: rows read, then each column's look, its empty rows, its distinct values and a finding read from the profile alone", async () => {
    const w = await make();
    const res = await w.get(view("profile", "src-calls"));
    expect(res.status).toBe(200);
    const place = placeOf(res.text);
    expect(place).toMatch(/<h2[^>]*>Profile of Call records 2026<\/h2>/);
    expect(textOf(place)).toContain("Read from 120 rows (the whole source).");
    expect(tableRows(place, "source-profile")).toEqual([
      ["caller", "Text", "0%", "41", ""],
      ["started_at", "Date and time", "3% (3 rows)", "117", "3 rows have no value"],
      ["relationship", "Text", "42% (50 rows)", "9", "Mostly empty"],
    ]);
    for (const value of ["07700 900123", "2026-01-04T10:00:00Z", "mother"]) expect(res.text).not.toContain(value);
    expect(linksOf(place)).toContainEqual({ text: "Back to its settings", href: view("settings", "src-calls") });
  });
});
