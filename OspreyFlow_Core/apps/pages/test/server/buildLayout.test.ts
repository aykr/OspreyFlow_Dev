/**
 * Slice IS5a0, round 2: `apps/pages/scripts/build.mjs`, the step the image runs, writes the layout the production service resolves
 * its own files from. The server finds its templates at `dist/tree-govuk` (`dist/tree-default` until slice D4), the function list at `dist/FUNCTIONS.yaml` and
 * the asset manifest at `dist/assets/manifest.json`, all relative to where its code is; nothing else tests that the build
 * writes them there (every other test runs the sources). So this runs the real build into a scratch folder, then starts the
 * BUILT `createApp` with one page whose id only the built `FUNCTIONS.yaml` can vouch for, and signs in and renders it.
 *
 * Slice GR2a, round 2: the same for the GOV.UK tree's two build steps (the `cpSync` of `tree-govuk`, and the esbuild bundle of
 * `server/views/helpWords.ts` with the shared package's source: the image's run-time stage holds no workspace package). The built
 * service is started in a child process from a folder where `@ospreyflow/glass-shared` cannot be resolved, with
 * `OSPREY_PAGES_TREE=govuk` and the real `PAGES`, and asked for `/help`, `/` and an unknown path. Each step is shown red by running
 * the real `build.mjs` with that step's text taken out (or esbuild told to leave the package external): the build's own shape.
 *
 * Slice GG5b1, round 2: the same for the font list the map's glyph route reads (`server/glyphs.ts`). The image's run-time stage
 * holds no `packages/`, so the built route has only `dist/fonts.json`, the copy `build.mjs` writes; every other glyph test runs
 * the sources and reads `packages/design`'s own. The BUILT service, given a glyph folder, serves the listed font's range; built by
 * the real `build.mjs` with the copy taken out, it refuses to start in words, so no build can quietly answer every glyph 404
 * (and leave every map without its labels' own font).
 *
 * Which test fails if the invariant is broken (rule 12): drop the `cpSync` of `tree-govuk` and the page's render fails;
 * drop the one of `FUNCTIONS.yaml` and start-up refuses the page ("could not be read"); move the manifest and the layout
 * links no stylesheet. Each is shown below by building without it (the last case), at the call site the build really has.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { sharedPackageEntries } from "../../scripts/sharedEntries.mjs";

import { csrfFromPage, request, signIn, TEST_SESSION_SECRET } from "../support/http.js";
import { generateSecret } from "../support/secret.js";

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCRATCH_PARENT = join(PAGES, "node_modules", ".cache");

let out = "";

function runBuild(into: string): void {
  execFileSync(process.execPath, [join(PAGES, "scripts", "build.mjs"), "--out", into], { cwd: PAGES, stdio: "pipe" });
}

beforeAll(() => {
  // Inside this workspace's node_modules so the built server finds `express` and the rest, as the image's does.
  mkdirSync(SCRATCH_PARENT, { recursive: true });
  out = mkdtempSync(join(SCRATCH_PARENT, "build-layout-"));
  runBuild(out);
}, 120_000);

afterAll(() => {
  rmSync(out, { recursive: true, force: true });
});

describe("the build's layout", () => {
  it("writes the three paths the server resolves, and the entry point the image runs", () => {
    for (const path of [
      "server/main.js",
      "server/app.js",
      "views/home.njk",
      "views/layout.njk",
      "FUNCTIONS.yaml",
      "assets/manifest.json",
    ]) {
      expect(existsSync(join(out, path)), path).toBe(true);
    }
    const manifest = JSON.parse(readFileSync(join(out, "assets", "manifest.json"), "utf8")) as Record<string, string>;
    expect(manifest["pages.css"]).toMatch(/^pages-[A-Z0-9]{8}\.css$/);
    expect(existsSync(join(out, "assets", manifest["pages.css"] as string))).toBe(true);
  });

  it("writes no copy of the test fixtures into the built tree", () => {
    expect(existsSync(join(out, "test"))).toBe(false);
  });

  it("starts the built server with a page: its id is read from the built FUNCTIONS.yaml, its layout from the built tree", async () => {
    const app = await builtApp(out);
    const login = await signIn(app);
    const res = await request(app).get("/_built/page").set("Cookie", login.cookie);
    expect(res.status).toBe(200);
    expect(res.text).toContain("<main");
    expect(res.text).toMatch(/<link rel="stylesheet" href="\/assets\/pages\/pages-[A-Z0-9]{8}\.css">/);
    expect(res.text).toContain("built-page-content");
    expect(csrfFromPage(res.text)).toBeTruthy();
  });

  it("the check is red for a build that leaves a path out: no function list, no tree", async () => {
    for (const missing of ["FUNCTIONS.yaml", "tree-govuk"]) {
      const broken = mkdtempSync(join(SCRATCH_PARENT, "build-layout-broken-"));
      try {
        runBuild(broken);
        rmSync(join(broken, missing), { recursive: true, force: true });
        const attempt = builtApp(broken).then(async (app) => {
          const login = await signIn(app);
          return request(app).get("/_built/page").set("Cookie", login.cookie);
        });
        if (missing === "FUNCTIONS.yaml") await expect(attempt).rejects.toThrow(/FUNCTIONS\.yaml could not be read/);
        else await expect(attempt).rejects.toThrow(/anti-forgery|template not found|layout/i); // the home page cannot render either
      } finally {
        rmSync(broken, { recursive: true, force: true });
      }
    }
  }, 180_000);
});

describe("the build's GOV.UK tree steps (slice GR2a)", () => {
  it("writes the GOV.UK tree's templates, and a Help page's words that import no workspace package", () => {
    // Home moved to the pack-neutral views/ in 0.7.5 (slice H2).
    expect(existsSync(join(out, "views", "home.njk")), "views/home.njk").toBe(true);
    // Help moved to views/ too in 0.7.5 (batch 5, slice C1).
    expect(existsSync(join(out, "views", "help.njk")), "views/help.njk").toBe(true);
    for (const file of ["error.njk", "routes.yaml"]) {
      expect(existsSync(join(out, "tree-govuk", file)), file).toBe(true);
    }
    // The layout (0.7.5, S3): `views/layout.njk`, searched first, which is the pack's frame, copied beside the pack's components.
    expect(existsSync(join(out, "tree-govuk", "layout.njk")), "the tree's old layout").toBe(false);
    expect(existsSync(join(out, "views", "layout.njk")), "views/layout.njk").toBe(true);
    expect(existsSync(join(out, "packs", "govuk", "frame.njk")), "packs/govuk/frame.njk").toBe(true);
    const words = readFileSync(join(out, "server", "views", "helpWords.js"), "utf8");
    expect(bareImports(words)).toEqual([]);
    // Every server file that imports the shared package is bundled the same way, at the path `tsc` wrote it to (the build finds them by
    // reading them, `apps/pages/scripts/sharedEntries.mjs`; `test/shared-entries.test.ts` holds the finder to what the compiler
    // reads). No list and no count: a page adding such a file edits nothing here (the owner's 66b, 27 November 2026).
    const shared = sharedPackageEntries(join(PAGES, "server"));
    expect(shared.length, "the build found no file that imports the shared package").toBeGreaterThan(0);
    for (const file of shared) {
      const built = join(out, relative(PAGES, file)).replace(/\.ts$/, ".js");
      expect(bareImports(readFileSync(built, "utf8")), built).toEqual([]);
    }
    // The control for the check itself: the compiler's own output of the same file does import the package.
    expect(bareImports('import { HELP_TITLE } from "@ospreyflow/glass-shared";')).toEqual(["@ospreyflow/glass-shared"]);
    expect(bareImports('import x from "events";\nconst y = require("graphology");\nvoid import("zustand");')).toEqual(["events", "graphology", "zustand"]);
    expect(bareImports('const c = [{ key: "from", header: "From" }, { key: "import", n: "x" }];')).toEqual([]);
    // Batch 7: a field's id ending in -from, as the trail's form bundles it, is not an import of what follows the string.
    expect(bareImports('problems.push({ text: fromError, href: "#trail-from" });\n  if (toError !== void 0) problems.push({ text: toError, href: "#trail-to" });')).toEqual([]);
    expect(bareImports('q.append("hour-from", String(c.from)); field === "hour-from" || x;')).toEqual([]);
    // FE4 (the graph work's merge): a word ending in "from" at the end of a string, the next line's string read as its specifier
    // (the Inspector's `readFrom: "Read from",` then `sourceRecords: … ? "No source record"`). No specifier holds a space or a line's end.
    expect(bareImports('readFrom: "Read from",\n  sourceRecords: (count) => count === 0 ? "No source record" : "x"')).toEqual([]);
    expect(bareImports('import { a } from "left-pad";')).toEqual(["left-pad"]);
  });

  it("the built service, started for the govuk tree from where the workspace package cannot be found, serves /help, / and its error page", () => {
    const run = runIsolated(build("none"));
    expect(problemsWith(run)).toEqual([]);
    expect(run.report?.help.text).toContain("<h1>Help</h1>");
    expect(run.report?.help.text).toContain('data-tree="govuk"');
  }, 120_000);

  it.each([
    ["the copy of tree-govuk", "tree", /\/help answered 500.*\/ answered 500.*unknown path answered 500/],
    ["the bundling of the Help words", "bundle", /@ospreyflow\/glass-shared/],
    ["the bundling, with esbuild leaving the shared package external", "external", /@ospreyflow\/glass-shared/],
  ] as const)("is red for a build without %s", (_name, fault, words) => {
    const built = build(fault);
    if (fault === "tree") expect(existsSync(join(built.dist, "tree-govuk", "layout.njk"))).toBe(false);
    else {
      expect(bareImports(readFileSync(join(built.dist, "server", "views", "helpWords.js"), "utf8"))).toEqual(["@ospreyflow/glass-shared"]);
      expect(bareImports(readFileSync(join(built.dist, "server", "views", "packTrendsWords.js"), "utf8"))).toEqual(["@ospreyflow/glass-shared"]);
    }
    const problems = problemsWith(runIsolated(built));
    expect(problems.length, problems.join("; ")).toBeGreaterThan(0);
    expect(problems.join("; ")).toMatch(words);
  }, 120_000);
});

describe("the build's font list, which the map's glyph route reads (slice GG5b1)", () => {
  const LISTED = "Noto Sans Regular";
  const GLYPH = `/assets/pages/glyphs/${encodeURIComponent(LISTED)}/0-255.pbf`;
  // A glyph folder laid out as `scripts/fetch_basemap_glyphs.py` installs one; the bytes are made now and are no font's.
  const bytes = randomBytes(256);
  let glyphs = "";
  beforeAll(() => {
    glyphs = mkdtempSync(join(tmpdir(), "pages-built-glyphs-"));
    mkdirSync(join(glyphs, LISTED));
    writeFileSync(join(glyphs, LISTED, "0-255.pbf"), bytes);
  });
  afterAll(() => {
    rmSync(glyphs, { recursive: true, force: true });
  });

  it("MP92: the built service, given a glyph folder, serves the listed font's range: its list is the copy the build wrote", async () => {
    const built = (await import(pathToFileURL(join(out, "server", "glyphs.js")).href)) as typeof import("../../server/glyphs.js");
    expect(built.mapGlyphFontstacks()).toEqual([LISTED]);
    const res = await request(await builtApp(out, glyphs))
      .get(GLYPH)
      .buffer(true)
      .parse((reply, done) => {
        const parts: Buffer[] = [];
        reply.on("data", (chunk: Buffer) => parts.push(chunk));
        reply.on("end", () => done(null, Buffer.concat(parts)));
      });
    expect(res.status).toBe(200);
    expect((res.body as Buffer).equals(bytes)).toBe(true);
  });

  it("MP92 is red for a build without the font list's copy: the built service refuses to start in words", async () => {
    // Under this workspace's `node_modules`, as `out` is, so the built server finds `express`; no `packages/` is above it.
    const broken = build("fontList", SCRATCH_PARENT);
    try {
      expect(existsSync(join(broken.dist, "fonts.json"))).toBe(false);
      await expect(builtApp(broken.dist, glyphs)).rejects.toThrow(/the map's glyph route cannot start: no font list \(fonts\.json\) was found/);
      // The list is the glyph route's alone: a service given no glyph folder has no such route, and starts.
      await expect(builtApp(broken.dist)).resolves.toBeDefined();
    } finally {
      rmSync(broken.home, { recursive: true, force: true });
    }
  }, 120_000);

  it("a font list that names no font for map glyphs is refused in words too, never read as an empty list", async () => {
    const { mapGlyphFontstacks } = await import("../../server/glyphs.js");
    const file = join(glyphs, "fonts.json");
    writeFileSync(file, JSON.stringify({ fonts: [{ family: "Synthetic Sans", role: "ui" }] }));
    expect(() => mapGlyphFontstacks([pathToFileURL(file)])).toThrow(/the map's glyph route cannot start: the font list names no font for the role map-glyphs/);
    expect(() => mapGlyphFontstacks([pathToFileURL(join(glyphs, "not-there.json"))])).toThrow(/no font list \(fonts\.json\) was found/);
  });
});

// ---------------------------------------------------------------------------------- the GOV.UK tree's build, run on its own

/** The package specifiers a built file imports that are not a path or a built-in: what a run-time stage with no workspace would lack. */
function bareImports(code: string): string[] {
  // `from` as the keyword, never the end of a string or a property (slice GG2d: the Matrix's column key `"from"`, followed by the next
  // string on the line, read as an import of `, header: `); `import` and `require` likewise. Nor the end of a hyphened word (batch 8: the
  // graph's timeline's field `"hour-from"`, read as an import of `, String(…`): no import follows a hyphen. Nor a word ending in "from"
  // at the end of a string (FE4: the Inspector's `"Read from",`, the next line read as a specifier): no specifier holds a space.
  return [...code.matchAll(/(?:(?<![-"'\w.$])from\s*|(?<!["'\w.$])import\s*\(?\s*|(?<!["'\w.$])require\(\s*)["']([^"'./\s][^"'\s]*)["']/g)]
    .map((match) => match[1] as string)
    .filter((specifier) => !specifier.startsWith("node:"));
}

/**
 * The real `build.mjs` into a folder of its own under the machine's temporary folder (so no `node_modules` above it holds the
 * workspace), with one step taken out of a copy of the script. `tree` leaves out the `cpSync` of `tree-govuk`; `bundle` leaves out
 * the esbuild step (so `tsc`'s own output of `helpWords.ts`, which imports the package, stays); `external` tells esbuild to leave the
 * package external; `fontList` leaves out the writing of `fonts.json`. The copy sits beside the script (it imports `./assets.mjs` and finds the package from its own place) and is
 * removed at once. A step whose text has moved is a failure here, not a silent no-op.
 */
function build(fault: "none" | "tree" | "bundle" | "external" | "fontList", parent: string = tmpdir()): { dist: string; home: string } {
  const home = mkdtempSync(join(parent, "pages-govuk-build-"));
  const dist = join(home, "dist");
  const real = join(PAGES, "scripts", "build.mjs");
  const text = readFileSync(real, "utf8");
  const edits = {
    none: (t: string) => t,
    tree: (t: string) => t.replace(/^cpSync\(join\(root, "tree-govuk"\).*$/m, ""),
    bundle: (t: string) => t.replace(/^await build\(\{[\s\S]*?^\}\);$/m, ""),
    external: (t: string) => t.replace("  bundle: true,\n", '  bundle: true,\n  external: ["@ospreyflow/glass-shared"],\n'),
    fontList: (t: string) => t.replace(/^writeFileSync\(.*"fonts\.json".*$/m, ""),
  };
  const changed = edits[fault](text);
  if (fault !== "none" && changed === text) throw new Error(`build.mjs no longer has the text this test takes out for "${fault}": update the test`);
  const copy = join(PAGES, "scripts", `.build-without-${fault}-${process.pid}.mjs`);
  try {
    writeFileSync(copy, changed);
    execFileSync(process.execPath, [copy, "--out", dist], { cwd: PAGES, stdio: "pipe" });
  } finally {
    rmSync(copy, { force: true });
  }
  return { dist, home };
}

interface Report {
  help: { status: number; text: string };
  home: { status: number; text: string };
  missing: { status: number; text: string };
}

/**
 * Starts the built `start.js` main (the real route table, `OSPREY_PAGES_TREE=govuk`, an in-memory store and a provider that signs in
 * anyone) in a child process, from the folder the build was written to, whose `node_modules` holds every installed package but
 * the workspace's own (`@ospreyflow/*`): what the image's run-time stage holds. The child signs in and reads the three pages.
 */
function runIsolated(built: { dist: string; home: string }): { status: number | null; stderr: string; report: Report | undefined } {
  try {
    const modules = join(built.home, "node_modules");
    mkdirSync(modules);
    for (const from of [join(PAGES, "..", "..", "node_modules"), join(PAGES, "node_modules")]) {
      if (!existsSync(from)) continue;
      for (const name of readdirSync(from)) {
        if (name.startsWith(".") || name === "@ospreyflow" || existsSync(join(modules, name))) continue;
        symlinkSync(realpathSync(join(from, name)), join(modules, name));
      }
    }
    const runner = join(built.home, "run.mjs");
    writeFileSync(
      runner,
      `import { readFileSync } from "node:fs";
import { main } from "./dist/server/start.js";
import { MemorySessionStore } from "./dist/server/sessionStore.js";
const dir = new URL("./dist/assets", import.meta.url).pathname;
const manifest = JSON.parse(readFileSync(dir + "/manifest.json", "utf8"));
const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
const running = await main(
  { OSPREY_PAGES_PORT: "0", OSPREY_PAGES_SESSION_SECRET: process.env.RUN_SECRET, OSPREY_PAGES_TREE: "govuk" },
  io,
  {
    store: new MemorySessionStore(),
    host: "127.0.0.1",
    assets: { dir, manifest },
    identityProvider: { async signIn() { return { subject: "sub-build", displayName: "Alex Example", accessToken: "x", refreshToken: "x", idpSessionExpiresAt: Date.now() + 3600000 }; } },
  },
);
try {
  const base = "http://127.0.0.1:" + running.port;
  const proxy = { "x-forwarded-proto": "https" };
  const start = await fetch(base + "/session/sign-in", { headers: proxy, redirect: "manual" });
  const cookie = start.headers.getSetCookie()[0].split(";")[0];
  const read = async (path) => { const r = await fetch(base + path, { headers: { ...proxy, cookie }, redirect: "manual" }); return { status: r.status, text: await r.text() }; };
  console.log(JSON.stringify({ help: await read("/help"), home: await read("/"), missing: await read("/no-such-page") }));
} finally {
  await running.stop();
}
`,
    );
    const child = spawnSync(process.execPath, [runner], {
      cwd: built.home,
      encoding: "utf8",
      env: { PATH: process.env["PATH"] ?? "", RUN_SECRET: generateSecret(48) },
      timeout: 60_000,
    });
    let report: Report | undefined;
    try {
      report = JSON.parse(child.stdout) as Report;
    } catch {
      report = undefined;
    }
    return { status: child.status, stderr: child.stderr, report };
  } finally {
    rmSync(built.home, { recursive: true, force: true });
  }
}

/** What is wrong with a run, in words: the same function says nothing of a good build and something of each broken one. */
function problemsWith(run: { status: number | null; stderr: string; report: Report | undefined }): string[] {
  if (!run.report) return [`the built service did not start or answer (exit ${String(run.status)}): ${run.stderr.slice(0, 400)}`];
  const problems: string[] = [];
  const { help, home, missing } = run.report;
  if (help.status !== 200 || !help.text.includes("<h1>Help</h1>")) problems.push(`/help answered ${help.status} with no Help page`);
  if (home.status !== 200 || !home.text.includes('data-tree="govuk"')) problems.push(`/ answered ${home.status} with no GOV.UK page`);
  if (missing.status !== 404 || !missing.text.includes('data-tree="govuk"')) problems.push(`an unknown path answered ${missing.status} with no GOV.UK error page`);
  return problems;
}


/**
 * The BUILT `createApp`, run from the scratch folder, with one page that names a real row and renders a template of its own, and,
 * when one is given, the map's glyph folder.
 */
async function builtApp(folder: string, glyphsDir?: string): Promise<Express> {
  const appModule = (await import(pathToFileURL(join(folder, "server", "app.js")).href)) as typeof import("../../server/app.js");
  const storeModule = (await import(pathToFileURL(join(folder, "server", "sessionStore.js")).href)) as typeof import("../../server/sessionStore.js");
  const manifest = JSON.parse(readFileSync(join(folder, "assets", "manifest.json"), "utf8")) as Record<string, string>;
  const { fakeProvider } = await import("../support/fakeProvider.js");
  const { testClock } = await import("../support/clock.js");
  const clock = testClock();
  return appModule.createApp({
    store: new storeModule.MemorySessionStore({ clock }),
    identityProvider: fakeProvider({ now: clock }),
    clock,
    sessionSecret: TEST_SESSION_SECRET,
    assets: { dir: join(folder, "assets"), manifest },
    ...(glyphsDir === undefined ? {} : { glyphsDir }),
    viewDirs: [join(PAGES, "test", "fixtures", "views")],
    pages: [
      {
        id: "studio-frame",
        path: "/_built/page",
        methods: ["GET"],
        handler: (req, res) => {
          res.render("built-page", { csrfToken: req.session.auth?.csrfToken });
        },
      },
    ],
  });
}
