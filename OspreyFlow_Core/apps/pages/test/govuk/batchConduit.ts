/**
 * The fixture Conduit's batch expansion and add-by-identifiers routes (slice GG2f2; scenario GW42 onward), answered in front of the cases
 * fixture (`casesConduit.ts`) so the page's real server half reads and writes through `conduit.ts` as it does against the real Conduit.
 *
 * **It refuses as the real routes do (rule 15's second example), in their order** (`services/api/app.py`):
 *  - the router: `POST` and `GET …/batch-expansions[/{job}]`, `POST …/working-set/add-by-identifiers`; another method 405;
 *  - the bearer (401), then the route-level right `investigate` (403 `right_required`), then the case's gate (another case or no level:
 *    one 404 `investigation_not_found`; below the route's level, 403 with the gate's `detail`: the start and the add are Editor, the read
 *    Viewer);
 *  - the start's body is `BatchExpansionInput`, `extra="forbid"`: an unknown key, a `request` without a list `node_ids`, a `depth` outside
 *    1 to 4 or a `name` outside 1 to 200 characters is 422; one already queued or running for the same person in the case is 409
 *    `batch_expansion_running` with the route's `detail` and its id (ADR-151 decision 2);
 *  - a job read: another person's, another case's and a made-up one are one 404 `batch_expansion_not_found` (decision 4);
 *  - the add's body is `AddByIdentifiersRequest` (a list of strings, `confirm`, `with_links`); more than 5,000 once split is 413
 *    `too_many_identifiers` with `received`; a confirmed add past the cap is 409 `limit_exceeded`, nothing added.
 * Every body is recorded, so a case asserts it exactly. A test moves a job on (`jobs`) as the worker would. Synthetic throughout.
 */
import { createServer, request as forward } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { byRole, casesConduit } from "./casesConduit.js";
import type { CasesConduitOptions } from "./casesConduit.js";

export type Level = "viewer" | "editor" | "author";
const RANK: Record<Level, number> = { viewer: 1, editor: 2, author: 3 };

export const NOT_FOUND_CASE = { error: "investigation_not_found" };
export const RIGHT_REQUIRED = { detail: { error: "right_required", right: "investigate" } };
export const BATCH_NOT_FOUND = { error: "batch_expansion_not_found" };
// ADR-151's own sentences (`services/api/batch_expansion.py`).
export const QUEUED_WORDS = "Waiting for the batch expansion to start.";
export const RUNNING_WORDS = "A batch expansion of yours is already running in this case, so another was not started. Follow that one, or wait for it to finish.";
export const FAILED_WORDS = "The batch expansion could not finish, and nothing was saved. Try again, or narrow the expansion.";

export interface BatchReader {
  token: string;
  level?: Level;
  rights?: string[];
}

export interface Job {
  id: string;
  /** The token of the person who started it: anyone else's read is not found. */
  owner: string;
  caseId: string;
  state: "queued" | "running" | "done" | "refused" | "failed";
  words: string;
  view?: { id: string; name: string } | null;
  nodes?: number | null;
  links?: number | null;
  refusal?: { code: string; cap_kind?: string | null; cap?: number | null; would_be?: number | null } | null;
}

export interface Recorded {
  method: string;
  path: string;
  bearer: string;
  body: unknown;
}

export interface BatchWorld {
  jobs: Job[];
  /** What the add-by-identifiers count says, per call; `records` defaults to `found`. */
  counts?: { found: number; matched_nothing?: number; repeated?: number; undecided?: number; records?: number; unread?: number };
  /** A confirmed add past the cap. */
  addCap?: { cap: number; wouldBe: number };
  /** An answer for a job's read in place of the store's own (a body missing a field). */
  readAnswer?: { status: number; body: unknown };
}

const BATCH = /^\/v1\/investigations\/([^/]+)\/batch-expansions(?:\/([^/]+))?$/;
const ADD = /^\/v1\/investigations\/([^/]+)\/working-set\/add-by-identifiers$/;
export const isBatchPath = (path: string): boolean => BATCH.test(path) || ADD.test(path);

const isList = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === "string");
const pieces = (texts: string[]): string[] => texts.flatMap((t) => t.split(/[,\r\n]+/)).flatMap((p) => p.trim().split(/\s+/)).filter((p) => p !== "");

