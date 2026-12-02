/**
 * Admin › Operations, the actions (slice AD3m; ADR-145 decision 9; ADR-110 Amendment 3; ADR-141 decision 6; scenario OP, rows OP13 to
 * OP24): a schedule paused, resumed, run now and changed; a run quota keeping its alert share; the promotion alert's days. Each is a plain
 * form posted to the section's own address, the anti-forgery check first, then one call built here, then a `303` back to the section,
 * which says once what was done. The proof is the real service for the GOV.UK tree over a fixture Conduit that refuses what the real
 * routes refuse (`adminOperationsConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the change form drawn for a person the Conduit refuses, or for a schedule it does not list                        -> OP13
 *  - a write sending the form on (the anti-forgery token, a field the route forbids), twice, or not answered by a 303   -> OP14, OP18, OP20
 *  - a refusal's code shown, or a refusal said as a failure                                                             -> OP15, OP16, OP19
 *  - a quota form offered to a person the route refuses                                                                 -> OP17
 *  - the alert share reset by a save                                                                                    -> OP18
 *  - a write by a person without its right told anything but the unknown path's page                                   -> OP21
 *  - a write without the anti-forgery token carried out                                                                 -> OP22
 *  - a pausing principal's id shown                                                                                     -> OP24
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_OPERATIONS_WORDS } from "../../server/views/adminOperationsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { ADMINISTER_SYSTEM, OPERATE_SCHEDULES, PAUSER_ID, operationsConduit, rollupBody, scheduleBody } from "./adminOperationsConduit.js";
import type { OperationsConduit, OperationsConduitOptions } from "./adminOperationsConduit.js";

const SECTION = "/admin?section=operations";
const CHANGE = `${SECTION}&schedule=pl-harbour&change=1`;
const NOWHERE = "/nothing-is-served-here";

const conduits: OperationsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: OperationsConduit;
  cookie: string;
  csrf: string;
}

async function world(options: Partial<OperationsConduitOptions> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await operationsConduit({ readers: [{ token, rights: rights ?? [OPERATE_SCHEDULES, ADMINISTER_SYSTEM] }], ...rest });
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
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const post = (w: World, fields: Record<string, string>, path = SECTION) =>
  request(w.app).post(path).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, ...fields });
const writes = (c: OperationsConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body}`);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];

/** Every form in the main landmark: its method, its action and its fields' names. */
const formsOf = (html: string): { method: string; action: string; fields: string[] }[] =>
  [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((f) => ({
    method: /method="([^"]*)"/.exec(f[1] as string)?.[1] ?? "",
    action: (/action="([^"]*)"/.exec(f[1] as string)?.[1] ?? "").replace(/&amp;/g, "&"),
    fields: [...(f[2] as string).matchAll(/\bname="([^"]*)"/g)].map((m) => m[1] as string),
  }));
const quotaForms = (html: string) => formsOf(html).filter((f) => f.fields.includes("runs_per_day"));

