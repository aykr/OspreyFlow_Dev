/**
 * The golden Conduit (slice GR3b1; the owner's (B) of 25 November 2026): a real HTTP server on a free port that answers a page
 * test only with what the real Conduit route answered, and anything else as the Conduit does.
 *
 * The goldens are `test/goldens/<route-id>/<world>.<reader>.json`, written by the route itself, run in process over synthetic
 * worlds (`python -m scripts.page_goldens --write <route-id>`, from `OspreyFlow_Core`; the worlds are
 * the build record's `tests/glass_trees/page_goldens/`), and held to the route by `tests/glass_trees/test_page_goldens.py`, which
 * fails when a golden is not what the route answers now. Nothing here computes a figure: a page test over this server is a test
 * of the page against the route's own answers, refusals included (rule 15: the fixture refuses what the real route refuses,
 * because the real route wrote every refusal it serves).
 *
 * What it answers:
 *  - a request whose method, path, query (exactly: every parameter, no more) and reader match a golden: the route's own status
 *    and body;
 *  - no `Authorization: Bearer`, or a bearer it was not given: 401 `{"detail": "Not authenticated"}`, as the Conduit's
 *    `get_principal` does;
 *  - anything else, for a known reader: 404 `{"detail": "Not Found"}`, the Conduit's answer to a path it has no route for, and
 *    recorded in `misses`, so a page that asks for another route, another period or another reader's answer is seen (a server
 *    that answered the nearest golden would draw figures the route never sent);
 *  - `POST /v1/session-events` (the page service's report of a sign-in, SE8c), for a known reader: 204, not recorded, as the
 *    hand-written fixtures do: it is the session's business, not the page's.
 *
 * Each golden names a reader (`official-editor`, ...), never a bearer: the test gives each reader a bearer of its own, so a golden
 * file holds no token, and a page that sent one person's token for another is answered as that other person or not at all.
 */
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const GOLDENS = join(dirname(fileURLToPath(import.meta.url)), "..", "goldens");

export type GoldenReader =
  | "official-editor"
  | "secret-editor"
  | "official-viewer"
  | "no-right"
  | "outsider"
  // Slice AD3b: the Admin › People list's readers.
  | "administrator"
  | "other-unit-administrator"
  | "entra-administrator";

export interface Seen {
  method: string;
  path: string;
  query: URLSearchParams;
  authorization: string | undefined;
}

/** One answer of the route, as the golden holds it. */
export interface GoldenAnswer {
  method: string;
  path: string;
  query: Record<string, string>;
  status: number;
  body: unknown;
  /** The command that wrote it, from the golden's own `written_by`. */
  writtenBy: string;
}

export interface GoldenConduit {
  url: string;
  /** Each golden reader's bearer, as given. */
  tokens: Record<string, string>;
  /** Every request but the sign-in's own report. */
  calls: Seen[];
  /** Every request a known reader made that no golden answers (each answered 404 Not Found). */
  misses: Seen[];
  stop(): Promise<void>;
}

interface GoldenFile {
  route: string;
  world: string;
  reader: string;
  written_by: string;
  answers: Omit<GoldenAnswer, "writtenBy">[];
}

/** The query as one string, its parameters sorted, so `a=1&b=2` and `b=2&a=1` are one request and `a=1` is another. */
const queryKey = (query: URLSearchParams | Record<string, string>): string => {
  const params = query instanceof URLSearchParams ? [...query] : Object.entries(query);
  return new URLSearchParams(params.sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0))).toString();
};

const keyOf = (reader: string, method: string, path: string, query: URLSearchParams | Record<string, string>): string =>
  `${reader} ${method} ${path}?${queryKey(query)}`;

function filesOf(routeId: string): GoldenFile[] {
  const folder = join(GOLDENS, routeId);
  return readdirSync(folder)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      const file = JSON.parse(readFileSync(join(folder, name), "utf8")) as GoldenFile;
      if (file.route !== routeId || name !== `${file.world}.${file.reader}.json`) throw new Error(`${routeId}/${name} is not the golden its name says`);
      return file;
    });
}

