/**
 * The Runs place on the GOV.UK tree (slice IS5d1; FUNCTIONS row `studio-runs`, page `/studio/runs`; scenario RN, written from the React
 * screen `apps/workspace/src/ingest/runs/RunsTab.tsx` and its grid `runsGrid.ts`). `tests/glass_trees/test_govuk_studio_runs_scenario.py`
 * holds each row to a test of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the page's copy of the grid drifting from React's, a cell drawn as a mark with no words, a header not a header -> RN1
 *  - a held or failed run not said to need a person                                                                -> RN2
 *  - a day's runs in local time, or not in React's words                                                           -> RN3
 *  - React's two sentences for a day with none                                                                     -> RN4
 *  - a pipeline whose runs could not be read drawn as "no run"                                                    -> RN5
 *  - the runs shown without the right, a forged pipeline id echoed or told apart from an unknown one               -> RN6
 *  - a draft drawn as a row                                                                                         -> RN7
 *  - a second read of any pipeline's runs                                                                           -> RN8
 *  - the GOV.UK Runs tab not opening the page, or the Default tab changed                                           -> RN9
 * The fake Conduit refuses the runs route as the real one does (the right, then the case; `../support/fakeConduit.ts`).
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { STATE_WORDS, lastDays, rowCells, stateOf } from "../../server/views/runsWords.js";
import type { RunRow } from "../../server/views/runsWords.js";
import { ALL_RIGHTS, CASE_ID, DATASET, DATASET_NAME, person, textOf, world } from "../support/studioWorld.js";
import type { World, WorldOptions } from "../support/studioWorld.js";

/** React's own `runsGrid.ts`, loaded when the test runs and named by a variable, as `studioShared.test.ts` loads the shared package. */
interface Shared {
  lastDays(today: Date, count: number): string[];
  stateOf(runs: readonly RunRow[], scheduledToday: boolean): string;
  rowCells(runs: readonly RunRow[], days: readonly string[], scheduled: boolean): { day: string; state: string; runs: RunRow[] }[];
  STATE_WORDS: Record<string, string>;
}
const REACT_GRID = new URL("../react-record/runsGrid.ts", import.meta.url).href;
let shared: Shared;
beforeAll(async () => {
  shared = (await import(/* @vite-ignore */ REACT_GRID)) as Shared;
});

const run = (over: Partial<RunRow> & Pick<RunRow, "run_id" | "started_at" | "outcome">): RunRow => ({
  trigger: "schedule",
  slot: null,
  finished_at: null,
  run_as: "analyst-1",
  withheld: false,
  rows_read: null,
  nodes_created: null,
  nodes_referenced: null,
  edges_created: null,
  rows_rejected: null,
  rows_held: null,
  load_id: null,
  failure: null,
  file: null,
  metering: null,
  ...over,
});

const PIPELINES = [
  { recipe_id: "r1", version: 3, status: "draft", label: "Calls into events", dataset_id: DATASET },
  { recipe_id: "r2", version: 2, status: "published", label: "Subscribers", dataset_id: DATASET, schedule_cron: "0 6 * * *", schedule_watch: null, schedule_paused: false },
  { recipe_id: "r3", version: 4, status: "flagged", label: "Cell moves", dataset_id: DATASET, schedule_cron: null, schedule_watch: null, schedule_paused: false },
];
const RUNS: Record<string, RunRow[]> = {
  // Newest first, as the route answers.
  r2: [
    run({ run_id: "u3", trigger: "manual", started_at: "2026-11-18T07:00:00Z", outcome: "succeeded", rows_read: 120, nodes_created: 40, nodes_referenced: 12, rows_rejected: 1, rows_held: 2, load_id: "load-9" }),
    run({ run_id: "u2", started_at: "2026-11-18T06:00:00Z", outcome: "failed", failure: "the file was not there" }),
    run({ run_id: "u1", started_at: "2026-11-17T06:00:00Z", outcome: "succeeded", rows_read: 80, nodes_created: 10, nodes_referenced: 3, rows_rejected: 0 }),
  ],
  r3: [
    run({ run_id: "m1", trigger: "watch", file: "moves_15.csv", started_at: "2026-11-15T23:30:00Z", outcome: "succeeded", withheld: true }),
    run({ run_id: "m0", started_at: "2026-11-14T06:00:00Z", outcome: "skipped" }),
  ],
};

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, options: WorldOptions = { tree: "govuk" }): Promise<World> {
  const w = await world(person({ pipelines: PIPELINES, runs: RUNS, ...over }), [], options);
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const PAGE = `/studio/runs?dataset=${DATASET}`;
const day = (pipeline: string, d: string): string => `${PAGE}&pipeline=${pipeline}&day=${d}`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const tableOf = (html: string): string => /<table class="govuk-table"[\s\S]*?<\/table>/.exec(html)?.[0] ?? "";
const rowsOf = (html: string): string[][] =>
  [...(/<tbody[\s\S]*?<\/tbody>/.exec(tableOf(html))?.[0] ?? "").matchAll(/<tr class="govuk-table__row">([\s\S]*?)<\/tr>/g)].map((m) =>
    [...(m[1] as string).matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)),
  );
