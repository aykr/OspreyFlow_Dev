/**
 * A fixture Conduit for the timeline page (slice GG3c): a real HTTP server on a free port that RECORDS every call and REFUSES what the
 * real routes refuse (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic throughout (rule 9).
 *
 * The three routes it models (`services/api/app.py`, `histogram_route`, `case_events_list_route` and `case_event_holders_route`), in the
 * real order:
 *  - the router first, for anyone: a path it has not is 404 `{"detail": "Not Found"}`; a method the path does not serve is 405
 *    `{"detail": "Method Not Allowed"}` (the histogram and the events are POST alone, the holders GET alone). Every other path under
 *    `/v1/analytics` or a case is NOT modelled: 500, recorded, never a 404 the real router would not give;
 *  - then who the bearer is (FastAPI's `HTTPBearer`, a dependency): none is 401 `{"detail": "Not authenticated"}`; one it does not know
 *    is 401 with the resolver's own reason;
 *  - then the route-level right (`require_right(Right.INVESTIGATE)`, solved before the body is validated and before the case's gate):
 *    403 `{"detail": {"error": "right_required", "right": "investigate"}}`;
 *  - for the histogram, then the body (`HistogramRequest`): not JSON, no `filter.investigation_scope`, an unknown `bucketing`,
 *    `fixed_interval` without a positive `interval_seconds`, or `categorical` without a `field` is 422 with FastAPI's `detail` list (the
 *    model's validator). FC6 part 4: `categorical` by `edge_type` (a top-level event column, `_TOP_LEVEL_FIELDS`) is answered as the
 *    adapter answers it, one bucket a kind with `label` alone set, in label order (`GROUP BY label ORDER BY label`); any other field is
 *    not modelled (500, recorded);
 *  - then the case's gate at Viewer (`_case_event_filter` in the histogram's handler, `InvestigationViewerDep` for the holders): a case
 *    that does not exist, one of another unit and one the reader holds no level on are the same 404 `{"error": "investigation_not_found"}`;
 *  - then the count, **as the reader, of the case's own events alone** (`own_events_only` discards an `inherited` sent and nothing
 *    else: `node_ids`, `edge_types` and `event_ids` narrow as the adapter's `WHERE` does, and the fixture records each, so a page test can
 *    refuse one the page must not send): an event marked above the reader's clearance, or with an end above it, is neither counted nor
 *    listed (rule 3, in the adapter's query). Only periods that hold an event are sent, in order (`GROUP BY bucket ORDER BY bucket`), a
 *    fixed interval counted from the Unix epoch, the weekday-hour grid with Monday as weekday 0, and `total` their sum;
 *  - the events (FC6, `CaseEventPage`): the body as `EventListRequest` reads it (`offset` at least 0, `limit` 1 to 200, default 0 and 50),
 *    else 422; then the case's gate; then the events the count above would count, newest first (`ORDER BY occurred_at DESC, event_id
 *    DESC`), `limit` of them from `offset`, each with its two ends as `{id, label}`, and `total` all of them;
 *  - the holders: `has_events` true when the case has an event the reader may count; otherwise each other case the reader holds a level
 *    on, of their unit, that reads one of this case's datasets and has such an event, in the fixture's order of cases, with its name.
 * A test can make a read fail (`histogram_answer`, `events_answer`, `holders_answer`, `no_answer`).
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface Reader {
  token: string;
  unit: string;
  rights: string[];
  /** The reader's level on each case, by id: a case not named is one they hold no level on. */
  levels: Record<string, "viewer" | "editor" | "author">;
  /** The highest marking they may read (a number, for the fixture alone). */
  clearance: number;
}

export interface TimelineCase {
  id: string;
  name: string | null;
  owning_unit: string;
  datasets: string[];
  /** The case's own events: when each happened (UTC), and its marking (absent, every reader may count it). */
  events: TimelineEvent[];
}

/** One end of an event: an item, its name, and its marking (absent, every reader may read it). */
export interface EventEnd {
  id: string;
  label: string;
  marking?: number;
}

/** An event. Its id, kind and ends, when not given, are made from its place in the case's list (`eventOf`). */
export interface TimelineEvent {
  at: string;
  marking?: number;
  id?: string;
  edge_type?: string;
  source?: EventEnd;
  target?: EventEnd;
}

/** An event whole: what is not given, made from its place `i` in its case's list. */
export const eventOf = (e: TimelineEvent, i: number): Required<Omit<TimelineEvent, "marking">> & { marking: number } => ({
  at: e.at,
  marking: e.marking ?? 0,
  id: e.id ?? `ev-${String(i).padStart(4, "0")}`,
  edge_type: e.edge_type ?? "CALLED",
  source: e.source ?? { id: `n-from-${i}`, label: `Caller ${i}` },
  target: e.target ?? { id: `n-to-${i}`, label: `Number ${i}` },
});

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

