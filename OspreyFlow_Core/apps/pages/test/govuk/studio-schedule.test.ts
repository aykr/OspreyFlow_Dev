/**
 * A deployed pipeline's schedule on the GOV.UK tree's Deploy page (slice IS5e2; FUNCTIONS row `studio-publish`, page `/studio/publish`;
 * scenario PB, rows PB12 to PB20, written from the React screen `apps/workspace/src/ingest/publish/PublishScreen.tsx` and its
 * `ScheduleEditor.tsx`). `tests/glass_trees/test_govuk_studio_publish_scenario.py` holds each row to a test of its id here.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the page's copy of `cronOf` or `choiceOf` drifting from React's, or Update sending another cron    -> PB12
 *  - Preview saving anything, or not saying the words and five runs                                     -> PB13
 *  - "Not scheduled" leaving a field out, so the old schedule stays                                      -> PB14
 *  - a refused schedule losing the fields, or said as "try again"                                        -> PB15
 *  - the file pattern not sent, or not said                                                              -> PB16
 *  - the externally owned refusal not in its words, or the form drawn after it                           -> PB17
 *  - pause or resume sent with a body, or not said                                                       -> PB18
 *  - the form offered without the right, a post skipped on a guess, two refusals told apart               -> PB19
 *  - a schedule action not checked for its anti-forgery token                                             -> PB20
 * The fake Conduit refuses as the routes do, in their order (`./scheduleConduit.ts`, rule 15).
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { SCHEDULE_ZONES, choiceOf, cronOf } from "../../server/views/scheduleWords.js";
import type { ScheduleChoice } from "../../server/views/scheduleWords.js";
import { ALL_RIGHTS, CASE_ID, DATASET, caseRow, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { draft, seedPublish } from "./publishConduit.js";
import type { PublishSeed } from "./publishConduit.js";
import { EXTERNALLY_OWNED_WORDS } from "./scheduleConduit.js";

/** React's own `scheduleChoice.ts`, loaded when the test runs and named by a variable, as `studioShared.test.ts` loads the shared package. */
interface Shared {
  cronOf(choice: ScheduleChoice): string | null;
  choiceOf(cron: string | null | undefined): ScheduleChoice;
}
const REACT_SCHEDULE = new URL("../../../workspace/src/ingest/publish/scheduleChoice.ts", import.meta.url).href;
let shared: Shared;
beforeAll(async () => {
  shared = (await import(/* @vite-ignore */ REACT_SCHEDULE)) as Shared;
});

const RIGHTS = [...ALL_RIGHTS, "schedule_pipelines"];
const PIPELINES = [
  { recipe_id: "r1", version: 3, status: "draft", label: "Calls into events", dataset_id: DATASET },
  { recipe_id: "r2", version: 2, status: "published", label: "Subscribers", dataset_id: DATASET },
];

