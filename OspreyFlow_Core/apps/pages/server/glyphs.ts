/**
 * The map's label glyphs (slice GG5b1, item 4; ADR-152 Amendment 2 item 6): `GET /assets/pages/glyphs/{fontstack}/{range}.pbf`,
 * read from the folder `OSPREY_PAGES_GLYPHS_DIR` names. The renderer mounts the tiles folder's `fonts/` there, read-only, in every
 * shape (`harness/render.py`), where `python -m scripts.fetch_basemap_glyphs` installs them as `<font>/<range>.pbf`. A GOV.UK
 * deployment whose tree is complete runs no workspace (ADR-152 Amendment 1, decision 2), whose nginx serves the same files at
 * `/fonts/`, so the page service serves them for its own maps. An empty folder is a deployment before that script has run: every
 * glyph is a 404, and the map still draws (`modules/map/index.ts`). A service given a folder but no font list, or one naming no
 * map-glyphs font, is a broken build and does not start (`mapGlyphFontstacks`).
 *
 * THE RULE, BEFORE ANY FILE IS LOOKED FOR. The fontstack, percent-decoded once, must be exactly a family `fonts.json` lists for the
 * role `map-glyphs` (no other case, no stack of two), and the range must be `\d+-\d+` as written. The file's path is then made from
 * the list's own name and that range, never from the request's words, so nothing a request says can name another file. It must
 * be a regular file whose real path is inside the folder (a link out of it is refused). Every refusal is the asset route's own 404
 * (`assetNotFound`), byte for byte; only GET and HEAD are answered.
 *
 * Mounted before the session is read, as the stylesheet is: a glyph is the same for everyone. It carries the page service's one
 * policy and its `no-store` (the files are not named for their content, so nothing says they may be kept).
 */
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { RequestHandler } from "express";

import { ASSETS_PREFIX, assetNotFound } from "./assets.js";

export const GLYPHS_PREFIX = `${ASSETS_PREFIX}/glyphs`;

const RANGE = /^\d+-\d+$/;
const PATH = /^\/([^/]+)\/([^/]+)\.pbf$/;

/**
 * Where the font list is: beside the compiled server (`dist/fonts.json`, which the build copies), or in `packages/design` when the
 * service runs from its sources.
 */
const FONT_LISTS = [new URL("../fonts.json", import.meta.url), new URL("../../../packages/design/fonts.json", import.meta.url)];

/**
 * The families `fonts.json` lists for the role `map-glyphs`: the fontstacks a map style may name. With no list, or a list that
 * names none, this throws in words, and a service given a glyph folder does not start: an empty list would answer every glyph 404
 * with nothing said, and no map would be drawn in the listed font.
 */
export function mapGlyphFontstacks(files: readonly URL[] = FONT_LISTS): string[] {
  const file = files.map((url) => fileURLToPath(url)).find((path) => existsSync(path));
  if (file === undefined) {
    throw new Error("the map's glyph route cannot start: no font list (fonts.json) was found beside the service; the build writes it (scripts/build.mjs)");
  }
  const list = JSON.parse(readFileSync(file, "utf8")) as { fonts?: Array<{ family?: unknown; role?: unknown }> };
  const families = (list.fonts ?? []).filter((entry) => entry.role === "map-glyphs" && typeof entry.family === "string").map((entry) => entry.family as string);
  if (families.length === 0) {
    throw new Error("the map's glyph route cannot start: the font list names no font for the role map-glyphs (packages/design/fonts.json)");
  }
  return families;
}

/** The handler for everything under `/assets/pages/glyphs`, mounted with `app.use(GLYPHS_PREFIX, ...)` ahead of the assets'. */
export function glyphsHandler(dir: string, fontstacks: readonly string[]): RequestHandler {
  const folder = resolve(dir);
  return (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.set("Allow", "GET, HEAD").status(405).type("text/plain").send("Method not allowed");
      return;
    }
    const match = PATH.exec(req.url.split("?")[0] ?? "");
    if (!match) {
      assetNotFound(res);
      return;
    }
    let asked: string;
    try {
      asked = decodeURIComponent(match[1] as string);
    } catch {
      assetNotFound(res);
      return;
    }
    const family = fontstacks.find((listed) => listed === asked);
    const range = match[2] as string;
    if (family === undefined || !RANGE.test(range)) {
      assetNotFound(res);
      return;
    }
    // Only now is the disk touched, at a path made of the list's name and the checked range.
    let root: string;
    let real: string;
    try {
      root = realpathSync(folder);
      real = realpathSync(join(root, family, `${range}.pbf`));
    } catch {
      assetNotFound(res);
      return;
    }
    if (!real.startsWith(root + sep) || !statSync(real).isFile()) {
      assetNotFound(res);
      return;
    }
    res.sendFile(
      real.slice(root.length + 1),
      { root, dotfiles: "deny", cacheControl: false, lastModified: false, headers: { "Content-Type": "application/x-protobuf" } },
      (error) => {
        if (error && !res.headersSent) assetNotFound(res);
      },
    );
  };
}
