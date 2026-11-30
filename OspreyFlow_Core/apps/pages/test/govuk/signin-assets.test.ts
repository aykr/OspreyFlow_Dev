/**
 * The GOV.UK sign-in page's assets from the page service (slice SA1; ADR-152 Amendment 4; scenario SG, SG17 to SG23): `/assets/govuk/*`
 * served from the build's folder (`packages/themes/govuk/signinAssets.mjs`) with no session, the stylesheet alone in a default build,
 * the fonts and images only with the GOV.UK identity on, and nothing else of the service reachable under the path.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the stylesheet a 404, or not text/css                                         -> SG17
 *  - a GDS Transport face, or the crest, served by a default build                 -> SG18
 *  - an empty folder passing SG18 (the switch-on build without its faces)          -> SG19
 *  - a path escaping the folder, an unknown file or type answered                  -> SG20
 *  - a session read, a Conduit asked, or a page reached unsigned under the path    -> SG21 (access control)
 *  - the front proxy's route left on the workspace once it is gone                 -> SG22 (`test_pages_setting.py`)
 *  - the chrome script copied and the old one left behind, or changed            -> SG23
 */
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, describe, expect, it } from "vitest";

import { buildSigninAssets } from "../../../../packages/themes/govuk/signinAssets.mjs";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const FONTS = join(CORE, "node_modules", "govuk-frontend", "dist", "govuk", "assets", "fonts");
const scratch: string[] = [];
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

function built(switchOn: boolean): string {
  const dir = mkdtempSync(join(tmpdir(), "sa1-"));
  scratch.push(dir);
  buildSigninAssets(join(dir, "govuk-signin"), switchOn ? { OSPREY_GOVUK_IDENTITY: "1" } : {});
  return join(dir, "govuk-signin");
}

function appWith(dir: string | undefined, conduitUrl = "http://127.0.0.1:9"): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(bearer()),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    ...(dir ? { signinAssetsDir: dir } : {}),
  });
}

const faceHashes = (): Set<string> => new Set(readdirSync(FONTS).map((f) => createHash("sha256").update(readFileSync(join(FONTS, f))).digest("hex")));
const filesUnder = (dir: string): string[] => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));

describe("the sign-in page's assets", () => {
  it("SG17: GET /assets/govuk/govuk-frontend.css is the stylesheet, text/css, with no session", async () => {
    const app = appWith(built(false));
    const res = await request(app).get("/assets/govuk/govuk-frontend.css");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^text\/css/);
    expect(res.text).toContain(".govuk-header");
    expect(res.headers["set-cookie"]).toBeUndefined();
    // Planted: no folder (a build that wrote none), and the path is a plain 404, never the sign-in redirect.
    const none = await request(appWith(undefined)).get("/assets/govuk/govuk-frontend.css");
    expect(none.status).toBe(404);
    expect(none.headers["location"]).toBeUndefined();
  });

  it("SG18: a default build serves no GDS Transport face and no crest; its stylesheet names neither", async () => {
    const dir = built(false);
    const hashes = faceHashes();
    for (const file of filesUnder(dir)) {
      expect(hashes.has(createHash("sha256").update(readFileSync(file)).digest("hex")), file).toBe(false);
      expect(file).not.toMatch(/govuk-crest|\.woff2?$/);
    }
    const css = readFileSync(join(dir, "govuk-frontend.css"), "utf8");
    expect(css).not.toMatch(/GDS Transport|govuk-crest|@font-face/);
    const app = appWith(dir);
    const face = readdirSync(FONTS)[0] as string;
    expect((await request(app).get(`/assets/govuk/fonts/${face}`)).status).toBe(404);
  });

  it("SG19: the switch-on build serves the faces and the crest, so SG18 cannot pass by an empty folder", async () => {
    const dir = built(true);
    const app = appWith(dir);
    for (const face of readdirSync(FONTS)) {
      const res = await request(app).get(`/assets/govuk/fonts/${face}`);
      expect(res.status, face).toBe(200);
      expect(res.headers["content-type"]).toMatch(/^font\/woff2?$/);
    }
    expect((await request(app).get("/assets/govuk/images/govuk-crest.svg")).status).toBe(200);
    expect(readFileSync(join(dir, "govuk-frontend.css"), "utf8")).toContain("GDS Transport");
  });

  it("SG20: an unknown file, a dot segment, an encoded escape or a file of another type is the plain 404", async () => {
    const app = appWith(built(false));
    for (const path of ["/assets/govuk/nothing.css", "/assets/govuk/../../package.json", "/assets/govuk/%2e%2e/%2e%2e/package.json", "/assets/govuk/..%2f..%2fpackage.json", "/assets/govuk/govuk-frontend.css.map", "/assets/govuk/.hidden.css", "/assets/govuk/"]) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(404);
      expect(res.text, path).not.toContain("{");
    }
    expect((await request(app).post("/assets/govuk/govuk-frontend.css")).status).toBe(404);
  });

  it("SG21: access control: no session is read and no Conduit is asked; nothing but the folder's files answers under the path", async () => {
    const asked: string[] = [];
    const { createServer } = await import("node:http");
    const server = createServer((req, res) => {
      asked.push(req.url ?? "");
      res.writeHead(500).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const port = (server.address() as { port: number }).port;
      const app = appWith(built(false), `http://127.0.0.1:${port}`);
      const res = await request(app).get("/assets/govuk/govuk-frontend.css");
      expect(res.status).toBe(200);
      for (const path of ["/assets/govuk/help", "/assets/govuk/cases", "/assets/govuk/account"]) {
        const under = await request(app).get(path);
        expect(under.status, path).toBe(404);
        expect(under.headers["location"], path).toBeUndefined();
      }
      expect(asked).toEqual([]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("SG23: the chrome script is the GOV.UK theme's, moved there whole, and the old file is gone", () => {
    const moved = join(CORE, "packages", "themes", "govuk", "govuk_chrome.js");
    expect(existsSync(moved)).toBe(true);
    expect(existsSync(join(CORE, "harness", "govuk_chrome.js"))).toBe(false);
    expect(readFileSync(join(CORE, "harness", "keycloak_theme.py"), "utf8")).toMatch(/"packages" \/ "themes" \/ "govuk" \/ "govuk_chrome\.js"/);
  });
});
