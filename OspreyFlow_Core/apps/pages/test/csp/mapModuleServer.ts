// The map module's run (slice GG5b1): the real page service, made by `createApp` as `server/start.ts` makes it, serving a test
// page that draws with the map module `buildDrawingModule("map")` really builds, its basemap read by range through the real
// forwarder from a fixture Conduit, and its labels' glyphs from the real glyph route. Never a product route: the page is added
// with `extraRoutes`, lives under `test/`, and is started by `map-module.spec.ts` on a free port of the test's own loopback.
//
// What is real, called rather than copied: `createApp` (the policy, the session, the asset handler, the glyph route, the
// forwarder, in the order the service mounts them); `buildDrawingModule("map")` (the module and MapLibre's worker as the build
// writes them); `fonts.json`'s map-glyphs family, read by the glyph route itself.
// What is synthetic, and made here: the style (its colours are the design tokens' own, read from `tokens.css` by name, through
// GG5a's `tokenColour`), one glyph range of block glyphs (a valid MapLibre glyph protobuf; no real font of any kind), and the
// sign-in (a stand-in identity provider; the session it makes is the service's own). The archive is GG6's synthetic one, read
// by path (`ARCHIVE_FILE`), and the Conduit answers it as Starlette's `FileResponse` does (`../support/rangedConduit.ts`).
//
// A second server, "elsewhere", is another origin on the same loopback. A planted worker address points at it, and it records
// every request that reaches it: a request it records left the page's origin, whatever the browser's own events said.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import express from "express";

import { ASSETS_PREFIX } from "../../server/assets.js";
import { createApp } from "../../server/app.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { buildDrawingModule } from "../../scripts/assets.mjs";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { startRangedConduit } from "../support/rangedConduit.js";
import type { RangedConduit } from "../support/rangedConduit.js";
import { generateSecret } from "../support/secret.js";
import { ARCHIVE_FILE, COLOURS, tokenColour } from "./mapServer.js";

/** The one fontstack the font list names for map glyphs (`packages/design/fonts.json`, ADR-152 Amendment 2 item 6). */
export const FONT = "Noto Sans Regular";
/** What the label says, and the colour it is drawn in: a token no other layer uses. */
export const LABEL = "Synthetic Place";
export const LABEL_COLOUR = tokenColour("ch-rose");
export const LABEL_SIZE = 48;
export const PROVIDER = "fixture-basemap";
export { COLOURS };

/** Which worker address the page gives the module: the build's own on the page's origin, or the same file on another origin. */
export type WorkerCase = "self" | "elsewhere";

export interface Served {
  method: string;
  path: string;
  range?: string;
  status: number;
  type: string;
}

export interface ModuleServer {
  origin: string;
  elsewhere: string;
  /** Every request the page service answered, in order. */
  served: Served[];
  /** Every request that reached the other origin, in order. */
  reachedElsewhere: string[];
  conduit: RangedConduit;
  /** The built file names: the module and MapLibre's worker. */
  files: { module: string; worker: string };
  pageUrl(worker: WorkerCase): string;
  close(): Promise<void>;
}

// --------------------------------------------------------------------------------------------------- a glyph range, made here

function varint(value: number): Buffer {
  const bytes: number[] = [];
  let v = value >>> 0;
  while (v > 0x7f) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
  return Buffer.from(bytes);
}
const zigzag = (n: number): number => (n << 1) ^ (n >> 31);
const field = (num: number, bytes: Buffer): Buffer => Buffer.concat([varint((num << 3) | 2), varint(bytes.length), bytes]);
const number = (num: number, value: number): Buffer => Buffer.concat([varint(num << 3), varint(value)]);

/**
 * A glyph range as MapLibre's glyph protobuf has it (`glyphs { stacks { name, range, glyphs { id, bitmap, width, height, left, top,
 * advance } } }`), every printable ASCII character a solid block: its signed-distance bitmap (the glyph and a 3-pixel border) is
 * 255 inside the block and 0 outside it, so the text draws as filled rectangles in the label's colour. Synthetic: no font's shapes.
 */
export function blockGlyphRange(stack: string, range: string): Buffer {
  const [width, height, border] = [14, 18, 3];
  const glyphs: Buffer[] = [];
  for (let id = 32; id <= 126; id++) {
    const bitmap = Buffer.alloc((width + 2 * border) * (height + 2 * border));
    if (id !== 32) {
      for (let y = border; y < height + border; y++) for (let x = border; x < width + border; x++) bitmap[y * (width + 2 * border) + x] = 255;
    }
    glyphs.push(
      field(
        3,
        Buffer.concat([number(1, id), field(2, bitmap), number(3, width), number(4, height), number(5, zigzag(0)), number(6, zigzag(-4)), number(7, width + 2)]),
      ),
    );
  }
  return field(1, Buffer.concat([field(1, Buffer.from(stack, "utf8")), field(2, Buffer.from(range, "ascii")), ...glyphs]));
}

