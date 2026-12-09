/**
 * Rules and alerts as one tree (0.7.5 batch 9, part T; ruling R52; the walkthrough v0.5), drawn by the pack's side navigation
 * (`ui/sideNav.njk`) on every page of the place: **Alert rules** (one kind of item, several items, hotlists, screening lists, all alert
 * rules), then **Alerts** (open, closed), then **Reports** (Figures, Trends, Packs, Published, Data feeds, Dashboards). It replaces batch 4's
 * two flat lists (the place's four places, and the Reports places). "Alert rules", never plain "Rules": "load rules" and "matching rules"
 * are other things. Each leaf's address carries the case.
 *
 * **Presentation only, never a gate.** Each leaf's route asks its own right, and a refusal about the person is said in words
 * (`server/rulesRefused.ts`, `views/rightNeededWords.ts`; REQ-044, R25). A leaf is drawn when its page is served in this tree (the current
 * leaf always). The Reports leaves are drawn two ways (batch 9's reading):
 *  - on a Reports page, which reads the person's rights already (`GET /v1/me/rights`), as batch 4 drew the Reports places: Figures always,
 *    and each other leaf where its page is served and the rights hold its right; rights that cannot be read are no rights (Figures alone);
 *  - on any other page of the place, which reads no rights (batch 4's reading 3), every served Reports leaf: the page it leads to names
 *    the right a person lacks rather than failing silently.
 */

import { pageOpens } from "../navSections.js";

export const RULES_AND_ALERTS_LABEL = "Rules and alerts";

/** The tree's leaves, one id each (batch 9's brief, "the tree's leaves": both parts use these ids). */
export type LeafId =
  | "rules-one"
  | "rules-several"
  | "hotlists"
  | "screening"
  | "rules-all"
  | "alerts-open"
  | "alerts-closed"
  | "canvas"
  | "figures"
  | "trends"
  | "published"
  | "feeds"
  | "dashboards";

export interface Leaf {
  id: LeafId;
  text: string;
  /** The page's path, which must be served for the leaf to be drawn. */
  path: string;
  /** What follows the case in the leaf's address (`&new=1`), or nothing. */
  tail: string;
  /** For a Reports leaf, the right it needs to be drawn on a Reports page; `null` for one drawn for whoever reads the page. */
  right: string | null;
}

export interface LeafGroup {
  heading: string;
  leaves: readonly Leaf[];
}

const leaf = (id: LeafId, text: string, path: string, tail = "", right: string | null = null): Leaf => ({ id, text, path, tail, right });

/** The Reports leaves, in the final prototype's order and words (FC12; relay 14:41, Q-F2): Reports (the case's report canvas list),
 * Figures, Trends, Published and Data feeds, then Dashboards (R95 (c)); each with the right it needs. */
export const REPORTS_LEAVES: readonly Leaf[] = [
  leaf("canvas", "Reports", "/reports/canvas", "", "investigate"),
  leaf("figures", "Figures", "/reports"),
  leaf("trends", "Trends", "/reports/trends", "", "run_analysis"),
  leaf("published", "Published", "/reports/published", "", "read_reports"),
  leaf("feeds", "Data feeds", "/reports/data-feeds", "", "read_data_feeds"),
  leaf("dashboards", "Dashboards", "/reports/dashboards", "", "read_reports"),
];

export const TREE: readonly LeafGroup[] = [
  {
    heading: "Alert rules",
    leaves: [
      leaf("rules-one", "One kind of item", "/rules", "&new=1"),
      leaf("rules-several", "Several items", "/watches", "&part=several"),
      leaf("hotlists", "Hotlists", "/watches", "&part=hotlists"),
      leaf("screening", "Screening lists", "/rules", "&part=screening"),
      leaf("rules-all", "All alert rules", "/rules"),
    ],
  },
  {
    heading: "Alerts",
    leaves: [leaf("alerts-open", "Open alerts", "/alert-queue"), leaf("alerts-closed", "Closed alerts", "/alert-queue", "&status=closed")],
  },
  // Reports was the tree's third group (R52) until the owner's word of 5 December 2026, 14:55: Reports belongs to a case, under Analyse
  // networks (the final prototype's `reports` screen), drawn as its own tab row (`reportsNav.ts`).
];

