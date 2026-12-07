/**
 * A fixture Conduit for the site plans page (slice GG5e1): a real HTTP server on a free port that RECORDS every call and REFUSES what the
 * real routes refuse (rule 15). Synthetic throughout (rule 9): a depot yard's plan, an 800 by 600 picture made here.
 *
 * It models `services/api/app.py`'s site routes, each in its own order (the right first, then the case's or the site's gate, then the
 * body):
 *  - `POST /v1/investigations/{id}/sites` (`create_site`): `edit_graph` (403); the case's Editor level (404 for a case the reader cannot
 *    see; 403 `editor_required` for a Viewer); multipart with a `label` field and an `image` file, else 422; a `marking` (ADR-010
 *    Amendment 2) of the scheme's classifications, else 422 `not_a_marking`, and within the reader's clearance, else 409
 *    `above_your_clearance`, both before the picture is judged; then (SITE-STEP2, ADR-010 Amendment 3) `page` an integer, else
 *    FastAPI's 422; the plan read by its own bytes as `read_plan` does, refused in its words with nothing stored: over 50 MB 413
 *    `plan_too_large`, neither PNG, JPEG, TIFF nor PDF 422 `not_a_plan`, a page past a PDF's end 422 `no_such_page`, a PNG or JPEG
 *    over 100 million pixels 422 `image_too_large` (the SITE-STEP2 review's S1); 201 with the `Site`, `placed_from_file` and
 *    `not_placed_why` (a PDF's page with a GEO measure placed, any other PDF not, saying why; a TIFF placed when it carries a
 *    GeoKeyDirectory, the stand-in for `geo.geotiff`, any other TIFF not, saying why: the review's S5);
 *  - `GET .../sites` — **the amendment's route** (`GG5E1_SITES_ROUTE.diff`, not applied; backlog A11, the security batch's), in the shape
 *    0.7.5 batch 6 wrote first (`[{id, label, marking, calibrated, grid_drawn}]`): modelled only when `listRoute` is set; without
 *    it the path answers GET with 405, as today's Conduit does (the path has a POST and no GET);
 *  - `GET .../sites/{site}` and `.../image`: `investigate`, the site's Viewer gate (`SiteViewerDep`: another unit's or another case's site
 *    is the same 404 as none);
 *  - `PATCH .../control-points`: `edit_graph`, the site's Editor gate; exactly four records with `px`, `py`, `lon`, `lat` in range, else
 *    422; **any shape is stored** (the route checks none);
 *  - `POST .../grid`: `edit_graph`, the Editor gate; `rows`, `cols` integers (any value: the route has no bounds); no control points is a
 *    422 "the site needs 4 control points before a grid can be drawn";
 *  - `GET /v1/me/rights`, `GET /v1/handling-scheme` (the UK scheme's classifications) and `GET /v1/map/providers`.
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";

import { boundaryOf, readMultipart } from "../../server/multipart.js";

export interface SiteReader {
  token: string;
  id: string;
  unit: string;
  rights: string[];
  /** Each case's level for this reader. */
  levels: Record<string, "viewer" | "editor">;
  /** The reader's clearance; `SECRET` when not given. */
  clearance?: string;
}

/** The UK scheme's classifications, lowest first (`packages/ontology/handling/uk-le.yaml`). */
export const CLASSIFICATIONS = ["PUBLIC", "OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"];

export interface SiteRecord {
  id: string;
  investigation_id: string;
  owning_unit: string;
  label: string;
  width: number;
  height: number;
  image: Buffer;
  control_points: { px: number; py: number; lon: number; lat: number }[] | null;
  grid_rows: number | null;
  grid_cols: number | null;
  /** ADR-010 Amendment 2: the site's marking; none for a site stored before the marking, read by anyone who may read the case. */
  marking?: string;
  /** C-0137b: a held PDF's pages while its page is to choose, and the PDF held; none once it is drawn. */
  plan_pages?: { page: number; title: string | null }[] | null;
  held?: Buffer;
}

