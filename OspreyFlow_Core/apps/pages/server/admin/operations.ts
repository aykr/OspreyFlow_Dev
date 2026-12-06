/**
 * Admin › Operations, read-only, a section of the Admin page (slice AD3l; ADR-145 decision 9; ADR-141; ADR-152 decisions 5 and 12;
 * FUNCTIONS row `admin`; scenario OP; the owner's O-A5 (a)):
 *
 *   GET  /admin?section=operations[&days=1|7|30]   what ages and when, the promotions waiting, runs and what they cost, the schedules
 *   GET  /admin?section=operations&schedule=<id>   one schedule's runs, the latest 50 at most, said when 50 are drawn
 *
 * It reads as the person, in the React section's order: `GET /v1/admin/operations/ageing`, then `GET /v1/admin/operations/runs?days=`,
 * then `GET /v1/admin/schedules`; a schedule's runs read the schedules (for its name, and to know it is one), then
 * `GET /v1/admin/schedules/{id}/runs`. Every route is behind the right to operate schedules and the Conduit decides (rules 3 and 4): a
 * refusal on any read is the page of a path nothing serves, and nothing more is asked. A 401 is the session's; a failure or a body the
 * page cannot draw is "could not be read" (502), with no part of the section (rule 2). The page cuts, counts and filters nothing; the
 * route's own cap at 50 is said, not hidden. A window or a schedule the page did not offer is the page of a path nothing serves, and
 * nothing is asked.
 *
 * The actions (slice AD3m; OP13 to OP24), each a plain form posted to `/admin?section=operations`, the anti-forgery check first
 * (`csrf.ts`), then one call built here (the form is never passed on), then a `303` back to the section, which says once what was done
 * (held in the session, never in the address):
 *
 *   action=pause|resume|run, schedule=<id>          POST /v1/admin/schedules/{id}/pause (body {}, as React), /resume, /run
 *   action=change, schedule, cron, timezone          PUT  /v1/admin/schedules/{id}      (its form: `&schedule=<id>&change=1`)
 *   action=quota, scope, key, share, runs_per_day    PUT  /v1/admin/operations/quotas/{scope}/{key}, the row's own share sent back
 *   action=alert-days, days                          PUT  /v1/admin/settings/promotion-alert-days
 *
 * A write's refusal for the right (403) or an unlisted schedule (404) is the page of a path nothing serves; a refused run (409) is
 * "Not run:" and its words; a composite's (409) its words; a schedule the scheduler refuses (422) the change form with its words on the
 * cron field; quotas not available (503) in words; a number the route would refuse is refused on the page and nothing is sent.
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { ADMIN_OPERATIONS_WORDS, WINDOWS, ageingView, rollupView, runsView, schedulesView } from "../views/adminOperationsWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** What an Operations write did: said once, by the section's next view (slice AD3m). Words only; never a secret. */
    operationsSaid?: string;
  }
}

const SECTION_HREF = "/admin?section=operations";

const SCHEDULE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
const WINDOW_VALUES = new Set(WINDOWS.map((w) => String(w.days)));

type Query = { kind: "section"; days: number } | { kind: "schedule"; id: string } | { kind: "change"; id: string };

/** The section's own query: `days` (one of the three windows) or `schedule` (one plain id); anything else is no page. */
function queryOf(req: Request): Query | undefined {
  const keys = Object.keys(req.query);
  if (keys.some((k) => k.startsWith("days[") || k.startsWith("schedule[") || k.startsWith("change["))) return undefined;
  const days = req.query["days"];
  const schedule = req.query["schedule"];
  const change = req.query["change"];
  if (days !== undefined && (typeof days !== "string" || !WINDOW_VALUES.has(days))) return undefined;
  if (change !== undefined && (change !== "1" || schedule === undefined)) return undefined;
  if (schedule !== undefined) {
    if (typeof schedule !== "string" || !SCHEDULE_ID.test(schedule)) return undefined;
    return change === "1" ? { kind: "change", id: schedule } : { kind: "schedule", id: schedule };
  }
  return { kind: "section", days: days === undefined ? 7 : Number(days) };
}

function page(status: number, view: Record<string, unknown>, frame: boolean, extra: Record<string, unknown> = {}): SectionOutcome {
  const context = { title: ADMIN_OPERATIONS_WORDS.title, page: "admin-operations", words: ADMIN_OPERATIONS_WORDS, windows: WINDOWS, view, ...extra };
  return { kind: "page", status, template: "admin/operations", context, frame };
}

const unreadable = (status = 502): SectionOutcome => page(status, { kind: "unreadable" }, false);
const ended = (): SectionOutcome => page(401, { kind: "ended" }, false, { ended: refusalWords(401, undefined, "") });

/** A reply the section can draw from, or the outcome that stops it. */
function judged(reply: Reply | undefined): SectionOutcome | Reply {
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  if (reply.status !== 200) return unreadable();
  return reply;
}
const stops = (r: SectionOutcome | Reply): r is SectionOutcome => "kind" in r;

