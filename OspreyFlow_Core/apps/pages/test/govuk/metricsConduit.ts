/**
 * The fixture Conduit's three metric routes for the live graph page's ranking (slice GG4i2; scenario MT), answered in front of the cases
 * fixture by `liveGraphServer.ts`'s front server, so the page's real `/v1` forwarder (`server/forward.ts`) carries every call, with the
 * person's bearer added on the server.
 *
 * **Every answer and every refusal is the real route's** (rule 15's second example): `metricsWorld.json`'s `answers` and `refusals` were
 * written by running the real routes over that world in process (`tests/glass_trees/test_govuk_metrics_scenario.py`, which fails when they
 * stop being the routes'), and this file sends them. It refuses in the routes' order (`services/api/app.py`):
 *  - the router: `POST .../compute/{metric}`, `POST .../connection-strength`, `POST .../rarity`; another method is 405;
 *  - the bearer: none is 401 `Not authenticated`; one it does not know is 401;
 *  - the route-level right, before the case's gate: `run_analysis` for compute, `investigate` for the other two (403 `right_required`),
 *    read from the reader's real `GET /v1/me/rights` answer in the world;
 *  - the case's Viewer gate: another case, another unit's, or one the reader holds no level on, is one 404 `investigation_not_found`;
 *  - the path's metric (one of the route's eight) and the body (`ComputeMetricRequest`, `ConnectionStrengthRequest`, `RarityRequest`),
 *    else 422: the route's own body where the world recorded that exact call, the same shape otherwise. An unknown key is dropped.
 * A call the world holds no answer for is a 500 "not modelled", never an answer made up here. Two answers are not the route's, each said
 * where it is asked for: `extraValue` adds a value for an id no store holds (the race of an item taken off between the route's read and the
 * page's), and `jobAnswer` answers the route's job shape (`answers.huge`) to a graph below its limit. Synthetic throughout (rule 9).
 */
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";

import { edgeOf, nodeOf } from "./liveGraphServer.js";

type Json = Record<string, unknown>;
export interface WorldNode {
  id: string;
  type: string;
  properties: Record<string, unknown>;
  classification: string;
}
export interface WorldLink {
  id: string;
  type: string;
  source: string;
  target: string;
  classification: string;
}
export interface Refusal {
  asked: { reader: string; case: string; path: string; method: string; body: unknown };
  status: number;
  body: unknown;
}
export interface MetricsWorld {
  case_id: string;
  unit: string;
  readers: Record<string, { unit: string; level: string | null }>;
  nodes: WorldNode[];
  links: WorldLink[];
  seeded: string[];
  relay: string[];
  principal: string;
  answers: {
    rights: Record<string, { rights: string[] }>;
    view: Record<string, { nodes: string[]; edges: string[] }>;
    seeded_view: Record<string, { nodes: string[]; edges: string[] }>;
    compute: Record<string, Json>;
    seeded: Record<string, Json>;
    strength: Record<string, Json>;
    rarity: Record<string, Json>;
    sprawl: Record<string, Json>;
    huge: Record<string, Json>;
  };
  refusals: Record<string, Record<string, Refusal>>;
}

export const METRICS_WORLD = JSON.parse(readFileSync(new URL("./metricsWorld.json", import.meta.url), "utf8")) as MetricsWorld;

/** What the case's working set holds: the seeded set, the world after A12's expansion, 1,204 items in a line, or 20,000. */
export type Membership = "seeded" | "main" | "sprawl" | "huge";

export interface MetricsOptions {
  /** The world's reader for each bearer, in the order the readers sign in. */
  readers: string[];
  membership?: Membership;
  extraValue?: boolean;
  jobAnswer?: boolean;
  /** Every call answered so (a Conduit failing), or cut with no answer (`"cut"`). */
  fails?: { status: number; body: unknown } | "cut";
}

export interface MetricsCall {
  method: string;
  path: string;
  reader: string | undefined;
  body: unknown;
}

export const METRIC_NAMES = ["degree", "weighted_degree", "betweenness", "eigenvector", "pagerank", "clustering_coefficient", "communities", "clique_metric"];
const AT_ROUTE = /^\/v1\/investigations\/([^/]+)\/(compute\/[^/]+|connection-strength|rarity)$/;
export const isMetricsPath = (path: string): boolean => AT_ROUTE.test(path);

const isList = (value: unknown): value is unknown[] => Array.isArray(value);
const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The body's own 422, as the route's model refuses it; `undefined` when the body is the model's. */
function bodyRefused(route: string, body: unknown): boolean {
  const asked = typeof body === "object" && body !== null && !isList(body) ? (body as Json) : undefined;
  if (asked === undefined) return true;
  if (route.startsWith("compute/")) return ["k_min", "k_max"].some((k) => asked[k] !== undefined && !Number.isInteger(asked[k]));
  if (route === "connection-strength") {
    const ids = asked["edge_ids"];
    return !(ids === undefined || ids === null || (isList(ids) && ids.length <= 50_000 && ids.every((id) => typeof id === "string")));
  }
  const scope = asked["scope"] ?? "dataset";
  const pairs = asked["pairs"] ?? [];
  return !(scope === "dataset" || scope === "case") || !isList(pairs) || !pairs.every((p) => isList(p) && p.length === 2);
}