const reportOf = (html: string): string => textOf(/<section class="studio-runs-day"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? "");
const runsCalls = (w: World) => w.conduit.calls.filter((c) => /\/ingest\/recipes\/[^/]+\/runs$/.test(c.path));
const DAYS = ["Wed 11 Nov", "Thu 12 Nov", "Fri 13 Nov", "Sat 14 Nov", "Sun 15 Nov", "Mon 16 Nov", "Tue 17 Nov", "Wed 18 Nov", "Thu 19 Nov"];

describe("The Runs place on the GOV.UK tree (Scenario RN)", () => {
  it("RN1: each deployed pipeline's runs by day as a table: a caption, day column headers, pipeline row headers, each cell's state in words", async () => {
    // The page's grid is React's, on the same inputs.
    const today = new Date("2026-11-19T09:00:00Z");
    expect(lastDays(today, 9)).toEqual(shared.lastDays(today, 9));
    expect(lastDays(new Date("2026-03-01T00:30:00Z"), 3)).toEqual(shared.lastDays(new Date("2026-03-01T00:30:00Z"), 3));
    const days = lastDays(today, 9);
    for (const runs of Object.values(RUNS)) {
      for (const scheduled of [true, false]) expect(rowCells(runs, days, scheduled)).toEqual(shared.rowCells(runs, days, scheduled));
    }
    for (const outcome of ["running", "succeeded", "failed", "refused", "blocked", "skipped", "missed"] as const) {
      for (const held of [null, 0, 3]) {
        const runs = [run({ run_id: "x", started_at: "2026-11-19T06:00:00Z", outcome, rows_held: held })];
        expect(stateOf(runs, false), `${outcome} ${String(held)}`).toBe(shared.stateOf(runs, false));
      }
    }
    expect(stateOf([], true)).toBe(shared.stateOf([], true));
    expect(STATE_WORDS).toEqual(shared.STATE_WORDS);

    const w = await make();
    const res = await w.get(PAGE);
    expect(res.status).toBe(200);
    const table = tableOf(placeOf(res.text));
    expect(table).toMatch(/<caption class="govuk-table__caption govuk-table__caption--m">Runs for Harbour prison extract \(synthetic\)<\/caption>/);
    const heads = [...table.matchAll(/<th scope="col" class="govuk-table__header">([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(heads).toEqual(["Pipeline", ...DAYS]);
    expect([...table.matchAll(/<th scope="row" class="govuk-table__header">([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1] as string))).toEqual([
      "Cell moves · v4 · needs attention",
      "Subscribers · v2 · deployed",
    ]);
    const rows = rowsOf(placeOf(res.text));
    expect(rows[0]).toEqual([
      "Cell moves · v4 · needs attention",
      ...["no run", "no run", "no run", "skipped or missed", "succeeded", "no run", "no run", "no run", "no run"].map((s, i) => `Cell moves, ${DAYS[i] as string}: ${s}`),
    ]);
    expect(rows[1]?.slice(7)).toEqual(["Subscribers, Tue 17 Nov: succeeded", "Subscribers, Wed 18 Nov: needs a person", "Subscribers, Thu 19 Nov: scheduled, not yet run"]);
    // Each cell is a link to its day, its state in words, the pipeline and the day for a screen reader.
    expect(table).toContain(
      `<a class="govuk-link" href="/studio/runs?dataset=${DATASET}&amp;pipeline=r2&amp;day=2026-11-18"><span class="govuk-visually-hidden">Subscribers, Wed 18 Nov: </span>needs a person</a>`,
    );
    for (const mark of ["✓", "○", "…"]) expect(table).not.toContain(mark);
    // The legend in words; and Run now or schedule for each pipeline, to the Deploy page.
    expect(textOf(placeOf(res.text))).toContain(
      "needs a person: rows held, or a run failed, was refused or was blocked",
    );
    expect(placeOf(res.text)).toContain(`<a class="govuk-link" href="/studio/publish?dataset=${DATASET}&amp;pipeline=r2">Run now or schedule Subscribers (v2)</a>`);
    expect(res.text).toContain('<strong class="app-side-nav__current" aria-current="page">Runs</strong>');
  });

  it("RN2: a failed run and a held run on one day need a person", async () => {
    const w = await make();
    expect(rowsOf(placeOf((await w.get(PAGE)).text))[1]?.[8]).toBe("Subscribers, Wed 18 Nov: needs a person");
    expect(stateOf([run({ run_id: "h", started_at: "2026-11-19T06:00:00Z", outcome: "succeeded", rows_held: 1 })], false)).toBe("attention");
  });

  it("RN3: a cell chosen lists that day's runs in React's words, times in UTC", async () => {
    const w = await make();
    const res = await w.get(day("r2", "2026-11-18"));
    expect(res.status).toBe(200);
    const said = reportOf(res.text);
    expect(said).toContain("Subscribers · Wed 18 Nov");
    const items = [...(/<section class="studio-runs-day"[^>]*>([\s\S]*?)<\/section>/.exec(res.text)?.[1] ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1] as string));
    expect(items).toEqual([
      "07:00 UTC — manual, as analyst-1: Succeeded: 120 rows read, 40 created, 12 referenced, 1 rejected, 2 held Review its held rows",
      "06:00 UTC — schedule, as analyst-1: Failed: the file was not there",
    ]);
    // A run that held rows leads to them, in Load data on this dataset (WP-DS item 3, Q1); a run that held none does not.
    expect([...said.matchAll(/Review its held rows/g)]).toHaveLength(1);
    expect(res.text).toContain(`<a class="govuk-link" href="/studio/runs/held?dataset=${DATASET}">Review its held rows</a>`);
    // The chosen cell says so.
    expect(tableOf(res.text)).toMatch(/<a class="govuk-link" href="[^"]*pipeline=r2&amp;day=2026-11-18" aria-current="true">/);
    // A watched run names its file, and withheld counts are said to be.
    const watched = reportOf((await w.get(day("r3", "2026-11-15"))).text);
    expect(watched).toContain(
      "23:30 UTC — watch, moves_15.csv, as analyst-1: Succeeded: counts withheld — some of what it loaded is above your clearance or restricted to another unit",
    );
  });

  it("RN4: a day with no run, and today scheduled and not yet run, are React's two sentences", async () => {
    const w = await make();
    expect(reportOf((await w.get(day("r3", "2026-11-16"))).text)).toBe("Cell moves · Mon 16 Nov No run that day.");
    expect(reportOf((await w.get(day("r2", "2026-11-19"))).text)).toBe("Subscribers · Thu 19 Nov Scheduled, not yet run today.");
  });

  it("RN5: a pipeline whose runs could not be read says so in its row, never no run; the others are drawn", async () => {
    const w = await make();
    w.conduit.failing.add("/recipes/r3/runs");
    const rows = rowsOf(placeOf((await w.get(PAGE)).text));
    expect(rows[0]).toEqual(["Cell moves · v4 · needs attention", "Its runs could not be read."]);
    expect(rows[1]?.[8]).toBe("Subscribers, Wed 18 Nov: needs a person");
    expect(tableOf((await w.get(PAGE)).text)).toMatch(/<td class="govuk-table__cell" colspan="9">Its runs could not be read\.<\/td>/);
    // Its day is not offered either.
    expect(reportOf((await w.get(day("r3", "2026-11-15"))).text)).toBe("");
  });

  it("RN6: without the right to run pipelines, a case not theirs, and a forged pipeline id: no runs, no count, one sentence, nothing echoed", async () => {
    const noRun = await make({ rights: ALL_RIGHTS.filter((r) => r !== "run_pipelines") });
    const refused = await noRun.get(PAGE);
    expect(tableOf(refused.text)).toBe("");
    expect(textOf(placeOf(refused.text))).toContain("Reading the runs is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    expect(textOf(placeOf(refused.text))).not.toMatch(/\d+ runs?|Subscribers, /);
    // Without the right to edit pipelines, the pipelines are not read, so nor are their runs: one sentence.
    const noEdit = await make({ rights: ALL_RIGHTS.filter((r) => r !== "edit_pipelines") });
    const unread = await noEdit.get(PAGE);
    expect(tableOf(unread.text)).toBe("");
    expect(runsCalls(noEdit)).toEqual([]);
    expect(textOf(placeOf(unread.text))).toContain("Reading the pipelines is not available to you");
    // A case the person cannot open: no table, no runs read.
    const other = await make();
    const elsewhere = await other.get(`/studio/runs?dataset=dataset-not-mine`);
    expect(tableOf(elsewhere.text)).toBe("");
    // A forged pipeline id (another unit's, another dataset's, a draft, none) is drawn as nothing, the same page as an unknown one.
    const w = await make();
    const plain = (html: string): string =>
      html.replace(/nonce="[^"]*"/g, "").replace(/<meta name="csrf-token" content="[^"]*">/, "").replace(/name="_csrf" value="[^"]*"/g, "");
    const unknown = await w.get(day("r-none", "2026-11-18"));
    for (const forged of ["r-elsewhere", "r1"]) {
      const res = await w.get(day(forged, "2026-11-18"));
      expect(res.status, forged).toBe(200);
      expect(reportOf(res.text), forged).toBe("");
      expect(res.text, forged).not.toContain(`pipeline=${forged}&amp;day`);
      expect(plain(res.text), forged).toBe(plain(unknown.text));
    }
    expect(plain(unknown.text)).toBe(plain((await w.get(PAGE)).text));
    // Catch-up, 29 November 2026 (rule 4): nor is a forged id ever sent to the Conduit; only the case's own pipelines' runs are read.
    for (const forged of ["r-elsewhere", "r1", "r-none"]) expect(runsCalls(w).map((c) => c.path).join(" "), forged).not.toContain(`/recipes/${forged}/runs`);
    // A day that is no day, or off the grid, is the same as none.
    expect(reportOf((await w.get(day("r2", "2026-13-40"))).text)).toBe("");
    expect(reportOf((await w.get(day("r2", "2026-10-01"))).text)).toBe("");
  });

  it("RN7: a draft is not a row, nor another dataset's pipeline", async () => {
    const w = await make({ pipelines: [...PIPELINES, { recipe_id: "r-other", version: 1, status: "published", label: "Another dataset's", dataset_id: "second-ds" }] });
    const text = textOf(tableOf((await w.get(PAGE)).text));
    expect(text).not.toContain("Calls into events");
    expect(text).not.toContain("Another dataset's");
    // No deployed pipeline: React's sentence, and no table.
    const none = await make({ pipelines: [PIPELINES[0] as (typeof PIPELINES)[number]] });
    const res = await none.get(PAGE);
    expect(tableOf(res.text)).toBe("");
    expect(textOf(placeOf(res.text))).toContain("No pipeline of this dataset is deployed yet. Test one in Test before loading, then deploy it in Deploy and run now.");
  });

  it("RN8: one render reads each deployed pipeline's runs once, the frame's reads only", async () => {
    const w = await make();
    await w.get(day("r2", "2026-11-18"));
    expect(runsCalls(w).map((c) => c.path).sort()).toEqual([
      `/v1/datasets/${DATASET}/ingest/recipes/r2/runs`,
      `/v1/datasets/${DATASET}/ingest/recipes/r3/runs`,
    ]);
    expect(runsCalls(w)[0]?.headers["authorization"]).toBe(`Bearer ${w.me.token}`);
  });

  it("RN9: the strip's step 3 opens this page (FE9)", async () => {
    const w = await make();
    const nav = /<nav\b[^>]*aria-label="Load data, in order"[^>]*>([\s\S]*?)<\/nav>/.exec((await w.get(`/studio?dataset=${DATASET}`)).text)?.[1] ?? "";
    expect(nav).toContain(`href="/studio/runs?dataset=${DATASET}"`);
    expect(DATASET_NAME).toBe("Harbour prison extract (synthetic)");
  });
});