export interface TreeItem {
  text: string;
  /** The leaf's address with the case; `null` for the current leaf, which is said and not linked. */
  href: string | null;
  current: boolean;
}

/** What the pack's side navigation draws (`ui/sideNav.njk`): its name and its groups, each with a heading and its leaves. */
export interface PlaceTree {
  label: string;
  /** `tabs`: drawn as a tab row over the page (a case's Reports pages), not a side tree. */
  layout?: "tabs";
  /** Over the tree, and over the page's heading (the walkthrough v0.4, step 1; gap row 13). */
  title: string;
  caption: string;
  /** With a case chosen, a plain way to another case (the owner's R109): the list of cases the place chooses from, keeping whether the
   * open or the closed alerts were shown. Absent with none chosen, when the page is itself that choice. */
  change?: { text: string; href: string };
  groups: { heading: string; items: TreeItem[] }[];
}

/** R109: the words of the way to another case, said only with a case chosen ("Choose a case" is said only with none). */
export const CHANGE_CASE = "Change case";

/**
 * Which Reports leaves to draw: every served one (`"every-served"`, a page that reads no rights), or, on a Reports page, those the
 * person's rights hold (`rights` `undefined` when they could not be read: Figures alone).
 */
export type ReportsRights = "every-served" | { rights: ReadonlySet<string> | undefined };

/** The leaf's address in `caseId`. */
export const leafHref = (l: Leaf, caseId: string): string => `${l.path}?case=${encodeURIComponent(caseId)}${l.tail}`;

/** With no case chosen (the all-cases queue, where the navigation lands: gap row 12): the queue's own leaves, which need no case; every
 * other leaf's page needs one, so it is words until a case is chosen. */
const caselessHref = (l: Leaf): string | null => (l.id === "alerts-open" ? "/alert-queue" : l.id === "alerts-closed" ? "/alert-queue?status=closed" : null);

/**
 * The tree for a person on `current` (`null`: a page of the place that is no leaf of its own, such as an alert or a rule) in `caseId`:
 * each leaf whose page is served, the current one always and with no address; a group with no leaf drawn is left out.
 */
export function placeTree(served: ReadonlySet<string>, caseId: string | null, current: LeafId | null, reports: ReportsRights = "every-served"): PlaceTree {
  const drawn = (l: Leaf, inReports: boolean): boolean => {
    if (l.id === current) return true;
    // With no case chosen, a leaf whose page needs a case is left out, not drawn as words that look like a destination (hold review S2).
    if (caseId === null && caselessHref(l) === null) return false;
    // On a page that read the rights (the Reports pages), Alert rules' and Alerts' leaves too only where the reader can open the page,
    // by the navigation's own table (the frame answers review, should-fix 2); the frame does the same for a page that reads none.
    if (!inReports && reports !== "every-served" && reports.rights !== undefined) return served.has(l.path) && pageOpens(reports.rights, l.path) !== false;
    if (!inReports || reports === "every-served") return served.has(l.path);
    if (l.right === null) return true;
    return served.has(l.path) && reports.rights?.has(l.right) === true;
  };
  const groups = TREE.map((group) => ({
    heading: group.heading,
    items: group.leaves
      .filter((l) => drawn(l, group.leaves === REPORTS_LEAVES))
      .map((l) => ({ text: l.text, href: l.id === current ? null : caseId === null ? caselessHref(l) : leafHref(l, caseId), current: l.id === current })),
  })).filter((group) => group.items.length > 0);
  // The caption over the heading is the queue's alone, as the final prototype draws it (step 1; the G4-RA review's S-a).
  const queue = current === "alerts-open" || current === "alerts-closed";
  const change = caseId === null ? {} : { change: { text: CHANGE_CASE, href: current === "alerts-closed" ? "/alert-queue?status=closed" : "/alert-queue" } };
  return { label: RULES_AND_ALERTS_LABEL, title: RULES_AND_ALERTS_LABEL, caption: queue ? RULES_AND_ALERTS_LABEL : "", ...change, groups };
}
