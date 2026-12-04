/**
 * The fixture Conduit's working-set routes for the live graph page's expansion cases (slice GG2f1a; scenario GW27 onward), answered in
 * front of the cases fixture by `liveGraphServer.ts`'s front server, so the page's real `/v1` forwarder (`server/forward.ts`) carries
 * every call, with the person's bearer added on the server.
 *
 * **It refuses as the real routes do (rule 15's second example), in their order** (`services/api/app.py`):
 *  - the router: `POST .../expand`, `POST .../expand/preview`, `POST .../links-among` and `GET /v1/ontology`; another method is 405;
 *  - the bearer: none is 401 `Not authenticated`; one it does not know is 401;
 *  - the route-level right `investigate` (`require_right(Right.INVESTIGATE)`, before the case's gate): 403 `right_required`;
 *  - the case's gate: another case, or one the reader holds no level on, is one 404 `investigation_not_found`; below the route's level
 *    (`expand/preview` is Viewer, `expand` and `links-among` Editor) is 403 with the gate's `detail`;
 *  - the body: `ExpandBody` (`request` with a list `node_ids`, `depth` 1 to 4) and `LinksAmongRequest`, else 422. **An unknown key is
 *    dropped, not refused**, as the plain models drop it; every body is recorded so a case asserts it exactly;
 *  - the cap: an expansion past `cap` (default 50,000) is 409 with the exact `LimitExceeded` body, and nothing is sent on the stream;
 *    a preview past it says `would_breach` in the same shape; `links-among` past its cap is the same 409 of `edges`, none added.
 * `DELETE …/nodes` (GG2g2) is Editor too: a body without a list `node_ids` is 422; done, the remove frame goes out first.
 * A successful write sends its delta on every open stream first (as `publish_delta` does), then answers `ExpansionOutcome` (the delta,
 * `links_among`, no `clusters`) or `LinksAmongOutcome`. Synthetic throughout (rule 9).
 */
import type { IncomingMessage, ServerResponse } from "node:http";

import { edgeOf, nodeOf } from "./liveGraphServer.js";

export type Level = "viewer" | "editor" | "author";
const RANK: Record<Level, number> = { viewer: 1, editor: 2, author: 3 };

export const NOT_FOUND_CASE = { error: "investigation_not_found" };
export const RIGHT_REQUIRED = { detail: { error: "right_required", right: "investigate" } };
export const OPTIONS = ["save_as_view", "filter", "promote_to_batch"];
export const limitOf = (capKind: "nodes" | "edges", cap: number, wouldBe: number) => ({ error: "limit_exceeded", cap_kind: capKind, cap, would_be: wouldBe, options: OPTIONS });

export interface ExpandReader {
  token: string;
  level?: Level;
  rights?: string[];
}

/** The ontology's link types the fixture answers `GET /v1/ontology` with (`EdgeTypeDef`: name, from, to, label). */
export const EDGE_TYPES = [
  { name: "OWNS", from: ["Person", "Organisation"], to: ["Vessel", "Vehicle"], label: "Owns" },
  { name: "ASSOCIATE_OF", from: ["Person"], to: ["Person"], label: "Associate of" },
  { name: "MOORED_AT", from: ["Vessel"], to: ["Location"], label: "Moored at" },
  { name: "SEEN_AT", from: ["Person", "Vehicle"], to: ["Location"], label: "Seen at" },
  { name: "CALLED", from: ["Person"], to: ["Person"], label: "Called" },
  { name: "SAME_AS", from: ["*"], to: ["*"], label: "Same as" },
];

