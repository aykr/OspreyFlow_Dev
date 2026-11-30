/**
 * The fixture Conduit's three resolution routes for the live graph page's match strictness and its explanation (slice GG4i3; scenario RS):
 * `GET` and `PUT /v1/investigations/{id}/resolution/threshold` and `GET .../resolution/explain/{cluster_id}`. In the browser cases it is
 * answered in front of the cases fixture by `liveGraphServer.ts`'s front server; in the pages' Vitest file by `resolutionFront`, below.
 * Either way the page's real server half (the threshold's read and its change) and its real `/v1` forwarder (the explanation) carry every
 * call, with the person's bearer added on the server.
 *
 * **Every answer and every refusal is the real route's** (rule 15's second example): `resolutionWorld.json`'s `answers` and `refusals`
 * were written by running the real routes, the real stream's snapshot (`WorkingSetService.sync`) and its live push (`project_live`) over
 * that world in process (`tests/glass_trees/test_govuk_resolution_scenario.py`, which fails when they stop being the routes'), and this
 * file sends them. It refuses in the routes' order (`services/api/app.py`):
 *  - the router: the threshold's `GET` and `PUT`, the explanation's `GET`; another method is 405;
 *  - the bearer: none is 401 `Not authenticated`; one it does not know is 401;
 *  - the route-level right, before the case's gate: `investigate`, for all three (403 `right_required`), read from the reader's real
 *    `GET /v1/me/rights` answer in the world;
 *  - the case's gate: another case, another unit's, or one the reader holds no level on, is one 404 `investigation_not_found`; the change
 *    needs the Editor level, and a Viewer's is the gate's 403, body or no body;
 *  - the change's body (`SetThresholdRequest`: a number from 0 to 1), else 422: the route's own body where the world recorded that exact
 *    call, the same shape otherwise;
 *  - the explanation's group: one not among the reader's own groups at the case's threshold (gone since, another reader's, never made) is
 *    404 `cluster_not_found`.
 * A call the world holds no answer for is a 500 "not modelled", never an answer made up here. A change that is answered moves the case's
 * threshold and sends every open stream the marker the real live push sends (no figure, no group id). One answer is not the route's,
 * said where it is asked for: `extraPair` adds a pair to an item no store holds (an item of the group not yet on this page). The case's
 * threshold is never set, or set to Balanced, alike: both are 0.95 (`DEFAULT_THRESHOLD`), and the world keys both so. Synthetic
 * throughout (rule 9).
 */
import { readFileSync } from "node:fs";
import { createServer, request as forward } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

type Json = Record<string, unknown>;
export interface Refusal {
  asked: { reader: string; case: string; path: string; method: string; body: unknown; stored: number | null };
  status: number;
  body: unknown;
}
export interface ResolutionWorld {
  case_id: string;
  case_name: string;
  unit: string;
  readers: Record<string, { unit: string; level: string | null; clearance: string }>;
  nodes: { id: string; type: string; properties: Record<string, unknown>; classification: string }[];
  answers: {
    rights: Record<string, { rights: string[] }>;
    threshold: Record<string, { threshold: number }>;
    put: Record<string, { delta: Json; merged: number; split: number; affected: number }>;
    pushed: Record<string, Json>;
    sync: Record<string, { seq: number; op: string; nodes: { id: string; resolution: { cluster_id?: string | null } }[]; edges: unknown[]; withheld: boolean | null }>;
    explain: Record<string, { cluster_id: string; member_node_ids: string[]; pairs: Json[] }>;
  };
  refusals: Record<string, Record<string, Refusal>>;
}

export const RESOLUTION_WORLD = JSON.parse(readFileSync(new URL("./resolutionWorld.json", import.meta.url), "utf8")) as ResolutionWorld;

export interface ResolutionOptions {
  /** The world's reader for each bearer, in the order the readers sign in. */
  readers: string[];
  /** The case's threshold at the start: `null`, never set (Balanced). */
  stored?: number | null;
  extraPair?: boolean;
  /** Every call of that route answered so (a Conduit failing), or cut with no answer (`"cut"`). */
  readFails?: { status: number; body: unknown } | "cut";
  changeFails?: { status: number; body: unknown } | "cut";
  explainFails?: { status: number; body: unknown } | "cut";
}

export interface ResolutionCall {
  method: string;
  path: string;
  reader: string | undefined;
  body: unknown;
}

