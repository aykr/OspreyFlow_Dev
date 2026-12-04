/**
 * The words of the Rules and Monitoring page, *What raises alerts*, and its strict readers (slice RM2a1; ADR-146 decision 5; ADR-152
 * decisions 5, 6 and 12; FUNCTIONS row `alert-rules`; scenario RU). React's words: the inventory's
 * (`apps/workspace/src/alerts/AlertSourcesPanel.tsx`: "Every rule and watch", its columns, "Never", "One alert suppressed until …") and the
 * screening lists' (`apps/workspace/src/alerts/ListsPanel.tsx`: its columns, its connectors, "No screening list is subscribed yet.",
 * "Up to date with its last refresh."). People are named by the names the route sends, "someone" otherwise, never by an id (rule 7);
 * a share not yet known is "none closed". Nothing here is a call or a right. Plain words, British English.
 */
import { formatDay } from "@ospreyflow/glass-shared";

import { isDay, isList, isNumber, isObject, isText, optional } from "./packTrendsWords.js";

export const RULES_PATH = "/rules";

/** The inventory's six filtered columns, in React's order, each with the name its filter field is sent under. */
export const FILTERED = [
  { key: "name", label: "Name" },
  { key: "maker", label: "Maker" },
  { key: "source", label: "Source" },
  { key: "dataset", label: "Dataset" },
  { key: "owner", label: "Owner" },
  { key: "state", label: "Draft or live" },
] as const;
export type FilterKey = (typeof FILTERED)[number]["key"];

/** React's connectors, by the list each reads (`ListsPanel.tsx`, `CONNECTORS`). */
export const CONNECTORS: Record<string, string> = {
  ofac_sdn: "OFAC SDN list (US Treasury)",
  ofsi_consolidated: "HM Treasury OFSI consolidated list (closed 28 January 2026)",
  un_consolidated: "UN Security Council consolidated list",
  eu_consolidated: "EU consolidated financial sanctions list",
  opensanctions: "OpenSanctions (FollowTheMoney entities)",
  uk_sanctions_list: "UK Sanctions List (FCDO)",
};

export const RULES_WORDS = {
  // Batch 9 (R52): the place's list is "All alert rules", the tree's leaf; "Alert rules", never "What raises alerts" or plain "Rules".
  title: "All alert rules",
  lede: "Every rule of this case and every watch of yours, with when each last fired and how its alerts were closed.",
  caption: "Every rule and watch",
  shown: (shown: number, all: number): string => `${shown} of ${all} shown. Counts are of the alerts you can see.`,
  // Batch 9 (R52): About, the types each row covers (`server/rulesAbout.ts`), after its name, as the walkthrough v0.5 draws it.
  columns: ["Name", "About", "Maker", "Source", "Dataset", "Owner", "Draft or live", "Expires", "Last fired", "Alerts, 30 days", "Not of interest"],
  filterLegend: "Filter the rules and watches",
  filterHint: "Each filter keeps the rows whose words in that column hold what you type. It filters only what is shown here.",
  filterLabel: (column: string): string => `Filter by ${column.toLowerCase()}`,
  filterButton: "Filter",
  clearFilters: "Show every rule and watch",
  rule: "Rule",
  watch: "Watch",
  states: { live: "Live", draft: "Draft", stopped: "Stopped" } as Record<string, string>,
  none: "—",
  never: "Never",
  noneClosed: "none closed",
  share: (value: number): string => `${Math.round(value * 100)}%`,
  suppressedLink: (day: string): string => `One alert suppressed until ${day}`,
  suppressed: (by: string, reason: string): string => ` by ${by}: ${reason}`,
  someone: "someone",
  // Batch 4, REQ-040: an empty inventory says what to do next, and the page links to it.
  noSources: "No rule or watch raises alerts in this case yet.",
  noneMatch: "No rule or watch matches the filters.",
  listsTitle: "Screening lists",
  /** Batch 9: All alert rules links to the screening lists' own view (the tree's Screening lists leaf) instead of repeating them. */
  listsLink: "See the screening lists",
  listsLede:
    "Each list is read through its connector from a file in the ingest folder. A new version re-screens every customer against the " +
    "entries that changed, and raises an alert for each new match — a suggestion for a person to confirm, never a finding.",
  // Batch 4, REQ-050: the place is "Load data" on screen (the glossary).
  listsStudio: "Lists are subscribed to and refreshed in Load data's Sources, not here.",
  listsCaption: "Screening lists and their versions",
  listColumns: ["List", "Version", "Entries", "Last update", "State", "Schedule"],
  noLists: "No screening list is subscribed yet.",
  notYetRead: "Not yet read: it is refreshed in Load data's Sources.",
  upToDate: "Up to date with its last refresh.",
  byHand: "By hand only",
  refreshed: (words: string, next: string | undefined): string => `Refreshed ${words}${next ? `; next ${next}` : ""}`,
  synthetic: "synthetic",
  realData: (dataset: string): string => `real data (${dataset})`,
  licence: (licence: string): string => `Licence: ${licence}`,
  closed: (note: string): string => `Closed list: ${note}.`,
  syntheticOnly: (note: string | undefined): string => `Synthetic lists only: ${note ?? "a real copy of this list is not read"}.`,
  unreadable: "The alert rules could not be read just now. Nothing is shown. Try again in a few minutes.",
  back: "Back to Home",
  newRule: "Write a new rule",
} as const;

