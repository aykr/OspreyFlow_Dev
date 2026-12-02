/**
 * A fixture Conduit for the Explore and Find connections pages (slice GG4g): a real HTTP server on a free port that RECORDS every call
 * and REFUSES what the real routes refuse (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic
 * throughout (rule 9): suppliers, depots, orders and deliveries.
 *
 * The routes it models (`services/api/app.py`: the six Explore reads, `get_investigation`, `suggest_route` and `connections_route`), in
 * the real order:
 *  - the router first, for anyone: a path it has not is 404 `{"detail": "Not Found"}`; a method the path does not serve is 405
 *    `{"detail": "Method Not Allowed"}` (the Explore reads are GET alone, suggest and connections POST alone). Every other path under a
 *    case (the starter questions and their run among them) is NOT modelled: 500, recorded, so a page that asks it fails loudly;
 *  - then who the bearer is (FastAPI's `HTTPBearer`): none is 401 `{"detail": "Not authenticated"}`; one it does not know is 401;
 *  - then the route-level right (`require_right(Right.INVESTIGATE)`, a route dependency, solved first; `get_investigation` has none): 403
 *    `{"detail": {"error": "right_required", "right": "investigate"}}`;
 *  - then the case's gate at Viewer (`InvestigationViewerDep`, an endpoint dependency, which FastAPI runs before it raises the query's
 *    or the body's validation errors): a case that does not exist, one of another unit and one the reader holds no level on are the
 *    same 404 `{"error": "investigation_not_found"}`;
 *  - then the query or the body: `limit` outside 1 to 50, a negative `offset`, an `entity_type` or `edge_type` over 100 characters
 *    (the Explore reads); a `query` under 2 characters, a `limit` outside 1 to 25, an unknown `mode` (suggest); a missing `source` or
 *    `target`, a `degree` outside 1 to 8, or the same node twice (`ConnectionsRequest`'s own validator, its words) is 422 with
 *    FastAPI's `detail` list;
 *  - for the pathfinder (`paths_route`, slice GG4g2), the body `PathRequest`: a missing `source` or `target`, a `max_hops` outside 1 to 8
 *    or a `k` outside 1 to 10 is 422; the answer is the `k` shortest simple routes of at most `max_hops` links through what the reader
 *    may see, shortest first (ties by their links' ids), a bare list; an end the reader may not see and one that does not exist answer
 *    alike, `[]`, as the adapter's `PathBuilder` injects access on the source, each step and each vertex;
 *  - then the answer, **as the reader**: a node or a link marked above their clearance is in no count, ranking, degree, suggestion or
 *    route (rule 3), a link counts only when both its ends can be seen, rankings are most first, ties by id, with `total` and
 *    `offset`, and Find connections is ADR-116's: with no `degree`, the fewest links from 1 to 6 that join the two through what the
 *    reader may see, at most 10 routes and `more` beyond; with one, the routes of exactly that many; a hidden end and an unknown one
 *    answer alike (`degree: null`, `searched_to: 6`).
 * A test can replace any one route's answer (`answers`) or leave it unanswered (`no_answer`).
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server } from "node:http";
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

export interface FixtureNode {
  id: string;
  type: string;
  properties: Record<string, unknown>;
  marking?: number;
}

export interface FixtureEdge {
  id: string;
  type: string;
  source: string;
  target: string;
  occurrences: number;
  marking?: number;
}

export interface FixtureDay {
  start: string;
  count: number;
  marking?: number;
}

export interface ExploreCase {
  id: string;
  name: string;
  owning_unit: string;
  nodes: FixtureNode[];
  edges: FixtureEdge[];
  days?: FixtureDay[];
  /** Batch 2 (REQ-035): the starter questions that suit the case, as `GET …/explore/starter-questions` sends them; none unless given. */
  starters?: { id: string; question: string }[];
  /** The groups' answer, as the route sends it (or its 409); the fixture does not compute communities. */
  groups?: Canned;
  /** What's new, as the route sends it but with each entry's node by id: the fixture drops an entry whose node the reader may not see
   * and counts what is left. */
  news?: {
    loads: Record<string, unknown>[];
    loads_total: number;
    confirmed: { node: string; confirmed_at: string; confirmed_by: string }[];
    marked: { node: string; marked_at: string; marked_by: string; reason: string }[];
  };
  computed_at?: string | null;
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