function SEED(): PublishSeed {
  return {
    drafts: [
      draft(),
      draft({ recipe_id: "r2", label: "Subscribers", version: 2, status: "published", git_path: "recipes/r2/v2.yaml" }),
      draft({ recipe_id: "r-sched", label: "Scheduled calls", version: 4, status: "published", schedule_cron: "0 6 * * *", schedule_watch: "calls_*.csv", schedule_timezone: "Europe/London", schedule_owner: "dave-4" }),
      draft({ recipe_id: "r-paused", label: "Paused calls", version: 2, status: "published", schedule_cron: "15 * * * *", schedule_timezone: "UTC", schedule_paused: true, schedule_paused_reason: "paused by dave-4" }),
      draft({ recipe_id: "r-ext", label: "Run elsewhere", version: 1, status: "published", owned_externally_by: "airflow-client" }),
    ],
  };
}

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, seed: PublishSeed = SEED()): Promise<World> {
  const w = await world(person({ pipelines: PIPELINES, rights: RIGHTS, ...over }), [], { tree: "govuk" });
  seedPublish(w.me, seed);
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const page = (id: string): string => `/studio/publish?case=${CASE_ID}&pipeline=${id}`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<\/main>/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const previewOf = (html: string): string => textOf(/<div class="govuk-inset-text" role="status" aria-label="Schedule preview">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "");
const scheduleCalls = (w: World) =>
  w.conduit.calls.filter((c) => /\/schedule(\/pause|\/resume)?$/.test(c.path) || c.path === "/v1/ingest/schedule-preview");
const patches = (w: World) => w.conduit.calls.filter((c) => c.method === "PATCH");
const previews = (w: World) => w.conduit.calls.filter((c) => c.path === "/v1/ingest/schedule-preview");
const send = (w: World, pipeline: string, action: string, fields: Record<string, string> = {}, csrf?: string | false) =>
  w.post("/studio/publish", { case: CASE_ID, pipeline, action, ...fields }, csrf);
const checked = (html: string): string | undefined => /<input class="govuk-radios__input" id="schedule-kind-([a-z]+)" name="kind" type="radio" value="\1" checked/.exec(html)?.[1];
const valueOf = (html: string, name: string): string | undefined => new RegExp(`name="${name}"[^>]*value="([^"]*)"`).exec(html)?.[1];
const REFUSED = "Scheduling this pipeline is not available to you: it needs rights you do not hold, or the dataset is not one of yours.";

describe("A deployed pipeline's schedule on the GOV.UK tree (Scenario PB)", () => {
  it("PB12: Every weekday at 06:30 sends cronOf's cron for the choice, in the zone; 303; the banner says it in the preview's words", async () => {
    // The page's copies are React's, on the same inputs.
    const choices: ScheduleChoice[] = [
      { kind: "none" },
      { kind: "hourly", minute: 0 },
      { kind: "hourly", minute: 45 },
      { kind: "hourly", minute: 60 },
      { kind: "daily", time: "06:00" },
      { kind: "daily", time: "6:00" },
      { kind: "weekdays", time: "06:30" },
      { kind: "weekly", day: 0, time: "23:59" },
      { kind: "weekly", day: 3, time: "24:00" },
      { kind: "cron", cron: " */20 * * * * " },
      { kind: "cron", cron: "   " },
    ];
    for (const choice of choices) expect(cronOf(choice), JSON.stringify(choice)).toBe(shared.cronOf(choice));
    for (const cron of [null, undefined, "", "0 * * * *", "7 * * * *", "30 6 * * *", "30 6 * * 1-5", "0 9 * * 0", "0 9 * * 7", "0 9 1 * *", "*/20 * * * *", "0 6 * * 1,3", "bad"]) {
      expect(choiceOf(cron), String(cron)).toEqual(shared.choiceOf(cron));
    }
    expect(SCHEDULE_ZONES).toEqual(["Europe/London", "UTC", "Europe/Dublin", "Europe/Paris", "America/New_York", "Asia/Singapore"]);

    const w = await make();
    const done = await send(w, "r2", "schedule", { drawn: "weekdays", kind: "weekdays", time: "06:30", zone: "Europe/London", watch: "" });
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(page("r2"));
    expect(patches(w).map((c) => [c.path, JSON.parse(c.body)])).toEqual([
      [`/v1/investigations/${CASE_ID}/ingest/recipes/r2/schedule`, { schedule_cron: shared.cronOf({ kind: "weekdays", time: "06:30" }), schedule_watch: null, schedule_timezone: "Europe/London" }],
    ]);
    expect(JSON.parse(patches(w)[0]?.body ?? "{}").schedule_cron).toBe("30 6 * * 1-5");
    expect(patches(w)[0]?.headers["authorization"]).toBe(`Bearer ${w.me.token}`);
    const after = await w.get(page("r2"));
    expect(bannerOf(after.text)).toBe("Schedule updated. Runs every weekday at 06:30 (Europe/London).");
    // The form now holds what was saved, and says who scheduled runs act as.
    expect(checked(placeOf(after.text))).toBe("weekdays");
    expect(valueOf(placeOf(after.text), "time")).toBe("06:30");
    expect(textOf(placeOf(after.text))).toContain("Scheduled runs act as analyst-1, who set this schedule, in the case it was set in.");
    expect(bannerOf((await w.get(page("r2"))).text)).toBe("");
    // A schedule held is drawn as its choice.
    const held = placeOf((await w.get(page("r-sched"))).text);
    expect(checked(held)).toBe("daily");
    expect(valueOf(held, "time")).toBe("06:00");
    expect(valueOf(held, "watch")).toBe("calls_*.csv");
  });

  it("PB13: Preview posts one preview and saves nothing; the page says the words and the next five runs, in UTC and the zone", async () => {
    const w = await make();
    const res = await send(w, "r2", "schedule-preview", { drawn: "weekly", kind: "weekly", day: "1", time: "06:30", zone: "America/New_York", watch: "" });
    expect(res.status).toBe(200);
    expect(previews(w).map((c) => JSON.parse(c.body))).toEqual([{ cron: "30 6 * * 1", timezone: "America/New_York" }]);
    expect(patches(w)).toEqual([]);
    const said = previewOf(res.text);
    expect(said).toContain("Runs every Monday at 06:30 (America/New_York).");
    expect(said).toContain("Next five runs:");
    const runs = [...(/<ol class="govuk-list govuk-list--number">([\s\S]*?)<\/ol>/.exec(res.text)?.[1] ?? "").matchAll(/<li>([^<]*)<\/li>/g)].map((m) => m[1]);
    expect(runs).toHaveLength(5);
    // The zone's time and UTC's, each as en-GB's full date says it (with or without a comma after the day, by the ICU in use).
    expect(runs[0]).toMatch(/^Monday,? 30 November 2026 at 01:30 \(America\/New_York\); Monday,? 30 November 2026 at 06:30 \(UTC\)$/);
    // The fields are kept as posted.
    expect(checked(placeOf(res.text))).toBe("weekly");
    expect(placeOf(res.text)).toMatch(/<option value="America\/New_York" selected>America\/New_York<\/option>/);
    expect(placeOf(res.text)).toMatch(/<option value="1" selected>Monday<\/option>/);
    // Continue redraws the form for the chosen radio, as React's `changed` does, and sends nothing.
    const before = w.conduit.calls.length;
    const cont = await send(w, "r2", "schedule-continue", { drawn: "daily", kind: "cron", time: "07:15", zone: "UTC", watch: "" });
    expect(cont.status).toBe(200);
    expect(w.conduit.calls.slice(before).filter((c) => c.method !== "GET")).toEqual([]);
    expect(checked(placeOf(cont.text))).toBe("cron");
    expect(valueOf(placeOf(cont.text), "cron")).toBe("15 7 * * *");
    const hourly = await send(w, "r2", "schedule-continue", { drawn: "none", kind: "hourly" });
    expect(valueOf(placeOf(hourly.text), "minute")).toBe("0");
    expect(placeOf(hourly.text)).not.toContain('name="time"');
    // A choice changed and previewed without Continue is redrawn for its fields first, and nothing is asked.
    const unseen = await send(w, "r2", "schedule-preview", { drawn: "none", kind: "daily", watch: "" });
    expect(previews(w)).toHaveLength(1);
    expect(summaryOf(unseen.text)).toBe("Give the details for “Every day”, then preview or update the schedule.");
    expect(valueOf(placeOf(unseen.text), "time")).toBe("06:00");
  });

  it("PB14: Not scheduled sends every field as null, as React's does", async () => {
    const w = await make();
    const done = await send(w, "r-sched", "schedule", { drawn: "none", kind: "none", watch: "" });
    expect(done.status).toBe(303);
    expect(patches(w).map((c) => JSON.parse(c.body))).toEqual([{ schedule_cron: null, schedule_watch: null, schedule_timezone: null }]);
    expect(bannerOf((await w.get(page("r-sched"))).text)).toBe("Schedule updated. Not scheduled — run by hand.");
    expect(checked(placeOf((await w.get(page("r-sched"))).text))).toBe("none");
  });

  it("PB15: a schedule the Conduit would not keep is refused in its words, with the fields kept", async () => {
    const w = await make();
    const res = await send(w, "r2", "schedule", { drawn: "cron", kind: "cron", cron: "*/5 * * * *", zone: "UTC", watch: "x_*.csv" });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toBe("'*/5 * * * *' would run more often than every 15 minutes; each run is a whole load");
    expect(textOf(res.text)).not.toContain("Try again");
    expect(checked(placeOf(res.text))).toBe("cron");
    expect(valueOf(placeOf(res.text), "cron")).toBe("*/5 * * * *");
    expect(valueOf(placeOf(res.text), "watch")).toBe("x_*.csv");
    // The preview refuses in the same words; and a time that is no time is refused on the page in React's words, sending nothing.
    const preview = await send(w, "r2", "schedule-preview", { drawn: "cron", kind: "cron", cron: "*/5 * * * *", zone: "UTC", watch: "" });
    expect(preview.status).toBe(422);
    expect(summaryOf(preview.text)).toBe("'*/5 * * * *' would run more often than every 15 minutes; each run is a whole load");
    const asked = scheduleCalls(w).length;
    const noTime = await send(w, "r2", "schedule", { drawn: "daily", kind: "daily", time: "25:00", zone: "UTC", watch: "" });
    expect(noTime.status).toBe(400);
    expect(summaryOf(noTime.text)).toBe("Give a time such as 06:00.");
    expect(valueOf(placeOf(noTime.text), "time")).toBe("25:00");
    expect(scheduleCalls(w)).toHaveLength(asked);
    // A watch the Conduit would not keep, in its words.
    const hidden = await send(w, "r2", "schedule", { drawn: "none", kind: "none", watch: ".secret" });
    expect(summaryOf(hidden.text)).toBe("a hidden file is never offered, so a pattern may not start with a dot");
  });

  it("PB16: a file pattern is sent as the watch, and the banner says it", async () => {
    const w = await make();
    const done = await send(w, "r2", "schedule", { drawn: "none", kind: "none", watch: "calls_*.csv" });
    expect(done.status).toBe(303);
    expect(patches(w).map((c) => JSON.parse(c.body))).toEqual([{ schedule_cron: null, schedule_watch: "calls_*.csv", schedule_timezone: null }]);
    const after = await w.get(page("r2"));
    expect(bannerOf(after.text)).toBe(`Schedule updated. Runs when a file matching calls_*.csv arrives in the ${DATASET} folder.`);
    expect(textOf(placeOf(after.text))).toContain(
      `Each new file whose name matches, in the ${DATASET} folder, runs once, a minute after it stops changing. Leave it blank to watch nothing.`,
    );
    // A pipeline of no dataset has no folder to watch: React's words, and the field disabled.
    const none = await make({}, { drafts: [draft({ recipe_id: "r2", status: "published", dataset_id: null })] });
    const p = placeOf((await none.get(page("r2"))).text);
    expect(textOf(p)).toContain("This pipeline belongs to no dataset, so it has no folder to watch.");
    expect(p).toMatch(/<input class="govuk-input" id="schedule-watch" name="watch" type="text" value="" disabled/);
  });

  it("PB17: a pipeline owned externally is refused in the Conduit's words, and no form is drawn after it", async () => {
    const w = await make();
    const res = await send(w, "r-ext", "schedule", { drawn: "daily", kind: "daily", time: "06:00", zone: "Europe/London", watch: "" });
    expect(res.status).toBe(409);
    expect(summaryOf(res.text)).toBe(EXTERNALLY_OWNED_WORDS);
    expect(placeOf(res.text)).not.toContain('name="kind"');
    expect(placeOf(res.text)).not.toContain("Update schedule");
    expect(textOf(placeOf(res.text))).toContain("This pipeline is owned externally: its orchestrator runs it, so its schedule is not set here.");
    // Catch-up, 29 November 2026: the real draft read never says a pipeline is owned externally (the fake now answers it as the
    // real one does), so a plain read draws the form; only the route's refusal tells the page, and the page then draws none.
    const plain = placeOf((await w.get(page("r-ext"))).text);
    expect(plain).toContain('name="kind"');
  });

  it("PB18: Pause and Resume are each one POST with no body, and each is said in a banner", async () => {
    const w = await make();
    const p = placeOf((await w.get(page("r-sched"))).text);
    expect(p).toMatch(/<button type="submit" class="govuk-button govuk-button--secondary" name="action" value="pause">Pause schedule<\/button>/);
    expect(p).not.toContain("Resume schedule");
    // A pipeline with nothing scheduled has nothing to pause.
    expect(placeOf((await w.get(page("r2"))).text)).not.toContain("Pause schedule");
    const paused = await send(w, "r-sched", "pause");
    expect(paused.status).toBe(303);
    const after = await w.get(page("r-sched"));
    expect(bannerOf(after.text)).toBe("Schedule paused.");
    expect(textOf(placeOf(after.text))).toContain("Paused — paused by analyst-1.");
    expect(placeOf(after.text)).toContain(">Resume schedule</button>");
    const resumed = await send(w, "r-sched", "resume");
    expect(resumed.status).toBe(303);
    expect(bannerOf((await w.get(page("r-sched"))).text)).toBe("Schedule resumed.");
    expect(scheduleCalls(w).map((c) => [c.method, c.path, c.body, c.headers["content-type"]])).toEqual([
      ["POST", `/v1/investigations/${CASE_ID}/ingest/recipes/r-sched/schedule/pause`, "", undefined],
      ["POST", `/v1/investigations/${CASE_ID}/ingest/recipes/r-sched/schedule/resume`, "", undefined],
    ]);
    expect(textOf(placeOf((await w.get(page("r-paused"))).text))).toContain("Paused — paused by dave-4.");
  });

  it("PB19: the form is offered only with the rights, each action is posted whatever the page guesses, and refusals are one sentence", async () => {
    // Without the right to schedule: the fields and every button disabled, with the reason, and the preview not offered.
    const noSchedule = await make({ rights: ALL_RIGHTS });
    const p = placeOf((await noSchedule.get(page("r-sched"))).text);
    expect(p).toMatch(/<fieldset class="govuk-fieldset" disabled aria-describedby="why-schedule">/);
    expect(p).toMatch(/<p id="why-schedule" class="govuk-hint" data-why-not>You need Schedule pipelines\. Ask an administrator to give it to you\.<\/p>/);
    for (const label of ["Continue", "Preview", "Update schedule", "Pause schedule"]) {
      expect(p).toMatch(new RegExp(`disabled aria-describedby="why-(schedule|pause)">${label}</button>`));
    }
    for (const [action, fields] of [
      ["schedule-preview", { drawn: "daily", kind: "daily", time: "06:00", zone: "UTC" }],
      ["schedule", { drawn: "daily", kind: "daily", time: "06:00", zone: "UTC" }],
      ["pause", {}],
      ["resume", {}],
    ] as const) {
      const before = scheduleCalls(noSchedule).length;
      const forged = await send(noSchedule, "r-sched", action, fields);
      expect(scheduleCalls(noSchedule), action).toHaveLength(before + 1);
      expect(forged.status, action).toBe(403);
      expect(textOf(placeOf(forged.text)), action).toBe(REFUSED);
      expect(forged.text).not.toContain("Missing right");
    }
    // With the right to schedule but not to deploy (the Source approver's): Preview offered, Update and Pause not.
    const noApprove = await make({ rights: RIGHTS.filter((r) => r !== "publish_pipelines") });
    const q = placeOf((await noApprove.get(page("r-sched"))).text);
    expect(q).toMatch(/value="schedule-preview">Preview<\/button>/);
    expect(q).toMatch(/value="schedule" disabled aria-describedby="why-schedule-update">Update schedule<\/button>\s*<p id="why-schedule-update" class="govuk-hint" data-why-not>You need Publish pipelines\./);
    const forgedUpdate = await send(noApprove, "r-sched", "schedule", { drawn: "none", kind: "none" });
    expect(patches(noApprove)).toHaveLength(1);
    expect(forgedUpdate.status).toBe(403);
    expect(forgedUpdate.text).not.toContain("You may not deploy pipelines");
    // Another unit's pipeline and none: alike byte for byte but for the nonce, the token and the id; neither is previewed.
    const both = await make();
    const sent = { drawn: "daily", kind: "daily", time: "06:00", zone: "UTC", watch: "" };
    for (const action of ["schedule", "schedule-preview", "pause"]) {
      const elsewhere = await send(both, "r-elsewhere", action, sent);
      const nowhere = await send(both, "r-none", action, sent);
      for (const r of [elsewhere, nowhere]) {
        expect(r.status, action).toBe(404);
        expect(r.text).not.toContain("studio_recipe_not_found");
      }
      const plain = (html: string): string =>
        html.replace(/nonce="[^"]*"/g, "").replace(/<meta name="csrf-token" content="[^"]*">/, "").replace(/name="_csrf" value="[^"]*"/g, "").split("r-elsewhere").join("r-none");
      expect(plain(elsewhere.text), action).toBe(plain(nowhere.text));
    }
    expect(previews(both)).toEqual([]);
    // A viewer of the case: the page reads, and a schedule posted is refused by the Conduit.
    const viewer = await make({ cases: [caseRow({ level: "viewer" })] });
    const asViewer = await send(viewer, "r-sched", "schedule", { drawn: "none", kind: "none" });
    expect(patches(viewer)).toHaveLength(1);
    expect(asViewer.status).toBe(403);
    // A draft is not scheduled here: no form on its page, and a forged schedule is said in words of the schedule.
    const draftPage = placeOf((await both.get(page("r1"))).text);
    expect(draftPage).not.toContain('name="kind"');
    const onDraft = await send(both, "r1", "schedule", { drawn: "none", kind: "none" });
    expect(onDraft.status).toBe(409);
    expect(summaryOf(onDraft.text)).toBe("Only a deployed pipeline has a schedule: deploy it first.");
    // A Conduit that failed: nothing was changed.
    const failing = await make();
    failing.conduit.failing.add("/schedule");
    const failed = await send(failing, "r2", "schedule", { drawn: "none", kind: "none" });
    expect(failed.status).toBe(502);
    expect(summaryOf(failed.text)).toBe("Scheduling could not be carried out just now. Nothing was changed. Try again in a few minutes.");
  });

  it("PB20: a schedule action without its anti-forgery token is refused, and the Conduit is never asked", async () => {
    const w = await make();
    for (const action of ["schedule", "schedule-preview", "schedule-continue", "pause", "resume"]) {
      expect((await send(w, "r-sched", action, { drawn: "none", kind: "none" }, false)).status).toBe(403);
    }
    expect(scheduleCalls(w)).toEqual([]);
  });
});
