/**
 * A fixture Conduit for the Ask & Chat page (slices GA1a and GA1b): a real HTTP server on a free port that RECORDS every call, with its
 * body, and REFUSES what the real routes refuse (rule 15). Synthetic throughout (rule 9).
 *
 * **It chooses nothing of its own.** What each reader is sent for the case's conversation, and each refusal's status and body, are
 * `askWorld.json`'s `sent` and `refusals`; each refusal of a post, the answer to a question asked, the will-read and the engine's bound
 * are its `asking`. The developer repository's `tests/glass_trees/test_govuk_ask_scenario.py` checks every one against the real routes
 * (`GET /v1/investigations/{id}/questions`, the real `QuestionsService.history`; `POST .../questions` and `POST .../questions/will-read`
 * up to their gates and their body's validation) run over the same world, and holds `ROLE_RIGHTS` to the real `rights_for`. So it hides
 * as the route hides (an answer the reader may not see is not in what they are sent, with no gap and no count), and it refuses a post
 * as the routes do, in their order.
 *
 * What it refuses, in the real routes' order (`services/api/app.py`):
 *  - the router first, on the DECODED path, as the real server's router sees it (an encoded slash is a slash): this models
 *    `GET /v1/me/rights`, `GET /v1/investigations` (the reader's cases, for their level), `/v1/investigations/{id}/questions` (GET to
 *    read, POST to ask) and `POST /v1/investigations/{id}/questions/will-read`. Another method on one of these is 405; every other path
 *    under a case (the case, its brief, a proposal's accept) is NOT modelled: 500, recorded, never a 404 the real router would not give;
 *    any other path is 404 `{"detail": "Not Found"}`;
 *  - then who the bearer is: none is 401 `{"detail": "Not authenticated"}` (a token in the query is ignored); one it does not know is 401
 *    with the resolver's own reason;
 *  - then the route's right (`investigate` to read, `ask_model` to ask or to check what will be read): 403, before the case's gate, so
 *    no such case is told apart from nothing without the right;
 *  - then the case's gate: no such case, another unit and no level are one 404; asking and will-read need Editor, so a Viewer's post is
 *    403, before its body is read;
 *  - then the body, as the models validate it: a question to ask of 1 to 2,000 characters (counted as Python counts them, by code point),
 *    a will-read's of at most 2,000, `read_from` one of the model's values or none. Each refusal is the route's own 422.
 * What passes: a question asked is answered with `asking.answer`, its question as posted, and is then in that reader's conversation (so
 * the page the post returns to has it); a will-read is answered with `asking.will_read`. A test can make any read or post fail
 * (`answer`, `no_answer`, `rights_answer`, `list_answer`, `ask_answer`, `will_answer`, and each `*_no_answer`) or make the ask fall
 * silent (`ask_silent`: no answer at all, as a model past every bound, until the fixture stops).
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

interface Canned {
  status: number;
  body: unknown;
}

/** The posts' refusals, by the routes' own names for them: the same names the scenario test runs the real routes under. */
export type PostRefusal = "no_right" | "no_right_no_case" | "engineer" | "unshared" | "elsewhere" | "no_case" | "viewer" | "viewer_bad_body" | "too_short" | "too_long" | "bad_read_from";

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
  refusals: Record<"unshared" | "elsewhere" | "no_case" | "no_right", Canned>;
  asking: {
    refusals: { ask: Record<PostRefusal, Canned>; will_read: Record<Exclude<PostRefusal, "too_short">, Canned> };
    answer: Answer;
    will_read: Record<string, unknown>;
    bound: Canned;
  };
  /** Slice GA1c: each refusal of a review, by the names the scenario test runs the real routes under, and each review done. */
  reviewing: { refusals: Record<"accept" | "reject", Record<ReviewRefusal, Canned>>; done: Record<"accept" | "reject", Canned> };
}

export type ReviewRefusal = "no_right" | "no_right_no_case" | "engineer" | "unshared" | "elsewhere" | "no_case" | "viewer" | "viewer_foreign" | "foreign" | "missing" | "not_pending" | "rejected_not_pending";

/** A fresh copy of the world each time, so a test that changes a body changes no other test's. */
export const askWorld = (): World => JSON.parse(readFileSync(new URL("./askWorld.json", import.meta.url), "utf8")) as World;

/** The rights each role of the world holds, of those the page and the routes ask about (`rights_for` in `packages/schemas/rights.py`,
 * which `test_govuk_ask_scenario.py` holds this to): `GET /v1/me/rights` answers these, sorted, for the page reads no other. */
