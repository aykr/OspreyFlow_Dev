/**
 * A fixture Conduit for Admin › Maps (slice AD3r, read-only): a real HTTP server on a free port that RECORDS every call and REFUSES what
 * the real routes refuse (rule 15). Synthetic throughout (rule 9): every provider is made up, the fetchable ones are named and never
 * reached, and map data in the demo and CI is tier 1 only. **It holds no key**: `MapsAdminView` has no field that could hold one; a test
 * may plant a key-shaped value (`sk-test-0000-synthetic`) to show the page never draws a field it does not name.
 *
 * As `services/api/app.py` does, in the router's order: a path it has not is 404, a method a path does not serve 405; no bearer or an
 * unknown one 401; `GET /v1/admin/maps` and `…/history` are behind `_MANAGE_GEOSPATIAL` (403 `right_required`); `GET /v1/me/rights` takes
 * the principal alone.
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export const MANAGE_GEOSPATIAL = "manage_geospatial";

export interface Reader {
  token: string;
  rights: string[];
}
export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}
export interface Canned {
  status: number;
  body: unknown;
}
export interface MapsConduitOptions {
  readers: Reader[];
  view?: Record<string, unknown>;
  answers?: Partial<Record<"view" | "history" | "rights", Canned>>;
}
export interface MapsConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

const licence = (id: string, note: string | null = null): Record<string, unknown> => ({ id, redistributable: true, client_scope: "deployment", note });

export function mapsViewBody(over: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    default: "local-streets",
    providers: [
      {
        provider: { id: "local-streets", label: "Local streets", kind: "vector", licence: licence("ODbL-1.0", "© OpenStreetMap contributors"), source: "file://basemap-synthetic.pmtiles", attribution: "© OpenStreetMap contributors", proxy: "none", style: "bundled:osprey-dark" },
        tier: 1,
        key_state: "none",
        needs_key: false,
        key_set_at: null,
        key_set_by: null,
        state: "Ready",
        ready: true,
      },
      {
        provider: { id: "hosted-synthetic", label: "Hosted tiles (synthetic)", kind: "raster", licence: licence("Synthetic-Terms-1"), source: "https://tiles.example.test/{z}/{x}/{y}.png?key={credential}", attribution: "Synthetic Tiles Ltd", proxy: "required", style: "bundled:osprey-light" },
        tier: 3,
        key_state: "set",
        needs_key: true,
        key_set_at: "2026-11-21T08:00:00Z",
        key_set_by: "Keyholder Synthetic",
        state: "Ready",
        ready: true,
      },
      {
        provider: { id: "ogc-synthetic", label: "OGC service (synthetic)", kind: "raster", licence: licence("OGL-UK-3.0"), service: "wmts", endpoint: "https://ogc.example.test/wmts", layer: "base", attribution: "Synthetic Survey", credential: "env:OGC_SYNTHETIC_KEY", proxy: "required", style: null },
        tier: 4,
        key_state: "env",
        needs_key: true,
        key_set_at: null,
        key_set_by: null,
        state: "A key is named in osprey.yaml",
        ready: true,
      },
    ],
    changed_in_admin: true,
    basemap: {
      basemaps: [{ provider_id: "local-streets", file: "basemap-synthetic.pmtiles", built: true, size_bytes: 52_400_000, built_at: "2026-11-20T06:00:00Z" }],
      glyphs_installed: true,
      glyph_fonts: ["Noto Sans Regular"],
      builder_ready: true,
      builder_state: "The map builder is ready.",
      regions: ["synthetic-county"],
    },
    areas: [
      { area: { name: "Depot north", provider_id: "hosted-synthetic", west: -1.5, south: 52.4, east: -1.4, north: 52.5, zoom_min: 10, zoom_max: 14 }, tiles: 1234, last_run: { area: "Depot north", provider_id: "hosted-synthetic", at: "2026-11-28T02:00:00Z", tiles_fetched: 200, tiles_already_cached: 1034, failed: null } },
      { area: { name: "Supplier yard", provider_id: "hosted-synthetic", west: -0.2, south: 51.4, east: -0.1, north: 51.5, zoom_min: 12, zoom_max: 13 }, tiles: 96, last_run: null },
    ],
    schedule: { every_hours: 24 },
    next_run_at: "2026-11-30T02:00:00Z",
    ...over,
  };
}

export function mapsHistoryBody(): Record<string, unknown> {
  return {
    entries: [
      { at: "2026-11-21T08:00:00Z", by: "Keyholder Synthetic", action: "key_set", provider: "hosted-synthetic", changes: {}, outcome: "set" },
      { at: "2026-11-22T09:30:00Z", by: "Mapper Synthetic", action: "areas_changed", provider: null, changes: {}, outcome: "saved" },
    ],
  };
}

export async function mapsConduit(options: MapsConduitOptions): Promise<MapsConduit> {
  const calls: Call[] = [];
  const view = structuredClone(options.view ?? mapsViewBody());
  const answer = (req: IncomingMessage, res: ServerResponse): void => {
    const send = (status: number, json: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(json));
    };
    const path = new URL(req.url ?? "/", "http://fixture").pathname;
    const reads: Record<string, "view" | "history" | "rights"> = { "/v1/admin/maps": "view", "/v1/admin/maps/history": "history", "/v1/me/rights": "rights" };
    const read = reads[path];
    if (!read) return send(404, { detail: "Not Found" });
    if (req.method !== "GET") return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" });
    if (read === "rights") return options.answers?.rights ? send(options.answers.rights.status, options.answers.rights.body) : send(200, { rights: [...reader.rights].sort() });
    if (!reader.rights.includes(MANAGE_GEOSPATIAL)) return send(403, { detail: { error: "right_required", right: MANAGE_GEOSPATIAL } });
    const canned = options.answers?.[read];
    if (canned) return send(canned.status, canned.body);
    return send(200, read === "view" ? view : mapsHistoryBody());
  };
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      calls.push({ method: req.method ?? "", url: req.url ?? "/", headers: req.headers, body: Buffer.concat(chunks).toString("utf8") });
      answer(req, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
