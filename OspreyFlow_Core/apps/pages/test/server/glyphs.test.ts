/**
 * The map's label glyphs, served by the page service (slice GG5b1, item 4; ADR-152 Amendment 2 item 6): `GET
 * /assets/pages/glyphs/{fontstack}/{range}.pbf`, read from the folder `OSPREY_PAGES_GLYPHS_DIR` names (the tiles folder's
 * `fonts/`, mounted read-only by the renderer). A GOV.UK deployment whose tree is complete runs no workspace, so nothing else
 * would serve them.
 *
 * THE RULE. The fontstack, decoded once, must be exactly a family `packages/design/fonts.json` lists for the role `map-glyphs`,
 * and the range must be `\d+-\d+`. Anything else is 404 before any file is looked for: the file's path is made from the list's
 * own name and the checked range, never from the request's words. Every refusal is the asset route's own 404, byte for byte (a
 * probe learns nothing about the folder). Like the stylesheet, a glyph is the same for everyone: it is served with no session.
 *
 * WHICH CASE FAILS IF IT BREAKS (rule 12; each shown red against a planted fault, the away report has the runs):
 *  - the route reading another folder (the workspace's `/fonts/` path) in place of the setting's: "MP9";
 *  - the path joined before the check (`../` reaching outside the folder): "MP10", whose folder holds a file at every traversal's
 *    target and a file under an unlisted fontstack, so only the check can refuse them;
 *  - a link out of the folder followed: "MP11";
 *  - a route list that is not the font list's: "MP12".
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import type { IncomingHttpHeaders } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import { loadConfig } from "../../server/config.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { TEST_SESSION_SECRET } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";

vi.setConfig({ testTimeout: 30_000 });

const HERE = dirname(fileURLToPath(import.meta.url));
const FONT_LIST = resolve(HERE, "..", "..", "..", "..", "packages", "design", "fonts.json");
const LISTED = "Noto Sans Regular";

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

/** Writes the path to the socket exactly as given: nothing tidied on the way. */
function get(port: number, path: string, method = "GET", headers: Record<string, string> = {}): Promise<Reply> {
  return new Promise((done, fail) => {
    const req = httpRequest({ host: "127.0.0.1", port, method, path, headers: { "X-Forwarded-Proto": "https", ...headers }, agent: false }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (chunk: Buffer) => parts.push(chunk));
      res.on("end", () => done({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts) }));
      res.on("error", fail);
    });
    req.on("error", fail);
    req.end();
  });
}

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()?.();
});

interface World {
  port: number;
  root: string;
  glyphs: string;
  /** The listed font's 0-255 range, random bytes made now. */
  bytes: Buffer;
}

/**
 * A scratch folder laid out as `scripts/fetch_basemap_glyphs.py` installs one (`<tiles>/fonts/<font>/<range>.pbf`), and beside
 * it, outside the mounted folder, files at every place a traversal would reach.
 */
function layout(): { root: string; glyphs: string; bytes: Buffer } {
  const root = mkdtempSync(join(tmpdir(), "ospreyflow-pages-glyphs-"));
  cleanups.push(() => rmSync(root, { recursive: true, force: true }));
  const glyphs = join(root, "tiles", "fonts");
  const bytes = randomBytes(512);
  mkdirSync(join(glyphs, LISTED), { recursive: true });
  writeFileSync(join(glyphs, LISTED, "0-255.pbf"), bytes);
  writeFileSync(join(glyphs, LISTED, "256-511.pbf"), randomBytes(64));
  // A font the list does not name, installed beside it: only the check stands between a request and it.
  mkdirSync(join(glyphs, "Comic Neue Regular"), { recursive: true });
  writeFileSync(join(glyphs, "Comic Neue Regular", "0-255.pbf"), randomBytes(64));
  // Outside the folder: what `../` from the font's folder, or from the glyph folder, would reach.
  writeFileSync(join(root, "tiles", "0-255.pbf"), randomBytes(64));
  mkdirSync(join(root, "tiles", "secret"), { recursive: true });
  writeFileSync(join(root, "tiles", "secret", "0-255.pbf"), randomBytes(64));
  writeFileSync(join(glyphs, "0-255.pbf"), randomBytes(64));
  return { root, glyphs, bytes };
}

async function start(env: Record<string, string> = {}, glyphs?: string): Promise<Running> {
  const assetsDir = mkdtempSync(join(tmpdir(), "ospreyflow-pages-glyphs-assets-"));
  cleanups.push(() => rmSync(assetsDir, { recursive: true, force: true }));
  writeFileSync(join(assetsDir, "pages-ABCD1234.css"), "body{}");
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running = await main(
    { OSPREY_PAGES_PORT: "0", OSPREY_PAGES_SESSION_SECRET: TEST_SESSION_SECRET, ...(glyphs ? { OSPREY_PAGES_GLYPHS_DIR: glyphs } : {}), ...env },
    io,
    { store: new MemorySessionStore(), host: "127.0.0.1", sessionEvents: noSessionEvents, assets: { dir: assetsDir, manifest: { "pages.css": "pages-ABCD1234.css" } } },
  );
  if (!running) throw new Error("the page service did not start");
  cleanups.push(() => running.stop());
  return running;
}

async function world(): Promise<World> {
  const { root, glyphs, bytes } = layout();
  const running = await start({}, glyphs);
  return { port: running.port, root, glyphs, bytes };
}

const at = (fontstack: string, range: string): string => `/assets/pages/glyphs/${fontstack}/${range}.pbf`;
const NOTO = encodeURIComponent(LISTED);

