/**
 * A fixture Conduit for the case map page (slice GG5b2): a real HTTP server on a free port that RECORDS every call and REFUSES what the real
 * routes refuse (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic throughout (rule 9): suppliers'
 * depots, orders and deliveries, never anyone's real data.
 *
 * It models these routes of `services/api/app.py`, each in the real route's order (C-0154, Q3 (a): the map is the case's own, so the case's
 * read and its working set's members are its source; the view route stays for the saved view's own page):
 *  - `GET /v1/investigations/{id}` (`get_investigation`): no bearer 401, an unknown one 401, the case's gate (another unit's, no level,
 *    none) 404; the case's id and name (`caseName`, else "Depots watch");
 *  - `GET /v1/investigations/{id}/working-set/members` (`working_set_members`, R68): the bearer, then `investigate` (R103, 403
 *    `right_required`), then the case's gate (404), then the reader's own projection counted against `cap` (the typed 409 with the three
 *    options), then the items of `graph` (the first view's items unless given) the reader may see and the links between two of them,
 *    each sorted by id, as a `Subgraph` (`{nodes, edges}`, nothing else);
 *  - `GET /v1/investigations/{id}/views/{view_id}` (`open_case_view`): the saved view page's fixture's own gates, reused as they are
 *    (`savedViewConduit.ts`'s `openedOf`): no bearer 401, an unknown one 401, the case's gate (another unit's, no level, none) 404
 *    `investigation_not_found`, the view (another's private one, another case's, none) 404 `view_not_found`, the cap a typed 409;
 *  - `GET /v1/ontology` (`get_ontology_route`): authenticated, no right, the ontology as given;
 *  - `GET /v1/map/providers` (`get_map_providers_route`): authenticated, no right, `{default, providers}`;
 *  - `POST /v1/analytics/geometries` (`geometries_route`): the right first, as `require_right(Right.INVESTIGATE)` runs before the body is
 *    read: a reader without `investigate` is 403 `{"detail": {"error": "right_required", "right": "investigate"}}`; then the body, as
 *    `GeometriesRequest` reads it (`geometry_refs`, a list of strings, else 422); then `get_geometries(..., principal)`: **a reference the
 *    reader may not see is left out** (the adapter's `AccessFilter` on the row's own handling, modelled by the reader's clearance), as is
 *    one with no row; the rows come back in the partition's own order, not the asked order;
 *  - `GET /v1/map/local-source/{provider_id}` (`get_map_local_source_route`): authenticated; an unknown provider 404 "unknown local
 *    source provider"; a provider whose file is not there 404 with the route's own detail, which names a server path; otherwise Starlette
 *    `FileResponse`'s ranges (`rangedConduit.ts`'s `parseRange`): a 206 with `Content-Range`, a 416 past the end, a 400 malformed.
 * And, for the place search and the case's gazetteers (slice GG5d), each in the real route's order:
 *  - `GET /v1/me/rights`: authenticated; the reader's rights, sorted;
 *  - `POST /v1/investigations/{id}/map/places` (`map_place_search_route`): `investigate` first (403), then the case's Viewer gate (404),
 *    then `PlaceSearchRequest` (`query` stripped, 2 to 100 characters; `limit` 1 to 25, default 10; else 422); the places the reader may
 *    see whose name holds the query, at most `limit`, and `more` counted after the access filter;
 *  - `GET /v1/investigations/{id}/map/gazetteers` (`case_gazetteers_route`): `investigate`, the case's gate; none for a case reading a
 *    composite, a drawing, more than one dataset or none (`_own_dataset`); else the gazetteers of the dataset's unit, each added or not;
 *  - `GET /v1/investigations/{id}/datasets` (`case_datasets_route`): the case's gate; the datasets the case reads;
 *  - `PUT` and `DELETE /v1/datasets/{dataset}/gazetteers/{gazetteer}`: `run_pipelines` first (403); a dataset that is not a source the
 *    reader's unit holds 404 `not_found`; a composite or a drawing 409; a gazetteer of another unit, or none, the same 404 in words;
 *    then the list as `CaseGazetteers`, with the removal's `said`.
 * And `POST /v1/analytics/near-incidents` ("who was near", batch 7): the right first (403), then R47's 501 until A1, or a canned answer.
 * Every other path under `/v1/` is a 500, recorded: a read the page should not make shows up as a failure, never as a grant.
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { parseRange } from "../support/rangedConduit.js";
import { MARKINGS, NOT_FOUND_CASE, NOT_FOUND_VIEW, UNKNOWN_BEARER, openedOf } from "./savedViewConduit.js";
import type { Case, Item, Link, Marking, Reader, SavedViewConduitOptions, View } from "./savedViewConduit.js";

export interface MapReader extends Reader {
  /** The reader's rights; `investigate` lets them resolve references. */
  rights: string[];
}

