/**
 * A fixture Conduit for the query builder page (slice GG4i1): a real HTTP server on a free port that RECORDS every call, with its body,
 * and REFUSES what the real routes refuse (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic
 * throughout (rule 9): depots, suppliers and orders.
 *
 * **It chooses nothing of its own.** What it sends (the case's read, the reader's cases, the ontology, a count, a run, a find, an add)
 * is `patternsWorld.json`'s `answers`, each keyed by the reader and what was asked (a pattern is known by its whole body, so a pattern
 * the world never asked is not modelled: 500), and each refusal's status and body its `refusals`. The developer repository's
 * `tests/glass_trees/test_govuk_patterns_scenario.py` runs the real routes in process over the same world's graph and holds every answer
 * and refusal here to them, and `ROLE_RIGHTS` to the real `rights_for`. So it counts, matches and finds as the principal (an item above
 * the reader's clearance is in no answer of theirs) and refuses as the routes do, in their order. The saved patterns are kept as
 * `PatternStore` keeps them: the caller's own, the latest version of each, another's id and a missing one the same 404; the page test
 * holds what it lists and saves to the world's answers.
 *
 * What it refuses, in the real routes' order (`services/api/app.py`):
 *  - the router first, on the DECODED path: it models `GET /v1/me/rights`, `GET /v1/investigations`, `GET /v1/investigations/{id}`,
 *    `GET /v1/ontology`, `POST .../patterns/preview`, `POST .../patterns/run`, `POST .../patterns/save`, `GET .../patterns`,
 *    `GET .../patterns/{pattern_id}`, `POST .../search`, `POST .../working-set/add-by-ids` and (slice GA1f) `POST .../patterns/ask`.
 *    Another method on one of them is 405; any job read and every other path under a case is NOT modelled: 500, recorded; any other
 *    path is 404;
 *  - then who the bearer is: none is 401 `{"detail": "Not authenticated"}`; one it does not know is 401 with the resolver's reason;
 *  - then the route's right, `investigate`, for every route under a case but the case's own read and the ask; for the ask (slice GA1f)
 *    `ask_model` alone: 403 `right_required`, before the case's gate, so no such case is not told apart from nothing without the right;
 *  - then the case's gate: no such case, another unit and no level are one 404; then the level: the save and the add are Editor, and a
 *    Viewer is the gate's 403 `{"detail": "editor needed"}`;
 *  - then the body: a node of more than 3 conditions, a find of no words or more than 200 characters (FastAPI's 422);
 *  - then the route's own: a condition the ontology refuses (422 `pattern_condition_refused`, by the first refused, nodes in order and
 *    properties by name, as `check_pattern_conditions`); an open second root (the adapter's bare `ValueError`: a 500); another's pattern
 *    id or a missing one (404 `pattern_not_found`); the add past the cap (409 `limit_exceeded`, when the test says the cap is reached).
 * The ask (slice GA1f), as `POST .../patterns/ask` refuses, in its order, after the right and the case (a Viewer may ask): a key the body
 * does not take (`extra="forbid"`, such as `_csrf`), an empty question, more than 1,000 characters (counted by code point, as the route
 * counts) and spaces alone are its 422s; then the world's answer for that question (`asks`): a `PatternProposal` for the reader, or the
 * typed `could_not_express` the real route made of the model's fixed answer. A selection or an engine sent, or a question the world never
 * asked, is not modelled: 500. `slow` holds a route's answer back for a while, so a test can see the page wait for it.
 * A test can make any route fail or change its answer (`answers_over`, and `no_answer` for a route), say which items the Vault no longer
 * holds (`gone`, for the add), or count what it was asked (`calls`).
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { fromPatternQuery, unpinnedSecondaryRoots } from "@ospreyflow/glass-shared";

export type Json = Record<string, unknown>;
export type Level = "viewer" | "editor" | "author";

export interface WorldReader {
  id: string;
  unit: string;
  clearance: string;
  roles: string[];
  level: Level | null;
}

export interface Canned {
  status: number;
  body: unknown;
}

export interface WirePattern {
  nodes: { var: string; entity_type?: string | null; node_id?: string | null; where?: Record<string, string> }[];
  edges: { edge_type: string; from_var: string; to_var: string }[];
  limit?: number;
}

export interface World {
  case_id: string;
  case_name: string;
  unit: string;
  readers: Record<string, WorldReader>;
  ontology: Json;
  nodes: { id: string; type: string; classification: string; properties: Json }[];
  patterns: Record<string, WirePattern>;
  /** The questions the world asks (slice GA1f), each with the model's fixed answer the real route was run with. */
  asks: Record<string, { question: string; model: unknown }>;
  saved: { id: string; pattern_id: string; version: number; name: string; owner: string; created_at: string; definition: string }[];
  answers: {
    case: Record<string, Json>;
    listing: Record<string, unknown[]>;
    ontology: Record<string, Json>;
    preview: Record<string, Json>;
    run: Record<string, Json>;
    search: Record<string, Json>;
    add: Record<string, Json>;
    list: Record<string, Json>;
    load: Record<string, Json>;
    save: Record<string, Json>;
    ask: Record<string, Json>;
  };
  refusals: Record<"case" | "preview" | "run" | "search" | "save" | "load" | "list" | "add" | "ask", Record<string, Canned>>;
}