// --------------------------------------------------------------------------------------------------------------- the style

function archiveCentre(archive: Buffer): { lon: number; lat: number; zoom: number } {
  return { zoom: archive.readUInt8(118), lon: archive.readInt32LE(119) / 1e7, lat: archive.readInt32LE(123) / 1e7 };
}

export interface ModuleServerOptions {
  /**
   * The glyph folder is there and holds no range: a deployment's, before `scripts/fetch_basemap_glyphs.py` has run (the renderer
   * mounts the folder whether or not anything is in it). Every glyph the map asks for is the route's 404.
   */
  emptyGlyphFolder?: boolean;
  /**
   * A label layer on the basemap's own vector source too, where the product's style has its place labels
   * (`apps/workspace/src/map/style.ts`): a basemap tile then needs glyphs. The synthetic archive has no `place` layer, so the
   * words are put on its water.
   */
  basemapLabel?: boolean;
}

/** The label layer on the basemap's own source, when one is asked for. */
export const BASEMAP_LABEL_LAYER = "basemap-label";

/** The style the page gives the module: the basemap through the forwarder, the glyphs from the page service's own route. */
export function styleFor(origin: string, archive: Buffer, options: ModuleServerOptions = {}): object {
  const centre = archiveCentre(archive);
  return {
    version: 8,
    name: "GG5b1 synthetic style (test only)",
    center: [centre.lon, centre.lat],
    zoom: centre.zoom + 1,
    glyphs: `${origin}${ASSETS_PREFIX}/glyphs/{fontstack}/{range}.pbf`,
    sources: {
      basemap: { type: "vector", url: `pmtiles://${origin}/v1/map/local-source/${PROVIDER}` },
      places: {
        type: "geojson",
        data: { type: "FeatureCollection", features: [{ type: "Feature", properties: { name: LABEL }, geometry: { type: "Point", coordinates: [centre.lon, centre.lat] } }] },
      },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": COLOURS.background } },
      { id: "water", type: "fill", source: "basemap", "source-layer": "water", paint: { "fill-color": COLOURS.water, "fill-antialias": false } },
      { id: "landcover", type: "fill", source: "basemap", "source-layer": "landcover", paint: { "fill-color": COLOURS.landcover, "fill-antialias": false } },
      { id: "road", type: "line", source: "basemap", "source-layer": "transportation", paint: { "line-color": COLOURS.road, "line-width": 3 } },
      ...(options.basemapLabel
        ? [
            {
              id: BASEMAP_LABEL_LAYER,
              type: "symbol",
              source: "basemap",
              "source-layer": "water",
              layout: { "text-field": "Water", "text-font": [FONT], "text-size": 12 },
              paint: { "text-color": LABEL_COLOUR },
            },
          ]
        : []),
      {
        id: "place-label",
        type: "symbol",
        source: "places",
        layout: { "text-field": ["get", "name"], "text-font": [FONT], "text-size": LABEL_SIZE, "text-allow-overlap": true },
        paint: { "text-color": LABEL_COLOUR },
      },
    ],
  };
}

// --------------------------------------------------------------------------------------------------------------- the servers

function listen(server: Server): Promise<string> {
  return new Promise((done, fail) => {
    server.listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
    server.on("error", fail);
  });
}

function close(server: Server): Promise<void> {
  return new Promise((done) => {
    server.closeAllConnections();
    server.close(() => done());
  });
}

/**
 * For this plain-http loopback test server only: takes `Secure` off the cookies the service sets. A deployment's browser reaches
 * the service over TLS, ended at the front proxy; Playwright's WebKit keeps no `Secure` cookie from `http://127.0.0.1` (measured:
 * sign-in then redirects for ever), where Chromium does. The browser still holds the session cookie and sends it itself. The
 * service's own cookie attributes are `test/server/session.test.ts`'s to prove, not this run's.
 */
function keepCookiesOverLoopback(res: ServerResponse): void {
  const setHeader = res.setHeader.bind(res);
  const insecure = (cookie: string): string => cookie.replace(/;\s*Secure(?=;|$)/i, "");
  res.setHeader = (name, value) =>
    setHeader(name, name.toLowerCase() !== "set-cookie" || typeof value === "number" ? value : typeof value === "string" ? insecure(value) : value.map(insecure));
}

