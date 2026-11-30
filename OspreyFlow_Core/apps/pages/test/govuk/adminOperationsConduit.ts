/**
 * A fixture Conduit for Admin › Operations (slice AD3l): a real HTTP server on a free port that RECORDS every call and REFUSES what the
 * real routes refuse (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic throughout (rule 9).
 *
 * What it refuses, as `services/api/app.py` does, in the router's order:
 *  - a path it has not is 404 `{"detail": "Not Found"}`; a method a path does not serve is 405 `{"detail": "Method Not Allowed"}`;
 *  - no `Authorization: Bearer`, or a bearer it does not know, is 401 `{"detail": "Not authenticated"}`;
 *  - every Operations route is behind `require_right(Right.OPERATE_SCHEDULES)`: a person without it is 403
 *    `{"detail": {"error": "right_required", "right": "operate_schedules"}}`. `GET /v1/me/rights` takes the principal alone;
 *  - `GET /v1/admin/operations/runs` takes `days`, an integer from 1 to 90 (`Query(ge=1, le=90)`, 7 when left out): anything else is a
 *    422 in FastAPI's words;
 *  - `GET /v1/admin/schedules/{id}/runs` for a recipe that is not scheduled is 404 `{"detail": {"error": "schedule_not_found"}}`
 *    (`_scheduled_recipe`).
 * What it sends, as the route models do: `OperationsAgeing`, `OperationsRollup`, `list[AdminSchedule]`, `list[ScheduleRunView]`.
 * The writes (slice AD3m taught it their answers, and their refusals in the route's order):
 *  - `POST …/schedules/{id}/pause` (`PauseScheduleInput`, an optional `reason` of at most 500), `…/resume` and `…/run`, and
 *    `PUT …/schedules/{id}` (`ChangeScheduleInput`: `cron` required, `timezone`), each behind `operate_schedules`; an unscheduled
 *    recipe is 404 `schedule_not_found`; resume, run and change of a composite's schedule are 409 `composite_read_only`; a run the
 *    owner may not make is 409 `run_refused` with its words; a cron that is not five fields, runs more often than every 15 minutes,
 *    or a zone that is not one, is 422 `schedule_refused` with its words (`services/api/scheduler.py`). Each answers `AdminSchedule`.
 *    A pause's reason is the Conduit's own words, `paused by <the principal's id>`, as the real route writes it;
 *  - `PUT …/operations/quotas/{scope}/{key}` behind `administer_system` and then `operate_schedules` (that order), `RunQuotaInput`
 *    with `extra="forbid"`; a scope other than dataset or unit is 422; no quota store is 503 "run quotas are not available";
 *  - `PUT /v1/admin/settings/promotion-alert-days` behind `operate_schedules`, `PromotionAlertSetting` with `extra="forbid"`, 1 to 90.
 * A test can replace any read's answer (`answers`), cut a read's connection (`no_answer`), or change the world.
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export const OPERATE_SCHEDULES = "operate_schedules";
export const REFUSAL = { detail: { error: "right_required", right: OPERATE_SCHEDULES } };

export interface Reader {
  token: string;
  rights: string[];
}

export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}

export interface Canned {
  status: number;
  body: unknown;
}

/** The reads, by name: what a test may replace or cut. */
export type ReadName = "rights" | "ageing" | "runs" | "schedules" | "schedule_runs";

export interface OperationsConduitOptions {
  readers: Reader[];
  ageing?: Record<string, unknown>;
  rollup?: (days: number) => Record<string, unknown>;
  schedules?: Record<string, unknown>[];
  /** Each scheduled recipe's runs, newest first, as the route sends them (at most 50: the ledger's own limit). */
  runs?: Record<string, Record<string, unknown>[]>;
  answers?: Partial<Record<ReadName, Canned>>;
  no_answer?: ReadName[];
  /** Schedules whose dataset is a composite: resume, run and change are refused (409 `composite_read_only`). */
  composite?: string[];
  /** A run the schedule's owner may not make: its words (409 `run_refused`). */
  run_refused?: Record<string, string>;
  /** No quota store: a quota's save is 503. */
  quotas_unavailable?: boolean;
}

export const ADMINISTER_SYSTEM = "administer_system";
/** The principal's id the real pause route writes into the reason: the page must never show it. */
export const PAUSER_ID = "p-0000-synthetic-pauser";

export interface OperationsConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

// ------------------------------------------------------------------------------------------------ the world's shapes

