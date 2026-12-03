/**
 * The design-system pack (0.7.5 foundation, F4). A theme and a design system are one thing (the owner's ruling of 1 December 2026):
 * a theme's folder, `packages/themes/<name>/`, holds its pack. A page is written against named components (`{% from "ui/button.njk"
 * import button %}`), never a design system's own classes or files; the pack supplies those names, one file each, in its `ui/`
 * folder. GOV.UK Frontend, used directly, is the first pack. Another supplies the same files with the same parameters and no page
 * changes: `apps/pages/ui-contract/<name>.json` is the contract, one file per component, and `test/kit/pack.test.ts` renders each
 * through every pack.
 *
 * The template folders a pack adds, searched after the pack-neutral pages (`views/`) and before the tree's legacy templates:
 *  - the pack's own folder, which holds `ui/` (the build copies it to `dist/packs/<name>/`; from source it is the theme's folder);
 *  - the design system's own templates the pack calls: for GOV.UK, GOV.UK Frontend's `govuk/` folder, copied into the build
 *    (`apps/pages/scripts/build.mjs`) and read from the installed package when running from source.
 */
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const PACKS = ["govuk"] as const;
export type PackName = (typeof PACKS)[number];

/** The pack every deployment uses unless told otherwise. */
export const DEFAULT_PACK: PackName = "govuk";

const BUILT = fileURLToPath(new URL("../packs", import.meta.url));
const SOURCE = fileURLToPath(new URL("../../../packages/themes", import.meta.url));

/** The contract's folder: one sample per named component. Present in a source checkout, not in the run-time image. */
export function contractFolder(): string {
  return fileURLToPath(new URL("../ui-contract", import.meta.url));
}

/** The pack's own folder: the build's copy when there is one, else the theme's folder. */
export function packFolder(name: PackName): string {
  const built = join(BUILT, name);
  return existsSync(join(built, "ui")) ? built : join(SOURCE, name);
}

/** The folder holding GOV.UK Frontend's `govuk/` templates: the build's copy when there is one, else the installed package's. */
function govukFrontendTemplates(): string {
  const built = join(BUILT, "govuk", "frontend");
  if (existsSync(join(built, "govuk"))) return built;
  const pkg = createRequire(import.meta.url).resolve("govuk-frontend/package.json");
  return join(dirname(pkg), "dist");
}

/** The template folders the pack adds, in the order they are searched. */
export function packTemplateFolders(name: PackName): string[] {
  switch (name) {
    case "govuk":
      return [packFolder("govuk"), govukFrontendTemplates()];
  }
}