export type RouteName = "paths" | "case" | "counts" | "most-connected" | "busiest-links" | "busiest-days" | "groups" | "whats-new" | "suggest" | "connections" | "starter-questions";

export interface ExploreConduitOptions {
  readers: Reader[];
  cases: ExploreCase[];
  /** Answers a route with this in place of its own answer (after the gates), the nth call of it (from 0) when a function. */
  answers?: Partial<Record<RouteName, Canned | ((n: number) => Canned | undefined)>>;
  /** This route's call is never answered. */
  no_answer?: RouteName;
}

export interface ExploreConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

export const NOT_FOUND_CASE = { error: "investigation_not_found" };
export const RIGHT_REFUSAL = { detail: { error: "right_required", right: "investigate" } };
export const SAME_NODE = "Value error, From and To are the same node; choose two different ones";
export const EXPLORE_MAX_PAGE = 50;
export const CONNECTIONS_DEFAULT_REACH = 6;
export const CONNECTIONS_CEILING = 8;
export const CONNECTIONS_SHOWN = 10;

const EXPLORE = /^\/v1\/investigations\/([^/]+)\/explore\/([^/]+)$/;
const CASE_POST = /^\/v1\/investigations\/([^/]+)\/(suggest|connections|paths)$/;
const ONE_CASE = /^\/v1\/investigations\/([^/]+)$/;
const READS = new Set(["counts", "most-connected", "busiest-links", "busiest-days", "groups", "whats-new", "starter-questions"]);

const unprocessable = (msg: string, loc: (string | number)[]): Canned => ({ status: 422, body: { detail: [{ type: "value_error", loc, msg, input: null }] } });

/** A node as the route sends one (`schemas.domain.Node`, its wire fields). */
export function wireNode(node: FixtureNode): Record<string, unknown> {
  return {
    id: node.id,
    type: node.type,
    properties: node.properties,
    provenance: { state: "asserted", sources: [], last_confirmed: null },
    handling: { classification: "OFFICIAL", caveats: [] },
    resolution: { state: "unresolved" },
    audit: { created_by: "acct-fixture", created_at: "2026-01-05T09:00:00Z" },
    datasets: ["ds-fixture"],
  };
}

/** A link as the route sends one (`schemas.domain.Edge`, its wire fields). */
export function wireEdge(edge: FixtureEdge): Record<string, unknown> {
  return {
    id: edge.id,
    type: edge.type,
    source: edge.source,
    target: edge.target,
    properties: {},
    interval: null,
    occurrences: edge.occurrences,
    weight: 0,
    basis: null,
    provenance: { state: "asserted", sources: [], last_confirmed: null },
    handling: { classification: "OFFICIAL", caveats: [] },
    audit: { created_by: "acct-fixture", created_at: "2026-01-05T09:00:00Z" },
    datasets: ["ds-fixture"],
  };
}

const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

interface Seen {
  nodes: Map<string, FixtureNode>;
  edges: FixtureEdge[];
  /** Each seen node's links, of every type, and the seen links most first: kept, since a case's graph does not change in a run. */
  degree: Map<string, number>;
  busiest: FixtureEdge[];
}

/** What the reader may see of a case: its nodes within their clearance, and its links within it whose ends both are. Counted once a
 * case and clearance (the fixture's cases are not changed once it starts), so a test of many renders is not slowed by the counting. */
const SEEN = new WeakMap<ExploreCase, Map<number, Seen>>();
function visible(c: ExploreCase, clearance: number): Seen {
  const held = SEEN.get(c)?.get(clearance);
  if (held) return held;
  const nodes = new Map(c.nodes.filter((n) => (n.marking ?? 0) <= clearance).map((n) => [n.id, n]));
  const edges = c.edges.filter((e) => (e.marking ?? 0) <= clearance && nodes.has(e.source) && nodes.has(e.target));
  const degree = new Map<string, number>();
  for (const e of edges) for (const end of [e.source, e.target]) degree.set(end, (degree.get(end) ?? 0) + 1);
  const busiest = [...edges].sort((a, b) => b.occurrences - a.occurrences || byId(a, b));
  const seen = { nodes, edges, degree, busiest };
  SEEN.set(c, (SEEN.get(c) ?? new Map<number, Seen>()).set(clearance, seen));
  return seen;
}