export function ageingBody(over: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    alert_after_days: 5,
    rules: [{ what: "A promotion waiting for review", after_days: 5, then: "Its reviewers and the administrators are alerted." }],
    waiting: [
      { promotion_id: "pr-harbour", load_id: "load-harbour", dataset_id: "harbour-extract", dataset_name: "Harbour extract (synthetic)", proposed_by_name: "Proposer Synthetic", proposed_at: "2026-11-20T09:00:00Z", age_days: 8, overdue: true },
      { promotion_id: "pr-ferry", load_id: "load-ferry", dataset_id: "ferry-extract", dataset_name: "Ferry extract (synthetic)", proposed_by_name: "Another Proposer", proposed_at: "2026-11-27T09:00:00Z", age_days: 1, overdue: false },
    ],
    promotions_recorded: true,
    ...over,
  };
}

export function rollupBody(days: number, over: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    days,
    rows: [
      { day: "2026-11-27", pipeline_id: "pl-harbour", pipeline_label: "Harbour nightly", dataset_id: "harbour-extract", unit: "unit-north", trigger: "schedule", runs: 3, succeeded: 2, refused: 0, failed: 1, wall_ms: 4500, rows_read: 1200, rows_staged: null, graph_writes: 340, withheld: false },
      { day: "2026-11-26", pipeline_id: "pl-ferry", pipeline_label: "Ferry hourly", dataset_id: "ferry-extract", unit: "unit-north", trigger: "watch", runs: 1, succeeded: 1, refused: 0, failed: 0, wall_ms: 900, rows_read: null, rows_staged: null, graph_writes: null, withheld: true },
    ],
    scheduler: { skipped: 1, missed: 0, refused: [{ reason: "the dataset's quota was reached", count: 2 }], paused: [{ pipeline_id: "pl-moor", pipeline_label: "Moorland weekly", reason: "paused for upkeep" }], running_now: 0 },
    external: [{ run_id: "run-ext", pipeline_label: "Harbour nightly", service_identity: "orchestrator-synthetic", ran_as_name: "Runner Synthetic", started_at: "2026-11-27T03:00:00Z", outcome: "succeeded", wall_ms: 1200, withheld: false }],
    quotas: [{ scope: "dataset", key: "harbour-extract", runs_per_day: 40, alert_at_share: 0.75 }],
    alerts: [{ scope: "dataset", key: "harbour-extract", day: "2026-11-27", words: "Harbour extract reached three quarters of its runs" }],
    units: ["unit-north"],
    ...over,
  };
}

export function runView(n: number, over: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  const day = String(1 + (n % 28)).padStart(2, "0");
  return {
    run_id: `run-${n}`,
    trigger: "schedule",
    slot: `2026-10-${day}T06:00:00Z`,
    started_at: `2026-10-${day}T06:00:05Z`,
    finished_at: `2026-10-${day}T06:01:00Z`,
    outcome: "succeeded",
    run_as: "owner-synthetic",
    withheld: false,
    rows_read: 10,
    nodes_created: 2,
    nodes_referenced: 1,
    edges_created: 1,
    rows_rejected: 0,
    rows_held: 0,
    load_id: `load-${n}`,
    failure: null,
    file: null,
    metering: null,
    ...over,
  };
}

export function scheduleBody(over: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    recipe_id: "pl-harbour",
    label: "Harbour nightly",
    case_id: "case-estuary",
    cron: "0 6 * * 1-5",
    watch: null,
    timezone: "Europe/London",
    schedule: "every weekday at 06:00 (Europe/London)",
    owner: "Owner Synthetic",
    next_run: "2026-11-30T06:00:00Z",
    paused: false,
    paused_reason: null,
    flagged: false,
    last_run: runView(1),
    ...over,
  };
}

// ------------------------------------------------------------------------------------------------ the server

const WRITES: [RegExp, string][] = [
  [/^\/v1\/admin\/operations\/quotas\/[^/]+\/[^/]+$/, "PUT"],
  [/^\/v1\/admin\/settings\/promotion-alert-days$/, "PUT"],
  [/^\/v1\/admin\/schedules\/[^/]+\/(?:pause|run|resume)$/, "POST"],
];

