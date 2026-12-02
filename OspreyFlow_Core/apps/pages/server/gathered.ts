/**
 * The shared lists, gathered (0.7.5 foundation, slices L1 and L2). A list a page is added to has a base file and, beside it, a folder
 * of batch files: each later batch adds its entries in a file of its own, so no two batches edit the same file. The base file is
 * read first, then each batch file in name order; an entry given twice anywhere is refused, naming both files, so a start (or a
 * test) never quietly takes one of two.
 *
 *   tree-govuk/routes.yaml    + tree-govuk/routes.d/<batch>.yaml   the GOV.UK tree's routes (`places.ts`)
 *   FUNCTIONS.yaml            + functions.d/<batch>.yaml           the ids a page may name (`pages.ts`)
 *   server/pageList.ts        + server/pages.d/<batch>.ts          the page table (`pageList.ts`)
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

export class GatheredListError extends Error {
  override name = "GatheredListError";
}

/** The batch files in `dir` with one of `extensions`, in name order; none when the folder is absent. */
export function batchFiles(dir: string, extensions: readonly string[]): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => extensions.some((ext) => name.endsWith(ext)) && !name.endsWith(".d.ts"))
    .sort()
    .map((name) => join(dir, name));
}

/**
 * Every entry `pattern` finds (its first group) in `base` and then in each `.yaml` file of `dir`. A missing base file gives no
 * entries; an entry found twice is refused, naming the two files relative to the base's folder.
 */
export function gatherEntries(base: string, dir: string, pattern: RegExp): string[] {
  const root = dirname(base);
  const name = (file: string): string => (file === base ? basename(base) : `${basename(dir)}/${basename(file)}`);
  const seen = new Map<string, string>();
  const files = [...(existsSync(base) ? [base] : []), ...batchFiles(dir, [".yaml"])];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g"))) {
      const entry = match[1] as string;
      const first = seen.get(entry);
      if (first !== undefined) throw new GatheredListError(`${entry} is given in ${name(first)} and in ${name(file)}: give it once (in ${root})`);
      seen.set(entry, file);
    }
  }
  return [...seen.keys()];
}