export const rulesHref = (caseId: string): string => `${RULES_PATH}?case=${encodeURIComponent(caseId)}`;

/** One suppressed alert beside its rule or watch: a link to the alert's page, then until when, by whom and why. */
export interface SuppressedView {
  href: string;
  link: string;
  rest: string;
}

/** One row as drawn: each filtered column's words (what its filter is matched against), and the rest. */
export interface SourceView {
  /** The rule's or watch's own id: only ever in a link's address (RM2a2: a rule's name opens its page). */
  id: string;
  cells: Record<FilterKey, string>;
  /** Batch 9: the row's kind as the route sends it (`rule`, `hotlist`, `watched_pattern`), for its About; never drawn. */
  kind: string;
  /** Batch 9: the types the row covers, in words (`server/rulesAbout.ts`), set once its reads are made. */
  about?: string;
  isWatch: boolean;
  stoppedWhy: string | undefined;
  suppressed: SuppressedView[];
  expires: string;
  lastFired: string;
  alerts: string;
  notOfInterest: string;
}

const isSuppressed = (s: unknown): boolean =>
  isObject(s) && isText(s["alert_id"]) && isDay(s["until"]) && isText(s["reason"]) && isText(s["by"]) && optional(s, "by_name", isText, true);

const ONE_OF = (values: readonly string[]) => (value: unknown): boolean => isText(value) && values.includes(value);

function isSource(s: unknown): boolean {
  return (
    isObject(s) &&
    isText(s["id"]) &&
    isText(s["rule_id"]) &&
    isText(s["name"]) &&
    ONE_OF(["rule", "watch"])(s["source"]) &&
    ONE_OF(["rule", "hotlist", "watched_pattern"])(s["kind"]) &&
    isText(s["maker"]) &&
    optional(s, "maker_name", isText, true) &&
    optional(s, "dataset_id", isText, true) &&
    isText(s["owner"]) &&
    optional(s, "owner_name", isText, true) &&
    ONE_OF(["draft", "live", "stopped"])(s["state"]) &&
    optional(s, "stopped_why", isText, true) &&
    optional(s, "expires_on", isDay, true) &&
    optional(s, "last_fired_at", isDay, true) &&
    optional(s, "alerts_30_days", isNumber) &&
    optional(s, "not_of_interest", isNumber, true) &&
    optional(s, "suppressed", (list) => isList(list) && list.every(isSuppressed))
  );
}

/** `GET …/alert-sources`'s `AlertSources`, strictly, in the order sent; `undefined` when it is not one (said as "could not be read"). */
export function readSources(body: unknown): SourceView[] | undefined {
  if (!isObject(body) || !isList(body["sources"]) || !body["sources"].every(isSource)) return undefined;
  return (body["sources"] as Record<string, unknown>[]).map((s) => {
    const named = (value: unknown): string => (isText(value) ? value : RULES_WORDS.someone);
    const share = s["not_of_interest"];
    return {
      id: s["id"] as string,
      cells: {
        name: s["name"] as string,
        maker: named(s["maker_name"]),
        source: s["source"] === "rule" ? RULES_WORDS.rule : RULES_WORDS.watch,
        dataset: isText(s["dataset_id"]) ? s["dataset_id"] : RULES_WORDS.none,
        owner: named(s["owner_name"]),
        state: RULES_WORDS.states[s["state"] as string] as string,
      },
      kind: s["kind"] as string,
      isWatch: s["source"] === "watch",
      stoppedWhy: s["state"] === "stopped" && isText(s["stopped_why"]) ? s["stopped_why"] : undefined,
      suppressed: ((s["suppressed"] as Record<string, unknown>[] | undefined) ?? []).map((q) => ({
        href: `/alerts?alert=${encodeURIComponent(q["alert_id"] as string)}`,
        link: RULES_WORDS.suppressedLink(formatDay(q["until"] as string)),
        rest: RULES_WORDS.suppressed(named(q["by_name"]), q["reason"] as string),
      })),
      expires: isText(s["expires_on"]) ? formatDay(s["expires_on"]) : RULES_WORDS.none,
      lastFired: isText(s["last_fired_at"]) ? formatDay(s["last_fired_at"]) : RULES_WORDS.never,
      alerts: String((s["alerts_30_days"] as number | undefined) ?? 0),
      notOfInterest: isNumber(share) ? RULES_WORDS.share(share) : RULES_WORDS.noneClosed,
    };
  });
}

