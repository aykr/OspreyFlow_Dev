/**
 * The Studio's screening lists as a page of the GOV.UK tree: the words and the plain logic they read from (slice IS5c1; scenario SL),
 * re-expressed from the React section (`apps/workspace/src/ingest/sources/ScreeningLists.tsx`). `TEMPLATES` and `lastImport` are
 * React's written once more, held to React's own by `test/govuk/screening-lists.test.ts` (SL1). Nothing here is a page or a call.
 */

/** A deployment-wide list as `SubscribableList` (`packages/schemas/list_connector.py`) serialises it: the fields the table draws. */
export interface SubscribableRow {
  id: string;
  name: string;
  template: string;
  version: number;
  entries: number;
  updated_at: string | null;
  failing: boolean;
  schedule_words: string | null;
}

/** `DatasetSubscriptions`: the deployment's lists, and those this dataset subscribes to, by id. */
export interface Subscriptions {
  lists: SubscribableRow[];
  subscribed: string[];
}

/** Each template, in words (React's `TEMPLATES`). */
export const TEMPLATES: { value: string; label: string }[] = [
  { value: "ofac_sdn", label: "OFAC SDN" },
  { value: "uk_sanctions_list", label: "UK Sanctions List" },
  { value: "ofsi_consolidated", label: "OFSI consolidated (closed list)" },
  { value: "un_consolidated", label: "UN consolidated (synthetic only until licensed)" },
  { value: "eu_consolidated", label: "EU consolidated" },
  { value: "opensanctions", label: "OpenSanctions (synthetic only until licensed)" },
  { value: "blank", label: "Blank: map a list's own columns" },
];

export const templateLabel = (template: string): string => TEMPLATES.find((t) => t.value === template)?.label ?? template;

/** A moment as React's `toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })` says it, in UK time. */
export function onMoment(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });
}

/** The last import in words (React's `lastImport`): a failure's own words only for whoever may load lists (`failure`, from their read). */
export function lastImport(l: SubscribableRow, failure: string | null | undefined): string {
  if (failure) return `Failed: ${failure}`;
  if (l.failing) return "Its last import failed";
  if (!l.updated_at) return "never imported";
  return onMoment(l.updated_at);
}

const isText = (v: unknown): v is string => typeof v === "string";

/** The answer as `DatasetSubscriptions`, or `undefined` when it is not one whole: no row is ever drawn in part (rule 2). */
export function readSubscriptions(value: unknown): Subscriptions | undefined {
  const s = value as { lists?: unknown; subscribed?: unknown } | null;
  if (typeof s !== "object" || s === null || !Array.isArray(s.lists) || !Array.isArray(s.subscribed) || !s.subscribed.every(isText)) return undefined;
  const lists: SubscribableRow[] = [];
  for (const item of s.lists as unknown[]) {
    const l = item as Record<string, unknown> | null;
    if (typeof l !== "object" || l === null) return undefined;
    if (!isText(l["id"]) || !isText(l["name"]) || !isText(l["template"])) return undefined;
    if (typeof l["version"] !== "number" || typeof l["entries"] !== "number" || typeof l["failing"] !== "boolean") return undefined;
    if (!(l["updated_at"] === null || isText(l["updated_at"])) || !(l["schedule_words"] === null || isText(l["schedule_words"]))) return undefined;
    lists.push({
      id: l["id"],
      name: l["name"],
      template: l["template"],
      version: l["version"],
      entries: l["entries"],
      updated_at: l["updated_at"] as string | null,
      failing: l["failing"],
      schedule_words: l["schedule_words"] as string | null,
    });
  }
  return { lists, subscribed: s.subscribed as string[] };
}

/** The deployment read (`list[DeploymentList]`), each list's id and its failure's own words, or `undefined` when not one whole. */
export function readManaged(value: unknown): { id: string; failure: string | null }[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: { id: string; failure: string | null }[] = [];
  for (const item of value as unknown[]) {
    const l = item as Record<string, unknown> | null;
    if (typeof l !== "object" || l === null || !isText(l["id"])) return undefined;
    const failure = l["failure"];
    if (!(failure === null || failure === undefined || isText(failure))) return undefined;
    out.push({ id: l["id"], failure: (failure as string | null | undefined) ?? null });
  }
  return out;
}

export const SCREENING_WORDS = {
  title: "Ingest Studio · Screening lists",
  heading: "Screening lists",
  bannerTitle: "Success",
  intro: "Each list is imported once for the deployment. This dataset's rules and lookups read only the lists it subscribes to.",
  noLists: "No screening list is imported for this deployment yet.",
  caption: "Screening lists",
  columns: ["List", "Template", "Version", "Entries", "Last import", "Refreshed", "This dataset"],
  manage: "Manage",
  noVersion: "none yet",
  byHand: "by hand",
  subscribedWord: "Subscribed",
  notSubscribedWord: "Not subscribed",
  subscribe: "Subscribe this dataset",
  stop: "Stop reading this list",
  to: (name: string) => ` to ${name}`,
  of: (name: string) => `: ${name}`,
  nowReads: (name: string) => `This dataset now reads ${name}.`,
  noLongerReads: (name: string) => `This dataset no longer reads ${name}.`,
  noSuchList: "There is no deployment-wide list of that id.",
  noDataset: "This case loads into no dataset, so it reads no screening list.",
  unreadable: "The screening lists could not be read. Try again in a few minutes.",
  managedUnreadable: "The lists' own import details could not be read just now, so a failed import is said without its words.",
  refusedWhat: "Reading the screening lists",
  changeWhat: "Changing what this dataset reads",
  back: "Back to Sources",
  link: "Screening lists",
} as const;
