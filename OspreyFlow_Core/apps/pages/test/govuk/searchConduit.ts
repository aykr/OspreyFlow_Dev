/**
 * A fixture Conduit for the case search page (slice GG3a): a real HTTP server on a free port that RECORDS every call and REFUSES what
 * the real route refuses (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic throughout (rule 9).
 *
 * What it refuses, in the real route's order (`services/api/app.py`, `search_route`):
 *  - the router first, for anyone, on the DECODED path (an encoded slash is a slash to the real server's router): a path it has not is
 *    404 `{"detail": "Not Found"}`; the search path with another method is 405 `{"detail": "Method Not Allowed"}`. Every other path
 *    under `/v1` is NOT modelled: 500, recorded, never a 404 the real router would not give;
 *  - then who the bearer is: none is 401 `{"detail": "Not authenticated"}`; one it does not know is 401 with a resolver's reason;
 *  - then the route-level right (`require_right(Right.INVESTIGATE)`): 403 `{"detail": {"error": "right_required", "right": ...}}`;
 *  - then the case's gate (`InvestigationViewerDep`): a case that does not exist, one of another unit and one the reader holds no level
 *    on are the same 404 `{"error": "investigation_not_found"}`. The route needs the lowest level, so no level is too low for it; a test
 *    gives the 403 of `_authorized_at` as a canned answer (`answer`);
 *  - then the body, as `SearchPageRequest` refuses it: FastAPI's 422 list, in the shapes measured against the real model on
 *    26 November 2026 (`string_too_short`, `string_too_long`, `greater_than_equal`, `less_than_equal`, `int_parsing`,
 *    `date_from_datetime_parsing`, `too_long`);
 *  - then the service's own refusals (`search_service._check`), a 422 whose detail is one string: a dataset outside the case, a page
 *    deeper than `MAX_DEPTH`, a date filter that ends before it starts. `tests/glass_trees/test_govuk_search_scenario.py` holds these
 *    words and the depth to the service's source, and the longest query and the most datasets to the model's.
 *
 * What it answers: `SearchPageResponse`, **filtered for the reader before anything is counted** (rule 3, as the route's adapters do):
 * a record above the reader's clearance is in no result, node, count, group, offered filter or `more`. With `fallback`, the shape of
 * `_from_graph`: `limited` with its reason, `counts_exact` false, every dataset of the case offered with no count, and no dates.
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export const MAX_DEPTH = 1000;
export const MAX_QUERY_CHARS = 200;
export const MAX_DATASETS = 200;
export const NOT_A_DATASET = "not a dataset of this case: ";
export const TOO_DEEP = `results are listed ${MAX_DEPTH} deep at most; narrow the search to see further`;
export const DATES_BACKWARDS = "the date filter ends before it starts";
export const LIMITED_REASON = "Search is limited to exact identifiers: this deployment has no search index.";
export const NOT_FOUND_CASE = { error: "investigation_not_found" };
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";
export const rightRefusal = (right: string): unknown => ({ detail: { error: "right_required", right } });

export type Level = "viewer" | "editor" | "author";

export interface Reader {
  token: string;
  unit: string;
  rights: string[];
  levels: Record<string, Level>;
  /** The highest marking the reader may see: 0 PUBLIC, 1 OFFICIAL, 2 SECRET. */
  clearance: number;
}

export interface FixtureNode {
  id: string;
  type: string;
  properties: Record<string, unknown>;
}

/** One result as the store holds it: its records (the first is the result's own best), and what the search says of the match. */
export interface Hit {
  records: FixtureNode[];
  type: string;
  band: string;
  why: string;
  field: string | null;
  passage?: { text: string; match: boolean }[];
  date: string | null;
  datasets: string[];
  clearance: number;
  /** The words that find it. */
  terms: string[];
}

