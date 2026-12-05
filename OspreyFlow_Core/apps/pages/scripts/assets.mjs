// The pages service's browser assets (ADR-152 decisions 6, 7 and 8): one stylesheet and the client modules, written to a
// folder with content-hashed names and a manifest, which the service serves at /assets/pages/* and links from its layout.
//
//   node scripts/assets.mjs --out <folder> [--modules <folder>]
//
// The stylesheet is `packages/design`'s own files, bundled: `tokens.css` and `primitives.css` (which imports `scale.css`
// and `panelType.css`), the same two the workspace imports; `panelFrame.css`, the pages' panel frame (slice PL8b), which
// the pages alone take; and the faces `packages/design/fonts.json` names with no condition. None of their rules is copied
// into this folder. Since 0.7.5 (slice D4) the GOV.UK tree is the only tree, and its frame puts `data-brand="govuk"` on
// `<html>`: the brand's rules (`[data-brand="govuk"]`) are kept, so every token resolves to GOV.UK's light palette and Arial
// (group 4 FRAME, the design-gap table's row 1). Left out is the one rule that names the GOV.UK face, the brand's
// `[data-govuk-typeface="on"]`: that face has two conditions of its own (ADR-152 Amendment 2, invariant I9), and only the
// identity's own stylesheet (`apps/pages/scripts/identity.mjs`, a switch-on build) ever names it. Which face, and where its files are
// self-hosted, is read from `fonts.json` (the entries that carry a condition), never written here.
//
// A module is a `.ts` file directly in `modules/`. It is bundled to one ES module (no splitting), lowered to ES2018 (decision
// 2), minified, with no source map. It may import `packages/glass-shared` (plain TypeScript): the workspace link in
// `node_modules/@ospreyflow/glass-shared` points at the package, whose `exports` name `src/index.ts`, so esbuild reads that
// source directly and nothing is built or published first. It may not import React (invariant I1), and no drawing library
// (decision 9: the shared package imports none either): `ALLOWED_DRAWING`, the page bundles' list, is empty.
//
// A drawing module is a folder in `modules/` with an `index.ts` (`modules/graph/`: slice GG2a, the owner's ruling 1(a) of 25
// November 2026). `buildDrawingModule` builds it alone, into its own bundle, under the same rules except that the drawing
// libraries `DRAWING_MODULES` names for that folder, and only those, are allowed in that bundle; that bundle is the perf
// harness's, and the production build never writes it. A page that draws with it has a page entry in the same folder, a
// `<page>.page.ts` file (slice GG2b: `modules/graph/saved-view.page.ts`; the owner's O1 (a) of 28 November 2026), and
// `buildAssets` builds each page entry of each drawing module through `buildDrawingModule`, under that folder's allowance,
// into the production build, keyed `modules/<folder>/<page>.page.ts`. A page module (a `.ts` file directly in `modules/`) that
// imports a drawing module's source is still built under the empty list, so the library it brings is refused there.
//
// The built output is checked before it is accepted: a stylesheet or module that carries the GOV.UK face, or a path under
// the folder it is self-hosted in, fails the build in words.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PAGES = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CORE = resolve(PAGES, "..", "..");
const DESIGN = join(CORE, "packages", "design");

/** The drawing libraries a page module may import: none (ADR-152 decision 9). A drawing module's own list is `DRAWING_MODULES`. */
export const ALLOWED_DRAWING = [];
/**
 * Each drawing module (a folder of `modules/` with an `index.ts`) and the drawing libraries its bundles alone may import, by
 * package name: the first segment of the import path, or the first two for a scoped package (`@sigma/layer-maplibre`), so that
 * allowing one `@sigma/*` package lets in no other (`drawingAllowed`). `graph` is the Sigma 4 module (slice GG2a: the owner's
 * ruling 4(a), "only what the module imports"): its own bundle is served only by `apps/pages/test/perf/`, and its page entries
 * (`*.page.ts`, slice GG2b) are the production build's. `map` is MapLibre alone: since 0.7.5 batch 7 (R29) the map library owns
 * the case map's camera and draws its places and links as its own layers, so GG5f's Sigma and `@sigma/layer-maplibre` are no longer
 * imported there, and so no longer allowed (the same "only what the module imports"). `graph` also takes `@sigma/node-image`, by name and never
 * the rest of `@sigma/*`, for an item's own picture and a type's icon drawn inside a node (slice GG2h1; ADR-152 decision 9's
 * amendment, applied on the branch by the owner's ruling of 30 November 2026), at the version the React workspace resolves; and
 * `@sigma/export-image`, the live graph page's chart capture (slice AE3), imported by its page entry alone.
 */
