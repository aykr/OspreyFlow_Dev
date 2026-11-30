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
  /** GG3d2: the link as the store holds it, for its change (`LinkChangeRequest` is checked against it). */
  edge?: LinkEdge;
}

/** The part of a link its change reads: its type, its ends' types, what it records, and how it is marked. */
export interface LinkEdge {
  type: string;
  source: string;
  target: string;
  sourceType: string;
  targetType: string;
  properties: Record<string, unknown>;
  interval: { valid_from: string; valid_to: string | null } | null;
  occurrences: number;
  classification: string;
  /** Drawn on a board (ADR-143 C15): refused here, changed on its board. */
  drawn?: boolean;
}

/** The deployment's scheme, lowest first (`GET /v1/handling-scheme`). */
export const SCHEME = {
  name: "synthetic",
  classification: ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"],
  handling_codes: { P: { label: "Permitted", dissemination: "permitted" } },
  action_codes: {},
  sanitisation_codes: {},
};

/** The case's link types (`GET …/link-types`'s `types[].definition`), each with its properties and basis. */
export const CASE_LINK_TYPES = [
  { name: "SUPPLIES", from: ["Organisation"], to: ["Organisation", "Location"], label: "Supplies", basis: "direct", properties: [{ name: "quantity", type: "integer", required: false }] },
  { name: "DELIVERS_TO", from: ["Organisation", "Vehicle"], to: ["Location", "Organisation"], label: "Delivers to", basis: "probabilistic", properties: [] },
  { name: "OWNS", from: ["Person", "Organisation"], to: ["Vessel", "Vehicle"], label: "Owns", basis: "direct", properties: [] },
  { name: "SAME_AS", from: ["*"], to: ["*"], label: "Same as", basis: "probabilistic", properties: [] },
];

export interface InspectorWorld {
  /** Each reader's own working set's links, by their token's place: a link not here answers `link_not_found` to that reader. */
  links: Record<string, LinkWorld>[];
  /** Each reader's shared contacts: node id, then link type, then every node that shares (the route cuts to `limit`, `total` whole). */
  contacts?: Record<string, Record<string, ReturnType<typeof contactOf>[]>>[];
  /** A read whose path holds this text answers after the delay (an answer in flight when the reader selects again). */
  delays?: { path: string; ms: number }[];
  /** A read whose path holds this text answers with this status and body in place of its own. */
  answers?: { path: string; status: number; body: unknown }[];
  /** GG3d2: the case reads a composite (`composite_read_only` on every change). */
  composite?: boolean;
  /** GG3d3: each reader's neighbourhood risk by node, as the route works it out from that reader's own visible graph; `"too-large"`
   * for one past `MAX_NEIGHBOURHOOD`. A node not here is one the reader may not see, or none: the one 404. */
  risk?: Record<string, ReturnType<typeof riskOf> | "too-large">[];
}

/** A `NeighbourhoodRisk` as the route sends it, its ids the page must never draw. */
export const riskOf = (nodeId: string, contributions: { name: string; hops: number; contribution: number; summaries: string[] }[], over: Partial<{ max_hops: number; decay: number; window_days: number; as_of: string }> = {}) => ({
  node_id: nodeId,
  score: contributions.reduce((sum, c) => sum + c.contribution, 0),
  max_hops: 2,
  decay: 0.5,
  window_days: 90,
  as_of: "2026-03-12",
  ...over,
  contributions: contributions.map((c, i) => ({ node_id: "node-secret-" + i, alert_ids: ["alert-secret-" + i], ...c })),
});
export const TOO_LARGE = "More than 2,000 entities lie within two links of it, so it was not scored in part";