/** A fresh copy of the world each time, so a test that changes a body changes no other test's. */
export const patternsWorld = (): World => JSON.parse(readFileSync(new URL("./patternsWorld.json", import.meta.url), "utf8")) as World;

/** The rights each role of the world holds, of those the page and the routes ask about (`rights_for` in `packages/schemas/rights.py`,
 * which `test_govuk_patterns_scenario.py` holds this to). */
export const ROLE_RIGHTS: Record<string, string[]> = {
  analyst: ["ask_model", "investigate"],
  data_engineer: ["investigate"],
  // R90: the reader with no right to read the case (a reports_viewer now reads every case of its unit).
  rule_author: [],
};

/** The resolver's reason for a bearer it does not know: one of its own sentences, standing for all. */
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";

export type Route = "rights" | "listing" | "case" | "ontology" | "preview" | "run" | "save" | "list" | "load" | "search" | "add" | "ask";

export interface Call {
  method: string;
  url: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: string;
}

export interface PatternsConduitOptions {
  world: World;
  /** Each bearer the fixture knows, and the world's reader it is. */
  tokens: Record<string, string>;
  /** An answer to send in place of the world's (or the route's refusal) for one route. */
  answers_over?: Partial<Record<Route, Canned>>;
  /** A route that is not answered at all: the connection is dropped. */
  no_answer?: Route[];
  /** Items the Vault no longer holds, for the add's answer. */
  gone?: string[];
  /** The working set's cap is reached: a confirmed add is the route's 409. */
  capReached?: boolean;
  /** A route whose answer is held back this many milliseconds (slice GA1f: the ask's long call). */
  slow?: Partial<Record<Route, number>>;
  /** A route that is never answered, as a model past every bound, until the fixture stops (slice GA1f: the ask's own deadline). */
  silent?: Route[];
}

export interface PatternsConduit {
  url: string;
  calls: Call[];
  /** The saved patterns as the store holds them now. */
  saved: Json[];
  stop(): Promise<void>;
}

const RANK: Record<Level, number> = { viewer: 1, editor: 2, author: 3 };
const CASE = /^\/v1\/investigations\/([^/]+)$/;
const UNDER = /^\/v1\/investigations\/([^/]+)\/(.+)$/;

/** A pattern's body as the route reads it: every field, defaults filled (`PatternQuery`'s `model_dump`). */
export function normalised(pattern: WirePattern): WirePattern {
  return {
    nodes: pattern.nodes.map((n) => ({ var: n.var, entity_type: n.entity_type ?? null, node_id: n.node_id ?? null, where: { ...(n.where ?? {}) } })),
    edges: pattern.edges.map((e) => ({ edge_type: e.edge_type, from_var: e.from_var, to_var: e.to_var })),
    limit: pattern.limit ?? 1000,
  };
}

/** One text for a value, its keys sorted: two bodies that say the same are the same text. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value as Json)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Json)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The world's name for a pattern body, or `undefined` when the world never asked it. */
export function patternKey(world: World, body: unknown): string | undefined {
  const asked = canonical(normalised(body as WirePattern));
  return Object.keys(world.patterns).find((key) => canonical(normalised(world.patterns[key] as WirePattern)) === asked);
}