export interface TimelineConduitOptions {
  readers: Reader[];
  cases: TimelineCase[];
  /** Answers the nth histogram call (from 0) with this, in place of the count; `asked` is the call's body as sent. */
  histogram_answer?: (n: number, asked: Record<string, unknown>) => Canned | undefined;
  /** Answers the nth events call (from 0) with this, in place of the page of events. */
  events_answer?: (n: number) => Canned | undefined;
  holders_answer?: Canned;
  /** That read's call is never answered. */
  no_answer?: "histogram" | "holders" | "events";
  /** FC6 S1: answers `GET /v1/me/rights` with this (`RightsResponse`: `{"rights": [...]}`); unset, that path is a 404 here. */
  rights_answer?: Canned;
}

export interface TimelineConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

export const NOT_FOUND_CASE = { error: "investigation_not_found" };
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";
export const RIGHT_REFUSAL = { detail: { error: "right_required", right: "investigate" } };
/** FastAPI's 422 for `fixed_interval` without `interval_seconds` (the model's own validator), its one detail's message. */
export const INTERVAL_REQUIRED = "Value error, interval_seconds is required for fixed_interval bucketing";
/** FastAPI's 422 for `categorical` without `field` (the same validator). */
export const FIELD_REQUIRED = "Value error, field is required for categorical bucketing";

export const HISTOGRAM = "/v1/analytics/histogram";
export const EVENTS = "/v1/analytics/events";
const HOLDERS = /^\/v1\/investigations\/([^/]+)\/events\/holders$/;

const BUCKETINGS = ["fixed_interval", "weekday_hour", "categorical"];

/** A moment as Pydantic sends a UTC `datetime`: ISO 8601 with `Z`. */
const iso = (ms: number): string => new Date(ms).toISOString().replace(".000Z", "Z");