/** GG3d2: the writes, each with its body as sent. */
export interface Written {
  method: string;
  path: string;
  token: string;
  body: unknown;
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

const NOTES = /^\/v1\/investigations\/([^/]+)\/links\/([^/]+)\/notes(?:\/([^/]+))?$/;
const CHANGE = /^\/v1\/investigations\/([^/]+)\/links\/([^/]+)\/change$/;
const LINK_TYPES = /^\/v1\/investigations\/([^/]+)\/link-types$/;
const RANK: Record<Level, number> = { viewer: 1, editor: 2, author: 3 };
const CHANGE_KEYS = new Set(["reason", "type", "properties", "interval", "occurrences", "basis", "handling", "confirm_lower"]);
const MAX_NOTE = 4000;
const MAX_REASON = 1000;

/**
 * GG3d2's writes and the change form's two reads, **in the order the service checks** (`services/api/app.py`, `link_notes.py`,
 * `link_changes.py`): the bearer, the route's right (`edit_graph`: 403 `right_required`), the case's gate (no level: 404; below Editor:
 * 403), the body (pydantic first, then the service), then the link (`link_not_found`), then for a note: `note_not_found`, then
 * `note_not_yours`; for a change: `drawn_on_its_board` (409), `composite_read_only` (409), the reason (`invalid_link_change`, 422), a
 * same-as link (`resolution_link`, 422), a type the ends do not allow (`invalid_link_change`), `nothing_changed` (422), and a lower
 * marking: `lowering_needs_author` (403) for anyone but the Author, then `confirm_lower_handling` (409) without the confirmation.
 */
function writeAnswer(
  options: { caseId: string; readers: InspectorReader[]; world: InspectorWorld; push?: (frame: Record<string, unknown>) => void },
  method: string,
  path: string,
  token: string,
  body: unknown,
): [number, unknown] {
  const place = options.readers.findIndex((r) => r.token === token);
  const reader = options.readers[place];
  if (!reader) return [401, { detail: "Not authenticated" }];
  const linkTypes = LINK_TYPES.exec(path);
  if (path === "/v1/handling-scheme") return method === "GET" ? [200, SCHEME] : [405, { detail: "Method Not Allowed" }];
  if (linkTypes) {
    if (method !== "GET") return [405, { detail: "Method Not Allowed" }];
    if (!(reader.rights ?? ["investigate"]).includes("investigate")) return [403, RIGHT_REQUIRED];
    if (linkTypes[1] !== options.caseId || reader.level === undefined) return [404, NOT_FOUND_CASE];
    return [200, { types: CASE_LINK_TYPES.map((definition) => ({ definition, proposal_id: null })) }];
  }
  const notes = NOTES.exec(path);
  const change = CHANGE.exec(path);
  const allowed = notes ? (notes[3] === undefined ? ["POST"] : ["PUT", "DELETE"]) : ["POST"];
  if (!allowed.includes(method)) return [405, { detail: "Method Not Allowed" }];
  if (!(reader.rights ?? ["investigate"]).includes("edit_graph")) return [403, { detail: { error: "right_required", right: "edit_graph" } }];
  const caseId = (notes ?? change)?.[1];
  if (caseId !== options.caseId || reader.level === undefined) return [404, NOT_FOUND_CASE];
  if (RANK[reader.level] < RANK.editor) return [403, { detail: "This needs Editor access to the case." }];
  const links = options.world.links[place] ?? {};
  const linkId = (notes ?? change)?.[2] as string;
  const record = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (notes) {
    const noteId = notes[3];
    if (method !== "DELETE") {
      if (typeof record["body"] !== "string") return [422, { detail: [{ loc: ["body", "body"], msg: "Field required" }] }];
      const text = (record["body"] as string).trim();
      if (text === "") return [422, { error: "invalid_note", detail: "A note cannot be empty." }];
      if (text.length > MAX_NOTE) return [422, { error: "invalid_note", detail: `A note can be at most ${MAX_NOTE} characters.` }];
    }
    const link = links[linkId];
    if (!link) return [404, LINK_NOT_FOUND];
    link.notes ??= [];
    if (noteId === undefined) {
      const made = { ...noteOf(`note-${link.notes.length + 1}-${Date.now()}`, (record["body"] as string).trim(), true, null), edge_id: linkId, created_at: "2026-03-12T10:00:00Z" };
      link.notes.unshift(made);
      return [201, made];
    }
    const note = link.notes.find((n) => n.id === noteId);
    if (!note) return [404, { error: "note_not_found" }];
    if (!note.mine) return [403, { error: "note_not_yours", detail: "Only the person who wrote a note can change or remove it." }];
    if (method === "DELETE") {
      link.notes = link.notes.filter((n) => n.id !== noteId);
      return [204, null];
    }
    note.body = (record["body"] as string).trim();
    note.edited_at = "2026-03-12T11:00:00Z";
    return [200, note];
  }
  // A change. `LinkChangeRequest` forbids a key it does not have, and requires `reason`.
  if (Object.keys(record).some((key) => !CHANGE_KEYS.has(key)) || typeof record["reason"] !== "string") return [422, { detail: [{ loc: ["body"], msg: "invalid" }] }];
  const link = links[linkId];
  if (!link || !link.edge) return [404, LINK_NOT_FOUND];
  const edge = link.edge;
  if (edge.drawn) return [409, { error: "drawn_on_its_board", detail: "This was drawn on a board: only the person who drew it changes or withdraws it, there (Edit on board)." }];
  if (options.world.composite) return [409, { error: "composite_read_only", detail: "This case reads a combined dataset, which cannot be changed yet. Nothing was written." }];
  const reason = (record["reason"] as string).trim();
  if (reason === "" || reason.length > MAX_REASON) return [422, { error: "invalid_link_change", detail: reason === "" ? "Say why the link is being changed." : `A reason can be at most ${MAX_REASON} characters.` }];
  if (edge.type === "SAME_AS" || edge.type === "NOT_SAME_AS") return [422, { error: "resolution_link", detail: "Same-as links are confirmed or marked, not edited." }];
  const type = typeof record["type"] === "string" ? (record["type"] as string) : edge.type;
  const def = CASE_LINK_TYPES.find((t) => t.name === type);
  if (!def || def.name === "SAME_AS" || !def.from.includes(edge.sourceType) || !def.to.includes(edge.targetType)) return [422, { error: "invalid_link_change", detail: `A link from ${edge.sourceType} to ${edge.targetType} cannot be ${type}.` }];
  const handling = record["handling"] as { classification?: string } | undefined;
  const wanted = handling?.classification ?? edge.classification;
  const changed =
    type !== edge.type ||
    ("properties" in record && JSON.stringify(record["properties"]) !== JSON.stringify(edge.properties)) ||
    ("interval" in record && JSON.stringify(record["interval"]) !== JSON.stringify(edge.interval)) ||
    ("occurrences" in record && record["occurrences"] !== edge.occurrences) ||
    "basis" in record ||
    wanted !== edge.classification;
  if (!changed) return [422, { error: "nothing_changed", detail: "Nothing about the link would change." }];
  if (SCHEME.classification.indexOf(wanted) < SCHEME.classification.indexOf(edge.classification)) {
    if (reader.level !== "author") return [403, { error: "lowering_needs_author", detail: "Lowering a link's handling needs Author access." }];
    if (record["confirm_lower"] !== true) return [409, { error: "confirm_lower_handling", detail: "Confirm that you mean to lower the handling." }];
  }
  // Done: a new link replaces the old in the working set, with the old one's notes and the change in its history.
  const newId = `${linkId}-v${(link.history?.length ?? 0) + 2}`;
  const after = { type, properties: (record["properties"] as Record<string, unknown> | undefined) ?? edge.properties, interval: "interval" in record ? (record["interval"] as LinkEdge["interval"]) : edge.interval, occurrences: (record["occurrences"] as number | undefined) ?? edge.occurrences };
  const entry = { id: `chg-${newId}`, investigation_id: options.caseId, edge_id: newId, previous_edge_id: linkId, changed_by: "acct-reader", changed_at: "2026-03-12T12:00:00Z", reason, before: { type: edge.type, properties: edge.properties, interval: edge.interval, occurrences: edge.occurrences }, after };
  const moved: LinkWorld = { ...link, history: [entry as never, ...(link.history ?? [])], edge: { ...edge, ...after, classification: wanted } };
  delete links[linkId];
  links[newId] = moved;
  const at = "2026-03-12T12:00:00Z";
  const newEdge = { id: newId, type, source: edge.source, target: edge.target, properties: after.properties, interval: after.interval, occurrences: after.occurrences, provenance: { state: "asserted", sources: [], first_seen: at }, handling: { classification: wanted, handling_code: "P", originator: "u", owning_unit: "u" }, audit: { created_at: at, created_by: "acct-reader" } };
  options.push?.({ op: "replace_edge", old_edge_id: linkId, edge: newEdge });
  return [200, { edge: newEdge, delta: { op: "replace_edge", old_edge_id: linkId, edge: newEdge }, change: entry }];
}

const RISK = /^\/v1\/investigations\/([^/]+)\/risk\/([^/]+)$/;

/**
 * GG3d3: `GET …/risk/{node}` (`neighbourhood_risk_route`) in the route's order: the bearer; the route-level right `trace_ownership`
 * (403 `right_required` naming it, before the case's gate); the case's gate (Viewer: no level, another case: 404); a node the reader may
 * not see, or none (`NodeNotVisibleError`: 404 `node_not_found`, never a 403); a neighbourhood too large (409 `neighbourhood_too_large`
 * with its sentence, nothing scored in part); then the reader's own figure.
 */
function riskAnswer(options: { caseId: string; readers: InspectorReader[]; world: InspectorWorld }, method: string, path: string, token: string): [number, unknown] {
  const route = RISK.exec(path) as RegExpExecArray;
  if (method !== "GET") return [405, { detail: "Method Not Allowed" }];
  const place = options.readers.findIndex((r) => r.token === token);
  const reader = options.readers[place];
  if (!reader) return [401, { detail: "Not authenticated" }];
  if (!(reader.rights ?? []).includes("trace_ownership")) return [403, { detail: { error: "right_required", right: "trace_ownership" } }];
  if (route[1] !== options.caseId || reader.level === undefined) return [404, NOT_FOUND_CASE];
  const found = options.world.risk?.[place]?.[route[2] as string];
  if (found === undefined) return [404, { error: "node_not_found" }];
  if (found === "too-large") return [409, { error: "neighbourhood_too_large", detail: TOO_LARGE }];
  return [200, found];
}

const isWritePath = (method: string, path: string): boolean =>
  RISK.test(path) ||
  path === "/v1/handling-scheme" || LINK_TYPES.test(path) || CHANGE.test(path) || (NOTES.test(path) && method !== "GET");

export function inspectorFixture(options: { caseId: string; readers: InspectorReader[]; world: InspectorWorld; push?: (frame: Record<string, unknown>) => void }): {
  calls: Recorded[];
  writes: Written[];
  handle: (req: IncomingMessage, res: ServerResponse) => boolean;
} {
  const calls: Recorded[] = [];
  const writes: Written[] = [];
  const handle = (req: IncomingMessage, res: ServerResponse): boolean => {
    const url = new URL(req.url ?? "/", "http://fixture");
    const path = decodeURIComponent(url.pathname);
    if (isWritePath(req.method ?? "", path)) {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let body: unknown = null;
        try {
          body = text === "" ? null : JSON.parse(text);
        } catch {
          body = text;
        }
        const header = String(req.headers["authorization"] ?? "");
        const token = header.startsWith("Bearer ") ? header.slice(7) : "";
        if (req.method !== "GET") writes.push({ method: req.method ?? "", path, token, body });
        // GG3d3: a risk read is recorded with the reads, with its bearer.
        if (req.method === "GET" && RISK.test(path)) calls.push({ method: "GET", path, query: Object.fromEntries(url.searchParams.entries()), token });
        const [status, answer] = RISK.test(path) ? riskAnswer(options, req.method ?? "", path, token) : writeAnswer(options, req.method ?? "", path, token, body);
        res.writeHead(status, status === 204 ? {} : { "Content-Type": "application/json" });
        res.end(status === 204 ? undefined : JSON.stringify(answer));
      });
      return true;
    }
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
  return { calls, writes, handle };
}
