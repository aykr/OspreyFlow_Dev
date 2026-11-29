/**
 * The fixture Conduit's four inspector reads for the live graph page (slice GG3d1; scenario IN): a link's history, its events a page at
 * a time, its notes, and who shares a node's contacts. `liveGraphServer.ts`'s front server answers them in front of the cases fixture
 * for the browser cases, and `inspector.test.ts` puts the same handler in front of the cases fixture for the server half, so the page's
 * real `/v1` forwarder and its server half both meet it with the person's own bearer.
 *
 * **It refuses as the real routes do (rule 15's second example), in their order** (`services/api/app.py`):
 *  - the router: GET alone (another method is 405);
 *  - the bearer: none, or one it does not know, is 401;
 *  - the route-level right `investigate` (`require_right(Right.INVESTIGATE)`): 403 `right_required`;
 *  - the case's gate (`InvestigationViewerDep`): another case, or one the reader holds no level on, is one 404
 *    `investigation_not_found`. Every read here is Viewer, so no level is too low;
 *  - the query: the events' `offset` below 0, or `limit` outside 1 to 200, is 422; shared contacts' `edge_type` missing, or its `limit`
 *    outside 1 to 50, is 422; a link type that is not the ontology's, or is a system type, is 422 (`_shared_link_type`);
 *  - the link: one outside the reader's own working set (one they may not see, or one not in the case's graph) is the one 404
 *    `link_not_found` on every one of the three link reads (`WorkingSetService.visible_edge`), never an empty history.
 * Shared contacts of a node the reader cannot see is nobody (`{contacts: [], total: 0}`), as the route says. Every answer is the
 * reader's own world, by their bearer: nothing is shared between two readers. Synthetic throughout (rule 9).
 */
import type { IncomingMessage, ServerResponse } from "node:http";

import { EDGE_TYPES } from "./expandConduit.js";

export type Level = "viewer" | "editor" | "author";

export const NOT_FOUND_CASE = { error: "investigation_not_found" };
export const LINK_NOT_FOUND = { error: "link_not_found" };
export const RIGHT_REQUIRED = { detail: { error: "right_required", right: "investigate" } };

export interface InspectorReader {
  token: string;
  /** No level: the case's gate answers 404, as for a case the reader holds no level on. */
  level?: Level;
  rights?: string[];
}

const at = "2026-03-10T09:05:00Z";
const handling = { classification: "OFFICIAL", handling_code: "P", originator: "u", owning_unit: "u" };

/** A `LinkChange` as the route sends it, `changed_by` an account id the page must never draw. */
export const changeOf = (n: number, reason: string, before: Record<string, unknown>, after: Record<string, unknown>, changedAt = `2026-03-0${n}T10:00:00Z`) => ({
  id: `chg-${n}`,
  investigation_id: "case",
  edge_id: `edge-after-${n}`,
  previous_edge_id: `edge-before-${n}`,
  changed_by: `acct-changer-${n}`,
  changed_at: changedAt,
  reason,
  before: { type: "SUPPLIES", properties: {}, interval: null, occurrences: 1, ...before },
  after: { type: "SUPPLIES", properties: {}, interval: null, occurrences: 1, ...after },
});

/** An `EventRecord`: an email between two addresses, its ids graph ids the page must never draw. */
export const eventOf = (i: number, linkId: string) => ({
  event_id: `evt-${linkId}-${i}`,
  edge_id: linkId,
  edge_type: "COMMUNICATED_WITH",
  source_id: "node-from",
  target_id: "node-to",
  occurred_at: new Date(Date.UTC(2026, 2, 10, 9, 0) - i * 60_000).toISOString(),
  properties: { subject: `Delivery note ${i + 1}` },
  investigation_scope: "case",
  handling,
  load_id: "load-secret-1",
});

/** A `LinkNote`, with `author` an account id and `author_name` as the route resolves it: neither may be drawn. */
export const noteOf = (id: string, body: string, mine: boolean, authorName: string | null, editedAt: string | null = null) => ({
  id,
  investigation_id: "case",
  edge_id: "link",
  author: mine ? "acct-reader" : "acct-colleague",
  author_name: authorName,
  body,
  created_at: at,
  edited_at: editedAt,
  mine,
});

/** A node as a shared contact carries it. */
export const contactOf = (i: number, shared: number) => ({
  node: { id: `node-contact-${i}`, type: "Organisation", properties: { name: `Supplier ${i + 1}` }, provenance: { state: "asserted", sources: [], first_seen: at }, handling, audit: { created_at: at, created_by: "loader" } },
  shared,
});

export interface LinkWorld {
  history?: ReturnType<typeof changeOf>[];
  truncated?: boolean;
  /** How many events stand behind the link (each made by `eventOf`). */
  events?: number;
  notes?: ReturnType<typeof noteOf>[];
}