export const DRAWING_MODULES = { graph: ["sigma", "@sigma/node-image", "@sigma/export-image"], map: ["maplibre-gl"] };
/**
 * A drawing module's worker: a file of the library's own, written beside the module unchanged, under a content-hashed `.js` name
 * (the asset handler serves no `.mjs`), so that the page names it on its own origin (`worker-src 'self'`). `map` is MapLibre's
 * (slice GG5b1, the owner's (a) to question 5): the module names it by `setWorkerUrl`, as the workspace does. Its manifest key is
 * `modules/<name>/worker.js`. Whether anything it asks for leaves the page's origin is the browser run's to say
 * (`test/csp/map-module.spec.ts`, I3), not a reading of its text.
 */
export const DRAWING_WORKERS = { map: { package: "maplibre-gl", file: "dist/maplibre-gl-worker.mjs", stem: "maplibre-gl-worker" } };
const REACT = /^(react|react-dom|scheduler)(\/|$)/;
const DRAWING = /^(sigma|@sigma\/.+|maplibre-gl)(\/|$)/;
/** The package an import path names: its first segment, or its first two when it is scoped (`@sigma/layer-maplibre/x`). */
export function packageOf(path) {
  const parts = path.split("/");
  return path.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** Whether a bundle whose allowance is `allowed` may import `path`: its package is named there, whole (slice GG5f). */
export function drawingAllowed(path, allowed) {
  return allowed.includes(packageOf(path));
}

/**
 * The allowed package an importer's file lies inside (`.../node_modules/@sigma/layer-maplibre/dist/x.js`), when that package also
 * declares `path`'s package among its own `dependencies` (slice GG5f): a named library's own dependency is part of that library, so
 * `@sigma/layer-maplibre`'s import of `@sigma/utils` is the layer's, while a page entry, or any other file, importing `@sigma/utils`
 * is still refused. `undefined` for anything else.
 */
export function bundledBy(importer, path, allowed) {
  const at = importer.split("\\").join("/").lastIndexOf("/node_modules/");
  if (at === -1) return undefined;
  const rest = importer.split("\\").join("/").slice(at + "/node_modules/".length);
  const owner = packageOf(rest);
  if (!allowed.includes(owner)) return undefined;
  const manifest = join(importer.split("\\").join("/").slice(0, at), "node_modules", owner, "package.json");
  if (!existsSync(manifest)) return undefined;
  const declared = JSON.parse(readFileSync(manifest, "utf8")).dependencies ?? {};
  return Object.hasOwn(declared, packageOf(path)) ? owner : undefined;
}
const FONT_LIST = JSON.parse(readFileSync(join(DESIGN, "fonts.json"), "utf8"));

/** The entries the list conditions on the GOV.UK identity: the other tree's faces, never the Default tree's. */
function conditioned(list) {
  return list.fonts.filter((entry) => "only_when" in entry || "only_on" in entry);
}

/**
 * What the Default tree never loads or serves: a conditioned face by name (its words apart by any run of space, hyphen or
 * underscore) and anything under the folder the list says it is self-hosted in. Read from the list, so it names what the list names.
 */
export function identityPattern(list) {
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const names = conditioned(list).flatMap((entry) => [
    entry.family.split(/\s+/).map(escape).join("[\\s_-]*"),
    ...(entry.self_hosted_under ? [escape(entry.self_hosted_under.replace(/\/+$/, "") + "/")] : []),
  ]);
  return names.length === 0 ? /(?!)/ : new RegExp(names.join("|"), "i");
}

const GOVUK_IDENTITY = identityPattern(FONT_LIST);
/** The selector of the brand's conditional face rule (`tokens.css`: `[data-brand="govuk"][data-govuk-typeface="on"]`). */
const GOVUK_FACE_RULE = /\[\s*data-govuk-typeface\b/i;

/** The Default tree's faces: every `fonts.json` entry that is an `@fontsource` package and carries no condition of its own. */
export function defaultFaces(list) {
  return list.fonts.filter((entry) => !("only_when" in entry) && !("only_on" in entry) && entry.source.startsWith("@fontsource/"));
}

// ------------------------------------------------------------------------------- leaving the GOV.UK identity's face out

function blankComments(css) {
  let out = "";
  for (let i = 0; i < css.length; ) {
    const c = css[i];
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end === -1 ? css.length : end + 2;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== c) j += css[j] === "\\" ? 2 : 1;
      out += css.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

/** Splits at a character that is not inside parentheses, brackets or a string. */
function splitTop(text, separator) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i += 1;
      while (i < text.length && text[i] !== c) i += text[i] === "\\" ? 2 : 1;
    } else if (c === "(" || c === "[") depth += 1;
    else if (c === ")" || c === "]") depth -= 1;
    else if (c === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** The index of the `}` that closes the `{` at `open`. */
function closing(css, open) {
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    const c = css[i];
    if (c === '"' || c === "'") {
      i += 1;
      while (i < css.length && css[i] !== c) i += css[i] === "\\" ? 2 : 1;
    } else if (c === "{") depth += 1;
    else if (c === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error("a stylesheet has a block that is never closed");
}

const GROUPING = /^@(media|supports|layer|container|document)\b/i;

function dropFaceRule(css) {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const brace = css.indexOf("{", i);
    const semicolon = css.indexOf(";", i);
    if (brace === -1 || (semicolon !== -1 && semicolon < brace)) {
      const end = semicolon === -1 ? css.length : semicolon + 1;
      out += css.slice(i, end);
      i = end;
      continue;
    }
    const prelude = css.slice(i, brace).trim();
    const end = closing(css, brace);
    const body = css.slice(brace + 1, end);
    i = end + 1;
    if (prelude.startsWith("@")) {
      if (!GROUPING.test(prelude)) {
        out += `${prelude}{${body}}\n`;
        continue;
      }
      const inner = dropFaceRule(body);
      if (inner.trim() !== "") out += `${prelude}{${inner}}\n`;
      continue;
    }
    const kept = splitTop(prelude, ",").filter((selector) => !GOVUK_FACE_RULE.test(selector));
    if (kept.length > 0) out += `${kept.map((s) => s.trim()).join(", ")}{${body}}\n`;
  }
  return out;
}

/** The pages' view of one of `packages/design`'s stylesheets: the same rules, less the GOV.UK identity's conditional face rule. */
export function withoutIdentityFace(css) {
  return dropFaceRule(blankComments(css));
}

// ------------------------------------------------------------------------------------------------ the build's own rules

function refuseIdentity(text, where) {
  const found = GOVUK_IDENTITY.exec(text);
  if (found) {
    throw new Error(
      `${where} carries "${found[0]}": ${conditioned(FONT_LIST).map((e) => e.family).join(" and ")} and the files self-hosted for it are the GOV.UK tree's, never the Default tree's (ADR-152 Amendment 2, invariant I9)`,
    );
  }
}

function rulesPlugin(allowedDrawing = ALLOWED_DRAWING) {
  return {
    name: "pages-rules",
    setup(b) {
      b.onResolve({ filter: /.*/ }, (args) => {
        if (args.kind === "entry-point" || args.path.startsWith(".") || args.path.startsWith("/")) return undefined;
        if (REACT.test(args.path)) {
          return {
            errors: [{ text: `${args.path} is imported by ${relative(CORE, args.importer)}: React is not allowed in a pages bundle (ADR-152 invariant I1, no React in apps/pages or packages/glass-shared)` }],
          };
        }
        if (DRAWING.test(args.path) && !drawingAllowed(args.path, allowedDrawing) && !bundledBy(args.importer, args.path, allowedDrawing)) {
          return {
            errors: [{ text: `${args.path} is imported by ${relative(CORE, args.importer)}: a drawing library is not bundled until a slice that draws allows it by name in scripts/assets.mjs (ADR-152 decision 9)` }],
          };
        }
        return undefined;
      });
      b.onLoad({ filter: /\.css$/, namespace: "file" }, (args) => {
        let text = readFileSync(args.path, "utf8");
        // Only the design package's own files are filtered; any other stylesheet is taken whole, and refused if it names the identity's face.
        if (args.path.startsWith(`${DESIGN}/`)) text = withoutIdentityFace(text);
        refuseIdentity(text, relative(CORE, args.path));
        return { contents: text, loader: "css", resolveDir: dirname(args.path) };
      });
    },
  };
}

/** The stylesheet's entry: a file that exists only in the build, importing the design files and the Default tree's faces. */
function stylesheetEntry(extraStylesheets) {
  const faces = defaultFaces(FONT_LIST).flatMap((entry) => entry.weights.map((weight) => `${entry.source}/${weight}.css`));
  // Each design file is named in full: `tests/glass_trees/test_govuk_boards_scenario.py` reads this text for the file that
  // holds the board picture's classes.
  const design = [join(DESIGN, "tokens.css"), join(DESIGN, "primitives.css"), join(DESIGN, "panelFrame.css")];
  const lines = design.map((path) => `@import ${JSON.stringify(path)};`);
  lines.push(...faces.map((spec) => `@import ${JSON.stringify(spec)};`));
  lines.push(...extraStylesheets.map((path) => `@import ${JSON.stringify(resolve(path))};`));
  return lines.join("\n");
}

function moduleEntries(modulesDir) {
  if (!existsSync(modulesDir)) return [];
  const names = readdirSync(modulesDir);
  const jsx = names.filter((name) => /\.[jt]sx$/.test(name));
  if (jsx.length > 0) throw new Error(`${jsx.join(", ")} in modules/: a module is a plain .ts file, with no JSX (ADR-152 invariant I1, no React)`);
  return names.filter((name) => name.endsWith(".ts") && !name.endsWith(".d.ts") && !/\.(test|spec)\.ts$/.test(name)).sort();
}

/**
 * Builds the assets into `outDir` (emptied first) and returns `{ manifest, outDir }`. `manifest` maps `pages.css` and
 * `modules/<name>.ts` to the content-hashed file written for each, relative to `outDir`; the same record is written there as
 * `manifest.json`, which the service reads and does not serve.
 */
export async function buildAssets({ outDir, modulesDir = join(PAGES, "modules"), extraStylesheets = [] }) {
  const out = resolve(outDir);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const modules = moduleEntries(modulesDir);
  const entryContents = stylesheetEntry(extraStylesheets);
  const virtual = {
    name: "pages-stylesheet-entry",
    setup(b) {
      b.onResolve({ filter: /^pages-stylesheet-entry$/ }, () => ({ path: "pages.css", namespace: "pages-entry" }));
      b.onLoad({ filter: /.*/, namespace: "pages-entry" }, () => ({ contents: entryContents, loader: "css", resolveDir: DESIGN }));
    },
  };
  let result;
  try {
    result = await build({
      absWorkingDir: CORE,
      entryPoints: { pages: "pages-stylesheet-entry", ...Object.fromEntries(modules.map((name) => [basename(name, ".ts"), join(resolve(modulesDir), name)])) },
      outdir: out,
      entryNames: "[name]-[hash]",
      // A font is named for its content by the folder it sits in, so its own name stays what `@fontsource` gives it, which
      // `tests/glass_trees/test_fonts_list.py` reads the family, weight and style from.
      assetNames: "fonts/[hash]/[name]",
      loader: { ".woff2": "file", ".woff": "file" },
      bundle: true,
      format: "esm",
      target: "es2018",
      platform: "browser",
      minify: true,
      sourcemap: false,
      splitting: false,
      metafile: true,
      logLevel: "silent",
      plugins: [rulesPlugin(), virtual],
      nodePaths: [join(CORE, "node_modules")],
    });
  } catch (error) {
    const text = Array.isArray(error?.errors) && error.errors.length > 0 ? error.errors.map((e) => e.text).join("; ") : String(error?.message ?? error);
    throw new Error(`the pages assets could not be built: ${text}`, { cause: error });
  }
  const manifest = {};
  for (const [file, info] of Object.entries(result.metafile.outputs)) {
    const name = relative(out, resolve(CORE, file)).split("\\").join("/");
    if (!info.entryPoint) continue;
    if (name.endsWith(".css")) manifest["pages.css"] = name;
    else if (name.endsWith(".js")) {
      const source = modules.find((m) => name.startsWith(`${basename(m, ".ts")}-`));
      if (source) manifest[`modules/${source}`] = name;
    }
  }
  // What was written is checked, not only what went in: a face or a path that arrived another way still fails here.
  for (const file of Object.keys(result.metafile.outputs)) {
    const path = resolve(CORE, file);
    refuseIdentity(path.split("\\").join("/"), relative(out, path));
    if (/\.(css|js)$/.test(path)) refuseIdentity(readFileSync(path, "utf8"), relative(out, path));
  }
  if (!manifest["pages.css"]) throw new Error("the pages assets were built without a stylesheet");
  // Each drawing module's page entries, under that folder's own allowance (never its `index.ts`, the perf harness's bundle).
  for (const name of Object.keys(DRAWING_MODULES)) {
    const entries = drawingPageEntries(modulesDir, name);
    if (entries.length === 0) continue;
    const drawn = await buildDrawingModule({ name, outDir: out, modulesDir, entries, clean: false });
    Object.assign(manifest, drawn.manifest);
  }
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(join(out, "manifest.json"), `${JSON.stringify(sorted, null, 2)}\n`);
  return { manifest: sorted, outDir: out };
}

/** The page entries of a drawing module: the `<page>.page.ts` files directly in `modules/<name>/`, sorted. */
export function drawingPageEntries(modulesDir, name) {
  const folder = join(resolve(modulesDir), name);
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((file) => file.endsWith(".page.ts")).sort();
}

/**
 * Builds one drawing module alone into `outDir` (emptied first, unless `clean` is false), under the bundle rules with only
 * `DRAWING_MODULES[name]` allowed, and returns `{ manifest, outDir }`. By default the entry is `modules/<name>/index.ts`, the
 * perf harness's bundle; `entries` names page entries of the folder instead (`buildAssets` passes them). `manifest` maps
 * `modules/<name>/<entry>` to the content-hashed file written for each, and is written there as `manifest.json`. A folder
 * `DRAWING_MODULES` does not name is refused: it has no allowance, so nothing would tell it apart from a page module.
 * `minify: false` is for a profile's names only.
 */
export async function buildDrawingModule({ name, outDir, modulesDir = join(PAGES, "modules"), minify = true, entries = ["index.ts"], clean = true }) {
  if (!Object.hasOwn(DRAWING_MODULES, name)) {
    throw new Error(`${name} is not a drawing module: DRAWING_MODULES in scripts/assets.mjs names ${Object.keys(DRAWING_MODULES).join(", ")} (ADR-152 decision 9)`);
  }
  const points = {};
  for (const file of entries) {
    const entry = join(resolve(modulesDir), name, file);
    if (!existsSync(entry)) throw new Error(`the drawing module ${name} has no ${file} in ${relative(CORE, resolve(modulesDir))}/${name}`);
    points[file === "index.ts" ? name : basename(file, ".ts")] = entry;
  }
  const out = resolve(outDir);
  if (clean) rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  let result;
  try {
    result = await build({
      absWorkingDir: CORE,
      entryPoints: points,
      outdir: out,
      entryNames: "[name]-[hash]",
      bundle: true,
      format: "esm",
      target: "es2018",
      platform: "browser",
      minify,
      sourcemap: false,
      splitting: false,
      metafile: true,
      logLevel: "silent",
      plugins: [rulesPlugin(DRAWING_MODULES[name])],
      nodePaths: [join(CORE, "node_modules")],
    });
  } catch (error) {
    const text = Array.isArray(error?.errors) && error.errors.length > 0 ? error.errors.map((e) => e.text).join("; ") : String(error?.message ?? error);
    throw new Error(`the drawing module ${name} could not be built: ${text}`, { cause: error });
  }
  const manifest = {};
  for (const [file, info] of Object.entries(result.metafile.outputs)) {
    if (!info.entryPoint) continue;
    const source = entries.find((entry) => resolve(CORE, info.entryPoint) === join(resolve(modulesDir), name, entry));
    if (source) manifest[`modules/${name}/${source}`] = relative(out, resolve(CORE, file)).split("\\").join("/");
  }
  for (const entry of entries) if (!manifest[`modules/${name}/${entry}`]) throw new Error(`the drawing module ${name} was built without its entry ${entry}`);
  // What was written is checked, as for the pages: the GOV.UK face never arrives in a bundle by another way.
  for (const file of Object.keys(result.metafile.outputs)) {
    const path = resolve(CORE, file);
    if (/\.js$/.test(path)) refuseIdentity(readFileSync(path, "utf8"), relative(out, path));
  }
  const worker = DRAWING_WORKERS[name];
  if (worker) {
    // Resolved as the module's own import of the package resolves it, so the worker is the same copy (and version) the module draws with.
    const from = createRequire(points[Object.keys(points)[0]]);
    const source = join(dirname(from.resolve(`${worker.package}/package.json`)), worker.file);
    const bytes = readFileSync(source);
    refuseIdentity(bytes.toString("utf8"), worker.file);
    const file = `${worker.stem}-${createHash("sha256").update(bytes).digest("hex").slice(0, 8).toUpperCase()}.js`;
    writeFileSync(join(out, file), bytes);
    manifest[`modules/${name}/worker.js`] = file;
  }
  writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return { manifest, outDir: out };
}

function argument(name) {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outDir = argument("--out");
  if (!outDir) {
    console.error("usage: node scripts/assets.mjs --out <folder> [--modules <folder>]");
    process.exit(2);
  }
  try {
    const { manifest } = await buildAssets({ outDir, ...(argument("--modules") ? { modulesDir: argument("--modules") } : {}) });
    console.log(`pages assets: ${Object.keys(manifest).length} entries in ${outDir}`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
