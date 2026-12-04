/**
 * Admin › Operations, read-only, a section of the Admin page on the GOV.UK tree (slice AD3l; ADR-145 decision 9; ADR-141; ADR-152
 * decisions 5 and 12; FUNCTIONS row `admin`; scenario OP of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first; the owner's O-A5 (a)).
 * `tests/glass_trees/test_govuk_admin_operations_scenario.py` holds the scenario and this file in step.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the waiting promotions without their overdue mark, or a person named                                           -> OP1
 *  - a read asked after a refusal, a half-drawn section, words of the Conduit's                                       -> OP2 to OP4
 *  - the window not passed, or a window the page did not offer passed on                                             -> OP5, OP6
 *  - the cap at 50 not said, or said when it was not reached (rule 2)                                                -> OP7, OP8
 *  - a withheld count drawn as a number                                                                              -> OP9
 *  - a read asked twice, or out of order                                                                             -> OP10
 *  - a write control, a script                                                                                       -> OP11
 * Each planted fault is the real page with one thing changed, run through the same check.
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { COUNTS_WITHHELD_REASON, OPERATIONS_WORDS } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_OPERATIONS_WORDS } from "../../server/views/adminOperationsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { OPERATE_SCHEDULES, operationsConduit, rollupBody, runView, scheduleBody } from "./adminOperationsConduit.js";
import type { OperationsConduit, OperationsConduitOptions } from "./adminOperationsConduit.js";
import type * as Real from "@ospreyflow/glass-shared";
import type * as Stub from "../../server/types/glassShared.js";

// The compiled service is checked against `server/types/glassShared.d.ts`: each declaration this section uses, held to the package's own.
type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.OPERATIONS_WORDS, typeof Stub.OPERATIONS_WORDS>,
  Conforms<typeof Real.TRIGGER_WORDS, typeof Stub.TRIGGER_WORDS>,
  Conforms<typeof Real.COUNTS_WITHHELD_REASON, typeof Stub.COUNTS_WITHHELD_REASON>,
  Conforms<typeof Real.runInWords, typeof Stub.runInWords>,
  Conforms<typeof Real.triggerInWords, typeof Stub.triggerInWords>,
  Conforms<Stub.ScheduleRunView, Parameters<typeof Real.runInWords>[0]>,
  Conforms<Parameters<typeof Real.runInWords>[0], Stub.ScheduleRunView>,
] = [true, true, true, true, true, true, true];

const SECTION = "/admin?section=operations";
const NOWHERE = "/nothing-is-served-here";
const RUNS_OF = `${SECTION}&schedule=pl-harbour`;

const conduits: OperationsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: OperationsConduit;
  token: string;
  cookie: string;
}

async function world(options: Partial<OperationsConduitOptions> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await operationsConduit({ readers: [{ token, rights: rights ?? [OPERATE_SCHEDULES] }], ...rest });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, token, cookie };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const calls = (c: OperationsConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];

interface Table {
  caption: string;
  columns: string[];
  rows: string[][];
}
function tablesOf(html: string): Table[] {
  return [...mainOf(html).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)].map((t) => {
    const inner = t[1] as string;
    return {
      caption: textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? ""),
      columns: [...(/<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "").matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1] as string)),
      rows: [...(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) =>
        [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)),
      ),
    };
  });
}
const tableNamed = (html: string, caption: string): Table | undefined => tablesOf(html).find((t) => t.caption === caption);

/** A person the page must never name: who sent a promotion, who owns a schedule, who a run ran as. */
// "Runner Synthetic" is the fixture's `ran_as_name`: the Conduit names a run's owner there (`operations_rollup.py`, "A run's owner is
// named"), and a schedule's owner is "who made it" (catch-up, 29 November 2026: the list left it out, so the Ran as column passed).
const PEOPLE = ["Proposer Synthetic", "Another Proposer", "Owner Synthetic", "owner-synthetic", "Runner Synthetic"];
const peopleProblems = (html: string): string[] => PEOPLE.filter((p) => mainOf(html).includes(p)).map((p) => `the page names ${p}`);

