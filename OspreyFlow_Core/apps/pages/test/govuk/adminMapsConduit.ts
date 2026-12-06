/**
 * A fixture Conduit for Admin › Maps (slice AD3r, read-only): a real HTTP server on a free port that RECORDS every call and REFUSES what
 * the real routes refuse (rule 15). Synthetic throughout (rule 9): every provider is made up, the fetchable ones are named and never
 * reached, and map data in the demo and CI is tier 1 only. **It holds no key**: `MapsAdminView` has no field that could hold one; a test
 * may plant a key-shaped value (`sk-test-0000-synthetic`) to show the page never draws a field it does not name.
 *
 * As `services/api/app.py` does, in the router's order: a path it has not is 404, a method a path does not serve 405; no bearer or an
 * unknown one 401; `GET /v1/admin/maps` and `…/history` are behind `_MANAGE_GEOSPATIAL` (403 `right_required`); `GET /v1/me/rights` takes
 * the principal alone.
 *
 * The writes (slice AD3s), as `services/api/app.py` and `services/api/map_admin.py` refuse them, in their order: 401, then 403; a body
 * read by hand (`_map_admin_body`: `MapProviderInput`, `MapKeyInput` 1 to 4,096, `MapDefaultInput`, extra fields forbidden) is 422
 * `map_admin_refused` in fixed words; then the service's own refusals, 409 unless it names another (`MapAdminRefused`): a provider
 * already there, an id changed, a credential reference named or changed (the installer's alone), an installer's provider's address
 * changed, a key-taking provider fetched by the browser; no provider (404); removing the default or one an area uses; a key for a
 * provider that takes none or is fetched by the browser; no key set to remove (404). **An address change removes the key**, as
 * `edit_provider` does. Every call's body is recorded. A set key is never kept: the view records that a key was set, never what it was.
 * A test may answer the next write with a canned reply (`writeAnswer`).
 *
 * The areas, the schedule, prefetch and verify (slice AD3t): `PUT /v1/admin/maps/areas` takes the whole list (`PrefetchAreasInput`, at
 * most 50, each a `PrefetchArea`: its name's pattern, a real box in its bounds, zooms 0 to 22, the lowest not above the highest), then
 * refuses as `set_areas` does: two of one name (422), a provider the Conduit does not fetch and keep (409), an area of more than 5,000
 * tiles (422, with the count). `PUT …/schedule` takes `{"schedule": {"every_hours": 6 | 24 | 168 | null}}`. `POST …/prefetch` answers
 * each area's counts. `POST /v1/admin/geospatial/verify` answers `{passed, issues}`. The basemap's build is never served here: a test
 * shows the page never asks for it.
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
  /** M2: the site plans the reader's units hold at their clearance, as `GET /v1/admin/maps/site-plans` lists them; a canned answer
   * for that read instead (a failure). */
  sitePlans?: Record<string, unknown>[];
  plansAnswer?: Canned;
  /** M1b: a tile file the Conduit would refuse when its header is read (`check_tile_file`), by name, with its words. */
  untiled?: Record<string, string>;
  answers?: Partial<Record<"view" | "history" | "rights", Canned>>;
  /** The next write's reply, after the route's own refusals (slice AD3s). */
  writeAnswer?: Canned;
  /** The next verify's answer (slice AD3t). */
  verifyAnswer?: Canned;
  /** R105 (ADR-147 Amendment 7): the deployment's approved tile servers, whole, as `osprey.yaml` lists them; the view offers each one's
   * id, label, credit and licence, never its address. Empty by default, as 0.7.5 ships. */
  approvedServers?: Record<string, unknown>[];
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
        provider: { id: "hosted-synthetic", label: "Hosted tiles (synthetic)", kind: "raster", licence: licence("Synthetic-Terms-1"), source: "https://tiles.example.test/{z}/{x}/{y}.png?key={credential}", attribution: "Synthetic Tiles Ltd", proxy: "required", style: "bundled:osprey-light", cache: { ttl_days: 30, prefetch_areas: [] } },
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
      // M1b: the map folder's tile files, each with the base map using it.
      files: [
        { name: "basemap-demo-region.pmtiles", source: "file:///tiles/built/basemap-demo-region.pmtiles", used_by: null },
        { name: "basemap-synthetic.pmtiles", source: "file:///tiles/built/basemap-synthetic.pmtiles", used_by: "local-streets" },
      ],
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