export async function operationsConduit(options: OperationsConduitOptions): Promise<OperationsConduit> {
  // The schedules are the fixture's state, as the real Conduit's are: a pause, a resume or a change is seen by the next read (catch-up,
  // 29 November 2026; before, every read sent the schedules as first given, so a page read after a write showed nothing had changed).
  const schedules: Record<string, unknown>[] = (options.schedules ?? [scheduleBody()]).map((s) => ({ ...s }));
  const calls: Call[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      calls.push({ method: req.method ?? "", url: req.url ?? "/", headers: req.headers, body });
      answer(req, res);
    });
  });
  const answer = (req: IncomingMessage, res: ServerResponse): void => {
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const url = new URL(req.url ?? "/", "http://fixture");
    const path = url.pathname;
    const method = req.method ?? "";
    // The router first: the path's read, or its write, or neither.
    const runsOf = /^\/v1\/admin\/schedules\/([^/]+)\/runs$/.exec(path);
    let read: ReadName | undefined;
    if (path === "/v1/me/rights") read = "rights";
    else if (path === "/v1/admin/operations/ageing") read = "ageing";
    else if (path === "/v1/admin/operations/runs") read = "runs";
    else if (path === "/v1/admin/schedules") read = "schedules";
    else if (runsOf) read = "schedule_runs";
    const write = WRITES.find(([pattern]) => pattern.test(path));
    const scheduleItself = /^\/v1\/admin\/schedules\/[^/]+$/.test(path);
    if (!read && !write && !scheduleItself) return send(404, { detail: "Not Found" });
    const allowed = read ? ["GET"] : write ? [write[1]] : ["PUT"];
    if (!allowed.includes(method)) return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" });
    // A quota's route asks for administer_system first, then operate_schedules (its dependencies' order).
    if (/^\/v1\/admin\/operations\/quotas\//.test(path) && !reader.rights.includes(ADMINISTER_SYSTEM)) {
      return send(403, { detail: { error: "right_required", right: ADMINISTER_SYSTEM } });
    }
    if (read !== "rights" && !reader.rights.includes(OPERATE_SCHEDULES)) return send(403, REFUSAL);
    if (!read) return writeAnswer(path, send);
    if (read === "runs") {
      const raw = url.searchParams.getAll("days");
      const days = raw.length === 0 ? 7 : Number(raw[raw.length - 1]);
      if (raw.length > 0 && (!/^-?\d+$/.test(raw[raw.length - 1] as string) || days < 1 || days > 90)) {
        return send(422, { detail: [{ type: "less_than_equal", loc: ["query", "days"], msg: "Input should be a valid integer from 1 to 90", input: raw[raw.length - 1] }] });
      }
      if ((options.no_answer ?? []).includes(read)) return void req.socket.destroy();
      const canned = options.answers?.[read];
      return send(canned?.status ?? 200, canned ? canned.body : (options.rollup ?? rollupBody)(days));
    }
    if (read === "schedule_runs") {
      const id = decodeURIComponent((runsOf as RegExpExecArray)[1] as string);
      const listed = schedules.some((s) => s["recipe_id"] === id);
      if (!listed) return send(404, { detail: { error: "schedule_not_found" } });
    }
    if ((options.no_answer ?? []).includes(read)) return void req.socket.destroy();
    const canned = options.answers?.[read];
    if (canned) return send(canned.status, canned.body);
    if (read === "rights") return send(200, { rights: [...reader.rights].sort() });
    if (read === "ageing") return send(200, options.ageing ?? ageingBody());
    if (read === "schedules") return send(200, schedules);
    const id = decodeURIComponent((runsOf as RegExpExecArray)[1] as string);
    return send(200, options.runs?.[id] ?? [runView(1), runView(2, { outcome: "failed", rows_read: null, failure: "the source could not be read" })]);
  };
  const writeAnswer = (path: string, send: (status: number, body: unknown) => void): void => {
    const call = calls[calls.length - 1] as Call;
    let body: unknown = undefined;
    if (call.body !== "") {
      try {
        body = JSON.parse(call.body);
      } catch {
        return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0], msg: "JSON decode error" }] });
      }
    }
    const fields = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : undefined;
    const forbidExtra = (allowed: string[]): unknown[] =>
      Object.keys(fields ?? {}).filter((k) => !allowed.includes(k)).map((k) => ({ type: "extra_forbidden", loc: ["body", k], msg: "Extra inputs are not permitted" }));
    const quota = /^\/v1\/admin\/operations\/quotas\/([^/]+)\/([^/]+)$/.exec(path);
    if (quota) {
      const scope = decodeURIComponent(quota[1] as string);
      if (scope !== "dataset" && scope !== "unit") return send(422, { detail: [{ type: "enum", loc: ["path", "scope"], msg: "Input should be 'dataset' or 'unit'" }] });
      if (!fields) return send(422, { detail: [{ type: "missing", loc: ["body"], msg: "Field required" }] });
      const extra = forbidExtra(["runs_per_day", "alert_at_share"]);
      if (extra.length > 0) return send(422, { detail: extra });
      const runs = fields["runs_per_day"] ?? null;
      const share = fields["alert_at_share"] ?? 0.8;
      if (runs !== null && (typeof runs !== "number" || !Number.isInteger(runs) || runs < 1 || runs > 100_000)) return send(422, { detail: [{ type: "int", loc: ["body", "runs_per_day"] }] });
      if (typeof share !== "number" || share <= 0 || share >= 1) return send(422, { detail: [{ type: "float", loc: ["body", "alert_at_share"] }] });
      if (options.quotas_unavailable === true) return send(503, { detail: "run quotas are not available" });
      return send(200, { scope, key: decodeURIComponent(quota[2] as string), runs_per_day: runs, alert_at_share: share });
    }
    if (path === "/v1/admin/settings/promotion-alert-days") {
      if (!fields) return send(422, { detail: [{ type: "missing", loc: ["body"], msg: "Field required" }] });
      const extra = forbidExtra(["alert_after_days"]);
      if (extra.length > 0) return send(422, { detail: extra });
      const n = fields["alert_after_days"] ?? 3;
      if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 90) return send(422, { detail: [{ type: "int", loc: ["body", "alert_after_days"] }] });
      return send(200, { alert_after_days: n });
    }
    const schedule = /^\/v1\/admin\/schedules\/([^/]+?)(?:\/(pause|run|resume))?$/.exec(path) as RegExpExecArray;
    const id = decodeURIComponent(schedule[1] as string);
    const verb = schedule[2] ?? "change";
    const found = schedules.find((s) => s["recipe_id"] === id);
    if (!found) return send(404, { detail: { error: "schedule_not_found" } });
    if (verb !== "pause" && (options.composite ?? []).includes(id)) {
      return send(409, { error: "composite_read_only", detail: "A composite dataset is read-only for now; nothing was written." });
    }
    if (verb === "pause") {
      if (fields === undefined && body !== undefined) return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"] }] });
      const reason = fields?.["reason"];
      if (reason !== undefined && reason !== null && (typeof reason !== "string" || reason.length > 500)) return send(422, { detail: [{ type: "string_too_long", loc: ["body", "reason"] }] });
      const words = "paused by " + PAUSER_ID + (typeof reason === "string" && reason.trim() ? ": " + reason.trim() : "");
      Object.assign(found, { paused: true, paused_reason: words, next_run: null });
      return send(200, found);
    }
    if (verb === "resume") {
      Object.assign(found, { paused: false, paused_reason: null });
      return send(200, found);
    }
    if (verb === "run") {
      const refusedWords = options.run_refused?.[id];
      if (refusedWords !== undefined) return send(409, { error: "run_refused", detail: refusedWords });
      return send(200, found);
    }
    // The change: `cron` required, then the scheduler's own check (`validate_schedule`).
    if (!fields || typeof fields["cron"] !== "string") return send(422, { detail: [{ type: "missing", loc: ["body", "cron"], msg: "Field required" }] });
    const cron = fields["cron"];
    const zone = typeof fields["timezone"] === "string" && fields["timezone"] !== "" ? fields["timezone"] : "Europe/London";
    if (!["Europe/London", "UTC", "Europe/Paris"].includes(zone)) return send(422, { error: "schedule_refused", detail: "'" + zone + "' is not a time zone (try Europe/London)" });
    const parts = cron.trim().split(/\s+/);
    if (cron.trim() === "" || parts.length !== 5) {
      return send(422, { error: "schedule_refused", detail: "'" + cron + "' is not a schedule: give five fields — minute, hour, day of month, month, day of week — such as `0 6 * * 1-5` for weekdays at 06:00" });
    }
    if (parts[0] === "*" || /^\*\/(?:[1-9]|1[0-4])$/.test(parts[0] as string)) {
      return send(422, { error: "schedule_refused", detail: "'" + cron + "' would run more often than every 15 minutes; each run is a whole load" });
    }
    Object.assign(found, { cron, timezone: zone, schedule: cron + " (" + zone + ")" });
    return send(200, found);
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