/** One golden answer, by route, world, reader and query (`weeks=12`): for a test that reads what the route said, never through the page. */
export function goldenOf(routeId: string, world: string, reader: string, query: string): GoldenAnswer {
  const file = filesOf(routeId).find((f) => f.world === world && f.reader === reader);
  const answer = file?.answers.find((a) => queryKey(a.query) === queryKey(new URLSearchParams(query)));
  if (!file || !answer) throw new Error(`no golden for ${routeId} ${world}.${reader} ?${query}: write it with python -m scripts.page_goldens --write ${routeId}`);
  return { ...answer, writtenBy: file.written_by };
}

const reply = (res: ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};

/** One route's goldens, or several routes' at once (slice AD3b: a page that reads three routes on one render is served all three). Two
 * goldens answering the same reader, method, path and query are refused: one request has one answer. */
/** The reads the GOV.UK shell makes around every page (the frame, and Home at sign-in), never a page's own route. */
const SHELL_READS: ReadonlySet<string> = new Set(["/v1/me", "/v1/me/rights", "/v1/me/needs-you", "/v1/investigations", "/v1/handling-scheme"]);

export async function goldenConduit(routes: string | readonly string[], tokens: Record<string, string>): Promise<GoldenConduit> {
  const answers = new Map<string, Omit<GoldenAnswer, "writtenBy">>();
  for (const routeId of typeof routes === "string" ? [routes] : routes) {
    for (const file of filesOf(routeId)) {
      if (tokens[file.reader] === undefined) throw new Error(`no bearer for the golden reader ${file.reader} (${routeId}/${file.world}.${file.reader}.json)`);
      for (const answer of file.answers) {
        const key = keyOf(file.reader, answer.method, answer.path, answer.query);
        if (answers.has(key)) throw new Error(`two goldens answer ${key} (${routeId}/${file.world}.${file.reader}.json)`);
        answers.set(key, answer);
      }
    }
  }
  const readerOf = new Map(Object.entries(tokens).map(([reader, token]) => [token, reader]));
  const conduit: GoldenConduit = {
    url: "",
    tokens: { ...tokens },
    calls: [],
    misses: [],
    stop: () => new Promise((resolve) => server.close(() => resolve())),
  };

  const handle = (req: IncomingMessage, res: ServerResponse): void => {
    req.resume();
    const target = new URL(req.url ?? "/", "http://conduit.test");
    const method = req.method ?? "GET";
    const header = req.headers["authorization"];
    const seen: Seen = { method, path: target.pathname, query: target.searchParams, authorization: header };
    const reported = method === "POST" && target.pathname === "/v1/session-events";
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = token === undefined ? undefined : readerOf.get(token);
    if (!reported) conduit.calls.push(seen);
    // The shell's own reads (the frame's rights and scheme on every render, slices HM2 and SB2; the sign-in's Home render, HM1 and NY1)
    // are not the page's route: when no golden answers one, it is recorded as a call and answered as the Conduit answers a path it has
    // no golden for, but is not a miss (the frame's own tests hold the frame). One a golden answers is answered as before.
    if (reader !== undefined && method === "GET" && SHELL_READS.has(target.pathname) && !answers.has(keyOf(reader, method, target.pathname, target.searchParams))) {
      return reply(res, 404, { detail: "Not Found" });
    }
    if (reader === undefined) return reply(res, 401, { detail: "Not authenticated" });
    if (reported) {
      res.writeHead(204);
      res.end();
      return;
    }
    const answer = answers.get(keyOf(reader, method, target.pathname, target.searchParams));
    if (!answer) {
      conduit.misses.push(seen);
      return reply(res, 404, { detail: "Not Found" });
    }
    return reply(res, answer.status, answer.body);
  };

  const server: Server = createServer(handle);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  conduit.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return conduit;
}