/** The count the route sends for these events: only periods that hold one, in order, with the total their sum. */
export function histogramOf(events: readonly { at: string; edge_type?: string }[], body: { bucketing: string; interval_seconds?: number | null }): Record<string, unknown> {
  if (body.bucketing === "categorical") {
    // By `edge_type`, as the adapter's `GROUP BY label ORDER BY label` (a byte order, as DuckDB's default collation is for these names).
    const kinds = new Map<string, number>();
    for (const event of events) kinds.set(event.edge_type ?? "", (kinds.get(event.edge_type ?? "") ?? 0) + 1);
    const buckets = [...kinds.keys()].sort().map((label) => ({ start: null, end: null, weekday: null, hour: null, label, count: kinds.get(label) as number }));
    return { bucketing: "categorical", buckets, total: buckets.reduce((sum, b) => sum + b.count, 0) };
  }
  const counts = new Map<number, number>();
  for (const event of events) {
    const at = Date.parse(event.at);
    let key: number;
    if (body.bucketing === "weekday_hour") {
      const day = new Date(at).getUTCDay(); // 0 = Sunday here
      key = ((day + 6) % 7) * 24 + new Date(at).getUTCHours(); // 0 = Monday, as the route's
    } else {
      key = Math.floor(at / 1000 / (body.interval_seconds as number));
    }
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const keys = [...counts.keys()].sort((a, b) => a - b);
  const buckets = keys.map((key) => {
    const count = counts.get(key) as number;
    if (body.bucketing === "weekday_hour") return { start: null, end: null, weekday: Math.floor(key / 24), hour: key % 24, label: null, count };
    const seconds = body.interval_seconds as number;
    return { start: iso(key * seconds * 1000), end: iso((key + 1) * seconds * 1000), weekday: null, hour: null, label: null, count };
  });
  return { bucketing: body.bucketing, buckets, total: buckets.reduce((sum, b) => sum + b.count, 0) };
}

/** The page the events route sends for these events: newest first, then by id, `limit` from `offset`, the total all of them. Each end is
 * `{id, label}` alone, as `CaseEventEnd` sends it: the fixture's marking stays here. */
export function eventPageOf(events: readonly ReturnType<typeof eventOf>[], offset = 0, limit = 50): Record<string, unknown> {
  const ordered = [...events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  const end = (e: EventEnd): Record<string, unknown> => ({ id: e.id, label: e.label });
  return {
    total: ordered.length,
    events: ordered.slice(offset, offset + limit).map((e) => ({ event_id: e.id, edge_type: e.edge_type, occurred_at: iso(Date.parse(e.at)), source: end(e.source), target: end(e.target) })),
  };
}

const unprocessable = (msg: string, loc: (string | number)[]): Canned => ({ status: 422, body: { detail: [{ type: "value_error", loc, msg, input: null }] } });

export async function timelineConduit(options: TimelineConduitOptions): Promise<TimelineConduit> {
  const calls: Call[] = [];
  let histograms = 0;
  let eventReads = 0;
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    const parts: Buffer[] = [];
    req.on("data", (chunk: Buffer) => parts.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(parts).toString("utf8");
      calls.push({ method: req.method ?? "", url, headers: req.headers, body });
      answer(req, res, url, body);
    });
  });
  const answer = (req: IncomingMessage, res: ServerResponse, url: string, raw: string): void => {
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const path = url.split("?")[0] ?? "";
    const method = req.method ?? "";
    const holders = HOLDERS.exec(path);
    // FC6 S1: `GET /v1/me/rights` is answered only where a test gives its answer; otherwise it is a path this fixture does not serve
    // (a 404), as it always was, so the frame's places stay as every other case of this file pins them.
    if (path === "/v1/me/rights" && method === "GET" && options.rights_answer) return send(options.rights_answer.status, options.rights_answer.body);
    if (path !== HISTOGRAM && path !== EVENTS && !holders) {
      if (/^\/v1\/(?:analytics|investigations)(?:\/.*)?$/.test(path)) return send(500, { detail: "the fixture Conduit does not model this route" });
      return send(404, { detail: "Not Found" });
    }
    if ((path === HISTOGRAM || path === EVENTS) && method !== "POST") return send(405, { detail: "Method Not Allowed" });
    if (holders && method !== "GET") return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: UNKNOWN_BEARER });
    if (!reader.rights.includes("investigate")) return send(403, RIGHT_REFUSAL);
    const visible = (c: TimelineCase): boolean => c.owning_unit === reader.unit && reader.levels[c.id] !== undefined;
    // Rule 3, as the adapter's query: an event the reader may not read, or with an end they may not read, is neither counted nor listed.
    const readable = (e: ReturnType<typeof eventOf>): boolean =>
      e.marking <= reader.clearance && (e.source.marking ?? 0) <= reader.clearance && (e.target.marking ?? 0) <= reader.clearance;
    const counted = (c: TimelineCase): ReturnType<typeof eventOf>[] => c.events.map(eventOf).filter(readable);

    if (holders) {
      if (options.no_answer === "holders") return void req.socket.destroy();
      const found = options.cases.find((c) => c.id === decodeURIComponent(holders[1] as string));
      if (!found || !visible(found)) return send(404, NOT_FOUND_CASE);
      if (options.holders_answer) return send(options.holders_answer.status, options.holders_answer.body);
      if (counted(found).length > 0) return send(200, { has_events: true, held_by: [] });
      const held_by = options.cases
        .filter((c) => c.id !== found.id && visible(c) && c.datasets.some((d) => found.datasets.includes(d)) && counted(c).length > 0)
        .map((c) => ({ investigation_id: c.id, name: c.name }));
      return send(200, { has_events: false, held_by });
    }

    // The body, as `HistogramRequest` or `EventListRequest` reads it.
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0], msg: "JSON decode error", input: {} }] });
    }
    type Filter = { investigation_scope?: unknown; window?: unknown; node_ids?: unknown; edge_types?: unknown; event_ids?: unknown };
    const b = body as { filter?: Filter; bucketing?: unknown; interval_seconds?: unknown; field?: unknown; offset?: unknown; limit?: unknown };
    if (typeof b !== "object" || b === null || typeof b.filter !== "object" || b.filter === null || typeof b.filter.investigation_scope !== "string") {
      const refused = unprocessable("Field required", ["body", "filter", "investigation_scope"]);
      return send(refused.status, refused.body);
    }
    const isEvents = path === EVENTS;
    const bucketing = b.bucketing ?? "fixed_interval";
    const interval = b.interval_seconds ?? null;
    let offset = 0;
    let limit = 50;
    if (isEvents) {
      // `EventListRequest`: `offset` an integer at least 0, `limit` one from 1 to 200.
      const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
      if (b.offset !== undefined && (!whole(b.offset) || b.offset < 0)) {
        const refused = unprocessable("Input should be greater than or equal to 0", ["body", "offset"]);
        return send(refused.status, refused.body);
      }
      if (b.limit !== undefined && (!whole(b.limit) || b.limit < 1 || b.limit > 200)) {
        const refused = unprocessable("Input should be greater than or equal to 1 and less than or equal to 200", ["body", "limit"]);
        return send(refused.status, refused.body);
      }
      offset = (b.offset as number | undefined) ?? 0;
      limit = (b.limit as number | undefined) ?? 50;
    } else {
      if (typeof bucketing !== "string" || !BUCKETINGS.includes(bucketing)) {
        const refused = unprocessable("Input should be 'fixed_interval', 'weekday_hour' or 'categorical'", ["body", "bucketing"]);
        return send(refused.status, refused.body);
      }
      if (interval !== null && (typeof interval !== "number" || !Number.isInteger(interval) || interval <= 0)) {
        const refused = unprocessable("Input should be greater than 0", ["body", "interval_seconds"]);
        return send(refused.status, refused.body);
      }
      if (bucketing === "fixed_interval" && interval === null) {
        const refused = unprocessable(INTERVAL_REQUIRED, ["body"]);
        return send(refused.status, refused.body);
      }
      if (bucketing === "categorical" && (b.field === undefined || b.field === null)) {
        const refused = unprocessable(FIELD_REQUIRED, ["body"]);
        return send(refused.status, refused.body);
      }
      if (bucketing === "categorical" && b.field !== "edge_type") return send(500, { detail: "the fixture Conduit does not model this field" });
    }
    // The narrowings `EventFilter` has as lists of text: absent is none; anything but a list of text is refused.
    const listOf = (name: "node_ids" | "edge_types" | "event_ids"): string[] | Canned => {
      const v = (b.filter as Filter)[name];
      if (v === undefined) return [];
      if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) return unprocessable("Input should be a valid list", ["body", "filter", name]);
      return v as string[];
    };
    const nodeIds = listOf("node_ids");
    const edgeTypes = listOf("edge_types");
    const eventIds = listOf("event_ids");
    if (!Array.isArray(nodeIds)) return send(nodeIds.status, nodeIds.body);
    if (!Array.isArray(edgeTypes)) return send(edgeTypes.status, edgeTypes.body);
    if (!Array.isArray(eventIds)) return send(eventIds.status, eventIds.body);
    const nodes: string[] = nodeIds;
    const kinds: string[] = edgeTypes;
    const ids: string[] = eventIds;
    // The window (slice GG3h), as `Interval` reads it: absent or null is no window; else `valid_from` a date-time and `valid_to` one or
    // null. The model checks no order, so a reversed window is not refused here either: it counts nothing.
    const win = b.filter.window;
    const isTime = (v: unknown): boolean => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v));
    let inWindow = (_at: string): boolean => true;
    if (win !== undefined && win !== null) {
      const w = win as { valid_from?: unknown; valid_to?: unknown };
      if (typeof win !== "object" || !isTime(w.valid_from) || !(w.valid_to === undefined || w.valid_to === null || isTime(w.valid_to))) {
        const refused = unprocessable("Input should be a valid datetime", ["body", "filter", "window"]);
        return send(refused.status, refused.body);
      }
      const from = Date.parse(w.valid_from as string);
      const to = typeof w.valid_to === "string" ? Date.parse(w.valid_to) : Number.POSITIVE_INFINITY;
      inWindow = (at) => Date.parse(at) >= from && Date.parse(at) < to;
    }
    // Each narrowing in the adapter's `WHERE`: an empty list does not restrict.
    const kept = (e: ReturnType<typeof eventOf>): boolean =>
      inWindow(e.at) &&
      (nodes.length === 0 || nodes.includes(e.source.id) || nodes.includes(e.target.id)) &&
      (kinds.length === 0 || kinds.includes(e.edge_type)) &&
      (ids.length === 0 || ids.includes(e.id));
    // The case's gate, in the handler.
    const found = options.cases.find((c) => c.id === b.filter?.investigation_scope);
    if (!found || !visible(found)) return send(404, NOT_FOUND_CASE);
    if (isEvents) {
      const n = eventReads;
      eventReads += 1;
      if (options.no_answer === "events") return void req.socket.destroy();
      const canned = options.events_answer?.(n);
      if (canned) return send(canned.status, canned.body);
      return send(200, eventPageOf(counted(found).filter(kept), offset, limit));
    }
    const n = histograms;
    histograms += 1;
    if (options.no_answer === "histogram") return void req.socket.destroy();
    const canned = options.histogram_answer?.(n, b as Record<string, unknown>);
    if (canned) return send(canned.status, canned.body);
    send(200, histogramOf(counted(found).filter(kept), { bucketing: bucketing as string, interval_seconds: interval as number | null }));
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
