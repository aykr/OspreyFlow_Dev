/**
 * The design-system pack (0.7.5 foundation, F4). A page is written against named components (`{% from "ui/button.njk" import
 * button %}`), never a design system's own classes or files; a pack supplies those names, one file each, under
 * `apps/pages/packs/<pack>/ui/`. GOV.UK Frontend, used directly, is the first pack. Another pack supplies the same files with the
 * same parameters and no page changes: the samples in `packs/samples/` are the contract, and `test/kit/pack.test.ts` renders each
 * through every pack.
 *
 * The template folders a pack adds, searched after the pack-neutral pages (`views/`) and before the tree's legacy templates:
 *  - the pack's own folder, which holds `ui/`;
 *  - the design system's own templates the pack calls: for GOV.UK, GOV.UK Frontend's `govuk/` folder, copied into the build
 *    (`scripts/build.mjs`) and read from the installed package when running from source.
 */
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const PACKS = ["govuk"] as const;
export type PackName = (typeof PACKS)[number];

/** The pack every deployment uses unless told otherwise. */
export const DEFAULT_PACK: PackName = "govuk";

const PACKS_ROOT = fileURLToPath(new URL("../packs", import.meta.url));

/** The folder holding `packs/<name>/` and `packs/samples/`. */
export function packsRoot(): string {
  return PACKS_ROOT;
}

/** The pack's own folder. */
export function packFolder(name: PackName): string {
  return join(PACKS_ROOT, name);
}

/** The folder holding GOV.UK Frontend's `govuk/` templates: the build's copy when there is one, else the installed package's. */
function govukFrontendTemplates(): string {
  const built = join(packFolder("govuk"), "frontend");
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
