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
 */
import type { Request } from "express";

import { v1 } from "../conduit.js";
import type { Reply } from "../conduit.js";
import { ADMIN_OPERATIONS_WORDS, WINDOWS, ageingView, rollupView, runsView, schedulesView } from "../views/adminOperationsWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

const SCHEDULE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
const WINDOW_VALUES = new Set(WINDOWS.map((w) => String(w.days)));

type Query = { kind: "section"; days: number } | { kind: "schedule"; id: string };

/** The section's own query: `days` (one of the three windows) or `schedule` (one plain id); anything else is no page. */
function queryOf(req: Request): Query | undefined {
  const keys = Object.keys(req.query);
  if (keys.some((k) => k.startsWith("days[") || k.startsWith("schedule["))) return undefined;
  const days = req.query["days"];
  const schedule = req.query["schedule"];
  if (days !== undefined && (typeof days !== "string" || !WINDOW_VALUES.has(days))) return undefined;
  if (schedule !== undefined) {
    if (typeof schedule !== "string" || !SCHEDULE_ID.test(schedule)) return undefined;
    return { kind: "schedule", id: schedule };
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
  return page(200, { kind: "section", days: query.days, ageing: ageingDrawn, rollup: rollupDrawn, schedules }, true);
}

export const operations: AdminSection = {
  id: "operations",
  label: "Operations",
  group: "Running",
  order: 1,
  right: "operate_schedules",
  get: operationsGet,
};