export const addKey = (reader: string, ids: string[], gone: string[]): string => `${reader}|${ids.join(",")}|${gone.join(",")}`;

interface PropertyDef {
  name: string;
  type: string;
  indexed?: boolean;
  sensitivity?: string | null;
}

/** `check_pattern_conditions` over the world's ontology: the first refused condition's body, or `undefined`. */
function conditionRefused(world: World, pattern: WirePattern): Json | undefined {
  const types = world.ontology["entity_types"] as { name: string; properties?: PropertyDef[] }[];
  for (const node of pattern.nodes) {
    for (const name of Object.keys(node.where ?? {}).sort()) {
      const refuse = (reason: string, detail: string): Json => ({ error: "pattern_condition_refused", detail, var: node.var, property: name, reason });
      const type = node.entity_type;
      if (!type) return refuse("no_type", `a condition on '${name}' needs the node '${node.var}' to name its type, since a property belongs to a type`);
      const def = types.find((t) => t.name === type);
      if (def === undefined) return refuse("unknown_type", `'${type}' is not a type in the ontology`);
      const declared = (def.properties ?? []).find((p) => p.name === name);
      if (declared === undefined) return refuse("unknown_property", `'${type}' declares no property '${name}' to match on`);
      if (declared.sensitivity === "high") return refuse("sensitive", `${type}.${name} is marked sensitivity: high, so a pattern cannot match on it`);
      if (declared.indexed !== true) return refuse("not_indexed", `${type}.${name} is not an indexed property, so a pattern cannot match on it`);
      if (declared.type !== "string" && declared.type !== "enum") {
        return refuse("unsupported_type", `${type}.${name} is of type '${declared.type}'; a pattern condition matches one text value, so only a string or enumerated property can carry one`);
      }
    }
  }
  return undefined;
}