const THRESHOLD = /^\/v1\/investigations\/([^/]+)\/resolution\/threshold$/;
const EXPLAIN = /^\/v1\/investigations\/([^/]+)\/resolution\/explain\/([^/]+)$/;
export const isResolutionPath = (path: string): boolean => THRESHOLD.test(path) || EXPLAIN.test(path);
/** The world's key for a threshold: the one in force, so never set and Balanced are one (0.95, `DEFAULT_THRESHOLD`). */
export const tauKey = (stored: number | null): string => String(stored ?? 0.95);
const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export function resolutionFixture(options: { caseId: string; tokens: string[]; resolution: ResolutionOptions; push?: (frame: Json) => void }) {
  const world = RESOLUTION_WORLD;
  const calls: ResolutionCall[] = [];
  const state = { stored: options.resolution.stored === undefined ? null : options.resolution.stored };
  const recorded = (route: string, reader: string, caseId: string, path: string, method: string, body: unknown): Refusal | undefined =>
    Object.values(world.refusals[route] ?? {}).find((r) => r.asked.reader === reader && r.asked.case === caseId && r.asked.path === path && r.asked.method === method && sameJson(r.asked.body, body));
  const readerOf = (index: number): string => options.resolution.readers[index] ?? "";
  return {
    calls,
    state,
    /** The reader's snapshot at the case's threshold now, as the real stream sends it on a resync with no last sequence. */
    snapshotFor(index: number): Json {
      const snapshot = world.answers.sync[`${readerOf(index)}|${tauKey(state.stored)}`];
      if (!snapshot) throw new Error(`the world holds no snapshot for ${readerOf(index)} at ${tauKey(state.stored)}`);
      return snapshot as unknown as Json;
    },
    handle(req: IncomingMessage, res: ServerResponse, sent: string): boolean {
      const path = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "");
      const threshold = THRESHOLD.exec(path);
      const explain = EXPLAIN.exec(path);
      if (!threshold && !explain) return false;
      const caseId = (threshold ?? explain)?.[1] ?? "";
      const method = req.method ?? "";
      const header = String(req.headers["authorization"] ?? "");
      const token = header.startsWith("Bearer ") ? header.slice(7) : "";
      const index = options.tokens.indexOf(token);
      const reader = index === -1 ? undefined : options.resolution.readers[index];
      let body: unknown = null;
      try {
        body = sent === "" ? null : JSON.parse(sent);
      } catch {
        body = sent;
      }
      calls.push({ method, path, reader, body });
      const send = (status: number, value: unknown): true => {
        res.statusCode = status;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(value));
        return true;
      };
      const allowed = threshold ? ["GET", "PUT"] : ["GET"];
      if (!allowed.includes(method)) return send(405, { detail: "Method Not Allowed" });
      if (token === "") return send(401, { detail: "Not authenticated" });
      if (reader === undefined) return send(401, { detail: "token is missing required claim: subject ('sub')" });
      if (!(world.answers.rights[reader]?.rights ?? []).includes("investigate")) return send(403, { detail: { error: "right_required", right: "investigate" } });
      const who = world.readers[reader];
      if (caseId !== world.case_id || !who || who.unit !== world.unit || who.level === null) return send(404, { error: "investigation_not_found" });
      const failed = (fails: { status: number; body: unknown } | "cut" | undefined): boolean => {
        if (fails === "cut") {
          req.socket.destroy();
          return true;
        }
        if (fails) send(fails.status, fails.body);
        return fails !== undefined;
      };
      const notModelled = (what: string): true => send(500, { detail: `the fixture does not model ${what} for ${reader} at ${tauKey(state.stored)}` });
      if (threshold && method === "GET") {
        if (failed(options.resolution.readFails)) return true;
        const answer = world.answers.threshold[`${reader}|${tauKey(state.stored)}`];
        return answer ? send(200, answer) : notModelled("the threshold's read");
      }
      if (threshold) {
        if (who.level === "viewer") return send(403, recorded("put", reader, caseId, "resolution/threshold", method, body)?.body ?? { detail: "editor needed" });
        const value = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Json)["threshold"] : undefined;
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
          const known = recorded("put", reader, caseId, "resolution/threshold", method, body);
          return send(422, known?.body ?? { detail: [{ type: "value_error", loc: ["body", "threshold"], msg: "Input should be the route's model", input: body }] });
        }
        if (failed(options.resolution.changeFails)) return true;
        const asked = `${reader}|${tauKey(state.stored)}|${tauKey(value)}`;
        const answer = world.answers.put[asked];
        if (!answer) return notModelled(`the change to ${value}`);
        state.stored = value;
        // Every open stream is sent the real live push's marker: no figure, no group id (ADR-124 decision 1, Amendment 19).
        const marker = world.answers.pushed[`${asked}|${reader}`];
        if (marker && options.push) options.push({ op: marker["op"], reason: marker["reason"], affected_cluster_ids: marker["affected_cluster_ids"] });
        return send(200, answer);
      }
      if (failed(options.resolution.explainFails)) return true;
      const cluster = explain?.[2] ?? "";
      const answer = world.answers.explain[`${reader}|${tauKey(state.stored)}|${cluster}`];
      if (answer) {
        if (!options.resolution.extraPair) return send(200, answer);
        const extra = { ...(answer.pairs[0] as Json), node_b: "p-not-held" };
        return send(200, { ...answer, member_node_ids: [...answer.member_node_ids, "p-not-held"], pairs: [...answer.pairs, extra] });
      }
      // A group that is not among the reader's own at the case's threshold now: the route's 404, whatever the reason.
      const snapshot = world.answers.sync[`${reader}|${tauKey(state.stored)}`];
      if (snapshot && !snapshot.nodes.some((n) => n.resolution.cluster_id === cluster)) return send(404, { error: "cluster_not_found" });
      return notModelled(`the explanation of ${cluster}`);
    },
  };
}

export type ResolutionFixture = ReturnType<typeof resolutionFixture>;

/** A front server for the pages' Vitest file: the resolution routes answered by the fixture, every other path by the cases fixture. */
export async function resolutionFront(casesUrl: string, fixture: ResolutionFixture): Promise<{ url: string; stop: () => Promise<void> }> {
  const target = new URL(casesUrl);
  const server = createServer((req, res) => {
    if (isResolutionPath(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""))) {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => void fixture.handle(req, res, Buffer.concat(chunks).toString("utf8")));
      return;
    }
    const onward = forward({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    req.pipe(onward);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** The reader's snapshot at a threshold, as the stream sends it (`seq` set by the caller's stream). */
export function resolutionSnapshot(reader: string, stored: number | null = null): Json {
  const snapshot = RESOLUTION_WORLD.answers.sync[`${reader}|${tauKey(stored)}`];
  if (!snapshot) throw new Error(`the world holds no snapshot for ${reader} at ${tauKey(stored)}`);
  return { ...(snapshot as unknown as Json), seq: 1 };
}
