/**
 * The fake Conduit's answer to a deployed pipeline's schedule (slice IS5e2; scenario PB), as `services/api/app.py` answers it:
 *
 *   PATCH /v1/investigations/{id}/ingest/recipes/{rid}/schedule          `update_studio_recipe_schedule`
 *   POST  /v1/investigations/{id}/ingest/recipes/{rid}/schedule/pause    `pause_recipe_schedule`
 *   POST  /v1/investigations/{id}/ingest/recipes/{rid}/schedule/resume   `resume_recipe_schedule`
 *   POST  /v1/ingest/schedule-preview                                    `schedule_preview_route`
 *
 * It refuses as the real routes do, in their order (rule 15), which FastAPI fixes: the route's own `dependencies` in the order
 * listed (`require_right(SCHEDULE_PIPELINES)`, then `NoLoadingInACompositeCase`), then the handler's parameters as declared, then
 * the body, then the handler:
 *
 *  1. the right, `schedule_pipelines`: 403 `{"detail": "Missing right: schedule_pipelines"}`;
 *  2. the case's gate at the editor's level (`InvestigationEditorDep`): 404 `investigation_not_found`, or 403 in words for a
 *     viewer; then the composite and drawn refusals (409), as `publishConduit.ts` models them;
 *  3. the recipe's gate (`AuthorizedStudioRecipeDep`): 404 `studio_recipe_not_found`, alike for none and another unit's;
 *  4. the Source approver role (`require_studio_role`), whose right is `publish_pipelines` (`_STUDIO_ROLE_RIGHT`): 403 with the
 *     role's words;
 *  5. the body (`ScheduleUpdateInput`: three optional strings; FastAPI's 422 for anything else);
 *  6. the handler: a cron or a watch on a pipeline owned externally is 409 in words; then `validate_schedule` (the zone, five
 *     fields, no more often than every 15 minutes) and `validate_watch` refuse in words (422 `schedule_refused`, the exception
 *     handler's body); then the store refuses a pipeline that is not deployed (`studio_recipe_not_a_draft`, 409) and saves: the
 *     setter becomes the owner, and setting it resumes it (`studio_recipes.py` `update_schedule`).
 *
 * The preview has only the right, then the body (`cron` required), then `validate_schedule`, and answers `describe`'s words with
 * five runs. `validate_schedule`'s check of "more often than every 15 minutes" walks croniter's slots; this fake judges the
 * minute field alone (`*`, a step under 15, or a list with two minutes under 15 apart), which is every shape the tests send. Its
 * words are the real ones. Synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { CaseRow, Person } from "../support/fakeConduit.js";
import { COMPOSITE_CASE_WORDS, seedOf } from "./publishConduit.js";

export const EXTERNALLY_OWNED_WORDS = "the pipeline is owned externally: its orchestrator runs it; nobody sets both";
export const SOURCE_APPROVER_WORDS =
  "You may not deploy pipelines here. It is held by the Data Engineer or Super user role, or by a custom role an administrator gives it to; ask an administrator in Admin › Roles.";

/** Five runs the preview answers, in UTC: fixed, so a test can read them. */
export const PREVIEW_RUNS = ["2026-11-30T06:30:00Z", "2026-12-01T06:30:00Z", "2026-12-02T06:30:00Z", "2026-12-03T06:30:00Z", "2026-12-04T06:30:00Z"];

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** `scheduler.py` `describe`, word for word. */
export function describe(cron: string, timezone: string): string {
  const [minute = "", hour = "", day = "", month = "", weekday = ""] = cron.split(/\s+/);
  const digits = (s: string): boolean => /^\d+$/.test(s);
  let words: string | null = null;
  if (digits(minute) && hour === "*" && day === "*" && month === "*" && weekday === "*") {
    words = minute === "0" ? "every hour, on the hour" : `every hour at ${Number(minute)} past`;
  } else if (digits(minute) && digits(hour) && day === "*" && month === "*") {
    const at = `at ${String(Number(hour)).padStart(2, "0")}:${String(Number(minute)).padStart(2, "0")}`;
    if (weekday === "*") words = `every day ${at}`;
    else if (weekday === "1-5") words = `every weekday ${at}`;
    else if (digits(weekday) && Number(weekday) <= 7) words = `every ${DAYS[Number(weekday) % 7] as string} ${at}`;
  }
  return `${words ?? `on the cron schedule \`${cron}\``} (${timezone})`;
}

const knownZone = (zone: string): boolean => {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

/** `validate_schedule`'s refusal in its words, or null. */
export function scheduleRefusal(cron: string, timezone: string): string | null {
  if (!knownZone(timezone)) return `'${timezone}' is not a time zone (try Europe/London)`;
  const fields = cron.trim().split(/\s+/);
  const field = /^[\d*/,-]+$/;
  if (cron.trim() === "" || fields.length !== 5 || !fields.every((f) => field.test(f))) {
    return `'${cron}' is not a schedule: give five fields — minute, hour, day of month, month, day of week — such as \`0 6 * * 1-5\` for weekdays at 06:00`;
  }
  const minute = fields[0] as string;
  const step = /^\*\/(\d+)$/.exec(minute);
  const list = minute.split(",").map(Number);
  const close = list.length > 1 && list.sort((a, b) => a - b).some((m, i) => i > 0 && m - (list[i - 1] as number) < 15);
  if (minute === "*" || (step !== null && Number(step[1]) < 15) || close) return `'${cron}' would run more often than every 15 minutes; each run is a whole load`;
  return null;
}