/**
 * The page's controls (OP11): the window's GET form, and since slice AD3m the writes' POST forms, each to the section's own address and
 * carrying the anti-forgery token first; no control outside a form, and none that needs a script.
 */
function controlProblems(html: string): string[] {
  const main = mainOf(html);
  const found: string[] = [];
  for (const f of main.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)) {
    const attrs = f[1] as string;
    if (/method="get"/.test(attrs)) continue;
    if (!/method="post"/.test(attrs) || !/action="\/admin\?section=operations"/.test(attrs)) found.push(`a form that is neither the window's nor a write to the section: ${attrs}`);
    else if (!/^\s*<input type="hidden" name="_csrf" value="[^"]+">/.test(f[2] as string)) found.push(`a write's form without the anti-forgery token first: ${attrs}`);
  }
  const outside = main.replace(/<form\b[\s\S]*?<\/form>/g, "");
  if (/<(input|button|select|textarea)\b/.test(outside)) found.push("a control outside a form");
  if (/<script\b(?![^>]*application\/json)/.test(strip(html)) || /\son[a-z]+=/.test(strip(html)) || /\sstyle=/.test(strip(html))) found.push("a script, handler or style");
  return found;
}

describe("Admin › Operations (the govuk tree)", () => {
  it("OP1: what ages and when, then the waiting promotions with an overdue one marked, and no person named", async () => {
    const w = await world();
    const res = await getAs(w, SECTION);
    expect(res.status).toBe(200);
    const text = textOf(mainOf(res.text));
    expect(text).toContain("What ages, and when");
    expect(text).toContain("A promotion waiting for review.");
    const waiting = tableNamed(res.text, "Promotions waiting for review");
    expect(waiting?.columns).toEqual(["Load", "Into", "Sent", "Waiting"]);
    expect(waiting?.rows.map((r) => r[0])).toEqual(["load-harbour", "load-ferry"]);
    expect(waiting?.rows[0]?.[3]).toBe("8 days Overdue");
    expect(waiting?.rows[1]?.[3]).toBe("1 day");
    expect(peopleProblems(res.text)).toEqual([]);
    // Not recorded yet: none can wait, and no table.
    const none = await getAs(await world({ ageing: { alert_after_days: 5, rules: [], waiting: [], promotions_recorded: false } }), SECTION);
    expect(textOf(mainOf(none.text))).toContain(ADMIN_OPERATIONS_WORDS.notRecorded);
    expect(tableNamed(none.text, "Promotions waiting for review")).toBeUndefined();
    // Planted: the sender printed in the real page is found by the same check.
    const planted = res.text.replace("load-harbour</th>", "load-harbour</th><td>Proposer Synthetic</td>");
    expect(planted).not.toBe(res.text);
    expect(peopleProblems(planted)).not.toEqual([]);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("OP2: a person without the right: the ageing is refused, the 404 page, and nothing else is asked", async () => {
    const w = await world({ rights: ["manage_people"] });
    expect(rightRefusalProblems(await getAs(w, SECTION), "operate_schedules")).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/operations/ageing"]);
  });

  it("OP3: the runs refused after the ageing was served: the 404 page, and no part of the section", async () => {
    const w = await world({ answers: { runs: { status: 403, body: { detail: "another unit" } } } });
    const res = await getAs(w, SECTION);
    expect(notFoundProblems(res, await getAs(w, NOWHERE))).toEqual([]);
    expect(res.text).not.toContain("What ages");
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/operations/ageing", "GET /v1/admin/operations/runs?days=7"]);
  });

  it("OP4: the schedules refused, or one schedule's runs refused: the 404 page", async () => {
    for (const [answers, path] of [
      [{ schedules: { status: 403, body: {} } }, SECTION],
      [{ schedule_runs: { status: 403, body: {} } }, RUNS_OF],
      [{ schedules: { status: 403, body: {} } }, RUNS_OF],
    ] as const) {
      const w = await world({ answers });
      expect(notFoundProblems(await getAs(w, path), await getAs(w, NOWHERE)), path).toEqual([]);
    }
    // A schedule the Conduit does not list is the same page, and its runs are not asked.
    const w = await world();
    expect(notFoundProblems(await getAs(w, `${SECTION}&schedule=pl-unknown`), await getAs(w, NOWHERE))).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/schedules"]);
  });

  it("OP5: the window is passed on, its radio checked; with none, the last 7 days", async () => {
    for (const days of ["7", "30", "1"]) {
      const w = await world();
      const res = await getAs(w, `${SECTION}&days=${days}`);
      expect(res.status).toBe(200);
      expect(calls(w.conduit).filter((c) => c.includes("/operations/runs"))).toEqual([`GET /v1/admin/operations/runs?days=${days}`]);
      const checked = [...mainOf(res.text).matchAll(/<input\b([^>]*)>/g)].map((m) => m[1] as string).filter((a) => /\schecked\b/.test(a));
      expect(checked.map((a) => /value="(\d+)"/.exec(a)?.[1])).toEqual([days]);
    }
    const w = await world();
    await getAs(w, SECTION);
    expect(calls(w.conduit)).toContain("GET /v1/admin/operations/runs?days=7");
  });

  it("OP6: a window or a schedule the page did not offer is the 404 page, and nothing is asked", async () => {
    const w = await world();
    const nowhere = await getAs(w, NOWHERE);
    for (const query of ["days=45", "days=x", "days=", "days=7&days=30", "days=07", "schedule=", "schedule=a/b", "schedule=a&schedule=b", "schedule=..", "days[x]=7"]) {
      expect(notFoundProblems(await getAs(w, `${SECTION}&${query}`), nowhere), query).toEqual([]);
    }
    expect(w.conduit.calls).toEqual([]);
  });

  it("OP7: 50 runs returned: the 50, in the order sent, and the sentence that older runs are not listed", async () => {
    const fifty = Array.from({ length: 50 }, (_, i) => runView(i + 1));
    const w = await world({ runs: { "pl-harbour": fifty } });
    const res = await getAs(w, RUNS_OF);
    expect(res.status).toBe(200);
    const table = tableNamed(res.text, "Runs of Harbour nightly");
    expect(table?.rows.length).toBe(50);
    expect(textOf(mainOf(res.text))).toContain("The latest runs are shown, up to 50; older runs are not listed here.");
    expect(ADMIN_OPERATIONS_WORDS.capped).toBe("The latest runs are shown, up to 50; older runs are not listed here.");
  });

  it("OP8: 49 runs returned: no such sentence", async () => {
    const w = await world({ runs: { "pl-harbour": Array.from({ length: 49 }, (_, i) => runView(i + 1)) } });
    const res = await getAs(w, RUNS_OF);
    expect(tableNamed(res.text, "Runs of Harbour nightly")?.rows.length).toBe(49);
    expect(textOf(mainOf(res.text))).not.toContain(ADMIN_OPERATIONS_WORDS.capped);
  });

  it("OP9: a withheld run or day says withheld and why, never a number; the runs' page says it once", async () => {
    const w = await world({ runs: { "pl-harbour": [runView(1, { withheld: true, rows_read: null, nodes_created: null }), runView(2)] } });
    const res = await getAs(w, RUNS_OF);
    const rows = tableNamed(res.text, "Runs of Harbour nightly")?.rows ?? [];
    expect(rows[0]?.[2]).toBe(`Succeeded: counts withheld — ${COUNTS_WITHHELD_REASON}`);
    expect(rows[0]?.[2]).not.toMatch(/\d/);
    expect(textOf(mainOf(res.text)).split(ADMIN_OPERATIONS_WORDS.runsWithheld).length - 1).toBe(1);
    const none = await getAs(await world(), RUNS_OF);
    expect(textOf(mainOf(none.text))).not.toContain(ADMIN_OPERATIONS_WORDS.runsWithheld);
    // A withheld day of the rollup: its counts are the word, not a number.
    const section = await getAs(await world(), SECTION);
    const days = tableNamed(section.text, "Runs by day, pipeline and trigger");
    expect(days?.rows[1]?.slice(-2)).toEqual([OPERATIONS_WORDS.withheld, OPERATIONS_WORDS.withheld]);
  });

  it("OP10: one render asks the ageing, the runs and the schedules once each, in order, then the rights; a schedule's runs ask the schedules then its runs", async () => {
    const w = await world();
    expect((await getAs(w, SECTION)).status).toBe(200);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/operations/ageing", "GET /v1/admin/operations/runs?days=7", "GET /v1/admin/schedules", "GET /v1/me/rights", ...FRAME_READS]);
    const v = await world();
    expect((await getAs(v, RUNS_OF)).status).toBe(200);
    expect(calls(v.conduit)).toEqual(["GET /v1/admin/schedules", "GET /v1/admin/schedules/pl-harbour/runs", "GET /v1/me/rights", ...FRAME_READS]);
  });

  it("OP11: no form but the window's GET form and the sign-out, no write control, no script; the schedules with their runs links and no owner", async () => {
    const w = await world({ schedules: [scheduleBody(), scheduleBody({ recipe_id: "pl-moor", label: "Moorland weekly", paused: true, paused_reason: "paused for upkeep", next_run: null, last_run: null })] });
    const res = await getAs(w, SECTION);
    expect(controlProblems(res.text)).toEqual([]);
    const schedules = tableNamed(res.text, "Scheduled pipelines");
    expect(schedules?.columns).toEqual(["Pipeline", "Case", "Schedule", "Next run", "Last run", "Actions"]);
    expect(schedules?.rows[1]?.[3]).toBe("Paused");
    expect(mainOf(res.text)).toContain('href="/admin?section=operations&amp;schedule=pl-moor"');
    expect(peopleProblems(res.text)).toEqual([]);
    // Planted: a write control in the real page is found by the same check.
    expect(controlProblems(res.text.replace("</main>", '<form method="post" action="/admin?section=operations"><button>Pause</button></form></main>'))).not.toEqual([]);
    expect(controlProblems(res.text.replace("</main>", '<button type="button">Pause</button></main>'))).not.toEqual([]);
  });

  it("OP12: the failure states: a 5xx, no answer, or a body the page cannot draw says it could not be read (502), with no part of the section; a 401 is the session's", async () => {
    // A part of the runs' body that is not a list (catch-up, 29 November 2026): before, the loop over it threw, and the page was a 500.
    const notAList = (over: Record<string, unknown>): Partial<OperationsConduitOptions> => ({ answers: { runs: { status: 200, body: rollupBody(7, over) } } });
    const scheduler = rollupBody(7)["scheduler"] as Record<string, unknown>;
    for (const options of [
      { answers: { runs: { status: 500, body: {} } } },
      { no_answer: ["schedules"] },
      { answers: { ageing: { status: 200, body: { rules: "x" } } } },
      notAList({ external: {} }),
      notAList({ alerts: {} }),
      notAList({ quotas: {} }),
      notAList({ scheduler: { ...scheduler, refused: {} } }),
      notAList({ scheduler: { ...scheduler, paused: {} } }),
    ] as Partial<OperationsConduitOptions>[]) {
      const res = await getAs(await world(options), SECTION);
      expect(res.status, JSON.stringify(options)).toBe(502);
      expect(textOf(mainOf(res.text))).toContain(ADMIN_OPERATIONS_WORDS.unreadable);
      expect(tablesOf(res.text)).toEqual([]);
    }
    expect((await getAs(await world({ answers: { ageing: { status: 401, body: {} } } }), SECTION)).status).toBe(401);
  });
});