async function operationsGet(req: Request, access: Access): Promise<SectionOutcome> {
  const query = queryOf(req);
  if (query === undefined) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  const conduit = access.conduit;
  if (query.kind === "change") {
    // The change form reads the schedules first: the Conduit decides who may see it, and which schedule is one (OP13).
    const listed = judged(await ask(conduit, v1("admin", "schedules")));
    if (stops(listed)) return listed;
    const schedules = schedulesView(listed.json);
    if (schedules === undefined) return unreadable();
    const schedule = schedules.find((s) => s.id === query.id);
    if (schedule === undefined) return { kind: "not-found" };
    return changeForm(200, { id: schedule.id, label: schedule.label, cron: schedule.cron, timezone: schedule.timezone }, undefined, true);
  }
  if (query.kind === "schedule") {
    const listed = judged(await ask(conduit, v1("admin", "schedules")));
    if (stops(listed)) return listed;
    const schedules = schedulesView(listed.json);
    if (schedules === undefined) return unreadable();
    const schedule = schedules.find((s) => s.id === query.id);
    if (schedule === undefined) return { kind: "not-found" };
    const runs = judged(await ask(conduit, v1("admin", "schedules", query.id, "runs")));
    if (stops(runs)) return runs;
    const view = runsView(runs.json);
    if (view === undefined) return unreadable();
    return page(200, { kind: "runs", label: schedule.label, ...view }, true);
  }
  const ageing = judged(await ask(conduit, v1("admin", "operations", "ageing")));
  if (stops(ageing)) return ageing;
  const rollup = judged(await ask(conduit, v1("admin", "operations", "runs"), { days: query.days }));
  if (stops(rollup)) return rollup;
  const listed = judged(await ask(conduit, v1("admin", "schedules")));
  if (stops(listed)) return listed;
  const ageingDrawn = ageingView(ageing.json);
  const rollupDrawn = rollupView(rollup.json);
  const schedules = schedulesView(listed.json);
  if (ageingDrawn === undefined || rollupDrawn === undefined || schedules === undefined) return unreadable();
  // What the last write did, said once, and only by this view.
  const said = req.session.operationsSaid;
  if (said !== undefined) delete req.session.operationsSaid;
  return page(200, { kind: "section", days: query.days, ageing: ageingDrawn, rollup: rollupDrawn, schedules, said, sectionHref: SECTION_HREF }, true);
}

// ------------------------------------------------------------------------------------------------ the actions (slice AD3m)

interface ChangeFields {
  id: string;
  label: string;
  cron: string;
  timezone: string;
}

function changeForm(status: number, fields: ChangeFields, error: string | undefined, frame: boolean): SectionOutcome {
  return page(status, { kind: "change", ...fields, error, sectionHref: SECTION_HREF }, frame, error === undefined ? {} : { errorTitle: true });
}

/** A field of the posted form, sent once as a string. */
function field(body: unknown, name: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}

const WHOLE = /^\d{1,6}$/;
const SCOPES = new Set(["dataset", "unit"]);

/** The words a 2xx write answered with: the schedule's label (and its schedule in words), read loosely; the banner's, never a shape. */
function labelOf(json: unknown): string {
  const label = (json as { label?: unknown } | null | undefined)?.label;
  return typeof label === "string" && label !== "" ? label : ADMIN_OPERATIONS_WORDS.aSchedule;
}

function message(status: number, words: string): SectionOutcome {
  return page(status, { kind: "message", words, sectionHref: SECTION_HREF }, false);
}

function errorPage(status: number, kind: "alert-days-error" | "quota-error", extra: Record<string, unknown>): SectionOutcome {
  return page(status, { kind, sectionHref: SECTION_HREF, ...extra }, false, { errorTitle: true });
}

/** A write's reply judged: the outcome that stops the page, or the reply to go on with. */
function judgedWrite(reply: Reply | undefined): SectionOutcome | Reply {
  if (reply === undefined) return message(502, ADMIN_OPERATIONS_WORDS.notDone);
  if (reply.status === 401) return ended();
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  return reply;
}

function done(req: Request, words: string): SectionOutcome {
  req.session.operationsSaid = words;
  return { kind: "see-other", location: SECTION_HREF };
}