export interface ExpandWorld {
  /** For an item, per link type, how many new items an expansion by that type brings. */
  around: Record<string, Record<string, number>>;
  /** The menu's figure per type (`link_count`), where it is not the `around` figure. */
  links?: Record<string, Record<string, number>>;
  /** Previews that fail (500): `"<item>"` for the every-type preview, `"<item>:<TYPE>"` for one type's. */
  previewFails?: string[];
  cap?: number;
  /** What `links-among` does: add this many links, or refuse at the cap. */
  linksAmong?: { added: number } | { cap: number; wouldBe: number };
  /** `links_among` on an expansion's answer. */
  linksOnExpand?: "added" | "not_asked" | "view_full";
  /** Answers for `/expand` in place of the store's own, taken in order, one per call; `null` is the store's own (as when a colleague's
   * change lands between the preview and the expansion, or a 409 that is not the cap's). */
  expandAnswers?: ({ status: number; body: unknown } | null)[];
  /** `GET /v1/ontology` fails. */
  ontologyFails?: boolean;
  /** The entity types `GET /v1/ontology` answers (GG2h2's labels and value icons); none unless a case gives them. */
  entityTypes?: unknown[];
  /** More link types `GET /v1/ontology` answers after `EDGE_TYPES` (GG2h1: `DEPICTS`, whose `to` names what a picture may depict). */
  moreEdgeTypes?: unknown[];
  /** GG3h: when each link was first seen, by reader (their token's place, 0 first), as the adapter filters it for that reader; the route
   * answers the links first seen in the filter's window, and their ends. */
  firstSeen?: Record<string, string>[];
  /** GG3h: the first-seen route answers after this many milliseconds (an answer in flight while the reader moves the selection). */
  firstSeenDelay?: number;
  /** The items marked for suppression on this case (GG2g4); a mark and an unmark change it. */
  marked?: string[];
  /** A mark answers 404 `node_not_found`, as for an item the reader may no longer see (GG2g4). */
  markGone?: boolean;
}

export interface Recorded {
  method: string;
  path: string;
  bearer: string;
  body: unknown;
}

export interface ExpandFixture {
  calls: Recorded[];
  /** Answers the request when it is one of the routes above; `false` when it is not, so the front forwards it on. */
  handle(req: IncomingMessage, res: ServerResponse, sent: string): boolean;
}

const MARKS = /^\/v1\/investigations\/([^/]+)\/suppression-marks$/;
const MARK = /^\/v1\/investigations\/([^/]+)\/nodes\/([^/]+)\/suppression-mark$/;
const AT_ROUTE = /^\/v1\/investigations\/([^/]+)\/(expand|expand\/preview|links-among|nodes)$/;