export interface SearchCase {
  id: string;
  owning_unit: string;
  /** The datasets the case reads that the route can name (`names`). */
  datasets: { id: string; name: string }[];
  /** Datasets the case reads that the route names nowhere (the case's own analyst layer is not offered). */
  unnamed?: string[];
  hits: Hit[];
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

export interface SearchConduitOptions {
  readers: Reader[];
  cases: SearchCase[];
  /** No index: today's exact search answers, and says so. */
  fallback?: boolean;
  /** The index's counts are not exact. */
  inexact?: boolean;
  answer?: Canned;
  no_answer?: boolean;
  /** GG2f1b: the add-by-ids route's answer in place of its own (after the gates and the body), and the node ids it added. */
  add_answer?: Canned;
  added?: string[];
}

export interface SearchConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

const WHEN = "2026-01-01T00:00:00Z";

/** A `Node` as the route sends it: every field of the model. */
export const nodeBody = (node: FixtureNode, datasets: string[]): Record<string, unknown> => ({
  id: node.id,
  type: node.type,
  properties: node.properties,
  provenance: { state: "asserted", sources: [{ document_id: "files/synthetic.csv", locator: "row 1", excerpt_hash: "f".repeat(64) }], first_seen: WHEN },
  handling: { classification: "OFFICIAL", handling_code: "P", originator: "fixture-unit", owning_unit: "fixture-unit" },
  resolution: { cluster_id: null },
  audit: { created_at: WHEN, created_by: "loader-fixture", revision: 1 },
  datasets,
});

const groupLabel = (type: string): string => (type === "Person" ? "People" : `${type}s`);

interface Asked {
  query: string;
  group: string | null;
  datasets: string[];
  from: string | null;
  to: string | null;
  page: number;
  size: number;
}

/** What `SearchPageResponse` answers `reader` for `asked` over `found`. */
export function answerFor(found: SearchCase, reader: Reader, asked: Asked, options: { fallback?: boolean; inexact?: boolean } = {}): Record<string, unknown> {
  const readable = found.hits.filter(
    (hit) =>
      hit.clearance <= reader.clearance &&
      hit.terms.some((term) => term.toLowerCase().includes(asked.query.toLowerCase())) &&
      (asked.datasets.length === 0 || hit.datasets.some((d) => asked.datasets.includes(d))) &&
      // The fallback applies no date filter and says so.
      (options.fallback === true || ((asked.from === null || (hit.date !== null && hit.date >= asked.from)) && (asked.to === null || (hit.date !== null && hit.date <= asked.to)))),
  );
  const counts = new Map<string, number>();
  for (const hit of readable) counts.set(hit.type, (counts.get(hit.type) ?? 0) + 1);
  const grouped = asked.group === null ? readable : readable.filter((hit) => hit.type === asked.group);
  const start = (asked.page - 1) * asked.size;
  const page = grouped.slice(start, start + asked.size);
  const days = readable.flatMap((hit) => (hit.date === null ? [] : [hit.date])).sort();
  let reason: string | null = null;
  if (options.fallback === true) reason = LIMITED_REASON + (asked.from !== null || asked.to !== null ? " The date filter is not applied." : "");
  return {
    query: asked.query,
    source: options.fallback === true ? "fallback" : "index",
    limited: options.fallback === true,
    limited_reason: reason,
    total: [...counts.values()].reduce((sum, n) => sum + n, 0),
    counts_exact: options.fallback !== true && options.inexact !== true,
    groups: [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([key, count]) => ({ key, label: groupLabel(key), count })),
    filters: {
      datasets:
        options.fallback === true
          ? found.datasets.map((d) => ({ id: d.id, name: d.name, count: null }))
          : found.datasets.flatMap((d) => {
              const count = readable.filter((hit) => hit.datasets.includes(d.id)).length;
              return count > 0 ? [{ id: d.id, name: d.name, count }] : [];
            }),
      dates: options.fallback === true ? null : { earliest: days[0] ?? null, latest: days[days.length - 1] ?? null },
    },
    page: asked.page,
    page_size: asked.size,
    more: grouped.length > start + asked.size,
    results: page.map((hit) => ({
      node_ids: hit.records.map((record) => record.id),
      type: hit.type,
      match: { band: hit.band, why: hit.why, field: hit.field },
      passage: hit.passage ?? [],
      date: hit.date,
      datasets: hit.datasets,
      is_document: hit.type === "Document",
    })),
    nodes: page.flatMap((hit) => hit.records.map((record) => nodeBody(record, hit.datasets))),
  };
}

const invalid = (type: string, loc: (string | number)[], msg: string, input: unknown, ctx?: Record<string, unknown>): Canned => ({
  status: 422,
  body: { detail: [{ type, loc: ["body", ...loc], msg, input, ...(ctx ? { ctx } : {}) }] },
});

const isDay = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

/** The body as `SearchPageRequest` reads it: what was asked, or the refusal. */
export function readRequest(body: unknown): Asked | Canned {
  if (typeof body !== "object" || body === null) return invalid("model_attributes_type", [], "Input should be a valid dictionary", body);
  const b = body as Record<string, unknown>;
  const query = b["query"];
  if (typeof query !== "string") return invalid("string_type", ["query"], "Input should be a valid string", query);
  const length = [...query].length;
  if (length < 1) return invalid("string_too_short", ["query"], "String should have at least 1 character", query, { min_length: 1 });
  if (length > MAX_QUERY_CHARS) return invalid("string_too_long", ["query"], `String should have at most ${MAX_QUERY_CHARS} characters`, query, { max_length: MAX_QUERY_CHARS });
  const group = b["group"] ?? null;
  if (group !== null && typeof group !== "string") return invalid("string_type", ["group"], "Input should be a valid string", group);
  if (group !== null && [...group].length > 100) return invalid("string_too_long", ["group"], "String should have at most 100 characters", group, { max_length: 100 });
  const filters = (b["filters"] ?? {}) as Record<string, unknown>;
  const datasets = (filters["datasets"] ?? []) as string[];
  if (datasets.length > MAX_DATASETS) return invalid("too_long", ["filters", "datasets"], `List should have at most ${MAX_DATASETS} items after validation, not ${datasets.length}`, datasets);
  for (const key of ["date_from", "date_to"]) {
    const value = filters[key];
    if (value !== undefined && value !== null && (typeof value !== "string" || !isDay(value))) {
      return invalid("date_from_datetime_parsing", ["filters", key], "Input should be a valid date or datetime, input is too short", value, { error: "input is too short" });
    }
  }
  const page = b["page"] ?? 1;
  const number = typeof page === "number" ? page : typeof page === "string" && /^\s*-?\d+\s*$/.test(page) ? Number(page) : Number.NaN;
  if (!Number.isInteger(number)) return invalid("int_parsing", ["page"], "Input should be a valid integer, unable to parse string as an integer", page);
  if (number < 1) return invalid("greater_than_equal", ["page"], "Input should be greater than or equal to 1", page, { ge: 1 });
  const size = (b["page_size"] ?? b["limit"] ?? 20) as number;
  if (size < 1) return invalid("greater_than_equal", ["page_size"], "Input should be greater than or equal to 1", size, { ge: 1 });
  if (size > 50) return invalid("less_than_equal", ["page_size"], "Input should be less than or equal to 50", size, { le: 50 });
  return { query, group, datasets, from: (filters["date_from"] ?? null) as string | null, to: (filters["date_to"] ?? null) as string | null, page: number, size };
}

/** `search_service._check`: a caller's mistake, said in one string. */
function serviceRefusal(found: SearchCase, asked: Asked): string | undefined {
  const mine = [...found.datasets.map((d) => d.id), ...(found.unnamed ?? [])];
  const outside = asked.datasets.filter((d) => !mine.includes(d)).sort();
  if (outside.length > 0) return `${NOT_A_DATASET}${outside.join(", ")}`;
  if (asked.page * asked.size > MAX_DEPTH) return TOO_DEEP;
  if (asked.from !== null && asked.to !== null && asked.from > asked.to) return DATES_BACKWARDS;
  return undefined;
}

export async function searchConduit(options: SearchConduitOptions): Promise<SearchConduit> {
  const calls: Call[] = [];
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      calls.push({ method: req.method ?? "", url, headers: req.headers, body });
      answer(req, res, url, body);
    });
  });
  const answer = (req: IncomingMessage, res: ServerResponse, url: string, text: string): void => {
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      if (typeof body === "string") {
        res.setHeader("Content-Type", "text/plain");
        res.end(body);
        return;
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const path = decodeURIComponent(url.split("?")[0] ?? "");
    // GG2f1b: the case list (the reader's level on each case, as GR1a reads it) and `add_by_ids_route`, as the real routes refuse.
    const bearerOf = (): Reader | number => {
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      if (token === undefined) return 401;
      return options.readers.find((r) => r.token === token) ?? 401;
    };
    if (path === "/v1/investigations") {
      if (req.method !== "GET") return send(500, { detail: "the fixture Conduit does not model this route" });
      const reader = bearerOf();
      if (typeof reader === "number") return send(401, { detail: "Not authenticated" });
      const listed = options.cases.filter((c) => c.owning_unit === reader.unit && reader.levels[c.id] !== undefined);
      return send(200, listed.map((c) => ({ id: c.id, name: c.id, level: reader.levels[c.id], created_at: WHEN, created_by: "acct-fixture", domains: [], tab_hidden: false, datasets: [], dataset_ids: [] })));
    }
    const adding = /^\/v1\/investigations\/([^/]+)\/working-set\/add-by-ids$/.exec(path);
    if (adding) {
      if (req.method !== "POST") return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (typeof reader === "number") return send(401, { detail: "Not authenticated" });
      // `require_right(INVESTIGATE)`, then `InvestigationEditorDep` (a Viewer's 403 after the case's 404), then the body: a plain
      // `BaseModel`, so a key it has not is dropped, never refused.
      if (!reader.rights.includes("investigate")) return send(403, rightRefusal("investigate"));
      const found = options.cases.find((c) => c.id === adding[1]);
      if (!found || found.owning_unit !== reader.unit || reader.levels[found.id] === undefined) return send(404, NOT_FOUND_CASE);
      if (reader.levels[found.id] === "viewer") return send(403, { detail: "editor access is needed on this case; this account has viewer" });
      let given: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(text);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
        given = parsed as Record<string, unknown>;
      } catch {
        return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary or object to extract fields from" }] });
      }
      const ids = given["node_ids"] ?? [];
      const links = given["link_ids"] ?? [];
      if (!Array.isArray(ids) || !ids.every((i) => typeof i === "string") || !Array.isArray(links)) return send(422, { detail: [{ type: "list_type", loc: ["body", "node_ids"], msg: "Input should be a valid list" }] });
      if (options.add_answer) return send(options.add_answer.status, options.add_answer.body);
      // Each id read for the reader: one they may see is added; any other (hidden, or none such) is counted, never named.
      const seen = new Map(found.hits.filter((h) => h.clearance <= reader.clearance).flatMap((h) => h.records.map((r) => [r.id, { record: r, datasets: h.datasets }] as const)));
      const shown = (ids as string[]).filter((id) => seen.has(id));
      options.added?.push(...shown);
      return send(200, {
        outcome: { delta: { op: "add", nodes: shown.map((id) => nodeBody((seen.get(id) as { record: FixtureNode }).record, (seen.get(id) as { datasets: string[] }).datasets)), edges: [] }, links_among: "not_asked" },
        not_shown: (ids as string[]).length - shown.length,
      });
    }
    const match = /^\/v1\/investigations\/([^/]+)\/search$/.exec(path);
    if (!match) {
      if (path.startsWith("/v1/")) return send(500, { detail: "the fixture Conduit does not model this route" });
      return send(404, { detail: "Not Found" });
    }
    if (req.method !== "POST") return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: UNKNOWN_BEARER });
    if (!reader.rights.includes("investigate")) return send(403, rightRefusal("investigate"));
    const found = options.cases.find((c) => c.id === match[1]);
    if (!found || found.owning_unit !== reader.unit || reader.levels[found.id] === undefined) return send(404, NOT_FOUND_CASE);
    let parsed: unknown;
    try {
      if (!(req.headers["content-type"] ?? "").startsWith("application/json")) throw new Error("not JSON");
      parsed = JSON.parse(text);
    } catch {
      return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0], msg: "JSON decode error", input: {} }] });
    }
    const asked = readRequest(parsed);
    if ("status" in asked) return send(asked.status, asked.body);
    const refusal = serviceRefusal(found, asked);
    if (refusal !== undefined) return send(422, { detail: refusal });
    if (options.no_answer === true) return void req.socket.destroy();
    if (options.answer) return send(options.answer.status, options.answer.body);
    send(200, answerFor(found, reader, asked, options));
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
