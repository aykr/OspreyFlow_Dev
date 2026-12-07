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
 *
 * **A saved view** (slice GA1d; `services/api/app.py`'s `list_case_views`, `list_questions_route`, `ask_question_route`,
 * `will_read_route` and the two review routes; `services/api/case_views.py`'s store). Each route that takes a view's id refuses as the
 * real one does, in its order: the router, the bearer, the right, the case's gate and level, then the id's own length (FastAPI's 422,
 * the query's for a read or a review, the body's for a post, a post's body checked whole first), then the view: one the reader may not
 * see (another's private view, another case's, none at all) is the store's one `404 {"error": "view_not_found"}`. A view's
 * conversation is `sent_in_view`'s, never mixed with the case's (`sent`); a question asked in a view is kept there, its proposals kept
 * with the view; and a proposal kept with a view is found only with that view named (`view_clause`), so without it, or through another
 * view, it is the same 404 as one that does not exist. `GET .../views` (`investigate`, R103, then the Viewer's level) is `views_sent`. Every one of
 * these answers and refusals is the world's, and `test_govuk_ask_scenario.py` holds each to the real routes run over the same world.
 *
 * **An answer's two writes** (slice GA1e; `services/api/app.py`'s `add_by_ids_route` and `save_case_view`). `POST .../working-set/add-by-ids`
 * and `POST .../views` refuse as the real routes do, in their order: the router (another method is 405), the bearer, the right
 * (`investigate`, the 403 `right_required`, before the case's gate), the case's gate (one 404) and, for the add, the Editor's level (a
 * Viewer's 403, before the body); then the body, as the models validate it (more than 50,000 ids to add, or 10,000 to save, is the route's
 * 422, modelled at one over; a view's name empty or over 200 characters, the same). What passes is the world's `adding.answers` and
 * `saving.answers`, found by the reader and the ids posted exactly: an add or a save the world holds no answer for is not modelled (500),
 * never a grant of the fixture's own. A saved view's `id` and `created_at`, which the store makes, are this fixture's; its name is the name
 * posted. A test may answer a write that passes every gate with the world's cap refusal or the add of items the Vault no longer holds
 * (`add_answer`), or with none at all (`add_no_answer`, `save_no_answer`).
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
    /** Slice GA1d: each refusal of a post in a view, for each of the two routes. */
    view_refusals: Record<"ask" | "will_read", Record<AskViewRefusal, Canned>>;
    answer: Answer;
    will_read: Record<string, unknown>;
    bound: Canned;
  };
  /** Slice GA1c: each refusal of a review, by the names the scenario test runs the real routes under, and each review done. */
  reviewing: {
    refusals: Record<"accept" | "reject", Record<ReviewRefusal, Canned>>;
    done: Record<"accept" | "reject", Canned>;
    /** Slice GA1d: each refusal of a review with a view, and a reject done in a view. */
    view_refusals: Record<"accept" | "reject", Record<ReviewViewRefusal, Canned>>;
    done_in_view: Canned;
  };
  /** Slice GA1d: the case's saved views, as the store keeps them (`StoredCaseView`). */
  saved_views: SavedView[];
  /** What `GET .../views` sends each reader, and its refusals. */
  views_sent: Record<string, Record<string, unknown>[]>;
  views_refusals: Record<"no_right" | "unshared" | "elsewhere" | "no_case", Canned>;
  /** Each reader's view conversations, by view (`GET .../questions?view_id=`), and the refusals of one. */
  sent_in_view: Record<string, Record<string, Answer[]>>;
  view_refusals: Record<"no_right" | "unshared" | "no_case" | "hidden" | "gone" | "too_long", Canned>;
  /** Slice GA1e: what the real add-by-ids route answers each add the page makes, the cap's refusal, items the Vault no longer holds, and
   * each refusal in the route's order. */
  adding: {
    answers: (Canned & { reader: string; node_ids: string[]; link_ids: string[] })[];
    gone: Canned;
    cap: Canned;
    refusals: Record<AddRefusal, Canned>;
  };
  /** Slice GA1e: what the real views route answers each save of an answer's nodes (`<made>` where the store made a value, `<as sent>` for
   * the name posted), and each refusal in the route's order. */
  saving: {
    answers: (Canned & { reader: string; node_ids: string[] })[];
    refusals: Record<SaveRefusal, Canned>;
  };
}

/** Slice GA1e: the refusals of the two writes, by the names the scenario test runs the real routes under. */
export type AddRefusal = "no_right" | "no_right_no_case" | "unshared" | "elsewhere" | "no_case" | "viewer" | "viewer_bad_body" | "too_many";
export type SaveRefusal = "no_right" | "no_right_no_case" | "unshared" | "elsewhere" | "no_case" | "empty_name" | "long_name" | "too_many";
/** What each route takes (`AddByIdsRequest.node_ids`, `CaseViewInput.node_ids` and `name`); the world models one over each. */
const MAX_ADD = 50_000;
const MAX_SAVE = 10_000;
const MAX_VIEW_NAME = 200;
/** What the store makes of a saved view, here: its id, numbered by the fixture, and when. */
export const SAVED_AT = "2026-11-29T12:00:00Z";
export const savedViewId = (n: number): string => `v-saved-${n}`;

export interface SavedView {
  id: string;
  case_id: string;
  name: string;
  created_by: string;
  created_at: string;
  shared: boolean;
  filter: Record<string, unknown>;
}

/** Slice GA1d: the refusals of a post or a review with a view, by the names the scenario test runs the real routes under. */
export type AskViewRefusal = "unshared" | "viewer_hidden" | "hidden_too_long" | "too_long_view" | "hidden" | "gone";
export type ReviewViewRefusal = "unshared" | "viewer_hidden" | "too_long_view" | "hidden" | "gone" | "without_view" | "other_view";
/** A view's id the routes take: 1 to 64 characters (`Query(min_length=1, max_length=64)`, `ScopeRequest.view_id`). */
const MAX_VIEW_ID = 64;

export type ReviewRefusal = "no_right" | "no_right_no_case" | "engineer" | "unshared" | "elsewhere" | "no_case" | "viewer" | "viewer_foreign" | "foreign" | "missing" | "not_pending" | "rejected_not_pending";

/** A fresh copy of the world each time, so a test that changes a body changes no other test's. */
export const askWorld = (): World => JSON.parse(readFileSync(new URL("./askWorld.json", import.meta.url), "utf8")) as World;

/** FC3 (C-2108): the world with one more answer, the latest in each reader's conversation, citing these items on the graph
 * (`graph_citations`, as the route sends them, already filtered for the reader). */
export function askWorldCiting(question: string, citations: string[][]): World {
  const world = askWorld();
  const latest = {
    ...(world.sent.senior[0] as Answer),
    id: "q-cites",
    question,
    answer: "These items are named in the case [G-1].",
    graph_citations: citations.map((node_ids, i) => ({ number: i + 1, label: `[G-${i + 1}]`, node_ids, link_ids: [], about: "named in the case" })),
    created_at: "2026-11-05T09:00:00Z",
  } as Answer;
  world.sent.senior.push(latest);
  world.sent.junior.push(latest);
  return world;
}

/** The rights each role of the world holds, of those the page and the routes ask about (`rights_for` in `packages/schemas/rights.py`,
 * which `test_govuk_ask_scenario.py` holds this to): `GET /v1/me/rights` answers these, sorted, for the page reads no other. */
export const ROLE_RIGHTS: Record<string, string[]> = {
  analyst: ["ask_model", "extract_files", "investigate"],
  data_engineer: ["investigate"],
  // R90's Viewer (the junior): read_cases by their role, none of the asked rights; the asked ones as single-right roles.
  reports_viewer: [],
  "right:ask_model": ["ask_model"],
  "right:extract_files": ["extract_files"],
  "right:investigate": ["investigate"],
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

/** PV-ASK: the deployment's own model, offered for Ask the case (`OfferedEngine`, `packages/schemas/model.py`). */
export const LOCAL_ENGINE = { name: "local", label: "The deployment’s own model", roles: ["extraction"], default_for: ["extraction"], privacy_contract: false, available: true, reason: null };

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
  /** PV-ASK: the case's engines (`GET /v1/investigations/{id}/models/engines`) in place of the one local engine for Ask. */
  engines_answer?: Canned;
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
  /** What `GET .../views` answers in place of `views_sent` (slice GA1d: a view deleted meanwhile, a list that fails). */
  views_answer?: Canned;
  views_no_answer?: boolean;
  /** An add that passes every gate is answered this in place of the world's answer for it (slice GA1e: `adding.cap`, `adding.gone`). */
  add_answer?: Canned;
  add_no_answer?: boolean;
  /** A save that passes every gate is answered this in place of the world's answer for it (slice GA1e). */
  save_answer?: Canned;
  save_no_answer?: boolean;
}

export interface AskConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

/** The resolver's reason for a bearer it does not know: one of its own sentences, standing for all. */
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";

/** A refusal's body with the question as posted where the world file holds `<as sent>`, and the view's id where it holds
 * `<view as sent>` (slice GA1d). */
function asSent(value: unknown, question: unknown, view?: unknown): unknown {
  if (value === "<as sent>") return question;
  if (value === "<view as sent>") return view;
  if (Array.isArray(value)) return value.map((v) => asSent(v, question, view));
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, asSent(v, question, view)]));
  return value;
}