export interface Geometry {
  geometry_ref: string;
  marking: Marking;
  /** A point; a polygon carries `wkb` (base64) instead. */
  lon?: number;
  lat?: number;
  wkb?: string;
}

export interface Provider {
  id: string;
  /** The archive's bytes, or `undefined` for a basemap not built. */
  archive: Buffer | undefined;
}

export interface CaseDataset {
  id: string;
  name: string;
  kind: "source" | "composite" | "drawn";
  owning_unit: string;
}

export interface Gazetteer {
  id: string;
  name: string;
  owning_unit: string;
}

export interface GazetteerPlace {
  id: string;
  name: string;
  lon: number;
  lat: number;
  marking: Marking;
}

/** The route's own words for a removal (`REMOVED_WORDS`, `services/api/app.py`). */
export const REMOVED_WORDS =
  "The gazetteer is removed: its places stay in this dataset as its own, and the map's place search no longer offers them. A re-build no longer refreshes them; adding it again does.";
export const NO_SUCH_GAZETTEER =
  "There is no gazetteer of that name for this dataset's unit: a dataset takes a gazetteer built for its own unit, in Admin › Maps.";

export interface CaseMapConduitOptions {
  /** The datasets each case reads (GG5d); none when not given. */
  caseDatasets?: Record<string, CaseDataset[]>;
  gazetteers?: Gazetteer[];
  /** The gazetteers each dataset holds, changed by PUT and DELETE. */
  added?: Record<string, string[]>;
  places?: GazetteerPlace[];
  readers: MapReader[];
  cases: Case[];
  views: View[];
  items: Item[];
  links: Link[];
  ontology: unknown;
  geometries: Geometry[];
  providers: Provider[];
  defaultProvider: string;
  cap?: number;
  /** The case's graph now, by item id (C-0154, Q3): the first view's items unless given. */
  graph?: string[];
  /** The case's name as its own read answers it (C-0154, Q3). */
  caseName?: string;
  /** Replace one route's answer: by `GET /v1/ontology`-style key. */
  answers?: Record<string, { status: number; body: unknown }>;
  /** F04c: the case's events by day as `POST /v1/analytics/histogram` answers a `fixed_interval` ask for the date strip, as `[day, count]`: the
   * route's body (a bucket a day, the day's start and its end, no weekday or hour). Not given: the fixture answers as it did before. */
  eventsByDay?: [string, number][];
  /** Each subject's sightings, by item id, for the trail (0.7.5 batch 7, piece 5); none when not given. */
  sightings?: Record<string, { occurred_at: string; lat: number; lon: number }[]>;
  /** FC4 (C-2135, C-2237b): each item's provenance, by item id, as `GET …/nodes/{node}/provenance` answers it; an item not given is the
   * route's one 404, as one the reader may not see. */
  provenance?: Record<string, Record<string, unknown>>;
}

export interface Seen {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}

export interface CaseMapConduit {
  url: string;
  calls: Seen[];
  options: CaseMapConduitOptions;
  stop(): Promise<void>;
}

const clears = (reader: Reader, marking: Marking): boolean => MARKINGS.indexOf(marking) <= MARKINGS.indexOf(reader.clearance);

/** What the Conduit sends for one geometry row (`GeometryRecord`, base64 WKB). */
export function recordOf(g: Geometry, unit: string): Record<string, unknown> {
  const polygon = g.wkb !== undefined;
  return {
    geometry_ref: g.geometry_ref,
    version: 1,
    kind: polygon ? "polygon" : "point",
    lon: polygon ? null : (g.lon ?? null),
    lat: polygon ? null : (g.lat ?? null),
    source_crs: polygon ? null : "EPSG:4326",
    source_x: polygon ? null : (g.lon ?? null),
    source_y: polygon ? null : (g.lat ?? null),
    geometry_wkb: polygon ? g.wkb : null,
    handling: {
      classification: g.marking,
      handling_code: "H1",
      action_code: null,
      sanitisation_code: null,
      originator: unit,
      owning_unit: unit,
      review_date: null,
      legal_basis: null,
    },
  };
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", "content-length": String(Buffer.byteLength(text)) });
  res.end(text);
}