export const mapRefused = (status: number, words: string): Canned => ({ status, body: { detail: { error: "map_admin_refused", detail: words } } });
export const CREDENTIAL_NAMED = "A provider's key is set in Admin › Maps with Enter key, never by naming one of the Conduit's settings here; an installer's reference in osprey.yaml stays as it is.";
export const BROWSER_FETCHED_KEY = "Only a provider the Conduit fetches takes a key here: this one is fetched by the browser, or comes from a ready-made profile, so a key would never be used.";
export const DEFAULT_REMOVED = "The map opens on this provider. Choose another default before removing it.";
export const AREA_USES = "A prefetch area uses this provider. Remove the area before the provider.";
export const NO_KEY_SET = "No key is set for this provider in Admin.";
const PROVIDER_FIELDS = new Set(["id", "label", "kind", "licence", "source", "service", "endpoint", "layer", "tile_matrix_set", "format", "wmts_style", "zoom_min", "zoom_max", "profile", "variables", "credential", "credential_param", "proxy", "cache", "style", "attribution"]);
const PROVIDERS_PATH = /^\/v1\/admin\/maps\/providers(?:\/([^/]+))?(\/key)?$/;
const addressOf = (p: Record<string, unknown>): unknown => (p["service"] === "wmts" ? p["endpoint"] : p["source"]) ?? null;
const needsKey = (p: Record<string, unknown>): boolean => Boolean(p["credential"]) || Boolean(p["credential_param"]) || String(p["source"] ?? "").includes("{credential}");

/** A body read as `_map_admin_body` reads it: one JSON object holding exactly `field`, else the refusal's fixed words. */
function bodyField(body: string, field: string): { value: unknown } | { refused: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { refused: `${field}: Field required` };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { refused: `${field}: Field required` };
  const top = parsed as Record<string, unknown>;
  if (Object.keys(top).some((k) => k !== field)) return { refused: `${Object.keys(top).find((k) => k !== field)}: Extra inputs are not permitted` };
  if (!(field in top)) return { refused: `${field}: Field required` };
  return { value: top[field] };
}

/** A `MapProvider` as far as the fixture checks one: its required fields, its kinds and its licence. */
function providerRefusal(p: unknown): string | null {
  if (typeof p !== "object" || p === null || Array.isArray(p)) return "provider: Input should be a valid dictionary";
  const q = p as Record<string, unknown>;
  const extra = Object.keys(q).find((k) => !PROVIDER_FIELDS.has(k));
  if (extra) return `provider.${extra}: Extra inputs are not permitted`;
  for (const f of ["id", "label", "attribution"]) if (typeof q[f] !== "string" || (f === "id" && q[f] === "")) return `provider.${f}: Field required`;
  if (!["vector", "raster", "image", "dem"].includes(q["kind"] as string)) return "provider.kind: Input should be 'vector', 'raster', 'image' or 'dem'";
  const l = q["licence"] as Record<string, unknown> | undefined;
  if (typeof l !== "object" || l === null || typeof l["id"] !== "string" || l["id"] === "" || typeof l["redistributable"] !== "boolean" || !["open", "per-deployment", "per-seat"].includes(l["client_scope"] as string)) return "provider.licence: Field required";
  if (!["required", "recommended", "none"].includes((q["proxy"] ?? "none") as string)) return "provider.proxy: Input should be 'required', 'recommended' or 'none'";
  const where = addressOf(q);
  if (where !== null && !(typeof where === "string" && (where.startsWith("https://") || where.startsWith("file://")))) return "provider.source: the address must be https:// or file://";
  return null;
}

/** The tiles a box asks for over its zooms, as `area_tiles` counts them: each zoom's columns times its rows. */
export function tilesOf(a: { west: number; south: number; east: number; north: number; zoom_min: number; zoom_max: number }): number {
  const x = (lon: number, n: number): number => Math.min(n - 1, Math.floor(((lon + 180) / 360) * n));
  const y = (lat: number, n: number): number => {
    const r = (lat * Math.PI) / 180;
    return Math.min(n - 1, Math.max(0, Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)));
  };
  let total = 0;
  for (let z = a.zoom_min; z <= a.zoom_max; z += 1) {
    const n = 2 ** z;
    total += (x(a.east, n) - x(a.west, n) + 1) * (y(a.south, n) - y(a.north, n) + 1);
  }
  return total;
}