/** `validate_watch`'s refusal in its words, or null. */
function watchRefusal(pattern: string, datasetId: string | null): string | null {
  if (datasetId === null) return "this pipeline belongs to no dataset, so it has no folder to watch; make it again in a case's dataset to watch one";
  if (pattern.trim() === "") return "give a filename pattern to watch for, such as *.csv";
  if (pattern.length > 200) return "a filename pattern may be at most 200 characters";
  if ([...pattern].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)) return "a filename pattern may not hold a control character";
  if (/[/\\:]/.test(pattern)) return "a filename pattern names files, with no folder: the folder watched is always the pipeline's own dataset's";
  if (pattern.startsWith(".")) return "a hidden file is never offered, so a pattern may not start with a dot";
  return null;
}

function bodyOf(body: string): Record<string, unknown> | null {
  if (body === "") return null;
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const notADict = { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary or object to extract fields from" }] };

/** The preview route: the right, the body, then `validate_schedule`. */
export function answerPreview(res: ServerResponse, method: string, body: string, has: (...rights: string[]) => boolean): boolean {
  if (method !== "POST") return false;
  if (!has("schedule_pipelines")) return json(res, 403, { detail: "Missing right: schedule_pipelines" });
  const sent = bodyOf(body);
  if (sent === null) return json(res, 422, notADict);
  if (typeof sent["cron"] !== "string") return json(res, 422, { detail: [{ type: "missing", loc: ["body", "cron"], msg: "Field required" }] });
  const zone = typeof sent["timezone"] === "string" ? sent["timezone"] : "Europe/London";
  const refused = scheduleRefusal(sent["cron"], zone);
  if (refused !== null) return json(res, 422, { error: "schedule_refused", detail: refused });
  return json(res, 200, { words: describe(sent["cron"], zone), next_runs: PREVIEW_RUNS });
}

export interface ScheduleAsked {
  method: string;
  caseId: string;
  recipeId: string;
  /** "" for the schedule, "pause" or "resume". */
  action: string;
  body: string;
  person: Person;
  has: (...rights: string[]) => boolean;
  visibleCase: (id: string) => CaseRow | undefined;
}

/** Answers a pipeline's three schedule routes in their order; false for a method none of them takes. */
export function answerSchedule(res: ServerResponse, asked: ScheduleAsked): boolean {
  const { method, action, person } = asked;
  if (!((method === "PATCH" && action === "") || (method === "POST" && (action === "pause" || action === "resume")))) return false;
  // 1. the right.
  if (!asked.has("schedule_pipelines")) return json(res, 403, { detail: "Missing right: schedule_pipelines" });
  // 2. the case's gate at the editor's level; the composite and drawn refusals.
  const opened = asked.visibleCase(asked.caseId);
  if (opened === undefined || (person.casesDenied ?? []).includes(opened.id)) return json(res, 404, { error: "investigation_not_found" });
  if (opened.level === "viewer") return json(res, 403, { detail: "editor access is needed on this case; this account has viewer" });
  if (person.datasetKind === "composite") return json(res, 409, { error: "composite_read_only", detail: COMPOSITE_CASE_WORDS });
  if (person.datasetKind === "drawn") {
    return json(res, 409, { error: "drawn_not_loaded", detail: "a drawn dataset is drawn on its board, not loaded: nothing is loaded or run into it, and it reaches another dataset by being merged into it" });
  }
  // 3. the recipe's gate.
  const found = seedOf(person).drafts.find((d) => d.recipe_id === asked.recipeId);
  if (found === undefined) return json(res, 404, { error: "studio_recipe_not_found" });
  // 4. the Source approver role.
  if (!asked.has("publish_pipelines")) return json(res, 403, { detail: SOURCE_APPROVER_WORDS });
  if (action !== "") {
    // Pause and resume take no body.
    found.schedule_paused = action === "pause";
    found.schedule_paused_reason = action === "pause" ? `paused by ${person.id ?? "analyst-1"}` : null;
    return json(res, 200, found);
  }
  // 5. the body.
  const sent = bodyOf(asked.body);
  if (sent === null) return json(res, 422, notADict);
  for (const key of ["schedule_cron", "schedule_watch", "schedule_timezone"]) {
    if (!(sent[key] === undefined || sent[key] === null || typeof sent[key] === "string")) {
      return json(res, 422, { detail: [{ type: "string_type", loc: ["body", key], msg: "Input should be a valid string" }] });
    }
  }
  const cron = (sent["schedule_cron"] as string | null | undefined) ?? null;
  const watch = (sent["schedule_watch"] as string | null | undefined) ?? null;
  const zone = (sent["schedule_timezone"] as string | null | undefined) ?? null;
  // 6. the handler.
  if ((cron || watch) && found.owned_externally_by) return json(res, 409, { detail: EXTERNALLY_OWNED_WORDS });
  if (cron !== null) {
    const refused = scheduleRefusal(cron, zone ?? "Europe/London");
    if (refused !== null) return json(res, 422, { error: "schedule_refused", detail: refused });
  }
  if (watch !== null) {
    const refused = watchRefusal(watch, found.dataset_id);
    if (refused !== null) return json(res, 422, { error: "schedule_refused", detail: refused });
  }
  if (found.status !== "published" && found.status !== "flagged") return json(res, 409, { error: "studio_recipe_not_a_draft" });
  found.schedule_cron = cron;
  found.schedule_watch = watch;
  found.schedule_timezone = zone;
  found.schedule_owner = person.id ?? "analyst-1";
  found.schedule_paused = false;
  found.schedule_paused_reason = null;
  return json(res, 200, found);
}