describe("Admin › Operations, the actions (the govuk tree)", () => {
  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("OP13: the change form reads the schedules first; a refusal or an unlisted schedule is the 404 page", async () => {
    const w = await world();
    const res = await getAs(w, CHANGE);
    expect(res.status).toBe(200);
    const form = formsOf(res.text).find((f) => f.fields.includes("cron"));
    expect(form?.method).toBe("post");
    expect(form?.fields).toEqual(["_csrf", "action", "schedule", "cron", "timezone"]);
    expect(mainOf(res.text)).toContain('value="0 6 * * 1-5"');
    expect(w.conduit.calls.map((c) => c.url)).toEqual(["/v1/admin/schedules", "/v1/me/rights", ...FRAME_READS.map((read) => read.slice("GET ".length))]);
    const refusedWorld = await world({ rights: ["manage_people"] });
    expect(rightRefusalProblems(await getAs(refusedWorld, CHANGE), "operate_schedules")).toEqual([]);
    expect(notFoundProblems(await getAs(w, `${SECTION}&schedule=pl-unknown&change=1`), await getAs(w, NOWHERE))).toEqual([]);
    expect(notFoundProblems(await getAs(w, `${SECTION}&schedule=pl-harbour&change=yes`), await getAs(w, NOWHERE))).toEqual([]);
  });

  it("OP14: pause, resume and run now are one POST each, pause with an empty body, then a 303 and a banner said once", async () => {
    for (const [action, call, said] of [
      ["pause", "POST /v1/admin/schedules/pl-harbour/pause {}", "Harbour nightly is paused."],
      ["resume", "POST /v1/admin/schedules/pl-harbour/resume ", "Harbour nightly runs on its schedule again."],
      ["run", "POST /v1/admin/schedules/pl-harbour/run ", "Harbour nightly was run now."],
    ] as const) {
      const w = await world();
      const sent = await post(w, { action, schedule: "pl-harbour" });
      expect(sent.status, action).toBe(303);
      expect(sent.headers["location"]).toBe(SECTION);
      expect(writes(w.conduit)).toEqual([call]);
      expect(w.conduit.calls.map((c) => c.body).join("")).not.toContain(w.csrf);
      const after = await getAs(w, SECTION);
      expect(textOf(mainOf(after.text))).toContain(said);
      const again = await getAs(w, SECTION);
      expect(textOf(mainOf(again.text))).not.toContain(said);
    }
  });

  it("OP15: a refused run is said as Not run and the Conduit's words; a composite's schedule in its words", async () => {
    const w = await world({ run_refused: { "pl-harbour": "the owner no longer holds a level in the case" }, composite: ["pl-harbour"] });
    const ran = await post(w, { action: "run", schedule: "pl-harbour" });
    expect(ran.status).toBe(409);
    expect(textOf(mainOf(ran.text))).toContain("A composite dataset is read-only for now; nothing was written.");
    const v = await world({ run_refused: { "pl-harbour": "the owner no longer holds a level in the case" } });
    const refused = await post(v, { action: "run", schedule: "pl-harbour" });
    expect(refused.status).toBe(409);
    expect(textOf(mainOf(refused.text))).toContain("Not run: the owner no longer holds a level in the case");
    expect(mainOf(refused.text)).not.toContain("run_refused");
  });

  it("OP16: a cron the scheduler refuses is the change form again, the error summary, the words on the cron field, the answers kept", async () => {
    const w = await world();
    const sent = await post(w, { action: "change", schedule: "pl-harbour", cron: "*/5 * * * *", timezone: "Europe/London" });
    expect(sent.status).toBe(422);
    const main = mainOf(sent.text);
    expect(main).toContain('class="govuk-error-summary"');
    expect(textOf(main)).toContain("would run more often than every 15 minutes");
    expect(main).toContain('value="*/5 * * * *"');
    expect(main).toMatch(/id="cron-error"/);
    expect(writes(w.conduit)).toEqual(['PUT /v1/admin/schedules/pl-harbour {"cron":"*/5 * * * *","timezone":"Europe/London"}']);
    // A good one: one PUT, a 303 and the banner.
    const good = await post(w, { action: "change", schedule: "pl-harbour", cron: "0 7 * * 1-5", timezone: "Europe/London" });
    expect(good.status).toBe(303);
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).toContain("Harbour nightly now runs 0 7 * * 1-5 (Europe/London).");
  });

  it("OP17: a quota's form is offered only to a holder of both rights", async () => {
    expect(quotaForms((await getAs(await world(), SECTION)).text).length).toBe(1);
    expect(quotaForms((await getAs(await world({ rights: [OPERATE_SCHEDULES] }), SECTION)).text)).toEqual([]);
    // The offer is not the control: posted anyway by a holder of one right, the route refuses, and it is the 404 page.
    const w = await world({ rights: [OPERATE_SCHEDULES] });
    const sent = await post(w, { action: "quota", scope: "dataset", key: "harbour-extract", share: "0.75", runs_per_day: "10" });
    expect(rightRefusalProblems(sent, "administer_system")).toEqual([]);
  });

  it("OP18: a quota's save is one PUT with exactly the runs a day and the row's own alert share", async () => {
    const w = await world();
    const form = quotaForms((await getAs(w, SECTION)).text)[0];
    expect(form?.fields).toEqual(["_csrf", "action", "scope", "key", "share", "runs_per_day"]);
    const sent = await post(w, { action: "quota", scope: "dataset", key: "harbour-extract", share: "0.75", runs_per_day: "25" });
    expect(sent.status).toBe(303);
    expect(writes(w.conduit)).toEqual(['PUT /v1/admin/operations/quotas/dataset/harbour-extract {"runs_per_day":25,"alert_at_share":0.75}']);
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).toContain("harbour-extract may now start 25 runs a day.");
    // Empty is no limit.
    const v = await world();
    await post(v, { action: "quota", scope: "dataset", key: "harbour-extract", share: "0.75", runs_per_day: "" });
    expect(writes(v.conduit)).toEqual(['PUT /v1/admin/operations/quotas/dataset/harbour-extract {"runs_per_day":null,"alert_at_share":0.75}']);
    // A number the route would refuse is refused on the page, and nothing is sent.
    const u = await world();
    const wrong = await post(u, { action: "quota", scope: "dataset", key: "harbour-extract", share: "0.75", runs_per_day: "0" });
    expect(wrong.status).toBe(422);
    expect(writes(u.conduit)).toEqual([]);
  });

  it("OP19: quotas not available (503) is said in words, and nothing has changed", async () => {
    const w = await world({ quotas_unavailable: true });
    const sent = await post(w, { action: "quota", scope: "dataset", key: "harbour-extract", share: "0.75", runs_per_day: "25" });
    expect(sent.status).toBe(503);
    expect(textOf(mainOf(sent.text))).toContain(ADMIN_OPERATIONS_WORDS.quotasUnavailable);
  });

  it("OP20: the alert's days: 0, 91 or not whole is refused on the page and nothing sent; a save is one PUT of the days", async () => {
    const w = await world();
    for (const days of ["0", "91", "2.5", "x", ""]) {
      const sent = await post(w, { action: "alert-days", days });
      expect(sent.status, days).toBe(422);
      expect(mainOf(sent.text)).toContain('class="govuk-error-summary"');
    }
    expect(writes(w.conduit)).toEqual([]);
    const saved = await post(w, { action: "alert-days", days: "7" });
    expect(saved.status).toBe(303);
    expect(writes(w.conduit)).toEqual(['PUT /v1/admin/settings/promotion-alert-days {"alert_after_days":7}']);
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).toContain("Reviewers and administrators are now alerted after 7 days.");
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("OP21: every write by a person without its right is the 404 page", async () => {
    for (const fields of [
      { action: "pause", schedule: "pl-harbour" },
      { action: "resume", schedule: "pl-harbour" },
      { action: "run", schedule: "pl-harbour" },
      { action: "change", schedule: "pl-harbour", cron: "0 7 * * *", timezone: "" },
      { action: "alert-days", days: "5" },
      { action: "quota", scope: "unit", key: "unit-north", share: "0.8", runs_per_day: "3" },
    ] as Record<string, string>[]) {
      const w = await world({ rights: ["manage_people"] });
      const sent = await post(w, fields);
      // 0.7.5 batch 5 (slice A11; REQ-044): the right named, where it was the 404 page; a quota's route asks Administer system first.
      expect(rightRefusalProblems(sent, fields["action"] === "quota" ? "administer_system" : "operate_schedules"), fields["action"]).toEqual([]);
      expect(textOf(mainOf(sent.text))).not.toMatch(/right_required|operate_schedules/);
    }
  });

  it("OP22: no anti-forgery token sends nothing; a post naming no write of the section, or a field out of shape, is the 404 page", async () => {
    const w = await world();
    const bare = await request(w.app).post(SECTION).set("Cookie", w.cookie).type("form").send({ action: "pause", schedule: "pl-harbour" });
    expect(bare.status).toBe(403);
    for (const fields of [{ action: "delete", schedule: "pl-harbour" }, { action: "pause", schedule: "../x" }, { action: "quota", scope: "team", key: "k", share: "0.8", runs_per_day: "1" }, { action: "quota", scope: "unit", key: "k", share: "1.5", runs_per_day: "1" }] as Record<string, string>[]) {
      expect(notFoundProblems(await post(w, fields), await getAs(w, NOWHERE)), JSON.stringify(fields)).toEqual([]);
    }
    expect(writes(w.conduit)).toEqual([]);
  });

  it("OP23: the forms work with scripts off: plain POST forms to the section's address, each with the token, no script", async () => {
    const res = await getAs(await world(), SECTION);
    const posts = formsOf(res.text).filter((f) => f.method === "post");
    expect(posts.length).toBeGreaterThan(3);
    for (const f of posts) {
      expect(f.action).toBe(SECTION);
      expect(f.fields[0]).toBe("_csrf");
    }
    expect(strip(res.text)).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
  });

  it("OP24: a pause's reason names no principal: Paused, and the reason given if any", async () => {
    const w = await world({ schedules: [scheduleBody({ paused: true, paused_reason: `paused by ${PAUSER_ID}: upkeep of the source`, next_run: null }), scheduleBody({ recipe_id: "pl-moor", label: "Moorland weekly", paused: true, paused_reason: `paused by ${PAUSER_ID}` })] });
    const res = await getAs(w, SECTION);
    expect(res.text).not.toContain(PAUSER_ID);
    expect(textOf(mainOf(res.text))).toContain("Paused: upkeep of the source");
    const v = await world();
    await post(v, { action: "pause", schedule: "pl-harbour" });
    expect((await getAs(v, SECTION)).text).not.toContain(PAUSER_ID);
    // A principal's id may hold a colon (a service's id, `system:<name>`: `case_gazetteers.py`), and the scheduler's paused list carries
    // the same words as the schedule (catch-up, 29 November 2026: the id was shown whole when it held a colon).
    for (const id of ["system:synthetic-pauser", "svc:synthetic:pauser"]) {
      for (const [reason, said] of [[`paused by ${id}: upkeep of the source`, "Paused: upkeep of the source"], [`paused by ${id}`, "Paused"]] as const) {
        const u = await world({
          schedules: [scheduleBody({ paused: true, paused_reason: reason, next_run: null })],
          answers: { runs: { status: 200, body: rollupBody(7, { scheduler: { ...(rollupBody(7)["scheduler"] as Record<string, unknown>), paused: [{ pipeline_id: "pl-harbour", pipeline_label: "Harbour nightly", reason }] } }) } },
        });
        const page = await getAs(u, SECTION);
        expect(page.status, reason).toBe(200);
        expect(page.text, reason).not.toContain(id);
        expect(page.text, reason).not.toContain("synthetic-pauser");
        expect(page.text, reason).not.toContain("synthetic:pauser");
        expect(textOf(mainOf(page.text)), reason).toContain(said);
      }
    }
  });
});