const escapeAttribute =(s: string): string => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export async function startModuleServer(options: ModuleServerOptions = {}): Promise<ModuleServer> {
  const root = mkdtempSync(join(tmpdir(), "ospreyflow-pages-map-module-"));
  const built = await buildDrawingModule({ name: "map", outDir: join(root, "assets") });
  const module = built.manifest["modules/map/index.ts"];
  const worker = built.manifest["modules/map/worker.js"];
  if (!module || !worker) throw new Error(`the map module's build wrote no module or no worker: ${JSON.stringify(built.manifest)}`);
  const glyphs = join(root, "tiles", "fonts");
  mkdirSync(options.emptyGlyphFolder ? glyphs : join(glyphs, FONT), { recursive: true });
  if (!options.emptyGlyphFolder) writeFileSync(join(glyphs, FONT, "0-255.pbf"), blockGlyphRange(FONT, "0-255"));

  const archive = readFileSync(ARCHIVE_FILE);
  const accessToken = `eyJ${generateSecret(24)}.${generateSecret(40)}.${generateSecret(43)}`;
  const conduit = await startRangedConduit({ providers: { [PROVIDER]: archive }, tokens: [accessToken] });

  const served: Served[] = [];
  const reachedElsewhere: string[] = [];
  let origin = "";
  let elsewhere = "";

  const app = createApp({
    store: new MemorySessionStore(),
    identityProvider: {
      async signIn() {
        return { subject: "sub-map", displayName: "Alex Example", accessToken, refreshToken: generateSecret(40), idpSessionExpiresAt: Date.now() + 3_600_000 };
      },
    },
    sessionSecret: generateSecret(48),
    assets: { dir: built.outDir, manifest: built.manifest },
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 30 },
    glyphsDir: glyphs,
    sessionEvents: noSessionEvents,
    log: () => undefined,
    extraRoutes: (router) => {
      router.get("/test/map", (req, res) => {
        if (!req.session?.auth) {
          res.redirect(302, "/session/sign-in");
          return;
        }
        const workerCase = req.query["worker"] === "elsewhere" ? "elsewhere" : "self";
        const workerUrl = workerCase === "self" ? `${ASSETS_PREFIX}/${worker}` : `${elsewhere}${ASSETS_PREFIX}/${worker}`;
        const nonce = escapeAttribute(String(res.locals["cspNonce"]));
        // The style as data, never as script: `<` written as its escape so nothing in it can close the element.
        const style = JSON.stringify(styleFor(origin, archive, options)).replace(/</g, "\\u003c");
        res.type("html").send(`<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<title>The map module (test page, GG5b1)</title>
<style nonce="${nonce}">#map{width:960px;height:600px}</style>
<script type="application/json" id="map-style">${style}</script>
<script type="module" nonce="${nonce}">
import { mountMap } from "${ASSETS_PREFIX}/${module}";
const container = document.getElementById("map");
try {
  window.__MAP__ = mountMap(container, JSON.parse(document.getElementById("map-style").textContent), { workerUrl: ${JSON.stringify(workerUrl)} }).map;
} catch (error) {
  container.setAttribute("data-map-state", "refused");
  window.__MAP_REFUSED__ = String(error && error.message);
}
</script>
</head>
<body>
<main>
<h1>Map (test page)</h1>
<div id="map"></div>
</main>
</body>
</html>
`);
      });
    },
  });
  const own = createServer((req, res) => {
    // Read now: a mounted Express handler rewrites `req.url` to the part below its mount.
    const path = req.url ?? "";
    res.on("finish", () => {
      const range = req.headers["range"];
      served.push({ method: req.method ?? "", path, ...(typeof range === "string" ? { range } : {}), status: res.statusCode, type: String(res.getHeader("content-type") ?? "") });
    });
    keepCookiesOverLoopback(res);
    app(req, res);
  });
  const other = express();
  other.disable("x-powered-by");
  other.use((req, res) => {
    reachedElsewhere.push(req.originalUrl);
    res.set("Access-Control-Allow-Origin", "*").status(404).end();
  });
  const otherServer = createServer(other);
  origin = await listen(own);
  elsewhere = await listen(otherServer);

  return {
    origin,
    elsewhere,
    served,
    reachedElsewhere,
    conduit,
    files: { module, worker },
    pageUrl: (workerCase) => `${origin}/test/map${workerCase === "elsewhere" ? "?worker=elsewhere" : ""}`,
    async close() {
      await Promise.all([close(own), close(otherServer), conduit.stop()]);
      rmSync(root, { recursive: true, force: true });
    },
  };
}
