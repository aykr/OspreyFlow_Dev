/**
 * The golden Conduit (slice GR3b1; the owner's (B) of 25 November 2026): a real HTTP server on a free port that answers a page
 * test only with what the real Conduit route answered, and anything else as the Conduit does.
 *
 * The goldens are `test/goldens/<route-id>/<world>.<reader>.json`, written by the route itself, run in process over synthetic
 * worlds (`python -m scripts.page_goldens --write <route-id>`, from `OspreyFlow_Core`; the worlds are
 * `OspreyFlow_Build/tests/glass_trees/page_goldens/`), and held to the route by `tests/glass_trees/test_page_goldens.py`, which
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
 * Two PLANTS, and only these, are not the route's (rule 15: each proves the page refuses what is not figures, so it must be a
 * fault, never a figure the route could have sent): `failing`, path fragments answered 500 as a Conduit that fails is, and `next`,
 * the next golden request answered with a planted status and raw body in place of its golden. The page tests build a `next` body
 * from a golden answer with one thing changed (the field census) or as a body that is not figures at all (AM7); neither is a
 * hand-written figure, and a request no golden answers is a miss whatever is planted.
 *
 * **A write, and the reads after it** (slice GR4b): a golden whose route was sent a body (the order route's `PUT`) holds it as `json`,
 * and the server answers a write only when the body sent is that body (compared as JSON, keys in any order): a golden for one order
 * is never the answer to another, and a body no golden holds is a miss. The answers of one golden file are a sequence: each answer
 * holds the world as the writes before it in that file left it, so the server keeps, for each file, how many of its writes it has
 * answered, and answers a request only with an answer recorded after exactly that many writes. A read after a write is answered with
 * the route's own read after it, and a read the route was never asked at that point is a miss.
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

export type GoldenReader = "official-editor" | "secret-editor" | "official-viewer" | "colleague" | "no-right" | "outsider" | "analyst" | "reports-reader";

export interface Seen {
  method: string;
  path: string;
  query: URLSearchParams;
  authorization: string | undefined;
  /** The body as sent (text; empty when none was). */
  body: string;
}

/** One answer of the route, as the golden holds it. */
export interface GoldenAnswer {
  method: string;
  path: string;
  query: Record<string, string>;
  status: number;
  /** JSON as the route sent it; or, where the route sent another media type (a CSV), its text. */
  body: unknown;
  /** Present only for a write: the JSON body the route was sent. */
  json?: unknown;
  /** Present only where the route's answer was not JSON: the `Content-Type` it was sent with. */
  media_type?: string;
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
  /** A plant: path fragments answered 500 `{"detail": "Internal Server Error"}`, as a Conduit that fails. */
  failing: Set<string>;
  /** A plant: the next request a golden answers (of `method`, when one is named) is answered with this status and raw body instead
   * (then cleared). */
  next: { status: number; body: string; method?: string } | undefined;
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

/** A JSON value as one string, its object keys sorted at every depth, so two bodies that say the same are one body. */
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
};

/** A body as sent: its canonical JSON, or (when it is not JSON) its text marked so, which no golden's body can equal. */
const sentKey = (text: string): string => {
  if (text === "") return "";
  try {
    return canonical(JSON.parse(text));
  } catch {
    return `not json: ${text}`;
  }
};

const keyOf = (reader: string, method: string, path: string, query: URLSearchParams | Record<string, string>, sent = ""): string =>
  `${reader} ${method} ${path}?${queryKey(query)} ${sent}`;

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

/** A server over one route's goldens, or several routes' (a page that reads the figures and the person's rights asks both). */
export async function goldenConduit(routeIds: string | string[], tokens: Record<string, string>): Promise<GoldenConduit> {
  /** Each request's answers, with the golden file each is from and how many of that file's writes came before it. */
  const answers = new Map<string, { file: string; step: number; answer: Omit<GoldenAnswer, "writtenBy"> }[]>();
  const steps = new Map<string, number>();
  for (const file of (typeof routeIds === "string" ? [routeIds] : routeIds).flatMap(filesOf)) {
    const routeId = file.route;
    if (tokens[file.reader] === undefined) throw new Error(`no bearer for the golden reader ${file.reader} (${routeId}/${file.world}.${file.reader}.json)`);
    const name = `${routeId}/${file.world}.${file.reader}`;
    steps.set(name, 0);
    let step = 0;
    for (const answer of file.answers) {
      const key = keyOf(file.reader, answer.method, answer.path, answer.query, answer.json === undefined ? "" : canonical(answer.json));
      answers.set(key, [...(answers.get(key) ?? []), { file: name, step, answer }]);
      if (answer.method !== "GET") step += 1;
    }
  }
  /** The answer recorded at the point its file's world is now at (of two files that answer it there, the last read); a write moves
   * its file's world on by one. */
  const answerFor = (key: string): Omit<GoldenAnswer, "writtenBy"> | undefined => {
    const now = (answers.get(key) ?? []).filter((entry) => steps.get(entry.file) === entry.step);
    const chosen = now[now.length - 1];
    if (chosen === undefined) return undefined;
    if (chosen.answer.method !== "GET") steps.set(chosen.file, chosen.step + 1);
    return chosen.answer;
  };
  const readerOf = new Map(Object.entries(tokens).map(([reader, token]) => [token, reader]));
  const conduit: GoldenConduit = {
    url: "",
    tokens: { ...tokens },
    calls: [],
    misses: [],
    failing: new Set(),
    next: undefined,
    stop: () => new Promise((resolve) => server.close(() => resolve())),
  };

  const handle = (req: IncomingMessage, res: ServerResponse, text: string): void => {
    const target = new URL(req.url ?? "/", "http://conduit.test");
    const method = req.method ?? "GET";
    const header = req.headers["authorization"];
    const seen: Seen = { method, path: target.pathname, query: target.searchParams, authorization: header, body: text };
    const reported = method === "POST" && target.pathname === "/v1/session-events";
    if (!reported) conduit.calls.push(seen);
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = token === undefined ? undefined : readerOf.get(token);
    if (reader === undefined) return reply(res, 401, { detail: "Not authenticated" });
    if (reported) {
      res.writeHead(204);
      res.end();
      return;
    }
    for (const fragment of conduit.failing) {
      if (target.pathname.includes(fragment)) return reply(res, 500, { detail: "Internal Server Error" });
    }
    const answer = answerFor(keyOf(reader, method, target.pathname, target.searchParams, sentKey(text)));
    if (!answer) {
      conduit.misses.push(seen);
      return reply(res, 404, { detail: "Not Found" });
    }
    if (conduit.next && (conduit.next.method === undefined || conduit.next.method === method)) {
      const planted = conduit.next;
      conduit.next = undefined;
      res.writeHead(planted.status, { "Content-Type": "application/json" });
      res.end(planted.body);
      return;
    }
    if (answer.media_type !== undefined) {
      res.writeHead(answer.status, { "Content-Type": answer.media_type });
      res.end(String(answer.body));
      return;
    }
    return reply(res, answer.status, answer.body);
  };

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => handle(req, res, Buffer.concat(chunks).toString("utf8")));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  conduit.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return conduit;
}