describe("the label glyphs on the page service (GG5b1, item 4)", () => {
  it("MP9: a range of the listed font is the file's bytes, from the folder the setting names, with no session", async () => {
    const { port, bytes } = await world();
    const reply = await get(port, at(NOTO, "0-255"));
    expect(reply.status).toBe(200);
    expect(reply.body.equals(bytes)).toBe(true);
    expect(reply.headers["content-type"]).toBe("application/x-protobuf");
    // Under the page service's one policy, as every asset is.
    expect(String(reply.headers["content-security-policy"])).toContain("default-src 'self'");
    // HEAD answers too; nothing but GET and HEAD does.
    expect((await get(port, at(NOTO, "0-255"), "HEAD")).status).toBe(200);
    const posted = await get(port, at(NOTO, "0-255"), "POST");
    expect(posted.status).toBe(405);
  });

  it("MP10: a fontstack the list does not name, `..` in either part, or a range that is not \\d+-\\d+ is the asset route's 404, byte for byte", async () => {
    const { port } = await world();
    // The asset route's own refusal, for a file that is not there: what every refusal below must be, to the byte.
    const reference = await get(port, "/assets/pages/no-such-file-ABCD1234.css");
    expect(reference.status).toBe(404);
    const refused = [
      at(encodeURIComponent("Comic Neue Regular"), "0-255"), // installed, and not on the list
      at(encodeURIComponent("noto sans regular"), "0-255"), // the list's name in another case
      at(encodeURIComponent(`${LISTED},Comic Neue Regular`), "0-255"), // a stack of two
      at(`${NOTO}%20`, "0-255"),
      at("..", "0-255"), // the glyph folder's parent: tiles/0-255.pbf is there
      at("%2E%2E", "0-255"),
      at(`..%2Fsecret`, "0-255"),
      at(`${NOTO}%2F..`, "0-255"), // the glyph folder itself: fonts/0-255.pbf is there
      at(`${NOTO}%252F..`, "0-255"), // encoded twice
      at(NOTO, "..%2F..%2F0-255"),
      at(NOTO, "0-255x"),
      at(NOTO, "x0-255"),
      at(NOTO, "0_255"),
      at(NOTO, "-1-255"),
      at(NOTO, ""),
      `/assets/pages/glyphs/${NOTO}/0-255.pbf.gz`,
      `/assets/pages/glyphs/${NOTO}/0-255`,
      `/assets/pages/glyphs/${NOTO}/0-255.pbf/extra`,
      `/assets/pages/glyphs/${NOTO}/x/0-255.pbf`,
      `/assets/pages/glyphs/${NOTO}`,
      `/assets/pages/glyphs/`,
      `/assets/pages/glyphs/${NOTO}/%30-255.pbf`, // a range written in escapes
      `/assets/pages/glyphs/%ZZ/0-255.pbf`, // a malformed escape
      at(NOTO, "512-767"), // well formed, and not installed
    ];
    for (const path of refused) {
      const reply = await get(port, path);
      expect({ path, status: reply.status }).toEqual({ path, status: 404 });
      expect(reply.body.equals(reference.body), path).toBe(true);
      expect(reply.headers["content-type"], path).toBe(reference.headers["content-type"]);
      expect(reply.headers["cache-control"], path).toBe(reference.headers["cache-control"]);
    }
  });

  it("MP11: a link out of the folder is not followed", async () => {
    const { port, root, glyphs } = await world();
    const outside = join(root, "outside-font");
    mkdirSync(outside);
    writeFileSync(join(outside, "0-255.pbf"), randomBytes(32));
    rmSync(join(glyphs, LISTED), { recursive: true });
    symlinkSync(outside, join(glyphs, LISTED));
    const reference = await get(port, "/assets/pages/no-such-file-ABCD1234.css");
    const reply = await get(port, at(NOTO, "0-255"));
    expect(reply.status).toBe(404);
    expect(reply.body.equals(reference.body)).toBe(true);
  });

  it("MP12: the fontstacks served are exactly the families the font list names for map glyphs", () => {
    const list = JSON.parse(readFileSync(FONT_LIST, "utf8")) as { fonts: Array<{ family: string; role: string }> };
    const mapGlyphs = list.fonts.filter((entry) => entry.role === "map-glyphs").map((entry) => entry.family);
    expect(mapGlyphs).toEqual([LISTED]);
  });

  it("MP13: with no folder set, or one that is not there, every glyph is the asset route's 404", async () => {
    const without = await start();
    const reference = await get(without.port, "/assets/pages/no-such-file-ABCD1234.css");
    const reply = await get(without.port, at(NOTO, "0-255"));
    expect(reply.status).toBe(404);
    expect(reply.body.equals(reference.body)).toBe(true);
    const missing = await start({}, join(tmpdir(), "ospreyflow-pages-no-such-glyph-folder"));
    const none = await get(missing.port, at(NOTO, "0-255"));
    expect(none.status).toBe(404);
    expect(none.body.equals(reference.body)).toBe(true);
  });

  it("MP14: the setting is an absolute path, or the service refuses to start in words", () => {
    const base = { OSPREY_PAGES_SESSION_SECRET: TEST_SESSION_SECRET };
    expect(loadConfig({ ...base, OSPREY_PAGES_GLYPHS_DIR: "/srv/glyphs" }).glyphsDir).toBe("/srv/glyphs");
    expect(loadConfig(base).glyphsDir).toBeUndefined();
    for (const bad of ["relative/fonts", "../fonts", "/srv/\0fonts", ""]) {
      expect(() => loadConfig({ ...base, OSPREY_PAGES_GLYPHS_DIR: bad }), JSON.stringify(bad)).toThrow(/OSPREY_PAGES_GLYPHS_DIR must be an absolute path/);
    }
  });
});