/** The rows whose shown words hold each filter's words (React's rule, `AlertSourcesPanel.tsx`): over what was sent, never an access rule. */
export function filtered(rows: SourceView[], filters: Partial<Record<FilterKey, string>>): SourceView[] {
  return rows.filter((row) =>
    FILTERED.every(({ key }) => {
      const wanted = filters[key]?.trim().toLowerCase();
      return !wanted || row.cells[key].toLowerCase().includes(wanted);
    }),
  );
}

/** One screening list as drawn. */
export interface ListView {
  name: string;
  notes: string[];
  version: string;
  entries: string;
  updated: string;
  state: string;
  failing: boolean;
  schedule: string;
}

const SOURCES = Object.keys(CONNECTORS);
const ENTRIES = new Intl.NumberFormat("en-GB");

function isList_(l: unknown): boolean {
  return (
    isObject(l) &&
    isText(l["list_name"]) &&
    ONE_OF(SOURCES)(l["source"]) &&
    isText(l["location"]) &&
    optional(l, "dataset", isText, true) &&
    typeof l["synthetic"] === "boolean" &&
    isText(l["licence"]) &&
    optional(l, "licence_confirmed", (v) => typeof v === "boolean") &&
    optional(l, "licence_note", isText, true) &&
    optional(l, "closed_note", isText, true) &&
    optional(l, "version", isText, true) &&
    optional(l, "entries", isNumber) &&
    optional(l, "updated_at", isDay, true) &&
    optional(l, "attempted_at", isDay, true) &&
    optional(l, "failure", isText, true) &&
    optional(l, "schedule", (v) => v === null || isObject(v), true) &&
    optional(l, "schedule_words", isText, true) &&
    optional(l, "schedule_owner", isText, true) &&
    optional(l, "next_refresh", isDay, true)
  );
}

/** `GET /v1/screening-lists`'s `ScreeningListsOverview`, strictly, in the order sent; `undefined` when it is not one. */
export function readLists(body: unknown): ListView[] | undefined {
  if (!isObject(body) || !isList(body["lists"]) || !body["lists"].every(isList_) || !optional(body, "can_manage", (v) => v === false)) {
    return undefined;
  }
  return (body["lists"] as Record<string, unknown>[]).map((l) => {
    const kind = l["synthetic"] === true ? RULES_WORDS.synthetic : isText(l["dataset"]) ? RULES_WORDS.realData(l["dataset"]) : undefined;
    const notes = [
      [CONNECTORS[l["source"] as string] as string, kind].filter((part) => part !== undefined).join(" · "),
      RULES_WORDS.licence(l["licence"] as string),
      ...(isText(l["closed_note"]) ? [RULES_WORDS.closed(l["closed_note"])] : []),
      ...(l["licence_confirmed"] === false ? [RULES_WORDS.syntheticOnly(isText(l["licence_note"]) ? l["licence_note"] : undefined)] : []),
    ];
    const failure = isText(l["failure"]) ? l["failure"] : undefined;
    return {
      name: l["list_name"] as string,
      notes,
      version: isText(l["version"]) ? l["version"] : RULES_WORDS.none,
      entries: ENTRIES.format((l["entries"] as number | undefined) ?? 0),
      updated: isText(l["updated_at"]) ? formatDay(l["updated_at"]) : RULES_WORDS.none,
      state: failure ?? (isText(l["version"]) ? RULES_WORDS.upToDate : RULES_WORDS.notYetRead),
      failing: failure !== undefined,
      schedule: isText(l["schedule_words"])
        ? RULES_WORDS.refreshed(l["schedule_words"], isText(l["next_refresh"]) ? formatDay(l["next_refresh"]) : undefined)
        : RULES_WORDS.byHand,
    };
  });
}
