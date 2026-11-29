/**
 * A load's revert on the GOV.UK tree's Runs place (slice IS5d2; FUNCTIONS row `studio-runs`, page `/studio/runs`; scenario RN, rows
 * RN12 to RN17, written from the React screen `apps/workspace/src/ingest/runs/RunsTab.tsx`). There is no revert route and React has no
 * revert button: it shows the operator's command as text, to whoever holds `revert_loads`, because "a revert is the operator's command,
 * not a button". `tests/glass_trees/test_govuk_studio_runs_scenario.py` holds each row to a test of its id here.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the command drawn as a button or form, or not drawn, or its sentence missing                        -> RN12
 *  - a load id or the command left in the page, or an attribute, for a person without the right            -> RN13
 *  - the page's `revertCommand` drifting from React's (the pack's choice, the placeholder); the day's words -> RN14
 *  - a command or a sentence for a run with no load                                                         -> RN15
 *  - a command shown when the rights are unknown                                                            -> RN16
 *  - the row's route not written, or the page's path not listed once                                        -> RN17
 */
import { readFileSync } from "node:fs";

import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { revertCommand } from "../../server/views/runsWords.js";
import { runInWords, triggerInWords } from "../../server/views/runsWords.js";
import type { RunRow } from "../../server/views/runsWords.js";
import { ALL_RIGHTS, CASE_ID, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";

/** React's own modules, loaded when the test runs and named by a variable, as `studioShared.test.ts` loads the shared package. */
interface ReactRuns {
  revertCommand(datasetId: string | null, loadId: string, username: string | null): string;
}
interface ReactSchedules {
  runInWords(run: RunRow): string;
  triggerInWords(run: RunRow): string;
}
const REACT_RUNS = new URL("../../../workspace/src/ingest/runs/RunsTab.tsx", import.meta.url).href;
const REACT_SCHEDULES = new URL("../../../workspace/src/admin/Schedules.tsx", import.meta.url).href;
let reactRuns: ReactRuns;
let reactSchedules: ReactSchedules;
beforeAll(async () => {
  reactRuns = (await import(/* @vite-ignore */ REACT_RUNS)) as ReactRuns;
  reactSchedules = (await import(/* @vite-ignore */ REACT_SCHEDULES)) as ReactSchedules;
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

const PIPELINES = [{ recipe_id: "r2", version: 2, status: "published", label: "Subscribers", dataset_id: DATASET, schedule_cron: null }];
const RUNS: Record<string, RunRow[]> = {
  r2: [
    run({ run_id: "u2", trigger: "manual", started_at: "2026-11-18T07:00:00Z", outcome: "succeeded", rows_read: 120, nodes_created: 40, nodes_referenced: 12, rows_rejected: 0, load_id: "load-0042" }),
    run({ run_id: "u1", started_at: "2026-11-18T06:00:00Z", outcome: "failed", failure: "the file was not there" }),
    run({ run_id: "u0", started_at: "2026-11-17T06:00:00Z", outcome: "refused", failure: "the owner may no longer read the source" }),
  ],
};
const WITH = [...ALL_RIGHTS, "revert_loads"];

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}): Promise<World> {
  const w = await world(person({ pipelines: PIPELINES, runs: RUNS, rights: WITH, ...over }), [], { tree: "govuk" });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const DAY = `/studio/runs?case=${CASE_ID}&pipeline=r2&day=2026-11-18`;
const NO_LOAD_DAY = `/studio/runs?case=${CASE_ID}&pipeline=r2&day=2026-11-17`;
const dayOf = (html: string): string => /<section class="studio-runs-day"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? "";
const COMMAND = "python -m scripts.seed_internal ledger --revert-load load-0042 --reverted-by <your username> --stop-api";
const SENTENCE = "A revert is the operator's command, not a button: it runs with the Conduit stopped, so nothing it takes back is put back while it works.";

describe("A load's revert on the GOV.UK tree's Runs place (Scenario RN)", () => {
  it("RN12: a run with a load shows the person who may revert it React's label, the command as text, and React's sentence", async () => {
    const w = await make();
    const res = await w.get(DAY);
    expect(res.status).toBe(200);
    const day = dayOf(res.text);
    expect(textOf(day)).toContain(`Revert this load, from OspreyFlow_Core: ${COMMAND}`);
    expect(day).toContain(`<pre class="studio-command"><code>python -m scripts.seed_internal ledger --revert-load load-0042 --reverted-by &lt;your username&gt; --stop-api</code></pre>`);
    expect(textOf(day)).toContain(SENTENCE);
    // Text, never a control: no button, no form, nothing that posts.
    expect(day).not.toMatch(/<button|<form|<input|formaction/);
    // The command sits under its own run, and only that one.
    const items = [...day.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1] as string));
    expect(items[0]).toContain("--revert-load load-0042");
    expect(items[1]).not.toContain("Revert this load");
  });

  it("RN13: without the right to revert, the page says why, and no command and no load id are anywhere in it", async () => {
    const w = await make({ rights: ALL_RIGHTS });
    const res = await w.get(DAY);
    expect(res.status).toBe(200);
    expect(textOf(dayOf(res.text))).toContain("You need Revert loads. Ask an administrator to give it to you.");
    expect(dayOf(res.text)).toMatch(/<p class="govuk-body" data-why-not>You need Revert loads\./);
    for (const absent of ["load-0042", "seed_internal", "--revert-load", "Revert this load", SENTENCE]) expect(res.text, absent).not.toContain(absent);
  });

  it("RN14: the page's revertCommand is React's on the same inputs; the day's words are the Admin area's", () => {
    for (const [dataset, load, user] of [
      ["prison-intelligence-1", "load-0042", null],
      ["prison-intelligence", "l", "someone"],
      ["harbour-extract", "load-7", null],
      [null, "load-7", ""],
      ["ledger-carrier", "load-8", "engineer-1"],
      ["xprison-intelligence", "load-9", null],
    ] as const) {
      expect(revertCommand(dataset, load, user), `${String(dataset)} ${load}`).toBe(reactRuns.revertCommand(dataset, load, user));
    }
    const runs = [
      ...RUNS["r2"]!,
      run({ run_id: "w", trigger: "watch", file: "a.csv", started_at: "2026-11-18T08:00:00Z", outcome: "succeeded", withheld: true }),
      run({ run_id: "s", trigger: "source_refresh", started_at: "2026-11-18T08:00:00Z", outcome: "running" }),
      run({ run_id: "m", started_at: "2026-11-18T08:00:00Z", outcome: "succeeded", rows_read: 5, nodes_created: 1, nodes_referenced: 1, rows_rejected: 0, rows_held: 2, metering: { wall_ms: 1530, rows_read: 5, rows_staged: null, parquet_bytes: 100, object_store_bytes: null, graph_writes: 7 } }),
      run({ run_id: "x", started_at: "2026-11-18T08:00:00Z", outcome: "missed" }),
    ];
    for (const r of runs) {
      expect(runInWords(r), r.run_id).toBe(reactSchedules.runInWords(r));
      expect(triggerInWords(r), r.run_id).toBe(reactSchedules.triggerInWords(r));
    }
  });

  it("RN15: a day whose runs made no load shows no command and no sentence", async () => {
    const w = await make();
    const day = dayOf((await w.get(NO_LOAD_DAY)).text);
    expect(textOf(day)).toContain("Refused: the owner may no longer read the source");
    expect(day).not.toContain("seed_internal");
    expect(textOf(day)).not.toContain(SENTENCE);
    expect(day).not.toContain("data-why-not");
  });

  it("RN16: when the person's rights cannot be read, no command is shown, and the reason is said", async () => {
    const w = await make();
    w.conduit.failing.add("/v1/me/rights");
    const res = await w.get(DAY);
    const day = dayOf(res.text);
    expect(day).not.toContain("seed_internal");
    expect(res.text).not.toContain("load-0042");
    expect(textOf(day)).toContain("Your rights could not be read, so a revert command is not shown. Try again in a few minutes.");
  });

  it("RN17: the row closes: studio-runs' route is the page's path, which the GOV.UK route list holds once", async () => {
    const functions = readFileSync(new URL("../../FUNCTIONS.yaml", import.meta.url), "utf8");
    const row = /\n  - id: studio-runs\n(?:    [^\n]*\n)*?    route: "([^"]*)"/.exec(functions);
    expect(row?.[1]).toBe("/studio/runs");
    const routes = readFileSync(new URL("../../tree-govuk/routes.yaml", import.meta.url), "utf8");
    expect(routes.split("\n").filter((line) => line.trim() === "- /studio/runs")).toHaveLength(1);
    const w = await make();
    expect((await w.get(`/studio/runs?case=${CASE_ID}`)).status).toBe(200);
  });
});
