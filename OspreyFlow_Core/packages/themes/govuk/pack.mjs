// The GOV.UK theme's design-system pack, its build step (0.7.5 foundation, F4): GOV.UK Frontend, used directly. A theme and a
// design system are one thing (the owner's ruling of 1 December 2026): this folder holds the theme's components (`ui/`), its
// stylesheet's plain type scale (`plain.css`) and its sign-in assets.
//
// `copyFrontendTemplates(dir)` copies the package's own Nunjucks templates (every `.njk` under `dist/govuk/`, folders kept) into the
// build, where `apps/pages/server/pack.ts` finds them: the run-time image holds no `node_modules` copy of the package.
//
// `packStylesheet()` is the package's own compiled stylesheet, with what belongs to the GOV.UK identity taken out (REQ-077): the
// GOV.UK typeface's `@font-face` rules, the face's name in every font stack (each becomes `var(--pack-font,arial,sans-serif)`, which
// the identity's own stylesheet sets only on a gov.uk address with the switch on) and the crest image. What is left is the plain
// GOV.UK-style look. `plain.css`, beside this file, follows it: the type scale for a page's plain headings, paragraphs, lists and
// links, so a page writes plain HTML and names no GOV.UK class.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";

const HERE = import.meta.dirname;

function frontendDist() {
  const pkg = createRequire(import.meta.url).resolve("govuk-frontend/package.json");
  return join(dirname(pkg), "dist");
}

function* templates(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* templates(path);
    else if (name.endsWith(".njk")) yield path;
  }
}

/** Copies GOV.UK Frontend's `govuk/**\/*.njk` into `dir`, keeping the folders. Returns how many files. */
export function copyFrontendTemplates(dir) {
  const dist = frontendDist();
  let count = 0;
  for (const path of templates(join(dist, "govuk"))) {
    const to = join(dir, relative(dist, path));
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(path, to);
    count += 1;
  }
  if (count === 0) throw new Error("govuk-frontend holds no templates: the GOV.UK pack cannot be built");
  return count;
}

const FACE = /"?GDS Transport"?,\s*arial,\s*sans-serif/g;

/** GOV.UK Frontend's stylesheet without the identity's typeface and crest, followed by the pack's plain type scale and then `pages.css`,
 * the theme's adjustments to its components where the case map and the graph page draw them. */
export function packStylesheet() {
  const css = readFileSync(join(frontendDist(), "govuk", "govuk-frontend.min.css"), "utf8")
    .replace(/\/\*#\s*sourceMappingURL=[^*]*\*\//g, "")
    .replace(/@font-face\s*\{[^}]*\}/g, "")
    .replace(FACE, "var(--pack-font,arial,sans-serif)")
    .replace(/url\(\/assets\/images\/govuk-crest\.svg\)/g, "none");
  if (/GDS Transport|\/assets\/fonts\/|govuk-crest/i.test(css)) {
    throw new Error("the GOV.UK pack's stylesheet still names the GOV.UK typeface or crest after they were taken out");
  }
  return `${css}\n${readFileSync(join(HERE, "plain.css"), "utf8")}\n${readFileSync(join(HERE, "pages.css"), "utf8")}`;
}
