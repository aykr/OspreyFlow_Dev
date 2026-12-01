/**
 * What "the budget page is never served" means, narrowed to the ruling's object (the owner's O1 (a), 28 November 2026; GG2a's ruling 1(a)
 * of 25 November: "served only by the perf harness, in neither tree's route list and never in a production render"). Slice GG2b's view page
 * draws with the same graph module, so the module's bundle is now in the production build; what must never be is the budget page itself
 * and the perf harness that serves it:
 *
 *   * no page module in the one table of pages, and no path in the GOV.UK tree's route list, names the budget page or the perf harness;
 *   * no file the production build writes is the perf harness's (by its folder, `test/perf`, or by the harness's own marks in a script);
 *   * the graph module's own bundle, the one `buildDrawingModule` makes for the perf harness, is no entry of the production manifest;
 *   * Sigma is only in a page bundle of a drawing module whose allowance names it (the manifest's `modules/<folder>/*.page.ts`
 *     entries of each folder `DRAWING_MODULES` allows `sigma`: the graph module's, and since slice GG5f the map module's, whose case
 *     map draws the graph over the map), never in another file.
 *
 * Used by `test/server/budgetPageNotServed.test.ts` (the build the image runs) and `test/govuk/saved-view.test.ts` GV16 (each check shown
 * red by a planted fault at its real call site).
 */
import { DRAWING_MODULES } from "../../scripts/assets.mjs";

export const NAMES_THE_BUDGET_PAGE = /budget|perf/i;
/** The perf harness's own marks, which a script of it carries: its page's address and its watch of the readiness signal. */
export const HARNESS_MARKS = ["budget-page.invalid", "__AT_SIGNAL__"] as const;
/** Sigma's own mouse layer's class name, which its bundle carries (`bundleRules.test.ts`). */
export const SIGMA_MARK = "sigma-mouse";
/** The graph module's own entry, the perf harness's: never an entry of the production manifest. */
export const GRAPH_MODULE_ENTRY = "modules/graph/index.ts";
/** The drawing modules whose bundles may carry Sigma: those the build's own allowance lets import it (slice GG5f). */
export const SIGMA_FOLDERS: readonly string[] = Object.entries(DRAWING_MODULES)
  .filter(([, allowed]) => allowed.includes("sigma"))
  .map(([folder]) => folder);

export interface Served {
  pages: readonly { id: string; path: string }[];
  routes: readonly string[];
  /** Every file the production build wrote, by its path inside the build folder. */
  files: readonly string[];
  /** The production manifest: logical name to file. */
  manifest: Readonly<Record<string, string>>;
  /** A built file's text, by its path inside the build folder. */
  read: (file: string) => string;
}

export function budgetPageProblems(served: Served): string[] {
  const found: string[] = [];
  for (const page of served.pages) {
    if (NAMES_THE_BUDGET_PAGE.test(page.path) || NAMES_THE_BUDGET_PAGE.test(page.id)) found.push(`the page ${page.id} at ${page.path} names the budget page or the perf harness`);
  }
  for (const route of served.routes) if (NAMES_THE_BUDGET_PAGE.test(route)) found.push(`the route list names ${route}`);
  for (const file of served.files) if (/test\/perf|budget/i.test(file)) found.push(`the build wrote ${file}, a file of the perf harness`);
  if (GRAPH_MODULE_ENTRY in served.manifest) found.push(`the manifest carries ${GRAPH_MODULE_ENTRY}, the perf harness's own bundle`);
  const pageOfSigmaFolder = (key: string): boolean => SIGMA_FOLDERS.some((folder) => key.startsWith(`modules/${folder}/`) && /^modules\/[^/]+\/[^/]+\.page\.ts$/.test(key));
  const graphBundles = new Set(Object.entries(served.manifest).filter(([key]) => pageOfSigmaFolder(key)).map(([, file]) => file));
  for (const file of served.files.filter((name) => /\.(m?js|cjs)$/.test(name))) {
    const text = served.read(file);
    for (const mark of HARNESS_MARKS) if (text.includes(mark)) found.push(`${file} carries the perf harness's mark ${mark}`);
    if (text.includes(SIGMA_MARK) && !graphBundles.has(file)) found.push(`${file} carries Sigma, and is no page bundle of a drawing module allowed it`);
  }
  return found;
}