async function operationsPost(req: Request, access: Access): Promise<SectionOutcome> {
  // The section's own address only: a post with a window, a schedule or a change in the address is no write of this section.
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const action = field(req.body, "action");
  const schedule = field(req.body, "schedule");
  const onSchedule = action === "pause" || action === "resume" || action === "run" || action === "change";
  if (onSchedule && (schedule === undefined || !SCHEDULE_ID.test(schedule))) return { kind: "not-found" };

  if (action === "alert-days") {
    const days = field(req.body, "days")?.trim() ?? "";
    const n = WHOLE.test(days) ? Number(days) : NaN;
    if (!(n >= 1 && n <= 90)) return errorPage(422, "alert-days-error", { kept: days, error: ADMIN_OPERATIONS_WORDS.alertDaysWrong });
    if ("failed" in access) return message(access.failed, ADMIN_OPERATIONS_WORDS.notDone);
    const reply = judgedWrite(await call(access, { method: "PUT", path: v1("admin", "settings", "promotion-alert-days"), json: { alert_after_days: n } }));
    if (stops(reply)) return reply;
    if (reply.status !== 200) return message(502, ADMIN_OPERATIONS_WORDS.notDone);
    return done(req, ADMIN_OPERATIONS_WORDS.alertDaysSaved(n));
  }

  if (action === "quota") {
    const scope = field(req.body, "scope");
    const key = field(req.body, "key");
    const shareText = field(req.body, "share");
    const share = shareText !== undefined && /^0?\.\d{1,6}$/.test(shareText) ? Number(shareText) : NaN;
    if (scope === undefined || !SCOPES.has(scope) || key === undefined || key === "" || key.length > 200 || !(share > 0 && share < 1)) return { kind: "not-found" };
    const runsText = field(req.body, "runs_per_day")?.trim() ?? "";
    const runs = runsText === "" ? null : WHOLE.test(runsText) ? Number(runsText) : NaN;
    if (runs !== null && !(runs >= 1 && runs <= 100_000)) {
      return errorPage(422, "quota-error", { kept: runsText, error: ADMIN_OPERATIONS_WORDS.quotaWrong, forWhat: ADMIN_OPERATIONS_WORDS.quotaFor(scope, key) });
    }
    if ("failed" in access) return message(access.failed, ADMIN_OPERATIONS_WORDS.notDone);
    // The row's own share goes back with the new number: a save changes only what the form changed (the brief's question 1 (a)).
    const reply = judgedWrite(await call(access, { method: "PUT", path: v1("admin", "operations", "quotas", scope, key), json: { runs_per_day: runs, alert_at_share: share } }));
    if (stops(reply)) return reply;
    if (reply.status === 503) return message(503, ADMIN_OPERATIONS_WORDS.quotasUnavailable);
    if (reply.status !== 200) return message(502, ADMIN_OPERATIONS_WORDS.notDone);
    return done(req, ADMIN_OPERATIONS_WORDS.quotaSaved(key, runs));
  }

  if (!onSchedule) return { kind: "not-found" };
  if ("failed" in access) return message(access.failed, ADMIN_OPERATIONS_WORDS.notDone);
  const id = schedule as string;
  if (action === "change") {
    const cron = field(req.body, "cron") ?? "";
    const timezone = field(req.body, "timezone")?.trim() ?? "";
    const json = timezone === "" ? { cron } : { cron, timezone };
    const reply = judgedWrite(await call(access, { method: "PUT", path: v1("admin", "schedules", id), json }));
    if (stops(reply)) return reply;
    const body = reply.json as { error?: unknown; detail?: unknown } | null | undefined;
    if (reply.status === 422 && body?.error === "schedule_refused" && typeof body.detail === "string") {
      return changeForm(422, { id, label: ADMIN_OPERATIONS_WORDS.aSchedule, cron, timezone }, body.detail, false);
    }
    if (reply.status === 409 && body?.error === "composite_read_only" && typeof body.detail === "string") return message(409, body.detail);
    if (reply.status !== 200) return message(502, ADMIN_OPERATIONS_WORDS.notDone);
    const words = (reply.json as { schedule?: unknown } | null)?.schedule;
    return done(req, ADMIN_OPERATIONS_WORDS.changed(labelOf(reply.json), typeof words === "string" ? words : cron));
  }
  // Pause sends an empty body, as the React section does; resume and run send none.
  const reply = judgedWrite(await call(access, action === "pause" ? { method: "POST", path: v1("admin", "schedules", id, "pause"), json: {} } : { method: "POST", path: v1("admin", "schedules", id, action as string) }));
  if (stops(reply)) return reply;
  const body = reply.json as { error?: unknown; detail?: unknown } | null | undefined;
  if (reply.status === 409 && typeof body?.detail === "string") {
    if (body.error === "run_refused") return message(409, ADMIN_OPERATIONS_WORDS.notRun(body.detail));
    if (body.error === "composite_read_only") return message(409, body.detail);
  }
  if (reply.status !== 200) return message(502, ADMIN_OPERATIONS_WORDS.notDone);
  const label = labelOf(reply.json);
  return done(req, action === "pause" ? ADMIN_OPERATIONS_WORDS.pausedSaid(label) : action === "resume" ? ADMIN_OPERATIONS_WORDS.resumed(label) : ADMIN_OPERATIONS_WORDS.ranNow(label));
}

/** One write, as the person: the reply, or `undefined` when the Conduit could not be reached. */
async function call(access: { conduit: Conduit }, request: Call): Promise<Reply | undefined> {
  try {
    return await access.conduit(request);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

export const operations: AdminSection = {
  id: "operations",
  label: "Operations",
  group: "Running the service",
  order: 1,
  right: "operate_schedules",
  get: operationsGet,
  post: operationsPost,
};