/** The simple routes of exactly `length` links from `source` to `target` through what is seen, in a stable order (by the ids of their
 * links), as the store walks them; at most `most`, and whether there are more. */
export function routesAt(seen: { nodes: Map<string, FixtureNode>; edges: FixtureEdge[] }, source: string, target: string, length: number, most: number): { paths: { nodes: string[]; edges: string[] }[]; more: boolean } {
  const found: { nodes: string[]; edges: string[] }[] = [];
  if (!seen.nodes.has(source) || !seen.nodes.has(target)) return { paths: [], more: false };
  const around = new Map<string, FixtureEdge[]>();
  for (const e of [...seen.edges].sort(byId)) {
    around.set(e.source, [...(around.get(e.source) ?? []), e]);
    around.set(e.target, [...(around.get(e.target) ?? []), e]);
  }
  const walk = (at: string, nodes: string[], edges: string[]): boolean => {
    if (edges.length === length) {
      if (at === target) found.push({ nodes: [...nodes], edges: [...edges] });
      return found.length > most;
    }
    for (const e of around.get(at) ?? []) {
      const next = e.source === at ? e.target : e.source;
      if (nodes.includes(next)) continue;
      if (next === target && edges.length + 1 !== length) continue;
      if (walk(next, [...nodes, next], [...edges, e.id])) return true;
    }
    return false;
  };
  walk(source, [source], []);
  return { paths: found.slice(0, most), more: found.length > most };
}

/** The simple routes of at most `most` links from `source` to `target` through what is seen, shortest first, ties by their links' ids. */
export function routesUpTo(seen: { nodes: Map<string, FixtureNode>; edges: FixtureEdge[] }, source: string, target: string, most: number): { nodes: string[]; edges: string[] }[] {
  const all: { nodes: string[]; edges: string[] }[] = [];
  for (let length = 1; length <= most; length += 1) all.push(...routesAt(seen, source, target, length, 10_000).paths);
  return all.sort((a, b) => a.edges.length - b.edges.length || (a.edges.join(",") < b.edges.join(",") ? -1 : a.edges.join(",") > b.edges.join(",") ? 1 : 0));
}

