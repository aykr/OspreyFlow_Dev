// Builds the service: TypeScript to dist/, then the server files that import the shared package bundled with it, then what tsc
// copies no part of (each tree's templates and the function list the route modules are checked against), then the browser
// assets (scripts/assets.mjs).
// The compiler is the one installed for this workspace, found by path: never `npx`, which fetches a
// package of that name from the registry when it is not installed (and `tsc` there is not TypeScript).
import { execFileSync } from "node:child_process";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

import { build } from "esbuild";

import { buildAssets } from "./assets.mjs";
import { buildIdentity, identityOn } from "./identity.mjs";
import { buildSigninAssets } from "../../../packages/themes/govuk/signinAssets.mjs";
import { copyFrontendTemplates, packStylesheet } from "../../../packages/themes/govuk/pack.mjs";
import { sharedPackageEntries } from "./sharedEntries.mjs";

const root = join(import.meta.dirname, "..");
// `--out <folder>` writes the build there instead of to `dist/` (the layout is the same: a test builds to a scratch folder and
// runs what it wrote). The default is the folder the image copies.
const flag = process.argv.indexOf("--out");
if (flag !== -1 && !process.argv[flag + 1]) throw new Error("--out needs a folder");
const out = flag === -1 ? join(root, "dist") : resolve(process.argv[flag + 1]);
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
rmSync(out, { recursive: true, force: true });
execFileSync(process.execPath, [tsc, "-p", "tsconfig.build.json", "--outDir", out], { cwd: root, stdio: "inherit" });
cpSync(join(root, "tree-govuk"), join(out, "tree-govuk"), { recursive: true });
// The design-system pack (0.7.5, F4): the theme's components, and GOV.UK Frontend's own templates, which the run-time image holds
// no other copy of (`server/pack.ts` reads them from here).
cpSync(join(root, "..", "..", "packages", "themes", "govuk", "ui"), join(out, "packs", "govuk", "ui"), { recursive: true });
cpSync(join(root, "..", "..", "packages", "themes", "govuk", "frame.njk"), join(out, "packs", "govuk", "frame.njk"));
// The pack-neutral pages (0.7.5, F4), searched first on the GOV.UK tree.
cpSync(join(root, "views"), join(out, "views"), { recursive: true });
copyFrontendTemplates(join(out, "packs", "govuk", "frontend"));
// The server files that import the shared package (a page's words in the package's own, never written again: the Help page's
// are `roles.ts`'s) are bundled with the package's source, over what `tsc` wrote: `tsc` checks them against
// `server/types/glassShared.d.ts` and the compiled service imports no workspace package at run time (the image's run-time stage
// holds none). Nothing else is bundled. They are found by reading the server's files (`sharedEntries.mjs`), so a page adds no
// line here. Each bundle is written over the file `tsc` wrote for it, at the same path under `server/`.
await build({
  entryPoints: sharedPackageEntries(join(root, "server")),
  outbase: join(root, "server"),
  outdir: join(out, "server"),
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  logLevel: "warning",
});
cpSync(join(root, "FUNCTIONS.yaml"), join(out, "FUNCTIONS.yaml"));
// Each batch's own function ids (0.7.5, slice L2), read after FUNCTIONS.yaml.
cpSync(join(root, "functions.d"), join(out, "functions.d"), { recursive: true });
// The service navigation's sections and their pages (`server/navSections.ts`, 0.7.5 group 4), read beside the compiled module.
cpSync(join(root, "server", "navSections.json"), join(out, "server", "navSections.json"));
// The font list, which the glyph route reads for the map's fontstacks (`server/glyphs.ts`, GG5b1): the image carries no `packages/`.
// Only the `map-glyphs` entries are written, the ones the route reads: the whole list names the GOV.UK identity's face, which no
// default build may name (slice GF2, scenario FR20).
const fontList = JSON.parse(readFileSync(join(root, "..", "..", "packages", "design", "fonts.json"), "utf8"));
writeFileSync(join(out, "fonts.json"), `${JSON.stringify({ fonts: fontList.fonts.filter((entry) => entry.role === "map-glyphs") }, null, 2)}\n`);
// The pack's stylesheet (GOV.UK Frontend's own, less the identity's typeface and crest) joins the one stylesheet, after the design
// files, so a component's GOV.UK class is styled as GOV.UK Frontend styles it.
const packCss = join(out, "pack-stylesheet.css");
writeFileSync(packCss, packStylesheet());
await buildAssets({ outDir: join(out, "assets"), extraStylesheets: [packCss] });
rmSync(packCss);
// The GOV.UK identity's files (slice GF2; ADR-152 decision 14): only for a deployment whose switch is on, never in a default build.
if (identityOn()) buildIdentity(out);
// The GOV.UK sign-in page's assets (slice SA1): the stylesheet always, its fonts and images only with the switch on.
buildSigninAssets(join(out, "govuk-signin"));