function sendFile(req: IncomingMessage, res: ServerResponse, bytes: Buffer): void {
  const header = req.headers["range"];
  if (typeof header !== "string") {
    res.writeHead(200, { "content-type": "application/vnd.pmtiles", "content-length": String(bytes.length), "accept-ranges": "bytes" });
    res.end(bytes);
    return;
  }
  let ranges: Array<[number, number]>;
  try {
    ranges = parseRange(header, bytes.length);
  } catch (error) {
    if ((error as Error).constructor.name === "NotSatisfiable") {
      res.writeHead(416, { "content-range": `bytes */${bytes.length}`, "content-length": "0" });
      res.end();
      return;
    }
    const text = (error as Error).message;
    res.writeHead(400, { "content-type": "text/plain; charset=utf-8", "content-length": String(Buffer.byteLength(text)) });
    res.end(text);
    return;
  }
  const [start, end] = ranges[0] as [number, number];
  const part = bytes.subarray(start, end);
  res.writeHead(206, {
    "content-type": "application/vnd.pmtiles",
    "content-range": `bytes ${start}-${end - 1}/${bytes.length}`,
    "content-length": String(part.length),
    "accept-ranges": "bytes",
  });
  res.end(part);
}

export async function caseMapConduit(options: CaseMapConduitOptions): Promise<CaseMapConduit> {
  const calls: Seen[] = [];
  const gazetteersOf = (dataset: CaseDataset): { gazetteers: { dataset_id: string; name: string; added: boolean }[]; said: string | null } => {
    const added = new Set(options.added?.[dataset.id] ?? []);
    const offered = (options.gazetteers ?? []).filter((g) => g.owning_unit === dataset.owning_unit);
    return { gazetteers: offered.map((g) => ({ dataset_id: g.id, name: g.name, added: added.has(g.id) })).sort((a, b) => a.dataset_id.localeCompare(b.dataset_id)), said: null };
  };
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      calls.push({ method: req.method ?? "", url, headers: req.headers, body });
      const path = decodeURIComponent(url.split("?")[0] ?? "");
      const method = req.method ?? "";
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      const known = (): MapReader | "none" | "unknown" => {
        if (token === undefined) return "none";
        return options.readers.find((r) => r.token === token) ?? "unknown";
      };
      const who = known();
      const unauthorised = (): void => send(res, 401, { detail: who === "none" ? "Not authenticated" : UNKNOWN_BEARER });
      const canned = options.answers?.[`${method} ${path}`];

      // C-0154, Q3 (a): the case's own read and its working set's members, the case's own map's source.
      const theCase = /^\/v1\/investigations\/([^/]+)$/.exec(path);
      const members = /^\/v1\/investigations\/([^/]+)\/working-set\/members$/.exec(path);
      if (theCase || members) {
        if (method !== "GET") return send(res, 405, { detail: "Method Not Allowed" });
        if (typeof who === "string") return unauthorised();
        const caseId = ((theCase ?? members) as RegExpExecArray)[1] as string;
        if (members && !who.rights.includes("investigate")) return send(res, 403, { detail: { error: "right_required", right: "investigate" } });
        const found = options.cases.find((c) => c.id === caseId);
        if (!found || found.owning_unit !== who.unit || !who.cases.includes(caseId)) return send(res, 404, NOT_FOUND_CASE);
        if (canned) return send(res, canned.status, canned.body);
        if (theCase) return send(res, 200, { id: caseId, name: options.caseName ?? "Depots watch" });
        const graph = options.graph ?? options.views.find((v) => v.case_id === caseId)?.items ?? [];
        const opened = openedOf({ ...(options.views[0] as View), id: "graph", case_id: caseId, items: graph, layout: {} }, who, options as unknown as SavedViewConduitOptions);
        const nodes = opened["nodes"] as { id: string }[];
        const edges = opened["edges"] as { id: string }[];
        if (options.cap !== undefined && nodes.length > options.cap) {
          return send(res, 409, { error: "limit_exceeded", cap_kind: "nodes", cap: options.cap, would_be: nodes.length, options: ["filter", "promote_to_batch"] });
        }
        const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
        return send(res, 200, { nodes: [...nodes].sort(byId), edges: [...edges].sort(byId) });
      }

      const view = /^\/v1\/investigations\/([^/]+)\/views\/([^/]+)$/.exec(path);
      if (view) {
        if (method !== "GET") return send(res, 405, { detail: "Method Not Allowed" });
        if (typeof who === "string") return unauthorised();
        const [, caseId, viewId] = view as unknown as [string, string, string];
        const found = options.cases.find((c) => c.id === caseId);
        if (!found || found.owning_unit !== who.unit || !who.cases.includes(caseId)) return send(res, 404, NOT_FOUND_CASE);
        const chosen = options.views.find((v) => v.id === viewId && v.case_id === caseId && (v.shared || v.created_by === who.id));
        if (!chosen) return send(res, 404, NOT_FOUND_VIEW);
        if (canned) return send(res, canned.status, canned.body);
        const opened = openedOf(chosen, who, options as unknown as SavedViewConduitOptions);
        const nodes = (opened["nodes"] as unknown[]).length;
        if (options.cap !== undefined && nodes > options.cap) {
          return send(res, 409, { error: "limit_exceeded", cap_kind: "nodes", cap: options.cap, would_be: nodes, options: ["filter", "promote_to_batch"] });
        }
        return send(res, 200, opened);
      }
      if (path === "/v1/ontology") {
        if (method !== "GET") return send(res, 405, { detail: "Method Not Allowed" });
        if (typeof who === "string") return unauthorised();
        if (canned) return send(res, canned.status, canned.body);
        return send(res, 200, options.ontology);
      }
      if (path === "/v1/map/providers") {
        if (method !== "GET") return send(res, 405, { detail: "Method Not Allowed" });
        if (typeof who === "string") return unauthorised();
        if (canned) return send(res, canned.status, canned.body);
        return send(res, 200, {
          default: options.defaultProvider,
          providers: options.providers.map((p) => ({
            id: p.id,
            label: `Synthetic basemap ${p.id}`,
            kind: "vector",
            style: null,
            attribution: "Synthetic tiles",
            licence_id: "synthetic",
            licence_note: null,
            client_scope: "open",
            source: `/v1/map/local-source/${p.id}`,
          })),
        });
      }
      // The heat layer's and the hotspot cells' reads (0.7.5 batch 6, slice M3): the bearer, then the right, as `require_right` runs
      // first; then a canned answer, or 501, since this fixture models no analytics store.
      if (path === "/v1/analytics/geobins" || path === "/v1/analytics/histogram") {
        if (method !== "POST") return send(res, 405, { detail: "Method Not Allowed" });
        if (typeof who === "string") return unauthorised();
        if (!who.rights.includes("investigate")) return send(res, 403, { detail: { error: "right_required", right: "investigate" } });
        if (path === "/v1/analytics/histogram" && options.eventsByDay !== undefined && (JSON.parse(body || "{}") as { bucketing?: unknown }).bucketing === "fixed_interval") {
          const stamp = (at: number): string => new Date(at).toISOString().replace(".000Z", "Z");
          const buckets = options.eventsByDay.map(([when, count]) => ({ start: stamp(Date.parse(`${when}T00:00:00Z`)), end: stamp(Date.parse(`${when}T00:00:00Z`) + 86_400_000), weekday: null, hour: null, label: null, count }));
          return send(res, 200, { bucketing: "fixed_interval", buckets, total: buckets.reduce((sum, b) => sum + b.count, 0) });
        }
        return canned ? send(res, canned.status, canned.body) : send(res, 501, { detail: "not modelled" });
      }
      // The trail's reads (0.7.5 batch 7, piece 5), each in the real route's order. `POST /v1/analytics/sightings` (`sightings_route`):
      // the bearer, `investigate` (403), the body as `SightingRequest` reads it (422), the case's Viewer gate (404), then the subject's
      // sightings in the window, both ends included, earliest first. `POST /v1/analytics/seen-together` (the "near" lane's route): the
      // bearer, `investigate`, then 501 `not_available_yet` whatever is sent (R47), unless a test cans an answer.
      if (path === "/v1/analytics/sightings" || path === "/v1/analytics/seen-together") {
        if (method !== "POST") return send(res, 405, { detail: "Method Not Allowed" });
        if (typeof who === "string") return unauthorised();
        if (!who.rights.includes("investigate")) return send(res, 403, { detail: { error: "right_required", right: "investigate" } });
        if (canned) return send(res, canned.status, canned.body);
        if (path === "/v1/analytics/seen-together") return send(res, 501, { error: "not_available_yet" });
        let asked: { filter?: { investigation_scope?: unknown; node_ids?: unknown; window?: { valid_from?: unknown; valid_to?: unknown } } };
        try {
          asked = JSON.parse(body) as typeof asked;
        } catch {
          return send(res, 422, { detail: [{ type: "json_invalid" }] });
        }
        const filter = asked.filter;
        if (typeof filter !== "object" || filter === null || typeof filter.investigation_scope !== "string") return send(res, 422, { detail: [{ type: "missing", loc: ["body", "filter"] }] });
        const scope = filter.investigation_scope;
        const found = options.cases.find((c) => c.id === scope);
        if (!found || found.owning_unit !== who.unit || !who.cases.includes(scope)) return send(res, 404, NOT_FOUND_CASE);
        const ids = Array.isArray(filter.node_ids) ? (filter.node_ids as string[]) : [];
        const from = typeof filter.window?.valid_from === "string" ? Date.parse(filter.window.valid_from) : -Infinity;
        const to = typeof filter.window?.valid_to === "string" ? Date.parse(filter.window.valid_to) : Infinity;
        const rows = ids
          .flatMap((id) => options.sightings?.[id] ?? [])
          .filter((r) => Date.parse(r.occurred_at) >= from && Date.parse(r.occurred_at) <= to)
          .sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at));
        return send(res, 200, rows);
      }
      // "Who was near" (0.7.5 batch 7, piece 4 builds piece 6's page; R47): `POST /v1/analytics/near-incidents` as the "near" lane built
      // it, the bearer, then the right (403 first, so a reader without it is not told the route's state), then, until security fix A1
      // lands, R47's refusal `501 {"error": "not_available_yet"}` whatever is sent; a canned answer stands in for the route A1 turns on.
      if (path === "/v1/analytics/near-incidents") {
        if (method !== "POST") return send(res, 405, { detail: "Method Not Allowed" });
        if (typeof who === "string") return unauthorised();
        if (!who.rights.includes("investigate")) return send(res, 403, { detail: { error: "right_required", right: "investigate" } });
        return canned ? send(res, canned.status, canned.body) : send(res, 501, { error: "not_available_yet" });
      }
      if (path === "/v1/analytics/geometries") {
        if (method !== "POST") return send(res, 405, { detail: "Method Not Allowed" });
        if (typeof who === "string") return unauthorised();
        if (!who.rights.includes("investigate")) return send(res, 403, { detail: { error: "right_required", right: "investigate" } });
        let parsed: unknown;
        try {
          parsed = JSON.parse(body);
        } catch {
          return send(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
        }
        const refs = (parsed as Record<string, unknown> | null)?.["geometry_refs"];
        if (!Array.isArray(refs) || !refs.every((r) => typeof r === "string")) {
          return send(res, 422, { detail: [{ type: "list_type", loc: ["body", "geometry_refs"], msg: "Input should be a valid list" }] });
        }
        if (canned) return send(res, canned.status, canned.body);
        const asked = new Set(refs as string[]);
        return send(
          res,
          200,
          options.geometries.filter((g) => asked.has(g.geometry_ref) && clears(who, g.marking)).map((g) => recordOf(g, who.unit)),
        );
      }
      const local = /^\/v1\/map\/local-source\/([^/]+)$/.exec(path);
      if (local) {
        if (method !== "GET") return send(res, 405, { detail: "Method Not Allowed" });
        if (typeof who === "string") return unauthorised();
        const provider = options.providers.find((p) => p.id === local[1]);
        if (!provider) return send(res, 404, { detail: "unknown local source provider" });
        if (provider.archive === undefined) {
          return send(res, 404, { detail: `basemap not built — /srv/osprey/tiles/${provider.id}.pmtiles does not exist yet; see scripts/build_local_basemap.py` });
        }
        return sendFile(req, res, provider.archive);
      }
      if (path === "/v1/me/rights") {
        if (typeof who === "string") return unauthorised();
        return send(res, 200, { rights: [...who.rights].sort() });
      }
      // FC4 (C-2135): one item's provenance, as `item_provenance_route` declares it: `investigate`, then the case at Viewer, then the
      // item through the graph's access step, where one the reader may not see and one not there are the one 404.
      const provenanceRoute = /^\/v1\/investigations\/([^/]+)\/nodes\/([^/]+)\/provenance$/.exec(path);
      if (provenanceRoute) {
        if (typeof who === "string") return unauthorised();
        if (method !== "GET") return send(res, 405, { detail: "Method Not Allowed" });
        if (!who.rights.includes("investigate")) return send(res, 403, { detail: { error: "right_required", right: "investigate" } });
        const [, caseId, nodeId] = provenanceRoute as unknown as [string, string, string];
        const found = options.cases.find((c) => c.id === caseId);
        if (!found || found.owning_unit !== who.unit || !who.cases.includes(caseId)) return send(res, 404, NOT_FOUND_CASE);
        const item = options.provenance?.[nodeId];
        return item === undefined ? send(res, 404, { detail: "Not Found" }) : send(res, 200, item);
      }
      const caseRoute = /^\/v1\/investigations\/([^/]+)\/(map\/places|map\/gazetteers|datasets)$/.exec(path);
      if (caseRoute) {
        if (typeof who === "string") return unauthorised();
        const [, caseId, what] = caseRoute as unknown as [string, string, string];
        const wanted = what === "map/places" ? "POST" : "GET";
        if (method !== wanted) return send(res, 405, { detail: "Method Not Allowed" });
        if (what !== "datasets" && !who.rights.includes("investigate")) return send(res, 403, { detail: { error: "right_required", right: "investigate" } });
        const found = options.cases.find((c) => c.id === caseId);
        if (!found || found.owning_unit !== who.unit || !who.cases.includes(caseId)) return send(res, 404, NOT_FOUND_CASE);
        if (canned) return send(res, canned.status, canned.body);
        const read = options.caseDatasets?.[caseId] ?? [];
        if (what === "datasets") return send(res, 200, read);
        if (what === "map/gazetteers") {
          const own = read.length === 1 && read[0]?.kind === "source" ? read[0] : undefined;
          if (own === undefined) return send(res, 200, { gazetteers: [], said: null });
          return send(res, 200, gazetteersOf(own));
        }
        let parsed: Record<string, unknown> | null = null;
        try {
          parsed = JSON.parse(body) as Record<string, unknown>;
        } catch {
          return send(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
        }
        const query = typeof parsed?.["query"] === "string" ? (parsed["query"] as string).trim() : undefined;
        const limit = parsed?.["limit"] ?? 10;
        if (query === undefined || query.length < 2 || query.length > 100 || typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 25) {
          return send(res, 422, { detail: [{ type: "string_too_short", loc: ["body", "query"], msg: "String should have at least 2 characters" }] });
        }
        const matches = (options.places ?? []).filter((p) => clears(who, p.marking) && p.name.toLowerCase().includes(query.toLowerCase()));
        return send(res, 200, { places: matches.slice(0, limit).map(({ id, name, lon, lat }) => ({ id, name, lon, lat })), more: matches.length > limit });
      }
      const change = /^\/v1\/datasets\/([^/]+)\/gazetteers\/([^/]+)$/.exec(path);
      if (change) {
        if (method !== "PUT" && method !== "DELETE") return send(res, 405, { detail: "Method Not Allowed" });
        if (typeof who === "string") return unauthorised();
        if (!who.rights.includes("run_pipelines")) return send(res, 403, { detail: { error: "right_required", right: "run_pipelines" } });
        if (canned) return send(res, canned.status, canned.body);
        const [, datasetId, gazetteerId] = change as unknown as [string, string, string];
        const dataset = Object.values(options.caseDatasets ?? {}).flat().find((d) => d.id === datasetId && d.owning_unit === who.unit);
        if (dataset === undefined) return send(res, 404, { detail: "not_found" });
        if (dataset.kind !== "source") return send(res, 409, { detail: "a composite or a drawing takes no gazetteer" });
        const gazetteer = (options.gazetteers ?? []).find((g) => g.id === gazetteerId && g.owning_unit === dataset.owning_unit);
        if (gazetteer === undefined) return send(res, 404, { detail: NO_SUCH_GAZETTEER });
        const added = (options.added ??= {});
        const held = new Set(added[datasetId] ?? []);
        if (method === "PUT") held.add(gazetteerId);
        else held.delete(gazetteerId);
        added[datasetId] = [...held];
        return send(res, 200, { ...gazetteersOf(dataset), said: method === "DELETE" ? REMOVED_WORDS : null });
      }
      if (path.startsWith("/v1/")) return send(res, 500, { detail: "the fixture Conduit does not model this route" });
      return send(res, 404, { detail: "Not Found" });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    options,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