export function expandFixture(options: {
  caseId: string;
  readers: ExpandReader[];
  world: ExpandWorld;
  /** The items each reader holds now (the snapshot's count), kept up to date as writes add. */
  order: () => number;
  /** Sends a frame on every open stream with the next `seq`, as `publish_delta` does. */
  push: (frame: Record<string, unknown>) => void;
}): ExpandFixture {
  const calls: Recorded[] = [];
  const { world } = options;
  const cap = world.cap ?? 50_000;
  const isList = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === "string");
  const adds = (node: string, types: string[] | null): number =>
    Object.entries(world.around[node] ?? {})
      .filter(([type]) => types === null || types.includes(type))
      .reduce((sum, [, n]) => sum + n, 0);
  return {
    calls,
    handle(req, res, sent) {
      const path = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "");
      const method = req.method ?? "";
      const send = (status: number, body: unknown): true => {
        res.statusCode = status;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(body));
        return true;
      };
      const isOntology = path === "/v1/ontology";
      const isFirstSeen = path === "/v1/analytics/first-seen";
      const at = AT_ROUTE.exec(path);
      const marksRoute = MARKS.exec(path);
      const markRoute = MARK.exec(path);
      if (!isOntology && !isFirstSeen && !at && !marksRoute && !markRoute) return false;
      const header = String(req.headers["authorization"] ?? "");
      const token = header.startsWith("Bearer ") ? header.slice(7) : "";
      let body: unknown = null;
      try {
        body = sent === "" ? null : JSON.parse(sent);
      } catch {
        body = sent;
      }
      calls.push({ method, path, bearer: token, body });
      const removes = at?.[2] === "nodes";
      // The suppression mark (GG2g4; `services/api/app.py`): the list names `investigate` and the Viewer gate; a mark and an unmark name
      // `edit_graph` and the Editor gate; an item the reader may not see, or one not on the case, is 404 `node_not_found`, never 403; the
      // reason is required, trimmed, at most 1,000 characters (422 otherwise).
      if (marksRoute || markRoute) {
        if (marksRoute ? method !== "GET" : method !== "POST" && method !== "DELETE") return send(405, { detail: "Method Not Allowed" });
        if (token === "") return send(401, { detail: "Not authenticated" });
        const reader = options.readers.find((r) => r.token === token);
        if (!reader) return send(401, { detail: "token is missing required claim: subject ('sub')" });
        const right = marksRoute ? "investigate" : "edit_graph";
        if (!(reader.rights ?? ["investigate"]).includes(right)) return send(403, { detail: { error: "right_required", right } });
        const caseId = (marksRoute ?? markRoute)?.[1];
        if (caseId !== options.caseId || reader.level === undefined) return send(404, NOT_FOUND_CASE);
        const needed: Level = marksRoute ? "viewer" : "editor";
        if (RANK[reader.level] < RANK[needed]) return send(403, { detail: `this needs the ${needed} level on the case` });
        world.marked ??= [];
        if (marksRoute) return send(200, world.marked.map((node_id) => ({ node_id, investigation_id: caseId, marked_by: "acct-reader", marked_at: "2026-11-29T10:00:00Z", reason: "Seen twice" })));
        const nodeId = markRoute?.[2] as string;
        if (world.markGone) return send(404, { error: "node_not_found" });
        if (method === "DELETE") {
          const had = world.marked.includes(nodeId);
          world.marked = world.marked.filter((id) => id !== nodeId);
          return send(200, { removed: had });
        }
        const given = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
        const reason = given["reason"];
        if (typeof given["investigation_id"] !== "string" || typeof reason !== "string" || reason.trim() === "" || reason.length > 1000) return send(422, { detail: [{ msg: "Value error, a suppression mark needs a reason" }] });
        world.marked.push(nodeId);
        return send(200, { node_id: nodeId, investigation_id: caseId, marked_by: "acct-reader", marked_at: "2026-11-29T10:00:00Z", reason: reason.trim() });
      }
      if (method !== (isOntology ? "GET" : removes ? "DELETE" : "POST")) return send(405, { detail: "Method Not Allowed" });
      if (token === "") return send(401, { detail: "Not authenticated" });
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return send(401, { detail: "token is missing required claim: subject ('sub')" });
      if (isOntology) return world.ontologyFails ? send(500, { detail: "Internal Server Error" }) : send(200, { version: 1, entity_types: world.entityTypes ?? [], edge_types: [...EDGE_TYPES, ...(world.moreEdgeTypes ?? [])] });
      // GG3h: `POST /v1/analytics/first-seen`, in the route's order: the right, then the body (`FirstSeenRequest`: a filter with a case;
      // a window of two date-times, its end optional), then the case's gate (`_case_event_filter`), then the reader's own answer.
      if (isFirstSeen) {
        if (!(reader.rights ?? ["investigate"]).includes("investigate")) return send(403, RIGHT_REQUIRED);
        const filter = typeof body === "object" && body !== null ? ((body as Record<string, unknown>)["filter"] as Record<string, unknown> | undefined) : undefined;
        if (!filter || typeof filter["investigation_scope"] !== "string") return send(422, { detail: [{ msg: "Field required", loc: ["body", "filter", "investigation_scope"] }] });
        const win = filter["window"] as { valid_from?: unknown; valid_to?: unknown } | null | undefined;
        const isTime = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v)) && /T/.test(v);
        if (win !== undefined && win !== null && (!isTime(win.valid_from) || !(win.valid_to === null || win.valid_to === undefined || isTime(win.valid_to)))) return send(422, { detail: [{ msg: "Input should be a valid datetime", loc: ["body", "filter", "window"] }] });
        if (filter["investigation_scope"] !== options.caseId) return send(404, NOT_FOUND_CASE);
        const from = win ? Date.parse(win.valid_from as string) : Number.NEGATIVE_INFINITY;
        const to = win && typeof win.valid_to === "string" ? Date.parse(win.valid_to) : Number.POSITIVE_INFINITY;
        // Batch 8 (R50 D): the weekly grid's cells, as the route takes them (`EventFilter.weekday_hours`): at most 168, each a weekday 0 to
        // 6 and an hour 0 to 23, or the route's 422; a link counts only when its time falls in a chosen cell (UTC, Monday 0).
        const cells = filter["weekday_hours"] as { weekday?: unknown; hour?: unknown }[] | null | undefined;
        const whole = (v: unknown, hi: number): boolean => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= hi;
        if (cells !== undefined && cells !== null && (!Array.isArray(cells) || cells.length > 168 || !cells.every((c) => whole(c?.weekday, 6) && whole(c?.hour, 23)))) {
          return send(422, { detail: [{ msg: "weekday_hours holds at most 168 cells (7 days x 24 hours), each a weekday 0-6 and an hour 0-23", loc: ["body", "filter", "weekday_hours"] }] });
        }
        const inCells = (at: string): boolean => {
          if (!cells) return true;
          const t = new Date(at);
          const weekday = (t.getUTCDay() + 6) % 7;
          return cells.some((c) => c.weekday === weekday && c.hour === t.getUTCHours());
        };
        const mine = world.firstSeen?.[options.readers.indexOf(reader)] ?? world.firstSeen?.[0] ?? {};
        const edges = Object.fromEntries(Object.entries(mine).filter(([, at]) => Date.parse(at) >= from && Date.parse(at) <= to && inCells(at)));
        const answer = (): true => send(200, { nodes: {}, edges });
        if (world.firstSeenDelay) {
          setTimeout(answer, world.firstSeenDelay);
          return true;
        }
        return answer();
      }
      if (!(reader.rights ?? ["investigate"]).includes("investigate")) return send(403, RIGHT_REQUIRED);
      const [, caseId, route] = at as RegExpExecArray;
      if (caseId !== options.caseId || reader.level === undefined) return send(404, NOT_FOUND_CASE);
      const needed: Level = route === "expand/preview" ? "viewer" : "editor";
      if (RANK[reader.level] < RANK[needed]) return send(403, { detail: `this needs the ${needed} level on the case` });
      const asked = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : undefined;
      // `DELETE …/nodes` (GG2g2): `RemoveNodesRequest`, Editor; out of the working set (never the Vault), the remove frame sent first.
      if (route === "nodes") {
        if (!asked || !isList(asked["node_ids"])) return send(422, { detail: [{ msg: "Field required" }] });
        options.push({ op: "remove", node_ids: asked["node_ids"], edge_ids: [] });
        return send(200, { seq: 0 });
      }
      if (route === "links-among") {
        if (!asked || !(asked["node_ids"] === undefined || asked["node_ids"] === null || isList(asked["node_ids"]))) return send(422, { detail: [{ msg: "Input should be a valid list" }] });
        const among = world.linksAmong ?? { added: 0 };
        if ("cap" in among) return send(409, limitOf("edges", among.cap, among.wouldBe));
        const edges = Array.from({ length: among.added }, (_, i) => ({ ...edgeOf(`la-${i}`, "a", "c"), type: "SEEN_AT" }));
        if (edges.length > 0) options.push({ op: "add", nodes: [], edges });
        return send(200, { delta: { seq: 0, op: "add", nodes: [], edges }, added: among.added, added_nodes: 0, degree: 1, unconnected_pairs: 0, more_routes_pairs: 0, connected_pairs: 0 });
      }
      const request = asked?.["request"];
      const r = typeof request === "object" && request !== null ? (request as Record<string, unknown>) : undefined;
      const depth = r?.["depth"] ?? 1;
      const types = r?.["edge_types"] ?? null;
      if (!r || !isList(r["node_ids"]) || typeof depth !== "number" || depth < 1 || depth > 4 || !(types === null || isList(types))) {
        return send(422, { detail: [{ msg: "Field required" }] });
      }
      const nodes = r["node_ids"];
      const node = nodes[0] ?? "";
      const added = nodes.reduce((sum, n) => sum + adds(n, types), 0);
      const wouldBe = options.order() + added;
      const breach = wouldBe > cap ? limitOf("nodes", cap, wouldBe) : null;
      if (route === "expand/preview") {
        const key = types === null ? node : `${node}:${types[0]}`;
        if (world.previewFails?.includes(key)) return send(500, { detail: "Internal Server Error" });
        const linkCount = types === null ? added : (world.links?.[node]?.[types[0] as string] ?? added);
        return send(200, { candidate_node_count: wouldBe, candidate_edge_count: added, link_count: linkCount, would_breach: breach });
      }
      const canned = world.expandAnswers?.shift();
      if (canned) return send(canned.status, canned.body);
      if (breach) return send(409, breach);
      const made = nodes.flatMap((n) =>
        Object.entries(world.around[n] ?? {})
          .filter(([type]) => types === null || types.includes(type))
          .flatMap(([type, count]) => Array.from({ length: count }, (_, i) => ({ id: `x-${n}-${type}-${i}`, from: n, type }))),
      );
      // What was brought is now on the canvas: a second expansion of the same brings nothing new.
      for (const n of nodes) for (const type of Object.keys(world.around[n] ?? {})) if (types === null || types.includes(type)) (world.around[n] as Record<string, number>)[type] = 0;
      const delta = {
        op: "add",
        nodes: made.map((m) => nodeOf(m.id, "Person", { name: `Found ${m.id.slice(2)}` })),
        edges: made.map((m) => ({ ...edgeOf(`xe-${m.id}`, m.from, m.id), type: m.type })),
      };
      if (made.length > 0) options.push(delta);
      return send(200, { delta: { seq: 0, ...delta }, links_among: world.linksOnExpand ?? "not_asked", clusters: null });
    },
  };
}