const AREA_NAME = /^[A-Za-z0-9][A-Za-z0-9 _.-]*$/;
/** A `PrefetchArea` as the model checks one, or the refusal's fixed words. */
function areaRefusal(a: unknown, i: number): string | null {
  if (typeof a !== "object" || a === null || Array.isArray(a)) return `areas.${i}: Input should be a valid dictionary`;
  const q = a as Record<string, unknown>;
  const fields = ["name", "provider_id", "west", "south", "east", "north", "zoom_min", "zoom_max"];
  const extra = Object.keys(q).find((k) => !fields.includes(k));
  if (extra) return `areas.${i}.${extra}: Extra inputs are not permitted`;
  if (typeof q["name"] !== "string" || q["name"].length < 1 || q["name"].length > 80 || !AREA_NAME.test(q["name"])) return `areas.${i}.name: String should match pattern`;
  if (typeof q["provider_id"] !== "string" || q["provider_id"] === "") return `areas.${i}.provider_id: Field required`;
  const within = (k: string, lo: number, hi: number): boolean => typeof q[k] === "number" && (q[k] as number) >= lo && (q[k] as number) <= hi;
  if (!within("west", -180, 180) || !within("east", -180, 180) || !within("south", -85.0511, 85.0511) || !within("north", -85.0511, 85.0511)) return `areas.${i}: a bound is out of range`;
  if (!Number.isInteger(q["zoom_min"]) || !Number.isInteger(q["zoom_max"]) || !within("zoom_min", 0, 22) || !within("zoom_max", 0, 22)) return `areas.${i}: a zoom is out of range`;
  if ((q["west"] as number) >= (q["east"] as number) || (q["south"] as number) >= (q["north"] as number)) return `areas.${i}: an area's west must be less than its east, and its south its north`;
  if ((q["zoom_min"] as number) > (q["zoom_max"] as number)) return `areas.${i}: an area's lowest zoom must not be above its highest`;
  return null;
}

export const PREFETCH_RUNNING = "Prefetch is already running.";

/** M2: the world's site plans, both synthetic: one pinned, in a case the reader holds; one not, its maker unnamed, its case not theirs. */
export const SITE_PLANS: Record<string, unknown>[] = [
  { id: "site-fenwick", label: "Fenwick Moor: the site plan", unit: "unit-north", added_by: "Priya Shah", added_at: "2026-11-20T10:00:00Z", pinned: true, case: "Fenwick Moor throw-overs" },
  { id: "site-harwood", label: "Harwood Grange: the site plan", unit: "unit-north", added_by: null, added_at: "2026-11-22T09:00:00Z", pinned: false, case: null },
];