export interface InspectorWorld {
  /** Each reader's own working set's links, by their token's place: a link not here answers `link_not_found` to that reader. */
  links: Record<string, LinkWorld>[];
  /** Each reader's shared contacts: node id, then link type, then every node that shares (the route cuts to `limit`, `total` whole). */
  contacts?: Record<string, Record<string, ReturnType<typeof contactOf>[]>>[];
  /** A read whose path holds this text answers after the delay (an answer in flight when the reader selects again). */
  delays?: { path: string; ms: number }[];
  /** A read whose path holds this text answers with this status and body in place of its own. */
  answers?: { path: string; status: number; body: unknown }[];
}

export interface Recorded {
  method: string;
  path: string;
  query: Record<string, string>;
  token: string;
}

const ROUTE = /^\/v1\/investigations\/([^/]+)\/(?:links\/([^/]+)\/(history|events|notes)|nodes\/([^/]+)\/(shared-contacts))$/;

/** Whether a path is one of the four reads. */
export const isInspectorPath = (path: string): boolean => ROUTE.test(path);

const intIn = (value: string | undefined, low: number, high: number, fallback: number): number | null => {
  if (value === undefined) return fallback;
  if (!/^-?\d+$/.test(value)) return null;
  const n = Number(value);
  return n >= low && n <= high ? n : null;
};

export function inspectorFixture(options: { caseId: string; readers: InspectorReader[]; world: InspectorWorld }): { calls: Recorded[]; handle: (req: IncomingMessage, res: ServerResponse) => boolean } {
  const calls: Recorded[] = [];
  const handle = (req: IncomingMessage, res: ServerResponse): boolean => {
    const url = new URL(req.url ?? "/", "http://fixture");
    const path = decodeURIComponent(url.pathname);
    const route = ROUTE.exec(path);
    if (!route) return false;
    const header = String(req.headers["authorization"] ?? "");
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const query = Object.fromEntries(url.searchParams.entries());
    calls.push({ method: req.method ?? "", path, query, token });
    const send = (status: number, body: unknown): void => {
      const delay = options.world.delays?.find((d) => (req.url ?? "").includes(d.path))?.ms ?? 0;
      setTimeout(() => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(body));
      }, delay);
    };
    if (req.method !== "GET") return void send(405, { detail: "Method Not Allowed" }), true;
    const place = options.readers.findIndex((r) => r.token === token);
    const reader = options.readers[place];
    if (!reader) return void send(401, { detail: "Not authenticated" }), true;
    if (!(reader.rights ?? ["investigate"]).includes("investigate")) return void send(403, RIGHT_REQUIRED), true;
    const [, caseId, linkId, linkRead, nodeId] = route;
    if (caseId !== options.caseId || reader.level === undefined) return void send(404, NOT_FOUND_CASE), true;
    const canned = options.world.answers?.find((a) => (req.url ?? "").includes(a.path));
    if (linkRead === "events") {
      const offset = intIn(query["offset"], 0, Number.MAX_SAFE_INTEGER, 0);
      const limit = intIn(query["limit"], 1, 200, 50);
      if (offset === null || limit === null) return void send(422, { detail: [{ loc: ["query", offset === null ? "offset" : "limit"], msg: "out of range" }] }), true;
      if (canned) return void send(canned.status, canned.body), true;
      const link = options.world.links[place]?.[linkId as string];
      if (!link) return void send(404, LINK_NOT_FOUND), true;
      const total = link.events ?? 0;
      const events = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => eventOf(offset + i, linkId as string));
      return void send(200, { total, offset, limit, events }), true;
    }
    if (linkRead === "history" || linkRead === "notes") {
      if (canned) return void send(canned.status, canned.body), true;
      const link = options.world.links[place]?.[linkId as string];
      if (!link) return void send(404, LINK_NOT_FOUND), true;
      if (linkRead === "history") return void send(200, { changes: link.history ?? [], truncated: link.truncated ?? false }), true;
      return void send(200, { notes: link.notes ?? [] }), true;
    }
    // Shared contacts.
    const limit = intIn(query["limit"], 1, 50, 10);
    const edgeType = query["edge_type"];
    if (edgeType === undefined || limit === null) return void send(422, { detail: [{ loc: ["query", edgeType === undefined ? "edge_type" : "limit"], msg: "invalid" }] }), true;
    if (!EDGE_TYPES.some((e) => e.name === edgeType && e.name !== "SAME_AS")) return void send(422, { detail: "edge_type is not a link type of the ontology" }), true;
    if (canned) return void send(canned.status, canned.body), true;
    const all = options.world.contacts?.[place]?.[nodeId as string]?.[edgeType] ?? [];
    return void send(200, { contacts: all.slice(0, limit), total: all.length }), true;
  };
  return { calls, handle };
}
