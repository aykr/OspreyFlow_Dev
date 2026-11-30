/**
 * A fixture Conduit for the Ownership page (slice GG4h): a real HTTP server on a free port that RECORDS every call, with its body,
 * and REFUSES what the real routes refuse (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic
 * throughout (rule 9).
 *
 * **It chooses nothing of its own.** What it sends (a case's read, a trace at a threshold, a KYC status, a suggestion) is
 * `ownershipWorld.json`'s `answers`, and each refusal's status and body its `refusals`. The developer repository's
 * `tests/glass_trees/test_govuk_ownership_scenario.py` runs the real routes (`GET /v1/investigations/{id}`,
 * `GET .../ownership/{node_id}`, `GET .../kyc/{node_id}`, `POST .../suggest`) in process over the same world's graph and holds every
 * answer and refusal here to them, and `ROLE_RIGHTS` to the real `rights_for`. So it hides as the routes hide (a party the reader may
 * not see is in no answer, with no gap and no count) and refuses as they refuse, in their order.
 *
 * What it refuses, in the real routes' order (`services/api/app.py`):
 *  - the router first, on the DECODED path, as the real server's router sees it (an encoded slash is a slash): it models
 *    `GET /v1/me/rights`, `GET /v1/investigations/{id}` (the case's read), `GET .../ownership/{node_id}`, `GET .../kyc/{node_id}` and
 *    `POST .../suggest`. Another method on one of these is 405; `POST .../ownership/{node_id}/canvas` and every other path under a case
 *    is NOT modelled: 500, recorded, never a 404 the real router would not give; any other path is 404 `{"detail": "Not Found"}`;
 *  - then who the bearer is: none is 401 `{"detail": "Not authenticated"}` (a token in the query is ignored); one it does not know is 401
 *    with the resolver's own reason;
 *  - then the route's right (`trace_ownership` for a trace or a KYC read, `investigate` for a suggestion; the case's read asks none):
 *    403, before the case's gate, so no such case is not told apart from nothing without the right;
 *  - then the case's gate: no such case, another unit and no level are one 404 (Viewer is the lowest level, so no level is too low);
 *  - then the route's own: a threshold above 0 and at most 100 (FastAPI's 422, the input echoed), a node the reader may not see or that
 *    does not exist (404 `node_not_found`), a structure too large to trace (409 `ownership_too_complex`), KYC of what is neither a person
 *    nor an organisation (422 `kyc_not_applicable`; an organisation's assessment traces its owners, so one too large to trace is the
 *    same 409), and a suggestion's query of fewer than 2 characters (FastAPI's 422).
 * What passes is the world's answer for the analyst; a read the world holds no answer for is NOT modelled (500). A test can make any
 * read fail or change its answer (`answers_over`, and `no_answer` for a route), or count what it was asked (`calls`).
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface WorldReader {
  id: string;
  unit: string;
  clearance: string;
  roles: string[];
  level: "viewer" | "editor" | "author" | null;
}

export interface Canned {
  status: number;
  body: unknown;
}

export type Json = Record<string, unknown>;

export interface World {
  case_id: string;
  unit: string;
  readers: Record<string, WorldReader>;
  nodes: { id: string; type: string; classification: string; properties: Json }[];
  links: { id: string; type: string; source: string; target: string; percent?: number; classification: string }[];
  sprawl: { target: string; owners: number };
  suggest_body: Json;
  answers: {
    case: Record<string, Json>;
    traces: Record<string, Json>;
    kyc: Record<string, Json>;
    suggest: Record<string, Json>;
  };
  refusals: Record<"case" | "trace" | "kyc" | "suggest", Record<string, Canned>>;
}

/** A fresh copy of the world each time, so a test that changes a body changes no other test's. */
export const ownershipWorld = (): World => JSON.parse(readFileSync(new URL("./ownershipWorld.json", import.meta.url), "utf8")) as World;

/** The rights each role of the world holds, of those the page and the routes ask about (`rights_for` in `packages/schemas/rights.py`,
 * which `test_govuk_ownership_scenario.py` holds this to): `GET /v1/me/rights` answers these, sorted, for the page reads no other. */
export const ROLE_RIGHTS: Record<string, string[]> = {
  analyst: ["investigate", "trace_ownership"],
  data_engineer: ["investigate"],
};

/** The order of the world's markings, for whether a reader may see a node: the fixture's own stand-in for the adapters' access step,
 * which the scenario test's real routes apply (`handling_readable`), and which leaves the same parties out. */
const RANK: Record<string, number> = { OFFICIAL: 0, SECRET: 1, "TOP SECRET": 2 };

/** The resolver's reason for a bearer it does not know: one of its own sentences, standing for all. */
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";

export type Route = "rights" | "case" | "trace" | "kyc" | "suggest";

export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}

export interface OwnershipConduitOptions {
  world: World;
  /** Each bearer the fixture knows, and the world's reader it is. */
  tokens: Record<string, string>;
  /** An answer to send in place of the world's (or the route's refusal) for one route. */
  answers_over?: Partial<Record<Route, Canned>>;
  /** A route that is not answered at all: the connection is dropped. */
  no_answer?: Route[];
}

export interface OwnershipConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

const CASE = /^\/v1\/investigations\/([^/]+)$/;
const TRACE = /^\/v1\/investigations\/([^/]+)\/ownership\/([^/]+)$/;
const KYC = /^\/v1\/investigations\/([^/]+)\/kyc\/([^/]+)$/;
const SUGGEST = /^\/v1\/investigations\/([^/]+)\/suggest$/;