export async function mapsConduit(options: MapsConduitOptions): Promise<MapsConduit> {
  const plans: Record<string, unknown>[] = [...(options.sitePlans ?? SITE_PLANS)].map((p) => ({ ...p }));
  const calls: Call[] = [];
  const view = structuredClone(options.view ?? mapsViewBody());
  const approved = options.approvedServers ?? [];
  view["approved"] = approved.map((p) => ({ id: p["id"], label: p["label"], attribution: p["attribution"], licence_id: (p["licence"] as Record<string, unknown>)["id"] }));
  let writeAnswer = options.writeAnswer;
  let verifyAnswer = options.verifyAnswer;
  const operate = (req: IncomingMessage, send: (status: number, json: unknown) => void, path: string, body: string): boolean => {
    const routes: Record<string, string> = { "/v1/admin/maps/areas": "PUT", "/v1/admin/maps/schedule": "PUT", "/v1/admin/maps/prefetch": "POST", "/v1/admin/geospatial/verify": "POST" };
    const method = routes[path];
    if (method === undefined) return false;
    if (req.method !== method) return send(405, { detail: "Method Not Allowed" }), true;
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" }), true;
    if (!reader.rights.includes(MANAGE_GEOSPATIAL)) return send(403, { detail: { error: "right_required", right: MANAGE_GEOSPATIAL } }), true;
    const refuse = (c: Canned): boolean => (send(c.status, c.body), true);
    const rows = view["providers"] as Record<string, unknown>[];
    if (path === "/v1/admin/geospatial/verify") {
      const canned = verifyAnswer;
      verifyAnswer = undefined;
      return refuse(canned ?? { status: 200, body: { passed: true, issues: [] } });
    }
    if (path === "/v1/admin/maps/prefetch") {
      if (writeAnswer) {
        const canned = writeAnswer;
        writeAnswer = undefined;
        return refuse(canned);
      }
      const runs = (view["areas"] as Record<string, unknown>[]).map((a) => {
        const area = a["area"] as Record<string, unknown>;
        return { area: area["name"], provider_id: area["provider_id"], at: "2026-11-29T13:00:00Z", tiles_fetched: 12, tiles_already_cached: (a["tiles"] as number) - 12, failed: null };
      });
      return refuse({ status: 200, body: runs });
    }
    if (path === "/v1/admin/maps/schedule") {
      const read = bodyField(body, "schedule");
      if ("refused" in read) return refuse(mapRefused(422, read.refused));
      const sched = read.value as Record<string, unknown> | null;
      if (typeof sched !== "object" || sched === null || Object.keys(sched).some((k) => k !== "every_hours") || ![6, 24, 168, null, undefined].includes(sched["every_hours"] as number | null | undefined)) {
        return refuse(mapRefused(422, "schedule.every_hours: Input should be 6, 24 or 168"));
      }
      if (writeAnswer) {
        const canned = writeAnswer;
        writeAnswer = undefined;
        return refuse(canned);
      }
      view["schedule"] = { every_hours: sched["every_hours"] ?? null };
      return refuse({ status: 200, body: view });
    }
    const read = bodyField(body, "areas");
    if ("refused" in read) return refuse(mapRefused(422, read.refused));
    const areas = read.value;
    if (!Array.isArray(areas) || areas.length > 50) return refuse(mapRefused(422, "areas: List should have at most 50 items"));
    for (const [i, a] of areas.entries()) {
      const why = areaRefusal(a, i);
      if (why) return refuse(mapRefused(422, why));
    }
    const names = areas.map((a) => (a as Record<string, unknown>)["name"]);
    if (new Set(names).size !== names.length) return refuse(mapRefused(422, "Two prefetch areas have the same name."));
    for (const a of areas as Record<string, unknown>[]) {
      const row = rows.find((r) => (r["provider"] as Record<string, unknown>)["id"] === a["provider_id"]);
      const p = row?.["provider"] as Record<string, unknown> | undefined;
      if (!p || (p["proxy"] ?? "none") === "none" || !p["cache"]) {
        return refuse(mapRefused(409, `The area ${String(a["name"])} names a provider whose tiles are not fetched and cached by the Conduit, so there is nothing to fetch ahead for it.`));
      }
      const tiles = tilesOf(a as { west: number; south: number; east: number; north: number; zoom_min: number; zoom_max: number });
      if (tiles > 5000) {
        return refuse(mapRefused(422, `The area ${String(a["name"])} covers ${tiles.toLocaleString("en-GB")} tiles over its zooms; at most 5,000 are fetched for one area. Make it smaller or lower its highest zoom.`));
      }
    }
    if (writeAnswer) {
      const canned = writeAnswer;
      writeAnswer = undefined;
      return refuse(canned);
    }
    const before = view["areas"] as Record<string, unknown>[];
    view["areas"] = (areas as Record<string, unknown>[]).map((a) => before.find((b) => (b["area"] as Record<string, unknown>)["name"] === a["name"]) ?? { area: a, tiles: tilesOf(a as never), last_run: null });
    return refuse({ status: 200, body: view });
  };
  const addApproved = (req: IncomingMessage, send: (status: number, json: unknown) => void, path: string): boolean => {
    // R105: `POST /v1/admin/maps/approved/{id}`, behind the right, no body read; an id the list does not hold is 404, one already a
    // provider 409; else the entry is added exactly as the list gives it.
    const found = /^\/v1\/admin\/maps\/approved\/([^/]+)$/.exec(path);
    if (!found) return false;
    if (req.method !== "POST") return send(405, { detail: "Method Not Allowed" }), true;
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" }), true;
    if (!reader.rights.includes(MANAGE_GEOSPATIAL)) return send(403, { detail: { error: "right_required", right: MANAGE_GEOSPATIAL } }), true;
    const id = decodeURIComponent(found[1] as string);
    const entry = approved.find((p) => p["id"] === id);
    if (entry === undefined) return send(404, mapRefused(404, `There is no approved tile server ${id}.`).body), true;
    const rows = view["providers"] as Record<string, unknown>[];
    if (rows.some((r) => (r["provider"] as Record<string, unknown>)["id"] === id)) return send(409, mapRefused(409, `There is already a map provider ${id}.`).body), true;
    rows.push({ provider: structuredClone(entry), tier: 3, key_state: "none", needs_key: needsKey(entry), key_set_at: null, key_set_by: null, state: needsKey(entry) ? "A key is needed" : "Ready", ready: !needsKey(entry) });
    return send(200, view), true;
  };
  const write = (req: IncomingMessage, send: (status: number, json: unknown) => void, path: string, body: string): boolean => {
    const providersPath = PROVIDERS_PATH.exec(path);
    const isDefault = path === "/v1/admin/maps/default";
    if (!providersPath && !isDefault) return false;
    const id = providersPath?.[1] === undefined ? undefined : decodeURIComponent(providersPath[1]);
    const key = providersPath?.[2] === "/key";
    const allowed = isDefault ? ["PUT"] : id === undefined ? ["POST"] : key ? ["PUT", "DELETE"] : ["PUT", "DELETE"];
    if (!allowed.includes(req.method ?? "")) return send(405, { detail: "Method Not Allowed" }), true;
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" }), true;
    if (!reader.rights.includes(MANAGE_GEOSPATIAL)) return send(403, { detail: { error: "right_required", right: MANAGE_GEOSPATIAL } }), true;
    const refuse = (c: Canned): boolean => (send(c.status, c.body), true);
    const rows = view["providers"] as Record<string, unknown>[];
    // R105 (ADR-147 Amendment 7): a map key is entered by the owner on the server; the route refuses every caller, before any body.
    if (key && req.method === "PUT") return refuse(mapRefused(403, `A map key is entered by the owner on the server: \`ospreyflow map key ${id ?? ""}\`.`));
    const rowOf = (n: string): Record<string, unknown> | undefined => rows.find((r) => (r["provider"] as Record<string, unknown>)["id"] === n);
    // The body first, for a route that takes one (`_map_admin_body` runs before the service).
    let sent: unknown;
    if (req.method !== "DELETE") {
      const field = isDefault ? "default" : key ? "key" : "provider";
      const read = bodyField(body, field);
      if ("refused" in read) return refuse(mapRefused(422, read.refused));
      sent = read.value;
      if (field === "key" && !(typeof sent === "string" && [...sent].length >= 1 && [...sent].length <= 4096)) return refuse(mapRefused(422, "key: String should have at most 4096 characters"));
      if (field === "default" && !(typeof sent === "string" && sent !== "")) return refuse(mapRefused(422, "default: String should have at least 1 character"));
      if (field === "provider") {
        const why = providerRefusal(sent);
        if (why) return refuse(mapRefused(422, why));
      }
    }
    const held = id === undefined ? undefined : rowOf(id);
    if (id !== undefined && !held) return refuse(mapRefused(404, `There is no map provider ${id}.`));
    if (isDefault && !rowOf(sent as string)) return refuse(mapRefused(404, `There is no map provider ${String(sent)}.`));
    const before = held?.["provider"] as Record<string, unknown> | undefined;
    const p = sent as Record<string, unknown>;
    if (id === undefined && !isDefault) {
      if (rowOf(p["id"] as string)) return refuse(mapRefused(409, `There is already a map provider ${String(p["id"])}.`));
      if ((p["credential"] ?? null) !== null) return refuse(mapRefused(409, CREDENTIAL_NAMED));
      if ((p["profile"] ?? null) !== null) return refuse(mapRefused(409, "A ready-made provider profile is set in osprey.yaml, not here."));
      if (needsKey(p) && (p["proxy"] ?? "none") === "none") return refuse(mapRefused(409, "A provider that takes a key must be fetched by the Conduit: fetched by the browser, its key would be in every analyst's browser."));
      // M1b, as `MapAdmin._checked_file` refuses: a tile file not in the map folder, or one whose header does not read as tiles.
      const source = typeof p["source"] === "string" ? p["source"] : "";
      if (source.startsWith("file://")) {
        const name = source.split("/").pop() ?? "";
        const files = ((view["basemap"] as Record<string, unknown>)["files"] ?? []) as { name: string; source: string }[];
        if (!files.some((f) => f.source === source)) return refuse(mapRefused(409, `The tile file ${name} is not in the service's map folder.`));
        const untiled = options.untiled?.[name];
        if (untiled !== undefined) return refuse(mapRefused(409, untiled));
      }
    }
    if (id !== undefined && !key && req.method === "PUT") {
      if (p["id"] !== id) return refuse(mapRefused(409, "A provider's id cannot be changed; add a new provider."));
      if ((p["credential"] ?? null) !== (before?.["credential"] ?? null)) return refuse(mapRefused(409, CREDENTIAL_NAMED));
      if ((before?.["credential"] ?? null) !== null && addressOf(p) !== addressOf(before as Record<string, unknown>)) {
        return refuse(mapRefused(409, "This provider's key comes from the installer's settings, so its address is changed in osprey.yaml, not here; or add a provider of your own and enter its key."));
      }
      if (needsKey(p) && (p["proxy"] ?? "none") === "none") return refuse(mapRefused(409, "A provider that takes a key must be fetched by the Conduit: fetched by the browser, its key would be in every analyst's browser."));
    }
    if (id !== undefined && !key && req.method === "DELETE") {
      if (view["default"] === id) return refuse(mapRefused(409, DEFAULT_REMOVED));
      if ((view["areas"] as Record<string, unknown>[]).some((a) => (a["area"] as Record<string, unknown>)["provider_id"] === id)) return refuse(mapRefused(409, AREA_USES));
    }
    if (key && req.method === "PUT") {
      if (!held?.["needs_key"]) return refuse(mapRefused(409, "This provider takes no key: its address has no {credential}, and it names no credential or credential_param. Edit it first if it should."));
      if ((before?.["profile"] ?? null) !== null || (before?.["proxy"] ?? "none") === "none") return refuse(mapRefused(409, BROWSER_FETCHED_KEY));
    }
    if (key && req.method === "DELETE" && held?.["key_state"] !== "set") return refuse(mapRefused(404, NO_KEY_SET));
    if (writeAnswer) {
      const canned = writeAnswer;
      writeAnswer = undefined;
      return refuse(canned);
    }
    if (isDefault) view["default"] = sent;
    else if (id === undefined) rows.push({ provider: p, tier: (p["service"] ?? null) === "wmts" ? 4 : 3, key_state: "none", needs_key: needsKey(p), key_set_at: null, key_set_by: null, state: needsKey(p) ? "A key is needed" : "Ready", ready: !needsKey(p) });
    else if (key) {
      (held as Record<string, unknown>)["key_state"] = req.method === "PUT" ? "set" : "none";
      (held as Record<string, unknown>)["key_set_at"] = req.method === "PUT" ? "2026-11-29T12:00:00Z" : null;
      (held as Record<string, unknown>)["key_set_by"] = req.method === "PUT" ? "Keyholder Synthetic" : null;
    } else if (req.method === "PUT") {
      const row = held as Record<string, unknown>;
      // A changed address never receives the key held for the old one (`edit_provider`).
      if (addressOf(p) !== addressOf(before as Record<string, unknown>) && row["key_state"] === "set") row["key_state"] = "none";
      row["provider"] = p;
      row["needs_key"] = needsKey(p);
    } else rows.splice(rows.indexOf(held as Record<string, unknown>), 1);
    send(200, view);
    return true;
  };
  const answer = (req: IncomingMessage, res: ServerResponse, body: string): void => {
    const send = (status: number, json: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(json));
    };
    const path = new URL(req.url ?? "/", "http://fixture").pathname;
    if (operate(req, send, path, body)) return;
    if (addApproved(req, send, path)) return;
    if (write(req, send, path, body)) return;
    // M2: Admin › Maps' site plans, as `admin_site_plans_route` and `admin_remove_site_plan_route` answer: the right first; then the
    // plans the reader's units hold at their clearance (the world's list); a plan not in that list is one 404, whatever the reason.
    const planPath = /^\/v1\/admin\/maps\/site-plans(?:\/([^/]+))?$/.exec(path);
    if (planPath) {
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return send(401, { detail: "Not authenticated" });
      if (!reader.rights.includes(MANAGE_GEOSPATIAL)) return send(403, { detail: { error: "right_required", right: MANAGE_GEOSPATIAL } });
      if (planPath[1] === undefined) {
        if (req.method !== "GET") return send(405, { detail: "Method Not Allowed" });
        if (options.plansAnswer) return send(options.plansAnswer.status, options.plansAnswer.body);
        return send(200, { plans: plans });
      }
      if (req.method !== "DELETE") return send(405, { detail: "Method Not Allowed" });
      const at = plans.findIndex((p) => p["id"] === decodeURIComponent(planPath[1] as string));
      if (at < 0) return send(404, { detail: "not_found" });
      plans.splice(at, 1);
      return send(200, { removed: decodeURIComponent(planPath[1] as string) });
    }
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
      const body = Buffer.concat(chunks).toString("utf8");
      calls.push({ method: req.method ?? "", url: req.url ?? "/", headers: req.headers, body });
      answer(req, res, body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