export function metricsFixture(options: { caseId: string; tokens: string[]; metrics: MetricsOptions }) {
  const world = METRICS_WORLD;
  const calls: MetricsCall[] = [];
  const state = { membership: options.metrics.membership ?? ("main" as Membership) };
  const recorded = (route: string, reader: string, caseId: string, path: string, method: string, body: unknown): Refusal | undefined =>
    Object.values(world.refusals[route] ?? {}).find((r) => r.asked.reader === reader && r.asked.case === caseId && r.asked.path === path && r.asked.method === method && sameJson(r.asked.body, body));
  return {
    calls,
    state,
    handle(req: IncomingMessage, res: ServerResponse, sent: string): boolean {
      const path = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "");
      const at = AT_ROUTE.exec(path);
      if (!at) return false;
      const [, caseId, tail] = at as unknown as [string, string, string];
      const method = req.method ?? "";
      const header = String(req.headers["authorization"] ?? "");
      const token = header.startsWith("Bearer ") ? header.slice(7) : "";
      const index = options.tokens.indexOf(token);
      const reader = index === -1 ? undefined : options.metrics.readers[index];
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
      const route = tail.startsWith("compute/") ? "compute" : tail === "connection-strength" ? "strength" : "rarity";
      if (method !== "POST") return send(405, { detail: "Method Not Allowed" });
      if (token === "") return send(401, { detail: "Not authenticated" });
      if (reader === undefined) return send(401, { detail: "token is missing required claim: subject ('sub')" });
      const right = route === "compute" ? "run_analysis" : "investigate";
      if (!(world.answers.rights[reader]?.rights ?? []).includes(right)) return send(403, { detail: { error: "right_required", right } });
      const who = world.readers[reader];
      if (caseId !== world.case_id || !who || who.unit !== world.unit || who.level === null) return send(404, { error: "investigation_not_found" });
      const metric = route === "compute" ? tail.slice("compute/".length) : "";
      if ((route === "compute" && !METRIC_NAMES.includes(metric)) || bodyRefused(tail, body)) {
        const known = recorded(route, reader, caseId, tail, method, body);
        return send(422, known?.body ?? { detail: [{ type: "value_error", loc: ["body"], msg: "Input should be the route's model", input: body }] });
      }
      const fails = options.metrics.fails;
      if (fails === "cut") {
        req.socket.destroy();
        return true;
      }
      if (fails) return send(fails.status, fails.body);
      const notModelled = (): true => send(500, { detail: `the fixture does not model ${route} for ${reader} over ${state.membership}` });
      if (route === "compute") {
        if (options.metrics.jobAnswer) return send(200, world.answers.huge["analyst|degree"]);
        const book = state.membership === "main" ? world.answers.compute : world.answers[state.membership];
        const answer = book[`${reader}|${metric}`];
        if (!answer) return notModelled();
        const values = answer["values"] as Record<string, number> | null;
        return send(200, options.metrics.extraValue && values ? { ...answer, values: { ...values, "n-not-held": 99 } } : answer);
      }
      if (state.membership !== "main") return notModelled();
      const answer = (route === "strength" ? world.answers.strength : world.answers.rarity)[reader];
      return answer ? send(200, answer) : notModelled();
    },
  };
}

/** The stream's frame for the reader: the snapshot of what they may see of the membership (`seeded` or `main`), as the stream sends it. */
export function metricsSnapshot(reader: string, membership: "seeded" | "main" = "main"): Record<string, unknown> {
  const view = (membership === "main" ? METRICS_WORLD.answers.view : METRICS_WORLD.answers.seeded_view)[reader];
  if (!view) throw new Error(`the world holds no view for ${reader}`);
  return { seq: 1, op: "snapshot", withheld: false, ...framed(view.nodes, view.edges) };
}

/** The frame A12's expansion sends the reader: what the expanded set adds to the seeded one, as they may see it. */
export function metricsExpansion(reader: string): Record<string, unknown> {
  const all = METRICS_WORLD.answers.view[reader];
  const seeded = METRICS_WORLD.answers.seeded_view[reader];
  if (!all || !seeded) throw new Error(`the world holds no view for ${reader}`);
  return { op: "add", ...framed(all.nodes.filter((id) => !seeded.nodes.includes(id)), all.edges.filter((id) => !seeded.edges.includes(id))) };
}

function framed(nodeIds: string[], edgeIds: string[]): { nodes: unknown[]; edges: unknown[] } {
  const nodes = METRICS_WORLD.nodes.filter((n) => nodeIds.includes(n.id)).map((n) => {
    const made = nodeOf(n.id, n.type, n.properties);
    return { ...made, handling: { ...made.handling, classification: n.classification } };
  });
  const edges = METRICS_WORLD.links.filter((l) => edgeIds.includes(l.id)).map((l) => ({ ...edgeOf(l.id, l.source, l.target), type: l.type }));
  return { nodes, edges };
}