/** A FastAPI 422 from the world, its `input` the value this request sent, as FastAPI echoes it. */
function echoed(canned: Canned, input: string): Canned {
  const body = structuredClone(canned.body) as { detail: { input: unknown }[] };
  for (const item of body.detail) item.input = input;
  return { status: canned.status, body };
}

/** The key a trace is held under: the node and the threshold as Python's `:g` writes it. */
export const traceKey = (node: string, threshold: number): string => `${node}|${String(threshold)}`;

export async function ownershipConduit(options: OwnershipConduitOptions): Promise<OwnershipConduit> {
  const calls: Call[] = [];
  const w = options.world;
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const url = req.url ?? "/";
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
    const sendCanned = (c: Canned): void => send(c.status, c.body);
    const parsed = new URL(url, "http://fixture");
    // The real server decodes the path before its router sees it: an encoded slash is a slash.
    let path: string;
    try {
      path = decodeURIComponent(parsed.pathname);
    } catch {
      return send(400, { detail: "Bad path" });
    }
    const method = req.method ?? "";
    let route: Route | undefined;
    let match: RegExpExecArray | null = null;
    if (path === "/v1/me/rights") route = "rights";
    else if ((match = CASE.exec(path))) route = "case";
    else if ((match = TRACE.exec(path))) route = "trace";
    else if ((match = KYC.exec(path))) route = "kyc";
    else if ((match = SUGGEST.exec(path))) route = "suggest";
    if (route === undefined) {
      if (/^\/v1\/investigations(?:\/.*)?$/.test(path)) return send(500, { detail: "the fixture Conduit does not model this route" });
      return send(404, { detail: "Not Found" });
    }
    // The case's read is GET here (its PATCH and DELETE are other routes, not modelled); the suggestion is POST alone.
    if (route === "case" && method !== "GET") return send(500, { detail: "the fixture Conduit does not model this route" });
    if (route !== "case" && method !== (route === "suggest" ? "POST" : "GET")) return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const key = options.tokens[token];
    const reader = key === undefined ? undefined : w.readers[key];
    if (key === undefined || reader === undefined) return send(401, { detail: UNKNOWN_BEARER });
    if (options.no_answer?.includes(route)) return void req.socket.destroy();
    const over = options.answers_over?.[route];
    if (over !== undefined) return sendCanned(over);
    const rights = [...new Set(reader.roles.flatMap((role) => ROLE_RIGHTS[role] ?? []))].sort();
    if (route === "rights") return send(200, { rights });

    const caseId = (match as RegExpExecArray)[1] as string;
    const refusals = w.refusals[route];
    // The route's right, before the case's gate.
    const right = route === "case" ? undefined : route === "suggest" ? "investigate" : "trace_ownership";
    if (right !== undefined && !rights.includes(right)) return sendCanned(refusals["no_right"] as Canned);
    // The case's gate: no such case, another unit, no level: one 404.
    if (caseId !== w.case_id || reader.unit !== w.unit || reader.level === null) return sendCanned(refusals["no_case"] as Canned);
    if (key !== "analyst") return send(500, { detail: "the fixture Conduit holds answers for the analyst alone" });
    if (route === "case") return send(200, w.answers.case["analyst"]);

    if (route === "suggest") {
      let body: Json;
      try {
        body = JSON.parse(raw) as Json;
      } catch {
        return send(500, { detail: "the fixture Conduit does not model a body that is not JSON" });
      }
      const query = body["query"];
      if (typeof query === "string" && Array.from(query).length < 2) return sendCanned(echoed(refusals["too_short"] as Canned, query));
      const { query: _q, ...rest } = body;
      if (typeof query !== "string" || JSON.stringify(rest) !== JSON.stringify(w.suggest_body)) {
        return send(500, { detail: "the fixture Conduit models the Ownership place's own suggestion body alone" });
      }
      const found = w.answers.suggest[query];
      return found === undefined ? send(500, { detail: "the fixture Conduit holds no suggestion for that query" }) : send(200, found);
    }

    const node = decodeURIComponent((match as RegExpExecArray)[2] as string);
    if (route === "trace") {
      const raw = parsed.searchParams.get("threshold") ?? "25";
      const threshold = Number(raw);
      if (Number.isNaN(threshold) || raw.trim() === "") return send(500, { detail: "the fixture Conduit does not model a threshold that is not a number" });
      if (threshold <= 0) return sendCanned(echoed(refusals["threshold_zero"] as Canned, raw));
      if (threshold > 100) return sendCanned(echoed(refusals["threshold_over"] as Canned, raw));
    }
    const known = w.nodes.find((n) => n.id === node);
    const visible = known !== undefined && (RANK[known.classification] ?? 99) <= (RANK[reader.clearance] ?? -1);
    if (!visible) return sendCanned(refusals["hidden"] as Canned);
    if (route === "kyc") {
      if (known.type !== "Person" && known.type !== "Organisation") {
        const said = structuredClone(refusals["not_applicable"] as Canned);
        (said.body as Json)["detail"] = `KYC is not about a ${known.type}`;
        return sendCanned(said);
      }
      // An organisation's assessment traces its owners (`kyc.assess`): a structure too large is the trace's own 409.
      if (node === w.sprawl.target) return sendCanned(refusals["too_complex"] as Canned);
      const found = w.answers.kyc[node];
      return found === undefined ? send(500, { detail: "the fixture Conduit holds no KYC status for that node" }) : send(200, found);
    }
    if (node === w.sprawl.target) return sendCanned(refusals["too_complex"] as Canned);
    const found = w.answers.traces[traceKey(node, Number(parsed.searchParams.get("threshold") ?? "25"))];
    return found === undefined ? send(500, { detail: "the fixture Conduit holds no trace for that node at that threshold" }) : send(200, found);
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
