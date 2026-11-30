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
cpSync(join(root, "tree-default"), join(out, "tree-default"), { recursive: true });
cpSync(join(root, "tree-govuk"), join(out, "tree-govuk"), { recursive: true });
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
// The font list, which the glyph route reads for the map's fontstacks (`server/glyphs.ts`, GG5b1): the image carries no `packages/`.
// Only its `map-glyphs` entries, the ones the route reads, so a default build names no face it does not hold (GF2's FR20: the
// list's conditional GOV.UK face is never named in a default build).
const fontList = JSON.parse(readFileSync(join(root, "..", "..", "packages", "design", "fonts.json"), "utf8"));
const glyphFonts = { ...fontList, fonts: fontList.fonts.filter((entry) => entry.role === "map-glyphs") };
writeFileSync(join(out, "fonts.json"), JSON.stringify(glyphFonts, null, 2) + "\n");
await buildAssets({ outDir: join(out, "assets") });
// The GOV.UK identity's files (slice GF2; ADR-152 decision 14): only for a deployment whose switch is on, never in a default build.
if (identityOn()) buildIdentity(out);
// The GOV.UK sign-in page's assets (slice SA1): the stylesheet always, its fonts and images only with the switch on.
buildSigninAssets(join(out, "govuk-signin"));