export interface SitesConduitOptions {
  readers: SiteReader[];
  /** `ceiling`: the case's highest marking (ADR-010 Amendment 2), as the route's `boards.ceiling` reads it; none, the scheme's highest. */
  cases: { id: string; owning_unit: string; ceiling?: string }[];
  sites: SiteRecord[];
  listRoute?: boolean;
  /** The basemap's archive, or none. */
  archive?: Buffer;
  answers?: Record<string, { status: number; body: unknown }>;
  /** The deployment's highest marking (ADR-148 decision 10, `OSPREY_HIGHEST_MARKING`); none, the scheme's highest. */
  deploymentCeiling?: string;
}

export interface Seen {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

export interface SitesConduit {
  url: string;
  calls: Seen[];
  options: SitesConduitOptions;
  stop(): Promise<void>;
}

export const NEEDS_POINTS = "the site needs 4 control points before a grid can be drawn";
export const UNSUPPORTED = "unsupported image format";
/** SITE-STEP2: `geo.site_plan_file`'s own words and cap, and `geo.geotiff`'s `NO_COORDINATES`. */
export const NOT_A_PLAN =
  "The file is not a plan this service reads. Send a PDF, a PNG or JPEG image, or a GeoTIFF. A CAD drawing (DWG or DXF) is exported to PDF first.";
export const NO_COORDINATES = "The file holds no map coordinates.";
const PLAN_MAX_BYTES = 50 * 1024 * 1024;
/** `geo.site_plan_file.MAX_PLAN_PIXELS`: a PNG or JPEG past it is refused from its header. */
const PLAN_MAX_PIXELS = 100_000_000;
/** Where a GeoPDF's 800 by 600 page is placed: TL, TR, BR, BL (synthetic, rule 9; inside the walks' basemap box). */
export const PLACED_CORNERS = [
  { px: 0, py: 0, lon: -1.16, lat: 51.44 },
  { px: 800, py: 0, lon: -1.14, lat: 51.44 },
  { px: 800, py: 600, lon: -1.14, lat: 51.43 },
  { px: 0, py: 600, lon: -1.16, lat: 51.43 },
];

/**
 * A synthetic PDF of `pages` pages, a `/Subtype /GEO` measure in the dictionary of each page named in `geo` (from 1), and each page's
 * title in `titles` (C-0137b: the fixture's stand-in for the outline entry `geo.site_plan_file.plan_pages` reads; the real reading is
 * proved in Python), written as a `/Title` in the page's own dictionary.
 */
export function pdfOf(pages: number, geo: readonly number[] = [], titles: readonly (string | null)[] = []): Buffer {
  const parts = ["%PDF-1.7", "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj", `2 0 obj << /Type /Pages /Count ${pages} >> endobj`];
  for (let n = 1; n <= pages; n += 1) {
    const vp = geo.includes(n) ? " /VP [<< /Type /Viewport /BBox [0 0 384 288] /Measure << /Type /Measure /Subtype /GEO >> >>]" : "";
    const title = titles[n - 1] ? ` /Title (${titles[n - 1]})` : "";
    parts.push(`${n + 2} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 384 288]${vp}${title} >> endobj`);
  }
  return Buffer.from(`${parts.join("\n")}\n%%EOF\n`, "latin1");
}

/**
 * A synthetic little-endian TIFF of `width` by `height` 8-bit grey pixels, uncompressed in one strip, with a GeoKeyDirectory (34735)
 * naming EPSG:4326 when `geo` (the fixture's stand-in for a GeoTIFF; the real reading is `geo.geotiff`'s, proved in Python).
 */
export function tiffOf(width: number, height: number, geo: boolean): Buffer {
  const entries: [number, number, number, number][] = [
    [256, 4, 1, width],
    [257, 4, 1, height],
    [258, 3, 1, 8],
    [259, 3, 1, 1],
    [262, 3, 1, 1],
    [273, 4, 1, 0],
    [277, 3, 1, 1],
    [278, 4, 1, height],
    [279, 4, 1, width * height],
  ];
  const keys = [1, 1, 0, 2, 1024, 0, 1, 2, 2048, 0, 1, 4326];
  if (geo) entries.push([34735, 3, keys.length, 0]);
  const ifdAt = 8;
  const ifdSize = 2 + entries.length * 12 + 4;
  const keysAt = ifdAt + ifdSize;
  const stripAt = keysAt + (geo ? keys.length * 2 : 0);
  const out = Buffer.alloc(stripAt + width * height);
  out.write("II", 0, "latin1");
  out.writeUInt16LE(42, 2);
  out.writeUInt32LE(ifdAt, 4);
  out.writeUInt16LE(entries.length, ifdAt);
  entries.forEach(([tag, kind, count, value], i) => {
    const at = ifdAt + 2 + i * 12;
    out.writeUInt16LE(tag, at);
    out.writeUInt16LE(kind, at + 2);
    out.writeUInt32LE(count, at + 4);
    const v = tag === 273 ? stripAt : tag === 34735 ? keysAt : value;
    if (kind === 3 && count === 1) out.writeUInt16LE(v, at + 8);
    else out.writeUInt32LE(v, at + 8);
  });
  if (geo) keys.forEach((k, i) => out.writeUInt16LE(k, keysAt + i * 2));
  return out;
}

/** A TIFF's size and whether it carries a GeoKeyDirectory, read from its first IFD in either byte order; undefined if it is no TIFF. */
function tiffRead(bytes: Buffer): { width: number; height: number; geo: boolean } | undefined {
  const order = bytes.subarray(0, 2).toString("latin1");
  if (bytes.length < 8 || (order !== "II" && order !== "MM")) return undefined;
  const le = order === "II";
  const u16 = (at: number): number => (le ? bytes.readUInt16LE(at) : bytes.readUInt16BE(at));
  const u32 = (at: number): number => (le ? bytes.readUInt32LE(at) : bytes.readUInt32BE(at));
  if (u16(2) !== 42) return undefined;
  const ifd = u32(4);
  if (ifd + 2 > bytes.length) return undefined;
  let width = 0;
  let height = 0;
  let geo = false;
  for (let i = 0; i < u16(ifd); i += 1) {
    const at = ifd + 2 + i * 12;
    if (at + 12 > bytes.length) return undefined;
    const tag = u16(at);
    const value = u16(at + 2) === 3 ? u16(at + 8) : u32(at + 8);
    if (tag === 256) width = value;
    if (tag === 257) height = value;
    if (tag === 34735) geo = true;
  }
  return width > 0 && height > 0 ? { width, height, geo } : undefined;
}

/** A synthetic PNG's first bytes with its size (the IHDR chunk `image_dimensions` reads), then filler. */
export function pngOf(width: number, height: number): Buffer {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write("IHDR", 12, "ascii");
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return Buffer.concat([head, Buffer.alloc(64)]);
}

function dimensions(bytes: Buffer): { width: number; height: number } | undefined {
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) return { width: 1, height: 1 };
  return undefined;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", "content-length": String(Buffer.byteLength(text)) });
  res.end(text);
}

