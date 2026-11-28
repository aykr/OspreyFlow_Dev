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
 * What it sends, as the route models do: `OperationsAgeing`, `OperationsRollup`, `list[AdminSchedule]`, `list[ScheduleRunView]`. The
 * writes (`PUT …/quotas/{scope}/{key}`, `PUT …/promotion-alert`, the schedules' pause, run, resume and change) are served paths whose
 * success is NOT modelled: a 500, and the call recorded, so that a later write slice must teach it the real answers.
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
}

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
    if (read !== "rights" && !reader.rights.includes(OPERATE_SCHEDULES)) return send(403, REFUSAL);
    if (!read) return send(500, { detail: "the fixture Conduit does not model a successful write" });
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
      const listed = (options.schedules ?? [scheduleBody()]).some((s) => s["recipe_id"] === id);
      if (!listed) return send(404, { detail: { error: "schedule_not_found" } });
    }
    if ((options.no_answer ?? []).includes(read)) return void req.socket.destroy();
    const canned = options.answers?.[read];
    if (canned) return send(canned.status, canned.body);
    if (read === "rights") return send(200, { rights: [...reader.rights].sort() });
    if (read === "ageing") return send(200, options.ageing ?? ageingBody());
    if (read === "schedules") return send(200, options.schedules ?? [scheduleBody()]);
    const id = decodeURIComponent((runsOf as RegExpExecArray)[1] as string);
    return send(200, options.runs?.[id] ?? [runView(1), runView(2, { outcome: "failed", rows_read: null, failure: "the source could not be read" })]);
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