export function batchFixture(options: { caseId: string; readers: BatchReader[]; world: BatchWorld }) {
  const calls: Recorded[] = [];
  const { world } = options;
  let made = 0;
  const jobBody = (job: Job): Record<string, unknown> => ({
    id: job.id,
    state: job.state,
    words: job.words,
    view: job.view === undefined || job.view === null ? null : { id: job.view.id, case_id: job.caseId, name: job.view.name, created_by: "acct-reader", created_at: "2026-11-29T10:00:00Z", shared: false, items: [] },
    nodes: job.nodes ?? null,
    links: job.links ?? null,
    refusal: job.refusal ?? null,
  });
  return {
    calls,
    handle(req: IncomingMessage, res: ServerResponse, sent: string): boolean {
      const path = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "");
      const method = req.method ?? "";
      const batch = BATCH.exec(path);
      const add = ADD.exec(path);
      if (!batch && !add) return false;
      const send = (status: number, body: unknown): true => {
        res.statusCode = status;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(body));
        return true;
      };
      const header = String(req.headers["authorization"] ?? "");
      const token = header.startsWith("Bearer ") ? header.slice(7) : "";
      let body: unknown = null;
      try {
        body = sent === "" ? null : JSON.parse(sent);
      } catch {
        body = sent;
      }
      calls.push({ method, path, bearer: token, body });
      const jobId = batch?.[2];
      const allowed = add ? ["POST"] : jobId === undefined ? ["POST"] : ["GET"];
      if (!allowed.includes(method)) return send(405, { detail: "Method Not Allowed" });
      if (token === "") return send(401, { detail: "Not authenticated" });
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return send(401, { detail: "token is missing required claim: subject ('sub')" });
      if (!(reader.rights ?? ["investigate"]).includes("investigate") && !(jobId !== undefined)) return send(403, RIGHT_REQUIRED);
      const caseId = (batch ?? add)?.[1];
      if (caseId !== options.caseId || reader.level === undefined) return send(404, NOT_FOUND_CASE);
      const needed: Level = jobId !== undefined ? "viewer" : "editor";
      if (RANK[reader.level] < RANK[needed]) return send(403, { detail: `this needs the ${needed} level on the case` });
      const asked = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : undefined;
      if (jobId !== undefined) {
        if (world.readAnswer) return send(world.readAnswer.status, world.readAnswer.body);
        const job = world.jobs.find((j) => j.id === jobId && j.owner === token && j.caseId === caseId);
        return job ? send(200, jobBody(job)) : send(404, BATCH_NOT_FOUND);
      }
      if (add) {
        if (!asked || !isList(asked["identifiers"]) || (asked["confirm"] !== undefined && typeof asked["confirm"] !== "boolean")) return send(422, { detail: [{ msg: "Input should be a valid list" }] });
        const read = pieces(asked["identifiers"]).length;
        if (read > 5000) return send(413, { error: "too_many_identifiers", cap: 5000, received: read, message: `${read.toLocaleString("en-GB")} identifiers were given; one request reads at most 5,000. Nothing was added. Split the list and add it in parts.` });
        const c = world.counts ?? { found: read };
        const counts = { read, found: c.found, matched_nothing: c.matched_nothing ?? read - c.found, repeated: c.repeated ?? 0, undecided: c.undecided ?? 0, records: c.records ?? c.found, unread: c.unread ?? 0 };
        if (asked["confirm"] === true && world.addCap) return send(409, { error: "limit_exceeded", cap_kind: "nodes", cap: world.addCap.cap, would_be: world.addCap.wouldBe, options: ["save_as_view", "filter", "promote_to_batch"] });
        return send(200, { counts, added: asked["confirm"] === true ? { delta: { seq: 2, op: "add", nodes: [], edges: [] }, links_among: "not_asked", clusters: null } : null });
      }
      // The start: `BatchExpansionInput`, `extra="forbid"`.
      const request = asked?.["request"];
      const r = typeof request === "object" && request !== null && !Array.isArray(request) ? (request as Record<string, unknown>) : undefined;
      const depth = r?.["depth"] ?? 1;
      const name = asked?.["name"];
      const types = r?.["edge_types"] ?? null;
      if (
        !asked ||
        Object.keys(asked).some((key) => !["request", "justification", "name"].includes(key)) ||
        !r ||
        !isList(r["node_ids"]) ||
        typeof depth !== "number" ||
        depth < 1 ||
        depth > 4 ||
        !(types === null || isList(types)) ||
        !(name === undefined || name === null || (typeof name === "string" && name.length >= 1 && name.length <= 200))
      ) {
        return send(422, { detail: [{ msg: "Input should be valid" }] });
      }
      const running = world.jobs.find((j) => j.owner === token && j.caseId === caseId && (j.state === "queued" || j.state === "running"));
      if (running) return send(409, { error: "batch_expansion_running", detail: RUNNING_WORDS, id: running.id });
      made += 1;
      const job: Job = { id: `bj-${made}`, owner: token, caseId, state: "queued", words: QUEUED_WORDS };
      world.jobs.push(job);
      return send(202, jobBody(job));
    },
  };
}

/** The cases fixture with the batch routes answered in front of it: one address for the page's server half, as the real Conduit has. */
export async function batchConduit(options: { caseId: string; readers: BatchReader[]; world: BatchWorld; cases: CasesConduitOptions }) {
  const cases = await casesConduit(byRole(options.cases));
  const fixture = batchFixture(options);
  const front = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const sent = Buffer.concat(chunks).toString("utf8");
      if (fixture.handle(req, res, sent)) return;
      const target = new URL(cases.url);
      const onward = forward({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      });
      onward.end(sent);
    });
  });
  await new Promise<void>((resolve) => front.listen(0, "127.0.0.1", resolve));
  const port = (front.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls: fixture.calls,
    cases,
    stop: async (): Promise<void> => {
      await new Promise<void>((resolve) => {
        front.close(() => resolve());
        front.closeAllConnections();
      });
      await cases.stop();
    },
  };
}