/** The view store's gate (`CaseViewStore.get`): the case's view by that id, for its creator always and anyone else once shared. */
const seesView = (world: World, caseId: string, viewId: string, reader: WorldReader): boolean =>
  world.saved_views.some((v) => v.id === viewId && v.case_id === caseId && (v.shared || v.created_by === reader.id));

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
    // A view's id in the query (slice GA1d): a read's and a review's. One given twice is not modelled.
    const query = new URLSearchParams(url.split("?")[1] ?? "");
    if (query.getAll("view_id").length > 1) return send(500, { detail: "the fixture Conduit does not model a view's id given twice" });
    const viewId = query.get("view_id") ?? undefined;
    if (review) return answerReview(req, res, method, review[1] as string, review[2] as string, review[3] as "accept" | "reject", viewId, send);
    // PV-ASK: the case's engines, as the route answers any Viewer of the case: one local engine for Ask (`extraction`) unless told.
    if (/^\/v1\/investigations\/[^/]+\/models\/engines$/.test(path)) {
      if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
      return canned(options.engines_answer, undefined, () => send(200, { engines: [LOCAL_ENGINE] }));
    }
    const viewsList = /^\/v1\/investigations\/([^/]+)\/views$/.exec(path);
    if (viewsList && method === "GET") return answerViews(req, res, viewsList[1] as string, send);
    // An answer's two writes (slice GA1e): the add, and a save of a view (the views' list answers GET and POST alone).
    const adding = /^\/v1\/investigations\/([^/]+)\/working-set\/add-by-ids$/.exec(path);
    if (adding) return answerWrite(req, method, adding[1] as string, "add", text, send);
    if (viewsList) return method === "POST" ? answerWrite(req, method, viewsList[1] as string, "save", text, send) : send(405, { detail: "Method Not Allowed" });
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
      if (viewId !== undefined) {
        // A view's conversation (slice GA1d): the id's length, then the view store's gate, then the view's own conversation.
        if (viewId === "") return send(500, { detail: "the fixture Conduit does not model an empty view id" });
        const said = world.view_refusals;
        if ([...viewId].length > MAX_VIEW_ID) return send(said.too_long.status, asSent(said.too_long.body, undefined, viewId));
        if (!seesView(world, caseId as string, viewId, reader)) return send(said.hidden.status, said.hidden.body);
        if (options.no_answer === true) return void req.socket.destroy();
        if (options.answer) return send(options.answer.status, options.answer.body);
        const inView = world.sent_in_view[key]?.[viewId];
        if (inView === undefined) return send(500, { detail: `the fixture Conduit has no route answer for ${key} in ${viewId}` });
        return send(200, inView);
      }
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
    const { question, read_from: readFrom, view_id: postedView } = posted as Record<string, unknown>;
    const length = typeof question === "string" ? [...question].length : undefined;
    // The view's id (slice GA1d), validated with the rest of the body: a body with two faults is not modelled.
    if (postedView !== undefined && postedView !== null && (typeof postedView !== "string" || postedView === "")) return send(500, { detail: "the fixture Conduit does not model a view id that is not text" });
    const viewTooLong = typeof postedView === "string" && [...postedView].length > MAX_VIEW_ID;
    const questionWrong = length !== undefined && (length > MAX_QUESTION_CHARS || (!willRead && length < 1));
    const readFromWrong = readFrom !== undefined && readFrom !== null && !READ_FROM.includes(readFrom as string);
    if (viewTooLong && (questionWrong || readFromWrong)) return send(500, { detail: "the fixture Conduit does not model a body with two faults" });
    if (willRead) {
      if (question !== undefined && question !== null && length === undefined) return send(500, { detail: "the fixture Conduit does not model a question that is not text" });
      if (length !== undefined && length > MAX_QUESTION_CHARS) return postRefuse("too_long", question);
    } else {
      if (length === undefined) return send(500, { detail: "the fixture Conduit does not model a question that is not text" });
      if (length < 1) return postRefuse("too_short", question);
      if (length > MAX_QUESTION_CHARS) return postRefuse("too_long", question);
    }
    if (readFromWrong) return postRefuse("bad_read_from");
    const inView = typeof postedView === "string" ? postedView : undefined;
    if (inView !== undefined) {
      // Asked in a view: the id's length, then the view store's gate (the route's `_view_node_ids`), before anything is read.
      const said = world.asking.view_refusals[willRead ? "will_read" : "ask"];
      if (viewTooLong) return send(said.too_long_view.status, asSent(said.too_long_view.body, question, inView));
      if (!seesView(world, caseId as string, inView, reader)) return send(said.hidden.status, said.hidden.body);
    }

    if (willRead) return canned(options.will_answer, options.will_no_answer, () => send(200, world.asking.will_read));
    if (options.ask_silent === true) {
      held.add(res);
      return;
    }
    canned(options.ask_answer, options.ask_no_answer, () => {
      const asked = { ...structuredClone(world.asking.answer), question } as Answer;
      // The question is in the asker's conversation from now on, as the route keeps it: a view's, kept with the view and its proposals
      // with it (slice GA1d), or the case's own.
      if (inView !== undefined) {
        for (const candidate of asked.candidates) candidate["view_id"] = inView;
        world.candidates.push(...(asked.candidates as { id: string }[]).map((c) => structuredClone(c)));
        ((world.sent_in_view[key] ??= {})[inView] ??= []).push(asked);
      } else if (key === "senior" || key === "junior") world.sent[key].push(asked);
      send(200, asked);
    });
  };
  /** A review (slice GA1c), in the routes' order: the right (`extract_files`), the case's gate and level, the candidate (another unit's
   * is the same 404 as a missing one), then not pending (409). A review made changes the proposal's state in what every reader is sent. */
  const answerReview = (req: IncomingMessage, res: ServerResponse, method: string, caseId: string, candidateId: string, verb: "accept" | "reject", viewId: string | undefined, send: (status: number, body: unknown) => void): void => {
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
    if (viewId !== undefined) {
      // In a view (slice GA1d): the id's length, then the view store's gate, before the candidate.
      if (viewId === "") return send(500, { detail: "the fixture Conduit does not model an empty view id" });
      const inView = world.reviewing.view_refusals[verb];
      if ([...viewId].length > MAX_VIEW_ID) return send(inView.too_long_view.status, asSent(inView.too_long_view.body, undefined, viewId));
      if (!seesView(world, caseId, viewId, reader)) return send(inView.hidden.status, inView.hidden.body);
    }
    const record = (world.candidates as Record<string, unknown>[]).find((c) => c["id"] === candidateId);
    if (record === undefined || record["owning_unit"] !== reader.unit) return refuse("missing");
    // A proposal kept with a view is read only through that view (`view_clause`): without it, or through another, it is not found.
    if (record["view_id"] !== null && record["view_id"] !== undefined && record["view_id"] !== viewId) return refuse("missing");
    if (record["status"] !== "pending") return refuse("not_pending");
    if (options.review_no_answer === true) return void req.socket.destroy();
    if (options.review_answer) return send(options.review_answer.status, options.review_answer.body);
    // Reviewed exactly once: the state changes wherever the proposal is sent.
    const now = verb === "accept" ? "accepted" : "rejected";
    record["status"] = now;
    const inViews = Object.values(world.sent_in_view).flatMap((byView) => Object.values(byView));
    for (const answers of [world.sent.senior, world.sent.junior, ...inViews]) {
      for (const answer of answers) for (const candidate of answer.candidates) if (candidate["id"] === candidateId) candidate["status"] = now;
    }
    void res;
    const done = viewId !== undefined && verb === "reject" ? world.reviewing.done_in_view : world.reviewing.done[verb];
    send(done.status, done.body);
  };
  /** An answer's two writes (slice GA1e), in the real routes' order: the bearer, the right, the case's gate, the add's level, the body,
   * then the world's answer for exactly what was posted. */
  let saved = 0;
  const answerWrite = (req: IncomingMessage, method: string, caseId: string, kind: "add" | "save", text: string, send: (status: number, body: unknown) => void): void => {
    if (method !== "POST") return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const key = options.readers.find((r) => r.token === token)?.key;
    const reader = key === undefined ? undefined : world.readers[key];
    if (key === undefined || !reader) return send(401, { detail: UNKNOWN_BEARER });
    const refusals: Record<string, Canned> = kind === "add" ? world.adding.refusals : world.saving.refusals;
    const refuse = (name: string, posted?: unknown): void => send((refusals[name] as Canned).status, asSent((refusals[name] as Canned).body, posted));
    if (!rightsOf(reader).includes("investigate")) return refuse("no_right");
    if (caseId !== world.case_id || reader.unit !== world.unit || reader.level === null) return refuse("no_case");
    if (kind === "add" && reader.level === "viewer") return refuse("viewer");
    let posted: unknown;
    try {
      posted = JSON.parse(text);
    } catch {
      return send(500, { detail: "the fixture Conduit does not model a body that is not JSON" });
    }
    const texts = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === "string");
    const body = typeof posted === "object" && posted !== null && !Array.isArray(posted) ? (posted as Record<string, unknown>) : undefined;
    const allowed = kind === "add" ? ["node_ids", "link_ids"] : ["name", "node_ids"];
    if (body === undefined || Object.keys(body).some((k) => !allowed.includes(k))) return send(500, { detail: "the fixture Conduit does not model this body" });
    const nodeIds = body["node_ids"];
    if (kind === "add") {
      const linkIds = body["link_ids"];
      if (!texts(nodeIds) || !texts(linkIds)) return send(500, { detail: "the fixture Conduit does not model ids that are not lists of text" });
      if (nodeIds.length > MAX_ADD) return nodeIds.length === MAX_ADD + 1 && linkIds.length === 0 ? refuse("too_many", nodeIds) : send(500, { detail: "the fixture Conduit models one over the add's limit alone" });
      if (options.add_no_answer === true) return void req.socket.destroy();
      if (options.add_answer) return send(options.add_answer.status, options.add_answer.body);
      const held = world.adding.answers.find((a) => a.reader === key && JSON.stringify(a.node_ids) === JSON.stringify(nodeIds) && JSON.stringify(a.link_ids) === JSON.stringify(linkIds));
      if (held === undefined) return send(500, { detail: `the fixture Conduit has no route answer for ${key}'s add of these ids` });
      return send(held.status, held.body);
    }
    const name = body["name"];
    if (typeof name !== "string" || !texts(nodeIds)) return send(500, { detail: "the fixture Conduit does not model a save that is not a name and a list of ids" });
    const length = [...name].length;
    if ((length === 0 || length > MAX_VIEW_NAME) && nodeIds.length > MAX_SAVE) return send(500, { detail: "the fixture Conduit does not model a body with two faults" });
    if (length === 0) return refuse("empty_name", name);
    if (length > MAX_VIEW_NAME) return refuse("long_name", name);
    if (nodeIds.length > MAX_SAVE) return nodeIds.length === MAX_SAVE + 1 ? refuse("too_many", nodeIds) : send(500, { detail: "the fixture Conduit models one over the save's limit alone" });
    if (options.save_no_answer === true) return void req.socket.destroy();
    if (options.save_answer) return send(options.save_answer.status, options.save_answer.body);
    const held = world.saving.answers.find((a) => a.reader === key && JSON.stringify(a.node_ids) === JSON.stringify(nodeIds));
    if (held === undefined) return send(500, { detail: `the fixture Conduit has no route answer for ${key}'s save of these ids` });
    saved += 1;
    send(held.status, { ...(held.body as Record<string, unknown>), id: savedViewId(saved), created_at: SAVED_AT, name });
  };
  /** `GET .../views` (slice GA1d), in the real route's order: the bearer, then `investigate` (the owner's R103), then the case's gate at
   * the Viewer's level, then the reader's views as the route lists them (`views_sent`). */
  const answerViews = (req: IncomingMessage, res: ServerResponse, caseId: string, send: (status: number, body: unknown) => void): void => {
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const key = options.readers.find((r) => r.token === token)?.key;
    const reader = key === undefined ? undefined : world.readers[key];
    if (key === undefined || !reader) return send(401, { detail: UNKNOWN_BEARER });
    if (!rightsOf(reader).includes("investigate")) return send(world.views_refusals.no_right.status, world.views_refusals.no_right.body);
    if (caseId !== world.case_id || reader.unit !== world.unit || reader.level === null) return send(world.views_refusals.no_case.status, world.views_refusals.no_case.body);
    if (options.views_no_answer === true) return void req.socket.destroy();
    if (options.views_answer) return send(options.views_answer.status, options.views_answer.body);
    const listed = world.views_sent[key];
    if (listed === undefined) return send(500, { detail: `the fixture Conduit has no views answer for ${key}` });
    void res;
    send(200, listed);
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