const siteJson = (s: SiteRecord): Record<string, unknown> => ({
  plan_pages: s.plan_pages ?? null,
  id: s.id,
  investigation_id: s.investigation_id,
  owning_unit: s.owning_unit,
  created_at: "2026-11-01T09:00:00Z",
  created_by: "analyst-1",
  label: s.label,
  image_object_key: `sites/${s.id}/image`,
  image_width_px: s.width,
  image_height_px: s.height,
  control_points: s.control_points,
  grid_rows: s.grid_rows,
  grid_cols: s.grid_cols,
});

export async function sitesConduit(options: SitesConduitOptions): Promise<SitesConduit> {
  const calls: Seen[] = [];
  let made = 0;
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      void (async () => {
        const body = Buffer.concat(chunks);
        const url = req.url ?? "/";
        calls.push({ method: req.method ?? "", url, headers: req.headers, body });
        const path = decodeURIComponent(url.split("?")[0] ?? "");
        const method = req.method ?? "";
        const header = req.headers["authorization"];
        const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
        const who = token === undefined ? undefined : options.readers.find((r) => r.token === token);
        if (path.startsWith("/v1/") && who === undefined) return send(res, 401, { detail: "Not authenticated" });
        const reader = who as SiteReader;
        const canned = options.answers?.[`${method} ${path}`];
        if (canned) return send(res, canned.status, canned.body);
        if (path === "/v1/me/rights") return send(res, 200, { rights: [...reader.rights].sort() });
        // The reader's case list (`GET /v1/investigations`), with their level on each case of their unit (batch 7, W3): a case they
        // hold no level on, or another unit's, is not listed, as the real route leaves it out.
        if (path === "/v1/investigations" && method === "GET") {
          return send(
            res,
            200,
            options.cases
              .filter((c) => c.owning_unit === reader.unit && reader.levels[c.id] !== undefined)
              .map((c) => ({ id: c.id, name: c.id, level: reader.levels[c.id], created_at: "2026-08-01T09:00:00Z", created_by: "acct-senior", domains: [], tab_hidden: false, datasets: [], dataset_ids: [] })),
          );
        }
        if (path === "/v1/handling-scheme") return send(res, 200, { classification: CLASSIFICATIONS });
        if (path === "/v1/map/providers") {
          return send(res, 200, {
            default: "synthetic-local",
            providers: [{ id: "synthetic-local", label: "Synthetic", kind: "vector", style: null, attribution: "Synthetic", licence_id: "synthetic", licence_note: null, client_scope: "open", source: "/v1/map/local-source/synthetic-local" }],
          });
        }
        if (path === "/v1/map/local-source/synthetic-local") {
          if (!options.archive) return send(res, 404, { detail: "basemap not built — /srv/x does not exist yet" });
          const range = /^bytes=(\d+)-(\d+)$/.exec(String(req.headers["range"] ?? ""));
          if (!range) {
            res.writeHead(200, { "content-type": "application/vnd.pmtiles", "content-length": String(options.archive.length) });
            return res.end(options.archive);
          }
          const start = Number(range[1]);
          const end = Math.min(Number(range[2]) + 1, options.archive.length);
          const part = options.archive.subarray(start, end);
          res.writeHead(206, { "content-type": "application/vnd.pmtiles", "content-range": `bytes ${start}-${end - 1}/${options.archive.length}`, "content-length": String(part.length), "accept-ranges": "bytes" });
          return res.end(part);
        }
        const caseGate = (caseId: string): "none" | "viewer" | "editor" => {
          const found = options.cases.find((c) => c.id === caseId);
          if (!found || found.owning_unit !== reader.unit) return "none";
          return reader.levels[caseId] ?? "none";
        };
        // One case (`GET /v1/investigations/{id}`), read by Choose a map before it draws (B2 FE8): the case to a reader holding a level on
        // it; for any other case, of another unit, held at no level or missing, the one 404 the real route gives (rule 3).
        const opened = /^\/v1\/investigations\/([^/]+)$/.exec(path);
        if (opened && method === "GET") {
          const caseId = opened[1] as string;
          const level = caseGate(caseId);
          if (level === "none") return send(res, 404, { error: "investigation_not_found" });
          return send(res, 200, { id: caseId, name: caseId, level, created_at: "2026-08-01T09:00:00Z", created_by: "acct-senior", domains: [], tab_hidden: false, datasets: [], dataset_ids: [] });
        }
        const list = /^\/v1\/investigations\/([^/]+)\/sites$/.exec(path);
        if (list) {
          const caseId = list[1] as string;
          if (method === "GET") {
            if (!options.listRoute) return send(res, 405, { detail: "Method Not Allowed" });
            if (!reader.rights.includes("investigate")) return send(res, 403, { detail: { error: "right_required", right: "investigate" } });
            if (caseGate(caseId) === "none") return send(res, 404, { error: "investigation_not_found" });
            return send(
              res,
              200,
              // 0.7.5 batch 6 (slice S1): the A11 route's shape, with each plan's marking; a plan marked above the reader's clearance is
              // left out in the route's own WHERE, as the site's own read refuses it (rule 15: the fixture refuses what the route will).
              options.sites
                .filter((s) => s.investigation_id === caseId && s.owning_unit === reader.unit)
                .filter((s) => s.marking === undefined || CLASSIFICATIONS.indexOf(s.marking) <= CLASSIFICATIONS.indexOf(reader.clearance ?? "SECRET"))
                .map((s) => ({ id: s.id, label: s.label, marking: s.marking ?? "OFFICIAL", calibrated: s.control_points !== null, grid_drawn: s.grid_rows !== null, page_to_choose: (s.plan_pages ?? null) !== null })),
            );
          }
          if (method !== "POST") return send(res, 405, { detail: "Method Not Allowed" });
          // ADR-112 Amendment 11: a site plan is added with Add site plans.
          if (!reader.rights.includes("add_site_plans")) return send(res, 403, { detail: { error: "right_required", right: "add_site_plans" } });
          const level = caseGate(caseId);
          if (level === "none") return send(res, 404, { error: "investigation_not_found" });
          if (level !== "editor") return send(res, 403, { detail: "editor_required" });
          const boundary = boundaryOf(req.headers["content-type"]);
          if (boundary === undefined) return send(res, 422, { detail: [{ type: "missing", loc: ["body", "image"], msg: "Field required" }] });
          const fields: Record<string, string> = {};
          const files: Record<string, Buffer[]> = {};
          let current = "";
          try {
            await readMultipart(Readable.from([body]), boundary, {
              field: (name, value) => void (fields[name] = value),
              file: (name) => {
                current = name;
                files[name] = [];
                return { write: async (chunk: Buffer) => void files[current]?.push(chunk) };
              },
              fileEnd: () => undefined,
            });
          } catch {
            return send(res, 422, { detail: "the form could not be read" });
          }
          const image = files["image"] ? Buffer.concat(files["image"]) : undefined;
          if (typeof fields["label"] !== "string" || image === undefined) return send(res, 422, { detail: [{ type: "missing", loc: ["body"], msg: "Field required" }] });
          const marking = fields["marking"];
          if (marking === undefined || !CLASSIFICATIONS.includes(marking)) return send(res, 422, { error: "not_a_marking", detail: "a site plan needs a marking: choose one of this deployment's classifications" });
          const clearance = reader.clearance ?? "SECRET";
          if (CLASSIFICATIONS.indexOf(marking) > CLASSIFICATIONS.indexOf(clearance)) return send(res, 409, { error: "above_your_clearance", detail: `${marking} is above your own clearance, ${clearance}` });
          // The deployment's highest marking, then the case's ceiling, after the reader's clearance, as `refuse_site_marking` judges them.
          const highest = options.deploymentCeiling ?? "SECRET";
          if (CLASSIFICATIONS.indexOf(marking) > CLASSIFICATIONS.indexOf(highest)) {
            const words = `This file is marked above this deployment's highest marking, ${highest}, so it was not added. Mark it no higher than ${highest}.`;
            return send(res, 422, { error: "above_the_deployments_highest_marking", detail: words, problems: [words] });
          }
          const ceiling = options.cases.find((c) => c.id === caseId)?.ceiling ?? "SECRET";
          if (CLASSIFICATIONS.indexOf(marking) > CLASSIFICATIONS.indexOf(ceiling))
            return send(res, 409, { error: "above_the_ceiling", detail: `${marking} is above this case's ceiling, ${ceiling}: no site plan in this case may be marked above ${ceiling}` });
          // SITE-STEP2 (ADR-010 Amendment 3): `page` an integer (FastAPI's own 422), then the plan read by its bytes (`read_plan`) and
          // refused in its words with nothing stored. A PDF is drawn here as an 800 by 600 PNG: its chosen page placed at `PLACED_CORNERS`
          // when that page's own dictionary names a `/Subtype /GEO` measure (the stand-in for `geo.geopdf`), else not placed, saying why.
          const pageField = fields["page"]?.trim();
          if (pageField !== undefined && !/^[+-]?\d+$/.test(pageField)) return send(res, 422, { detail: [{ type: "int_parsing", loc: ["body", "page"], msg: "Input should be a valid integer, unable to parse string as an integer" }] });
          if (image.length > PLAN_MAX_BYTES) return send(res, 413, { error: "plan_too_large", detail: "The plan is larger than 50 MB." });
          // C-0137b (ADR-010 Amendment 3 decision 7): a PDF of more than one page sent with no page is held, its pages and titles listed,
          // nothing drawn: as `create_site` holds it.
          if (pageField === undefined && image.subarray(0, 5).toString("latin1") === "%PDF-") {
            const held = image.toString("latin1").split(/\/Type\s*\/Page(?![A-Za-z])/).slice(1);
            if (held.length > 1) {
              made += 1;
              const plan_pages = held.map((dict, i) => ({ page: i + 1, title: /\/Title \(([^)]*)\)/.exec(dict)?.[1] ?? null }));
              const waiting: SiteRecord = { id: `site-new-${made}`, investigation_id: caseId, owning_unit: reader.unit, label: fields["label"], width: 0, height: 0, image: Buffer.alloc(0), control_points: null, grid_rows: null, grid_cols: null, marking, plan_pages, held: image };
              options.sites.push(waiting);
              return send(res, 201, { ...siteJson(waiting), placed_from_file: false, not_placed_why: null });
            }
          }
          let plan: { width: number; height: number; image: Buffer; corners: SiteRecord["control_points"]; why: string | null };
          if (image.subarray(0, 5).toString("latin1") === "%PDF-") {
            const pages = image.toString("latin1").split(/\/Type\s*\/Page(?![A-Za-z])/).slice(1);
            const page = Number(pageField ?? "1");
            if (page < 1 || page > pages.length) return send(res, 422, { error: "no_such_page", detail: `This PDF has ${pages.length === 1 ? "1 page" : `${pages.length} pages`}: give a page from 1 to ${pages.length}.` });
            const geo = /\/Subtype\s*\/GEO\b/.test(pages[page - 1] ?? "");
            plan = { width: 800, height: 600, image: pngOf(800, 600), corners: geo ? PLACED_CORNERS.map((c) => ({ ...c })) : null, why: geo ? null : NO_COORDINATES };
          } else if (tiffRead(image) !== undefined) {
            // The review's S5: a TIFF drawn as a PNG of its size, placed when it carries a GeoKeyDirectory (as at `PLACED_CORNERS`, scaled
            // to its own pixels), any other not placed, saying why in `geo.geotiff`'s words.
            const tiff = tiffRead(image) as { width: number; height: number; geo: boolean };
            const corners = tiff.geo ? PLACED_CORNERS.map((c) => ({ ...c, px: (c.px * tiff.width) / 800, py: (c.py * tiff.height) / 600 })) : null;
            plan = { width: tiff.width, height: tiff.height, image: pngOf(tiff.width, tiff.height), corners, why: tiff.geo ? null : NO_COORDINATES };
          } else {
            const size = dimensions(image);
            if (size === undefined) return send(res, 422, { error: "not_a_plan", detail: NOT_A_PLAN });
            const pixels = size.width * size.height;
            if (pixels > PLAN_MAX_PIXELS) {
              const words = `The image has ${pixels.toLocaleString("en-GB")} pixels, more than the ${PLAN_MAX_PIXELS.toLocaleString("en-GB")} this service draws. Send a smaller image of the plan.`;
              return send(res, 422, { error: "image_too_large", detail: words });
            }
            plan = { ...size, image, corners: null, why: null };
          }
          made += 1;
          const site: SiteRecord = { id: `site-new-${made}`, investigation_id: caseId, owning_unit: reader.unit, label: fields["label"], width: plan.width, height: plan.height, image: plan.image, control_points: plan.corners, grid_rows: null, grid_cols: null };
          options.sites.push(site);
          return send(res, 201, { ...siteJson(site), placed_from_file: plan.corners !== null, not_placed_why: plan.why });
        }
        const one = /^\/v1\/investigations\/([^/]+)\/sites\/([^/]+)(\/image|\/control-points|\/grid|\/page)?$/.exec(path);
        if (one) {
          const [, caseId, siteId, part] = one as unknown as [string, string, string, string | undefined];
          const reading = method === "GET" && (part === undefined || part === "/image");
          const writing = (method === "PATCH" && (part === "/control-points" || part === "/page")) || (method === "POST" && part === "/grid");
          if (!reading && !writing) return send(res, 405, { detail: "Method Not Allowed" });
          // ADR-112 Amendment 11: pinned with Add site plans; the grid writes the graph, so it keeps edit_graph.
          const right = reading ? "investigate" : part === "/grid" ? "edit_graph" : "add_site_plans";
          if (!reader.rights.includes(right)) return send(res, 403, { detail: { error: "right_required", right } });
          // A site marked above the reader's clearance is not found, as one of another unit's is (`SiteNotFoundError`, ADR-010 Amendment 2).
          const cleared = (s: SiteRecord): boolean => s.marking === undefined || CLASSIFICATIONS.indexOf(s.marking) <= CLASSIFICATIONS.indexOf(reader.clearance ?? "SECRET");
          const site = options.sites.find((s) => s.id === siteId && s.investigation_id === caseId && s.owning_unit === reader.unit && cleared(s));
          const level = caseGate(caseId);
          if (site === undefined || level === "none") return send(res, 404, { detail: "site_not_found" });
          if (writing && level !== "editor") return send(res, 403, { detail: "editor_required" });
          // C-0137b: until its page is chosen a site has no image to read, pin or grid (`plan_page_not_chosen`).
          const waiting = (site.plan_pages ?? null) !== null;
          if (waiting && part !== undefined && part !== "/page") return send(res, 409, { detail: { error: "plan_page_not_chosen", detail: "Choose the page of the plan first: the site has no plan to show yet." } });
          if (part === "/image") {
            res.writeHead(200, { "content-type": "image/png", "content-length": String(site.image.length) });
            return res.end(site.image);
          }
          if (part === undefined) return send(res, 200, siteJson(site));
          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(body.toString("utf8")) as Record<string, unknown>;
          } catch {
            return send(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
          }
          if (part === "/page") {
            // C-0137b: the page chosen once, drawn as at upload (placed when its dictionary names a GEO measure), the held PDF dropped.
            const chosen = parsed["page"];
            if (!Number.isInteger(chosen) || (chosen as number) < 1 || Object.keys(parsed).some((k) => k !== "page"))
              return send(res, 422, { detail: [{ type: "greater_than_equal", loc: ["body", "page"], msg: "Input should be greater than or equal to 1" }] });
            if (!waiting || site.held === undefined) return send(res, 409, { detail: { error: "plan_page_chosen", detail: "The plan's page is already chosen." } });
            const dicts = site.held.toString("latin1").split(/\/Type\s*\/Page(?![A-Za-z])/).slice(1);
            const page = chosen as number;
            if (page > dicts.length) return send(res, 422, { error: "no_such_page", detail: `This PDF has ${dicts.length} pages: give a page from 1 to ${dicts.length}.` });
            const geo = /\/Subtype\s*\/GEO\b/.test(dicts[page - 1] ?? "");
            site.width = 800;
            site.height = 600;
            site.image = pngOf(800, 600);
            site.control_points = geo ? PLACED_CORNERS.map((c) => ({ ...c })) : null;
            site.plan_pages = null;
            delete site.held;
            return send(res, 200, { ...siteJson(site), placed_from_file: geo, not_placed_why: geo ? null : NO_COORDINATES });
          }
          if (part === "/control-points") {
            const points = parsed["control_points"];
            const ok = Array.isArray(points) && points.length === 4 && points.every((p) => typeof p === "object" && p !== null && ["px", "py", "lon", "lat"].every((k) => typeof (p as Record<string, unknown>)[k] === "number") && Math.abs((p as { lon: number }).lon) <= 180 && Math.abs((p as { lat: number }).lat) <= 90);
            if (!ok) return send(res, 422, { detail: [{ type: "tuple", loc: ["body", "control_points"], msg: "Tuple should have 4 items" }] });
            site.control_points = points as SiteRecord["control_points"];
            return send(res, 200, siteJson(site));
          }
          if (!Number.isInteger(parsed["rows"] ?? 10) || !Number.isInteger(parsed["cols"] ?? 10)) return send(res, 422, { detail: [{ type: "int_type", loc: ["body"], msg: "Input should be a valid integer" }] });
          if (site.control_points === null) return send(res, 422, { detail: NEEDS_POINTS });
          site.grid_rows = (parsed["rows"] as number | undefined) ?? 10;
          site.grid_cols = (parsed["cols"] as number | undefined) ?? 10;
          return send(res, 200, siteJson(site));
        }
        if (path.startsWith("/v1/")) return send(res, 500, { detail: "the fixture Conduit does not model this route" });
        return send(res, 404, { detail: "Not Found" });
      })();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    options,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