export const ROLE_RIGHTS: Record<string, string[]> = {
  analyst: ["ask_model", "extract_files", "investigate"],
  data_engineer: ["investigate"],
};

/** The values `read_from` may take (`ReadFrom` in `packages/schemas/questions.py`). */
const READ_FROM = ["selection", "graph", "case"];
const MAX_QUESTION_CHARS = 2000;

export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** The body as sent, as text ("" for none). */
  body: string;
}

export interface AskConduitOptions {
  /** The bearer token of each signed-in reader, by the world's name for them. */
  readers: { token: string; key: string }[];
  world?: World;
  answer?: Canned;
  no_answer?: boolean;
  rights_answer?: Canned;
  rights_no_answer?: boolean;
  list_answer?: Canned;
  list_no_answer?: boolean;
  /** What a question that passes every gate is answered in place of `asking.answer` (a model's refusal, say). */
  ask_answer?: Canned;
  ask_no_answer?: boolean;
  /** A question that passes every gate is never answered: as a model past every bound, until the fixture stops. */
  ask_silent?: boolean;
  will_answer?: Canned;
  will_no_answer?: boolean;
  /** A review that passes every gate is answered this in place of `reviewing.done` (slice GA1c). */
  review_answer?: Canned;
  review_no_answer?: boolean;
}

export interface AskConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

/** The resolver's reason for a bearer it does not know: one of its own sentences, standing for all. */
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";

/** A refusal's body with the question as posted where the world file holds `<as sent>`. */
function asSent(value: unknown, question: unknown): unknown {
  if (value === "<as sent>") return question;
  if (Array.isArray(value)) return value.map((v) => asSent(v, question));
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, asSent(v, question)]));
  return value;
}

const rightsOf = (reader: WorldReader): string[] => [...new Set(reader.roles.flatMap((role) => ROLE_RIGHTS[role] ?? []))].sort();