export async function patternsConduit(options: PatternsConduitOptions): Promise<PatternsConduit> {
  const calls: Call[] = [];
  const w = options.world;
  let made = 0;
  const saved: Json[] = w.saved.map((s) => ({
    id: s.id,
    pattern_id: s.pattern_id,
    version: s.version,
    name: s.name,
    owner_id: (w.readers[s.owner] as WorldReader).id,
    created_at: s.created_at,
    definition: normalised(w.patterns[s.definition] as WirePattern),
    dataset_id: null,
  }));
  const latestOf = (owner: string): Json[] => {
    const latest = new Map<string, Json>();
    for (const row of saved) {
      if (row["owner_id"] !== owner) continue;
      const held = latest.get(row["pattern_id"] as string);
      if (held === undefined || (row["version"] as number) > (held["version"] as number)) latest.set(row["pattern_id"] as string, row);
    }
    return [...latest.values()].sort((a, b) => String(b["created_at"]).localeCompare(String(a["created_at"])));
  };

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const url = req.url ?? "/";
      let path: string;
      try {
        path = decodeURIComponent(new URL(url, "http://fixture").pathname);
      } catch {
        path = url;
      }
      calls.push({ method: req.method ?? "", url, path, headers: req.headers, body });
      answer(req, res, path, body, new URL(url, "http://fixture").searchParams);
    });
  });

  const answer = (req: IncomingMessage, res: ServerResponse, path: string, raw: string, query: URLSearchParams = new URLSearchParams()): void => {
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const sendCanned = (c: Canned): void => send(c.status, c.body);
    const notModelled = (): void => send(500, { detail: "the fixture Conduit does not model this route" });
    const method = req.method ?? "";
    let route: Route | undefined;
    let caseId: string | undefined;
    let patternId: string | undefined;
    let match: RegExpExecArray | null;
    if (path === "/v1/me/rights") route = "rights";
    else if (path === "/v1/investigations") route = "listing";
    else if (path === "/v1/ontology") route = "ontology";
    else if ((match = CASE.exec(path))) {
      route = "case";
      caseId = match[1];
    } else if ((match = UNDER.exec(path))) {
      caseId = match[1];
      const rest = match[2] as string;
      if (rest === "patterns/preview") route = "preview";
      else if (rest === "patterns/run") route = "run";
      else if (rest === "patterns/save") route = "save";
      else if (rest === "patterns") route = "list";
      else if (/^patterns\/[^/]+$/.test(rest) && rest !== "patterns/ask") {
        route = "load";
        patternId = rest.slice("patterns/".length);
      } else if (rest === "patterns/ask") route = "ask";
      else if (rest === "search") route = "search";
      else if (rest === "working-set/add-by-ids") route = "add";
      else return notModelled();
    }
    if (route === undefined) return send(404, { detail: "Not Found" });
    const wanted: Record<Route, string> = { rights: "GET", listing: "GET", ontology: "GET", case: "GET", preview: "POST", run: "POST", save: "POST", list: "GET", load: "GET", search: "POST", add: "POST", ask: "POST" };
    if (method !== wanted[route]) return route === "case" || route === "list" || route === "load" ? notModelled() : send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const key = options.tokens[token];
    const reader = key === undefined ? undefined : w.readers[key];
    if (key === undefined || reader === undefined) return send(401, { detail: UNKNOWN_BEARER });
    if (options.no_answer?.includes(route)) return void req.socket.destroy();
    if (options.silent?.includes(route)) return;
    const held = options.slow?.[route];
    if (held !== undefined) return void setTimeout(() => decide(route as Route, key, reader), held);
    decide(route, key, reader);

    // What the route answers, now or after `slow`'s wait: the reader as resolved above.
    function decide(route: Route, key: string, reader: WorldReader): void {
    const over = options.answers_over?.[route];
    if (over !== undefined) return sendCanned(over);
    const rights = [...new Set(reader.roles.flatMap((role) => ROLE_RIGHTS[role] ?? []))].sort();
    if (route === "rights") return send(200, { rights });
    if (route === "listing") return send(200, w.answers.listing[key] ?? []);
    if (route === "ontology") return send(200, w.answers.ontology["analyst"]);

    const refusals = w.refusals[route as keyof World["refusals"]];
    // The route's right, before the case's gate (the case's own read asks none; the ask asks `ask_model` alone).
    if (route === "ask" ? !rights.includes("ask_model") : route !== "case" && !rights.includes("investigate")) return sendCanned(refusals["no_right"] as Canned);
    // The case's gate: no such case, another unit, no level: one 404; then the level.
    if (caseId !== w.case_id || reader.unit !== w.unit || reader.level === null) return sendCanned(refusals["no_case"] as Canned);
    if ((route === "save" || route === "add") && RANK[reader.level] < RANK.editor) return sendCanned(refusals["viewer"] as Canned);
    if (route === "case") return send(200, w.answers.case["analyst"]);
    if (route === "list") return send(200, { patterns: latestOf(reader.id) });
    if (route === "load") {
      // `patterns_load_route`'s `version: int | None`: absent, the latest of the reader's own; a whole number, that version of the
      // reader's own alone (`PatternStore.get_authorized`), another's or one not held the same 404; anything else FastAPI's 422.
      const asked = query.get("version");
      if (asked !== null && !/^-?[0-9]+$/.test(asked)) {
        return send(422, { detail: [{ type: "int_parsing", loc: ["query", "version"], msg: "Input should be a valid integer, unable to parse string as an integer", input: asked }] });
      }
      const found =
        asked === null
          ? latestOf(reader.id).find((row) => row["pattern_id"] === patternId)
          : saved.find((row) => row["owner_id"] === reader.id && row["pattern_id"] === patternId && row["version"] === Number(asked));
      return found === undefined ? sendCanned(w.refusals.load["others"] as Canned) : send(200, found);
    }

    let body: Json;
    try {
      body = JSON.parse(raw) as Json;
    } catch {
      return send(500, { detail: "the fixture Conduit does not model a body that is not JSON" });
    }
    if (route === "search") {
      const query = body["query"];
      if (typeof query !== "string" || Object.keys(body).some((k) => k !== "query")) return send(500, { detail: "the fixture Conduit models a find of its words alone" });
      if (query.length === 0) return sendCanned(w.refusals.search["empty"] as Canned);
      if (query.length > 200) return sendCanned(w.refusals.search["too_long"] as Canned);
      const found = w.answers.search[`${key}|${query}`];
      return found === undefined ? send(500, { detail: "the fixture Conduit holds no find for those words" }) : send(200, found);
    }
    if (route === "ask") {
      // `extra="forbid"`: a key the request does not take, then the question's own bounds, then the model's answer for it.
      if (Object.keys(body).some((k) => k !== "question" && k !== "selected_node_ids" && k !== "engine")) return sendCanned(w.refusals.ask["unknown_key"] as Canned);
      const question = body["question"];
      if (typeof question !== "string" || "selected_node_ids" in body || "engine" in body) return send(500, { detail: "the fixture Conduit models an ask of its question alone" });
      if (question === "") return sendCanned(w.refusals.ask["blank"] as Canned);
      if ([...question].length > 1000) return sendCanned(w.refusals.ask["too_long"] as Canned);
      if (question.trim() === "") return sendCanned(w.refusals.ask["spaces"] as Canned);
      const name = Object.keys(w.asks).find((k) => (w.asks[k] as { question: string }).question === question);
      if (name === undefined) return send(500, { detail: "the fixture Conduit holds no answer for that question" });
      const proposal = w.answers.ask[[key, name].join("|")];
      if (proposal !== undefined) return send(200, proposal);
      const refused = w.refusals.ask[name];
      return refused === undefined ? send(500, { detail: "the fixture Conduit holds no answer for that reader" }) : sendCanned(refused);
    }
    if (route === "add") {
      const ids = body["node_ids"];
      if (!Array.isArray(ids) || !ids.every((i) => typeof i === "string") || canonical(body["link_ids"]) !== "[]" || Object.keys(body).some((k) => k !== "node_ids" && k !== "link_ids")) {
        return send(500, { detail: "the fixture Conduit models an add of items alone" });
      }
      if (options.capReached === true) return sendCanned(w.refusals.add["cap"] as Canned);
      const found = w.answers.add[addKey(key, ids as string[], options.gone ?? [])];
      return found === undefined ? send(500, { detail: "the fixture Conduit holds no add of those items" }) : send(200, found);
    }

    // The pattern routes: the body, then the route's own checks.
    const pattern = (route === "save" ? body["definition"] : body) as WirePattern | undefined;
    if (pattern === undefined || !Array.isArray(pattern.nodes) || !Array.isArray(pattern.edges)) return send(500, { detail: "the fixture Conduit does not model a body that is not a pattern" });
    if (pattern.nodes.some((n) => Object.keys(n.where ?? {}).length > 3)) return sendCanned(refusals["four_conditions"] as Canned);
    const condition = conditionRefused(w, pattern);
    if (condition !== undefined) return send(422, condition);
    if (route === "save") {
      const name = body["name"];
      const given = body["pattern_id"];
      if (typeof name !== "string" || (given !== null && given !== undefined && typeof given !== "string")) return send(500, { detail: "the fixture Conduit does not model that save" });
      let patternIdNow: string;
      let version: number;
      if (typeof given === "string") {
        const mine = latestOf(reader.id).find((row) => row["pattern_id"] === given);
        if (mine === undefined) return sendCanned(w.refusals.save["others"] as Canned);
        patternIdNow = given;
        version = (mine["version"] as number) + 1;
      } else {
        made += 1;
        patternIdNow = `pat-made-${made}`;
        version = 1;
      }
      const row: Json = { id: `sp-made-${made}-${version}`, pattern_id: patternIdNow, version, name, owner_id: reader.id, created_at: new Date(Date.UTC(2026, 10, 29, 10, 0, saved.length)).toISOString(), definition: normalised(pattern), dataset_id: null };
      saved.push(row);
      return send(201, row);
    }
    // An open second root: the adapter's bare `ValueError`, which no handler maps (the route's 500).
    if (unpinnedSecondaryRoots(fromPatternQuery(normalised(pattern) as never)).length > 0) return send(500, "Internal Server Error");
    const known = patternKey(w, pattern);
    const found = known === undefined ? undefined : w.answers[route as "preview" | "run"][`${key}|${known}`];
    return found === undefined ? send(500, { detail: "the fixture Conduit holds no answer for that pattern" }) : send(200, found);
    }
  };

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    saved,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
