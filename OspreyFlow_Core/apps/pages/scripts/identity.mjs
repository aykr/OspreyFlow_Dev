// The GOV.UK identity's files for the page service (slice GF2; ADR-152 decision 14, invariant I9; the owner's O-F2 (a) of 28 November
// 2026, PL7c's rule applied to the second image): the crown, the GOV.UK logotype and GDS Transport, which is licensed for services on
// GOV.UK domains only. **A default build holds none of them.** They are written only when the build is told the switch is on
// (`OSPREY_GOVUK_IDENTITY`, the workspace's own build argument: `1` or `true`), into one folder of the build's output:
//
//   <out>/govuk-identity/templates/identity-header.njk, identity-footer.njk   the logotype (and the crown), the full footer
//   <out>/govuk-identity/public/<HASH>/govuk-identity.css                     the faces' rules and the type stack
//   <out>/govuk-identity/public/<HASH>/fonts/<the package's four faces>       copied byte for byte from govuk-frontend
//   <out>/govuk-identity/manifest.json                                        {"stylesheet": "<HASH>/govuk-identity.css"}
//
// `<HASH>` is eight capitals and digits from the files' own content, so the service's assets handler (`server/assets.ts`, which serves
// only a file named by its content) serves them as immutable, as it serves the rest of the build's assets.
//
// The templates' source is `apps/pages/identity-govuk/`, which the default build never copies; the faces come from the installed
// `govuk-frontend` (a build-time package of this service: it is never in the image's run-time `node_modules`, and the Dockerfile
// prunes the package's assets from it besides). The service serves `public/` at `/assets/pages/govuk-identity/` and draws the
// templates only with its own switch on (`OSPREY_PAGES_GOVUK_IDENTITY`).
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PAGES = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(PAGES, "identity-govuk");
/** The face files' names in the package: `light-94a07e06a1-v2.woff2`. */
const FACE = /^(light|bold)-[0-9a-f]{10}-v\d+\.(woff2?)$/;

/** Whether the build is told the GOV.UK identity is on: `1` or `true`, as the workspace's own sync step reads it. */
export function identityOn(env = process.env) {
  return ["1", "true"].includes(String(env.OSPREY_GOVUK_IDENTITY ?? "").trim().toLowerCase());
}

function fontsFolder() {
  const pkg = createRequire(join(PAGES, "package.json")).resolve("govuk-frontend/package.json");
  return join(dirname(pkg), "dist", "govuk", "assets", "fonts");
}

/** The stylesheet: each face as the package names it, then the type stack GOV.UK Frontend uses. No colour, no other rule. The
 * faces are named relative to the stylesheet, which sits beside their folder. */
function stylesheet(faces) {
  const weight = { light: 400, bold: 700 };
  const rules = ["light", "bold"].map((kind) => {
    const files = faces.filter((name) => name.startsWith(kind + "-")).sort((a, b) => Number(b.endsWith(".woff2")) - Number(a.endsWith(".woff2")));
    const src = files.map((name) => "url(fonts/" + name + ') format("' + (name.endsWith(".woff2") ? "woff2" : "woff") + '")').join(",");
    return '@font-face{font-family:"GDS Transport";font-style:normal;font-weight:' + weight[kind] + ";src:" + src + ";font-display:fallback}";
  });
  // `--pack-font` is what the GOV.UK pack's stylesheet reads in place of the face's name (0.7.5, S4): set here alone, so the
  // components take the GOV.UK typeface only where this stylesheet is linked (the switch on, on a gov.uk address: REQ-077).
  // `--ui` is the design files' own face: the page is drawn under the brand block, whose `--ui` is Arial (0.7.5 group 4 FRAME), so it is
  // set here too, and the design files' text takes the same face as the components (one face: the owner's R79 point 2).
  return rules.join("\n") + '\n:root{--pack-font:"GDS Transport",arial,sans-serif}\n:root{--ui:"GDS Transport",arial,sans-serif}\nbody{font-family:"GDS Transport",arial,sans-serif}\n';
}

/**
 * Writes the identity's folder into `outDir` (a build's output). Fails, in words, when the package does not hold the four faces
 * it is pinned to, so a switch-on build can never quietly hold fewer than it says.
 */
export function buildIdentity(outDir) {
  const folder = join(outDir, "govuk-identity");
  const templates = join(folder, "templates");
  mkdirSync(templates, { recursive: true });
  for (const name of readdirSync(SOURCE).filter((n) => n.endsWith(".njk"))) copyFileSync(join(SOURCE, name), join(templates, name));
  const faces = readdirSync(fontsFolder()).filter((name) => FACE.test(name)).sort();
  if (faces.length !== 4) throw new Error("govuk-frontend holds " + faces.length + " GDS Transport faces, not the four a switch-on build carries");
  const css = stylesheet(faces);
  const digest = createHash("sha256").update(css);
  for (const name of faces) digest.update(readFileSync(join(fontsFolder(), name)));
  const hash = digest.digest("hex").slice(0, 8).toUpperCase();
  const fonts = join(folder, "public", hash, "fonts");
  mkdirSync(fonts, { recursive: true });
  for (const name of faces) copyFileSync(join(fontsFolder(), name), join(fonts, name));
  writeFileSync(join(folder, "public", hash, "govuk-identity.css"), css);
  writeFileSync(join(folder, "manifest.json"), JSON.stringify({ stylesheet: hash + "/govuk-identity.css" }) + "\n");
  return folder;
}