export async function exploreConduit(options: ExploreConduitOptions): Promise<ExploreConduit> {
  const calls: Call[] = [];
  const counted = new Map<RouteName, number>();
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    const parts: Buffer[] = [];
    req.on("data", (chunk: Buffer) => parts.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(parts).toString("utf8");
      calls.push({ method: req.method ?? "", url, headers: req.headers, body: raw });
      const answer = respond(req.method ?? "", url, req.headers, raw);
      if (answer === undefined) return; // never answered
      res.statusCode = answer.status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(answer.body));
    });
  });

  const respond = (method: string, url: string, headers: IncomingHttpHeaders, raw: string): Canned | undefined => {
    const [path, search = ""] = url.split("?") as [string, string?];
    // Batch 2 (REQ-065): the reader's own rights, as the real route answers them (`GET /v1/me/rights`, signed in, no level), for the
    // Inspector's neighbourhood risk and the frame's places.
    if (path === "/v1/me/rights") {
      if (method !== "GET") return { status: 405, body: { detail: "Method Not Allowed" } };
      const bearer = headers.authorization;
      const who = bearer?.startsWith("Bearer ") ? options.readers.find((r) => r.token === bearer.slice("Bearer ".length)) : undefined;
      if (!who) return { status: 401, body: { detail: "Not authenticated" } };
      return { status: 200, body: { rights: [...who.rights].sort() } };
    }
    // Batch 2 (REQ-035): the reader's own cases and their level on each (`GET /v1/investigations`), never another unit's.
    if (path === "/v1/investigations") {
      if (method !== "GET") return { status: 500, body: { detail: "the fixture Conduit does not model this route" } };
      const bearer = headers.authorization;
      const who = bearer?.startsWith("Bearer ") ? options.readers.find((r) => r.token === bearer.slice("Bearer ".length)) : undefined;
      if (!who) return { status: 401, body: { detail: "Not authenticated" } };
      const listed = options.cases.filter((c) => c.owning_unit === who.unit && who.levels[c.id] !== undefined).map((c) => ({ id: c.id, name: c.name, level: who.levels[c.id] }));
      return { status: 200, body: listed };
    }
    const explore = EXPLORE.exec(path);
    const posted = CASE_POST.exec(path);
    let route: RouteName;
    let caseId: string;
    if (explore && READS.has(explore[2] as string)) {
      if (method !== "GET") return { status: 405, body: { detail: "Method Not Allowed" } };
      route = explore[2] as RouteName;
      caseId = decodeURIComponent(explore[1] as string);
    } else if (ONE_CASE.test(path)) {
      // `get_investigation`: the case at Viewer, and no route-level right (`app.py`, `@app.get("/v1/investigations/{investigation_id}")`).
      if (method !== "GET") return { status: 500, body: { detail: "the fixture Conduit does not model this route" } };
      route = "case";
      caseId = decodeURIComponent((ONE_CASE.exec(path) as RegExpExecArray)[1] as string);
    } else if (posted) {
      if (method !== "POST") return { status: 405, body: { detail: "Method Not Allowed" } };
      route = posted[2] as RouteName;
      caseId = decodeURIComponent(posted[1] as string);
    } else if (/^\/v1\/investigations(?:\/.*)?$/.test(path)) {
      return { status: 500, body: { detail: "the fixture Conduit does not model this route" } };
    } else {
      return { status: 404, body: { detail: "Not Found" } };
    }

    const auth = headers.authorization;
    if (!auth || !auth.startsWith("Bearer ")) return { status: 401, body: { detail: "Not authenticated" } };
    const reader = options.readers.find((r) => r.token === auth.slice("Bearer ".length));
    if (!reader) return { status: 401, body: { detail: "token is missing required claim: subject ('sub')" } };
    if (route !== "case" && !reader.rights.includes("investigate")) return { status: 403, body: RIGHT_REFUSAL };
    const theCase = options.cases.find((c) => c.id === caseId);
    if (!theCase || theCase.owning_unit !== reader.unit || reader.levels[caseId] === undefined) return { status: 404, body: NOT_FOUND_CASE };

    if (options.no_answer === route) return undefined;
    const n = counted.get(route) ?? 0;
    counted.set(route, n + 1);
    const canned = options.answers?.[route];
    const replaced = typeof canned === "function" ? canned(n) : canned;

    const query = new URLSearchParams(search);
    const seen = visible(theCase, reader.clearance);
    const computed_at = theCase.computed_at === undefined ? "2026-03-04T09:05:00Z" : theCase.computed_at;

    // The query's own validation (FastAPI's `Query(ge=…, le=…)`), after the gates.
    const intOf = (name: string, fallback: number, low: number, high: number): number | Canned => {
      const value = query.get(name);
      if (value === null) return fallback;
      const n2 = Number(value);
      if (!/^-?\d+$/.test(value) || n2 < low || n2 > high) return unprocessable(`Input should be between ${low} and ${high}`, ["query", name]);
      return n2;
    };
    const page = (): { limit: number; offset: number } | Canned => {
      const limit = intOf("limit", 10, 1, EXPLORE_MAX_PAGE);
      if (typeof limit !== "number") return limit;
      const offset = intOf("offset", 0, 0, Number.MAX_SAFE_INTEGER);
      if (typeof offset !== "number") return offset;
      for (const name of ["entity_type", "edge_type", "node_id"]) if ((query.get(name) ?? "").length > (name === "node_id" ? 200 : 100)) return unprocessable("String should have at most 100 characters", ["query", name]);
      return { limit, offset };
    };

    if (route === "case") {
      if (replaced) return replaced;
      return { status: 200, body: { id: theCase.id, name: theCase.name, owning_unit: theCase.owning_unit, created_at: "2026-01-05T09:00:00Z", created_by: "acct-fixture", domains: [], datasets: ["ds-fixture"] } };
    }
    if (route === "counts") {
      if (replaced) return replaced;
      const nodes: Record<string, number> = {};
      const edges: Record<string, number> = {};
      for (const node of seen.nodes.values()) nodes[node.type] = (nodes[node.type] ?? 0) + 1;
      for (const edge of seen.edges) edges[edge.type] = (edges[edge.type] ?? 0) + 1;
      return { status: 200, body: { nodes, edges, computed_at } };
    }
    if (route === "most-connected") {
      const p = page();
      if ("status" in p) return p;
      if (replaced) return replaced;
      const degree = seen.degree;
      const type = query.get("entity_type");
      const ranked = [...seen.nodes.values()]
        .filter((node) => type === null || node.type === type)
        .map((node) => ({ node, degree: degree.get(node.id) ?? 0 }))
        .sort((a, b) => b.degree - a.degree || byId(a.node, b.node));
      return { status: 200, body: { nodes: ranked.slice(p.offset, p.offset + p.limit).map((r) => ({ node: wireNode(r.node), degree: r.degree })), total: ranked.length, offset: p.offset, computed_at } };
    }
    if (route === "busiest-links") {
      const p = page();
      if ("status" in p) return p;
      if (replaced) return replaced;
      const ranked = seen.busiest;
      const links = ranked.slice(p.offset, p.offset + p.limit).map((e) => ({ edge: wireEdge(e), source: wireNode(seen.nodes.get(e.source) as FixtureNode), target: wireNode(seen.nodes.get(e.target) as FixtureNode) }));
      return { status: 200, body: { links, total: ranked.length, offset: p.offset, computed_at } };
    }
    if (route === "busiest-days") {
      const p = page();
      if ("status" in p) return p;
      if (replaced) return replaced;
      const ranked = (theCase.days ?? []).filter((d) => (d.marking ?? 0) <= reader.clearance).sort((a, b) => b.count - a.count || (a.start < b.start ? -1 : 1));
      const days = ranked.slice(p.offset, p.offset + p.limit).map((d) => ({ start: d.start, end: new Date(Date.parse(d.start) + 86_400_000).toISOString().replace(".000Z", "Z"), count: d.count }));
      return { status: 200, body: { days, total: ranked.length, offset: p.offset, computed_at } };
    }
    if (route === "groups") {
      if (replaced) return replaced;
      return theCase.groups ?? { status: 200, body: { groups: [], total_groups: 0, not_shown_groups: 0, bridges: [], total_bridges: 0, computed_at } };
    }
    if (route === "starter-questions") {
      if (replaced) return replaced;
      const offered = theCase.starters ?? [];
      // `StarterQuestions`: the first few and how many suit the case in all; each question's pattern as the route sends one.
      const questions = offered.slice(0, 5).map((q) => ({ id: q.id, question: q.question, pattern: { nodes: [], edges: [], limit: 1000 } }));
      return { status: 200, body: { questions, total: offered.length } };
    }
    if (route === "whats-new") {
      if (replaced) return replaced;
      const news = theCase.news ?? { loads: [], loads_total: 0, confirmed: [], marked: [] };
      const confirmed = news.confirmed.filter((c) => seen.nodes.has(c.node)).map((c) => ({ ...c, node: wireNode(seen.nodes.get(c.node) as FixtureNode) }));
      const marked = news.marked.filter((m) => seen.nodes.has(m.node)).map((m) => ({ ...m, node: wireNode(seen.nodes.get(m.node) as FixtureNode) }));
      return { status: 200, body: { loads: news.loads, loads_total: news.loads_total, confirmed, confirmed_total: confirmed.length, marked, marked_total: marked.length, computed_at } };
    }

    // The two POST routes: the body, after the gates.
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return unprocessable("Input should be a valid dictionary", ["body"]);
      body = parsed as Record<string, unknown>;
    } catch {
      return unprocessable("JSON decode error", ["body"]);
    }
    if (route === "suggest") {
      const text = body["query"];
      if (typeof text !== "string" || text.length < 2) return unprocessable("String should have at least 2 characters", ["body", "query"]);
      const limit = body["limit"] ?? 10;
      if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 25) return unprocessable("Input should be between 1 and 25", ["body", "limit"]);
      const mode = body["mode"] ?? "starts_with";
      if (mode !== "starts_with" && mode !== "contains" && mode !== "exact") return unprocessable("Input should be 'starts_with', 'contains' or 'exact'", ["body", "mode"]);
      if (replaced) return replaced;
      const fold = body["ignore_case"] === true ? (s: string): string => s.toLowerCase() : (s: string): string => s;
      const wanted = fold(text);
      const matches = [...seen.nodes.values()].sort(byId).filter((node) => {
        const name = fold(String(node.properties["name"] ?? ""));
        return mode === "contains" ? name.includes(wanted) : mode === "exact" ? name === wanted : name.startsWith(wanted);
      });
      return { status: 200, body: { nodes: matches.slice(0, limit).map(wireNode), more: matches.length > limit, source: "graph", limited: mode === "starts_with", limited_why: mode === "starts_with" ? "no_index" : null } };
    }
    if (route === "paths") {
      const from = body["source"];
      const to = body["target"];
      if (typeof from !== "string") return unprocessable("Field required", ["body", "source"]);
      if (typeof to !== "string") return unprocessable("Field required", ["body", "target"]);
      const hops = body["max_hops"] ?? 6;
      if (typeof hops !== "number" || !Number.isInteger(hops) || hops < 1 || hops > 8) return unprocessable("Input should be less than or equal to 8", ["body", "max_hops"]);
      const k = body["k"] ?? 1;
      if (typeof k !== "number" || !Number.isInteger(k) || k < 1 || k > 10) return unprocessable("Input should be less than or equal to 10", ["body", "k"]);
      if (replaced) return replaced;
      const found = routesUpTo(seen, from, to, hops).slice(0, k);
      return {
        status: 200,
        body: found.map((r) => ({
          nodes: r.nodes.map((id) => wireNode(seen.nodes.get(id) as FixtureNode)),
          edges: r.edges.map((id) => wireEdge(seen.edges.find((e) => e.id === id) as FixtureEdge)),
          length: r.edges.length,
        })),
      };
    }
    // connections
    const source = body["source"];
    const target = body["target"];
    if (typeof source !== "string") return unprocessable("Field required", ["body", "source"]);
    if (typeof target !== "string") return unprocessable("Field required", ["body", "target"]);
    const degree = body["degree"] ?? null;
    if (degree !== null && (typeof degree !== "number" || !Number.isInteger(degree) || degree < 1 || degree > CONNECTIONS_CEILING)) return unprocessable(`Input should be less than or equal to ${CONNECTIONS_CEILING}`, ["body", "degree"]);
    if (source === target) return unprocessable(SAME_NODE, ["body"]);
    if (replaced) return replaced;
    const hydrate = (route2: { nodes: string[]; edges: string[] }): Record<string, unknown> => ({
      nodes: route2.nodes.map((id) => wireNode(seen.nodes.get(id) as FixtureNode)),
      edges: route2.edges.map((id) => wireEdge(seen.edges.find((e) => e.id === id) as FixtureEdge)),
      length: route2.edges.length,
    });
    const at = (length: number) => {
      const found = routesAt(seen, source, target, length, CONNECTIONS_SHOWN);
      return { degree: length, paths: found.paths.map(hydrate), more: found.more, searched_to: length };
    };
    if (degree !== null) return { status: 200, body: at(degree as number) };
    for (let length = 1; length <= CONNECTIONS_DEFAULT_REACH; length += 1) {
      const found = at(length);
      if (found.paths.length > 0) return { status: 200, body: found };
    }
    return { status: 200, body: { degree: null, paths: [], more: false, searched_to: CONNECTIONS_DEFAULT_REACH } };
  };

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
