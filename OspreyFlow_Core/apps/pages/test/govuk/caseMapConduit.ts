/**
 * A fixture Conduit for the case map page (slice GG5b2): a real HTTP server on a free port that RECORDS every call and REFUSES what the real
 * routes refuse (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic throughout (rule 9): suppliers'
 * depots, orders and deliveries, never anyone's real data.
 *
 * It models five routes of `services/api/app.py`, each in the real route's order:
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

export interface CaseMapConduitOptions {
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
  /** Replace one route's answer: by `GET /v1/ontology`-style key. */
  answers?: Record<string, { status: number; body: unknown }>;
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
          return send(res, 409, { error: "limit_exceeded", cap_kind: "nodes", cap: options.cap, would_be: nodes, options: ["save_as_view", "filter", "promote_to_batch"] });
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