export async function askConduit(options: AskConduitOptions): Promise<AskConduit> {
  const world = options.world ?? askWorld();
  const calls: Call[] = [];
  const held = new Set<ServerResponse>();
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
    const canned = (given: Canned | undefined, silent: boolean | undefined, otherwise: () => void): void => {
      if (silent === true) return void req.socket.destroy();
      if (given !== undefined) return send(given.status, given.body);
      otherwise();
    };
    const refuse = (name: keyof World["refusals"]): void => send(world.refusals[name].status, world.refusals[name].body);
    const path = decodeURIComponent(url.split("?")[0] ?? "");
    const method = req.method ?? "";
    const rightsPath = path === "/v1/me/rights";
    const listPath = path === "/v1/investigations";
    const match = /^\/v1\/investigations\/([^/]+)\/questions(\/will-read)?$/.exec(path);
    const review = /^\/v1\/investigations\/([^/]+)\/questions\/candidates\/([^/]+)\/(accept|reject)$/.exec(path);
    if (review) return answerReview(req, res, method, review[1] as string, review[2] as string, review[3] as "accept" | "reject", send);
    if (!match && !rightsPath && !listPath) {
      if (/^\/v1\/investigations(\/.*)?$/.test(path)) return send(500, { detail: "the fixture Conduit does not model this route" });
      return send(404, { detail: "Not Found" });
    }
    const willRead = match?.[2] !== undefined;
    const allowed = match ? (willRead ? ["POST"] : ["GET", "POST"]) : ["GET"];
    if (!allowed.includes(method)) return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const key = options.readers.find((r) => r.token === token)?.key;
    const reader = key === undefined ? undefined : world.readers[key];
    if (key === undefined || !reader) return send(401, { detail: UNKNOWN_BEARER });
    const rights = rightsOf(reader);

    if (rightsPath) return canned(options.rights_answer, options.rights_no_answer, () => send(200, { rights }));
    if (listPath) {
      return canned(options.list_answer, options.list_no_answer, () =>
        send(
          200,
          reader.unit === world.unit && reader.level !== null
            ? [{ id: world.case_id, name: "Harbour watch", level: reader.level, created_at: "2026-08-01T09:00:00Z", created_by: "acct-senior", domains: [], tab_hidden: false, datasets: [], dataset_ids: [] }]
            : [],
        ),
      );
    }
    const caseId = (match as RegExpExecArray)[1];

    if (method === "GET") {
      // The route's right, before the case's gate.
      if (!rights.includes("investigate")) return refuse("no_right");
      if (caseId !== world.case_id || reader.unit !== world.unit || reader.level === null) return refuse("no_case");
      if (options.no_answer === true) return void req.socket.destroy();
      if (options.answer) return send(options.answer.status, options.answer.body);
      const sent = key === "senior" || key === "junior" ? world.sent[key] : undefined;
      if (sent === undefined) return send(500, { detail: `the fixture Conduit has no route answer for ${key}` });
      return send(200, sent);
    }

    // A post: the right, the case's gate and level, then the body, each refused with the route's own answer.
    const refusals = willRead ? world.asking.refusals.will_read : world.asking.refusals.ask;
    const postRefuse = (name: PostRefusal, question?: unknown): void => {
      const said = (refusals as Record<string, Canned>)[name] as Canned;
      send(said.status, asSent(said.body, question));
    };
    if (!rights.includes("ask_model")) return postRefuse("no_right");
    if (caseId !== world.case_id || reader.unit !== world.unit || reader.level === null) return postRefuse("no_case");
    if (reader.level === "viewer") return postRefuse("viewer");
    let posted: unknown;
    try {
      posted = JSON.parse(text);
    } catch {
      return send(500, { detail: "the fixture Conduit does not model a body that is not JSON" });
    }
    if (typeof posted !== "object" || posted === null || Array.isArray(posted)) return send(500, { detail: "the fixture Conduit does not model a body that is not an object" });
    const { question, read_from: readFrom } = posted as Record<string, unknown>;
    const length = typeof question === "string" ? [...question].length : undefined;
    if (willRead) {
      if (question !== undefined && question !== null && length === undefined) return send(500, { detail: "the fixture Conduit does not model a question that is not text" });
      if (length !== undefined && length > MAX_QUESTION_CHARS) return postRefuse("too_long", question);
    } else {
      if (length === undefined) return send(500, { detail: "the fixture Conduit does not model a question that is not text" });
      if (length < 1) return postRefuse("too_short", question);
      if (length > MAX_QUESTION_CHARS) return postRefuse("too_long", question);
    }
    if (readFrom !== undefined && readFrom !== null && !READ_FROM.includes(readFrom as string)) return postRefuse("bad_read_from");

    if (willRead) return canned(options.will_answer, options.will_no_answer, () => send(200, world.asking.will_read));
    if (options.ask_silent === true) {
      held.add(res);
      return;
    }
    canned(options.ask_answer, options.ask_no_answer, () => {
      const asked = { ...structuredClone(world.asking.answer), question } as Answer;
      // The question is in the asker's conversation from now on, as the route keeps it.
      if (key === "senior" || key === "junior") world.sent[key].push(asked);
      send(200, asked);
    });
  };
  /** A review (slice GA1c), in the routes' order: the right (`extract_files`), the case's gate and level, the candidate (another unit's
   * is the same 404 as a missing one), then not pending (409). A review made changes the proposal's state in what every reader is sent. */
  const answerReview = (req: IncomingMessage, res: ServerResponse, method: string, caseId: string, candidateId: string, verb: "accept" | "reject", send: (status: number, body: unknown) => void): void => {
    if (method !== "POST") return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const key = options.readers.find((r) => r.token === token)?.key;
    const reader = key === undefined ? undefined : world.readers[key];
    if (key === undefined || !reader) return send(401, { detail: UNKNOWN_BEARER });
    const said = world.reviewing.refusals[verb];
    const refuse = (name: ReviewRefusal): void => send(said[name].status, said[name].body);
    if (!rightsOf(reader).includes("extract_files")) return refuse("no_right");
    if (caseId !== world.case_id || reader.unit !== world.unit || reader.level === null) return refuse("no_case");
    if (reader.level === "viewer") return refuse("viewer");
    const record = (world.candidates as Record<string, unknown>[]).find((c) => c["id"] === candidateId);
    if (record === undefined || record["owning_unit"] !== reader.unit) return refuse("missing");
    if (record["status"] !== "pending") return refuse("not_pending");
    if (options.review_no_answer === true) return void req.socket.destroy();
    if (options.review_answer) return send(options.review_answer.status, options.review_answer.body);
    // Reviewed exactly once: the state changes wherever the proposal is sent.
    const now = verb === "accept" ? "accepted" : "rejected";
    record["status"] = now;
    for (const answers of [world.sent.senior, world.sent.junior]) {
      for (const answer of answers) for (const candidate of answer.candidates) if (candidate["id"] === candidateId) candidate["status"] = now;
    }
    void res;
    send(world.reviewing.done[verb].status, world.reviewing.done[verb].body);
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    stop: () =>
      new Promise<void>((resolve) => {
        for (const res of held) res.destroy();
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
