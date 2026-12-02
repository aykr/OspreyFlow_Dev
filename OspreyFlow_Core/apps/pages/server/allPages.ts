/**
 * The page table the service starts with (0.7.5 foundation, slice L1): the base list (`pageList.ts`, as 0.7.0 left it), then each
 * later batch's own pages, gathered from `server/pages.d/`, so that no two batches edit the same file. A batch's file is a module
 * exporting `pages: readonly PageModule[]`; the files are read in name order when the service starts. `createApp` refuses two pages
 * on one path wherever they come from.
 */
import { fileURLToPath, pathToFileURL } from "node:url";

import { batchFiles } from "./gathered.js";
import { PAGES } from "./pageList.js";
import type { PageModule } from "./pages.js";

/** The page modules of every batch file in `dir`, in name order; none when the folder is absent. */
export async function gatherPages(dir: string): Promise<PageModule[]> {
  const gathered: PageModule[] = [];
  for (const file of batchFiles(dir, [".ts", ".js"])) {
    const module = (await import(pathToFileURL(file).href)) as { pages?: readonly PageModule[] };
    if (!Array.isArray(module.pages)) throw new Error(`${file} exports no list named pages`);
    gathered.push(...module.pages);
  }
  return gathered;
}

/** The base list, then each batch's own. */
export const ALL_PAGES: readonly PageModule[] = [...PAGES, ...(await gatherPages(fileURLToPath(new URL("./pages.d/", import.meta.url))))];
