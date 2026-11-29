/**
 * A fixture Conduit for the Ask & Chat page (slice GA1a): a real HTTP server on a free port that RECORDS every call and REFUSES what the
 * real routes refuse (rule 15). Synthetic throughout (rule 9).
 *
 * **It chooses nothing of its own.** What each reader is sent for the case's conversation, and each refusal's status and body, are
 * `askWorld.json`'s `sent` and `refusals`, which the developer repository's `tests/glass_trees/test_govuk_ask_scenario.py` checks against
 * the real route (`GET /v1/investigations/{id}/questions`, the real `QuestionsService.history`) run over the same world. So it hides as
 * the route hides: an answer the reader may not see is not in what they are sent, with no gap and no count.
 *
 * What it refuses, in the real routes' order (`services/api/app.py`):
 *  - the router first, on the DECODED path, as the real server's router sees it (an encoded slash is a slash): this models
 *    `/v1/investigations/{id}/questions`, GET and POST (asking). Another method on it is 405; every other path under a case (the case,
 *    its brief, `will-read`, a proposal's accept) is NOT modelled: 500, recorded, never a 404 the real router would not give; any other
 *    path is 404 `{"detail": "Not Found"}`;
 *  - then who the bearer is: none is 401 `{"detail": "Not authenticated"}` (a token in the query is ignored); one it does not know is 401
 *    with the resolver's own reason;
 *  - then the route's right (`investigate` to read, `ask_model` to ask): 403, before the case's gate;
 *  - then the case's gate: no such case, another unit and no level are one 404; asking needs Editor, so a Viewer's POST is 403;
 *  - a question that would pass is NOT modelled (this page asks nothing): 500, recorded.
 * A test can make the read fail (`answer`, `no_answer`).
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

export type Answer = Record<string, unknown> & {
  id: string;
  candidates: Record<string, unknown>[];
  citations: Record<string, unknown>[];
  graph_citations: Record<string, unknown>[];
  search_citations: Record<string, unknown>[];
  read: Record<string, unknown> | null;
};

export interface World {
  case_id: string;
  unit: string;
  readers: Record<string, WorldReader>;
  names: Record<string, string>;
  view: { nodes: { id: string }[]; links: { id: string }[] };
  outside_the_view: { id: string }[];
  candidates: { id: string }[];
  entries: { id: string; author: string; question: string }[];
  sent: { senior: Answer[]; junior: Answer[] };
  refusals: Record<"unshared" | "elsewhere" | "no_case" | "no_right", { status: number; body: unknown }>;
}

/** A fresh copy of the world each time, so a test that changes a body changes no other test's. */
export const askWorld = (): World => JSON.parse(readFileSync(new URL("./askWorld.json", import.meta.url), "utf8")) as World;

export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
}

export interface AskConduitOptions {
  /** The bearer token of each signed-in reader, by the world's name for them. */
  readers: { token: string; key: string }[];
  world?: World;
  answer?: { status: number; body: unknown };
  no_answer?: boolean;
}

export interface AskConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

/** The resolver's reason for a bearer it does not know: one of its own sentences, standing for all. */
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";

export async function askConduit(options: AskConduitOptions): Promise<AskConduit> {
  const world = options.world ?? askWorld();
  const calls: Call[] = [];
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    calls.push({ method: req.method ?? "", url, headers: req.headers });
    req.on("data", () => undefined);
    req.on("end", () => answer(req, res, url));
  });
  const answer = (req: IncomingMessage, res: ServerResponse, url: string): void => {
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
    const refuse = (name: keyof World["refusals"]): void => send(world.refusals[name].status, world.refusals[name].body);
    const path = decodeURIComponent(url.split("?")[0] ?? "");
    const method = req.method ?? "";
    const match = /^\/v1\/investigations\/([^/]+)\/questions$/.exec(path);
    if (!match) {
      if (/^\/v1\/investigations(\/.*)?$/.test(path)) return send(500, { detail: "the fixture Conduit does not model this route" });
      return send(404, { detail: "Not Found" });
    }
    if (method !== "GET" && method !== "POST") return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const key = options.readers.find((r) => r.token === token)?.key;
    const reader = key === undefined ? undefined : world.readers[key];
    if (key === undefined || !reader) return send(401, { detail: UNKNOWN_BEARER });
    // The route's right, before the case's gate. The world's readers hold the analyst role or none.
    if (!reader.roles.includes("analyst")) {
      return method === "GET" ? refuse("no_right") : send(403, { detail: { error: "right_required", right: "ask_model" } });
    }
    if (match[1] !== world.case_id || reader.unit !== world.unit || reader.level === null) return refuse("no_case");
    if (method === "POST") {
      if (reader.level === "viewer") return send(403, { detail: "editor needed" });
      return send(500, { detail: "the fixture Conduit does not model asking" });
    }
    if (options.no_answer === true) return void req.socket.destroy();
    if (options.answer) return send(options.answer.status, options.answer.body);
    const sent = key === "senior" || key === "junior" ? world.sent[key] : undefined;
    if (sent === undefined) return send(500, { detail: `the fixture Conduit has no route answer for ${key}` });
    send(200, sent);
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
