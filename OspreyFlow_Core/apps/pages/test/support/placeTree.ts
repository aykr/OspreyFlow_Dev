/**
 * Rules and alerts' tree as a page's tab stops (0.7.5 batch 9, part T; R52): the links the tree gives a page of the place, in order, for
 * the tests that pin a page's tab order. Written out here, not taken from `server/views/rulesAndAlertsNav.ts` (rule 15);
 * `test/govuk/b9-tree.test.ts` checks the tree itself, its groups and its current leaf, on every page of the place.
 */

/** The tree's leaves in order: id, words, path, and what follows the case in the address. */
export const TREE_LEAVES: readonly (readonly [id: string, text: string, path: string, tail: string])[] = [
  ["rules-one", "One kind of item", "/rules", "&new=1"],
  ["rules-several", "Several items", "/watches", "&part=several"],
  ["hotlists", "Hotlists", "/watches", "&part=hotlists"],
  ["screening", "Screening lists", "/rules", "&part=screening"],
  ["rules-all", "All alert rules", "/rules", ""],
  ["alerts-open", "Open alerts", "/alert-queue", ""],
  ["alerts-closed", "Closed alerts", "/alert-queue", "&status=closed"],
  ["figures", "Figures", "/reports", ""],
  ["trends", "Trends", "/reports/trends", ""],
  ["packs", "Packs", "/packs", ""],
  ["published", "Published", "/reports/published", ""],
  ["feeds", "Data feeds", "/reports/data-feeds", ""],
  ["dashboards", "Dashboards", "/reports/dashboards", ""],
];

const REPORTS = new Set(["figures", "trends", "packs", "published", "feeds", "dashboards"]);

/** The Reports leaves an app built on `PAGES` alone serves: Dashboards' page is a gathered one (`server/pages.d/batch4.ts`), served only
 * by an app on `ALL_PAGES` (the kit's, and the service's own). */
export const PAGES_REPORTS: readonly string[] = ["figures", "trends", "packs", "published", "feeds"];

export interface TreeLink {
  text: string;
  /** The address as the browser follows it (`&`, not `&amp;`). */
  href: string;
}

/**
 * The tree's links on a page in case `caseId` whose own leaf is `current` (`null`: none; the current leaf is no link), with only the
 * Reports leaves `reports` names (every one by default: a page that reads no rights, or a reader who holds every Reports right).
 */
export function treeLinks(caseId: string, current: string | null, reports?: readonly string[]): TreeLink[] {
  return TREE_LEAVES.filter(([id]) => id !== current && (!REPORTS.has(id) || reports === undefined || reports.includes(id))).map(([, text, path, tail]) => ({
    text,
    href: `${path}?case=${encodeURIComponent(caseId)}${tail}`,
  }));
}

/** The same links as tab stops, `a: <words>`. */
export const treeStops = (caseId: string, current: string | null, reports?: readonly string[]): string[] => treeLinks(caseId, current, reports).map((l) => `a: ${l.text}`);
