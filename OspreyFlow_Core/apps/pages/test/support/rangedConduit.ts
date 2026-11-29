/**
 * A fixture Conduit for the map's basemap through the page service (slice GG5b1): `GET /v1/map/local-source/{provider_id}`,
 * answered as the real route answers it (`services/api/app.py`, `get_map_local_source_route`, a Starlette `FileResponse`).
 *
 * WHAT THE REAL ONE REFUSES, AND THIS ONE REFUSES TOO (rule 15's second example; Starlette 1.9.0's `FileResponse`):
 *  - no `Authorization: Bearer`, or one it does not know: 401 `{"detail": ...}`;
 *  - a provider it does not know: 404 `{"detail": "unknown local source provider"}`;
 *  - a provider whose file is not there: 404 `{"detail": "basemap not built — ... see scripts/build_local_basemap.py"}`;
 *  - a range that starts at or past the file's end: 416, an empty body, `Content-Range` of `bytes`, an asterisk, a slash and the size;
 *  - a malformed range (no `=`, a unit that is not `bytes`, no range at all, a start after its end): 400, as plain text, in
 *    Starlette's own words ("Malformed range header.", "Only support bytes range", ...).
 * WHAT IT GRANTS, AS THE REAL ONE DOES: with no `Range`, the whole file, 200, with `accept-ranges: bytes` and its
 * `content-length`; with one range, 206 with `content-range: bytes <start>-<end>/<size>`, `content-length` the range's own and
 * `accept-ranges: bytes`. Multiple ranges are not modelled (MapLibre's PMTiles reader asks for one at a time): a request for more
 * than one is refused 400 here, so a test that sends one learns this fixture cannot answer it, rather than a made-up answer.
 *
 * It records every request (method, path, every header), and counts connections, so a refusal by the page service shows as none.
 */
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface RangedSeen {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
}

export interface RangedConduitOptions {
  /** The local source providers it knows, by id: the file's bytes, or `null` for one whose file is not built. */
  providers: Record<string, Buffer | null>;
  /** The bearer tokens it accepts. More may be added once it is running. */
  tokens?: Iterable<string>;
}

export interface RangedConduit {
  url: string;
  port: number;
  seen: RangedSeen[];
  tokens: Set<string>;
  /** TCP connections of any kind. */
  connections(): number;
  stop(): Promise<void>;
}

/** The headers Starlette's `FileResponse` sends for a file it has `stat`ed (`set_stat_headers`), as this fixture fixes them. */
function fileHeaders(file: Buffer): Record<string, string> {
  return {
    "content-type": "application/vnd.pmtiles",
    "accept-ranges": "bytes",
    "last-modified": "Sun, 01 Nov 2026 00:00:00 GMT",
    etag: `"${createHash("md5").update(file).digest("hex")}"`,
  };
}

class Malformed extends Error {}
class NotSatisfiable extends Error {}

/** Starlette 1.9.0's `_parse_range_header` and `_parse_ranges`, for the cases a single range can be. */
export function parseRange(header: string, size: number): Array<[number, number]> {
  const eq = header.indexOf("=");
  if (eq < 0) throw new Malformed("Malformed range header.");
  const units = header.slice(0, eq).trim().toLowerCase();
  if (units !== "bytes") throw new Malformed("Only support bytes range");
  const ranges: Array<[number, number]> = [];
  for (const raw of header.slice(eq + 1).split(",")) {
    const part = raw.trim();
    if (part === "" || part === "-" || !part.includes("-")) continue;
    const dash = part.indexOf("-");
    const startText = part.slice(0, dash).trim();
    const endText = part.slice(dash + 1).trim();
    const int = (text: string): number | undefined => (/^[+-]?\d+$/.test(text) ? Number(text) : undefined);
    const startNumber = startText === "" ? undefined : int(startText);
    const endNumber = endText === "" ? undefined : int(endText);
    if ((startText !== "" && startNumber === undefined) || (endText !== "" && endNumber === undefined)) continue;
    if (startText === "" && endNumber === undefined) continue;
    const start = startNumber ?? Math.max(size - (endNumber as number), 0);
    const end = startText !== "" && endNumber !== undefined && endNumber < size ? endNumber + 1 : size;
    ranges.push([start, end]);
  }
  if (ranges.length === 0) throw new Malformed("Range header: range must be requested");
  if (ranges.some(([start]) => !(start >= 0 && start < size))) throw new NotSatisfiable();
  if (ranges.some(([start, end]) => start >= end)) throw new Malformed("Range header: start must be less than end");
  return ranges;
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", "content-length": String(Buffer.byteLength(text)) });
  res.end(text);
}

function plain(res: ServerResponse, status: number, text: string, extra: Record<string, string> = {}): void {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8", "content-length": String(Buffer.byteLength(text)), ...extra });
  res.end(text);
}

export async function startRangedConduit(options: RangedConduitOptions): Promise<RangedConduit> {
  const seen: RangedSeen[] = [];
  const tokens = new Set(options.tokens ?? []);
  let connections = 0;
  const handle = (req: IncomingMessage, res: ServerResponse): void => {
    const path = (req.url ?? "").split("?")[0] ?? "";
    seen.push({ method: req.method ?? "", path, headers: req.headers });
    req.resume();
    const auth = req.headers["authorization"];
    const token = typeof auth === "string" && auth.startsWith("Bearer ") ? auth.slice("Bearer ".length) : undefined;
    if (token === undefined || !tokens.has(token)) {
      json(res, 401, { detail: "Not authenticated" });
      return;
    }
    const match = /^\/v1\/map\/local-source\/([^/]+)$/.exec(path);
    if (!match || req.method !== "GET") {
      json(res, match ? 405 : 404, { detail: match ? "Method Not Allowed" : "Not Found" });
      return;
    }
    const id = decodeURIComponent(match[1] as string);
    if (!Object.hasOwn(options.providers, id)) {
      json(res, 404, { detail: "unknown local source provider" });
      return;
    }
    const file = options.providers[id];
    if (file === null || file === undefined) {
      json(res, 404, { detail: `basemap not built — /srv/tiles/${id}.pmtiles does not exist yet; see scripts/build_local_basemap.py` });
      return;
    }
    const range = req.headers["range"];
    if (typeof range !== "string") {
      res.writeHead(200, { ...fileHeaders(file), "content-length": String(file.length) });
      res.end(file);
      return;
    }
    let ranges: Array<[number, number]>;
    try {
      ranges = parseRange(range, file.length);
    } catch (error) {
      if (error instanceof NotSatisfiable) plain(res, 416, "", { "content-range": `bytes */${file.length}` });
      else plain(res, 400, (error as Error).message);
      return;
    }
    if (ranges.length !== 1) {
      plain(res, 400, "this fixture does not model a multipart/byteranges answer");
      return;
    }
    const [start, end] = ranges[0] as [number, number];
    res.writeHead(206, { ...fileHeaders(file), "content-range": `bytes ${start}-${end - 1}/${file.length}`, "content-length": String(end - start) });
    res.end(file.subarray(start, end));
  };
  const server: Server = createServer(handle);
  server.on("connection", () => {
    connections += 1;
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    seen,
    tokens,
    connections: () => connections,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
