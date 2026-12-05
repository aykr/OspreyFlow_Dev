/**
 * A case's settings page's words and the view it is drawn from (slices GR1f1 and GR1f3, and the owner's ruling R90 of 5 December 2026:
 * ADR-052 Amendment 13; ADR-099 Amendments 6, 11 and 12; ADR-126 Amendment 2; ADR-152 decisions 5, 6 and 12; FUNCTIONS row
 * `cases-and-views`; scenario CS's rows CS62 to CS85). Nothing here is a call or an access rule: a word, or a function from what the
 * Conduit answered to what the template draws.
 *
 * **R90.** Access is by unit and role, never one person at a time: the page says who can work the case in words (every Analyst of its
 * unit works it, every Reports viewer there reads it), names its Author, and offers the Author (holding `work_cases`) a change of its
 * name, a Hand over, and a change of the dataset it reads. There is no sharing to set up, so no grants table and no unit-wide level.
 *
 * What the page says of a level, a domain pack and a dataset is the shared package's (`packages/glass-shared`): the Help page's level
 * names, the Studio's pack labels, the Glass's way of naming a dataset (`datasetLabel`, ADR-099 Amendment 6).
 *
 * **The strict reader.** `AccessView`, `AccessHistoryEntry` (`services/api/app.py`, `services/api/investigations.py`) and `Dataset`
 * (`services/api/datasets.py`) are read field by field: every field the route sends must be there, of its type, a level one of
 * `AccessLevel`'s; a body missing one, or with one of another shape, is not a view (`undefined`), said as "could not be read" (rule 2).
 * **The settings census.** `SETTINGS_CENSUS` names, for each model, the fields the page draws and those it leaves out; Scenario CS's
 * "settings census" sentence names the same, and `tests/glass_trees/test_govuk_cases_scenario.py` holds both to the models' own fields.
 *
 * **Names, never ids** (rule 7, ADR-106). An account is said by the name the access answer gives it; one with none is said as
 * `NO_NAME`, never by its id. The history's entries are in the Conduit's order; nothing here removes, cuts, sorts or counts.
 * Plain words, British English.
 */
import { LEVEL_WORDS, caseLabel, datasetLabel, domainLabels } from "@ospreyflow/glass-shared";

import { DATASET_KINDS, LEVELS, caseGraphHref, caseSettingsHref, investigationOf, listingsOf } from "./casesWords.js";
/** The settings page's address, for the case's page's link and the page's own tests. */
export const settingsHref = caseSettingsHref;
/** The page that changes the case's name, and the one that hands it over (R90): the settings page's own, with `edit`. */
export const renameHref = (id: string): string => `${caseSettingsHref(id)}&edit=name`;
export const handOverHref = (id: string): string => `${caseSettingsHref(id)}&edit=author`;

export const SETTINGS_WORDS = {
  title: "Case settings",
  domainsFrom: "These come from the dataset's domain model, and change there, in Load data.",
  // The prototype's screen: the case's name alone above the heading.
  caseIs: (name: string): string => name,
  /** The case's page's link to this page. */
  link: "Case settings",
  name: "Name",
  readsDataset: "Reads dataset",
  unit: "Unit",
  author: "Author",
  noAuthor: "No Author: an administrator names one in Admin › Cases",
  change: "Change",
  handOver: "Hand over",
  /** The actions' words for a screen reader alone: "Change name", "Hand over the case". */
  changeHidden: "name",
  handOverHidden: "the case",
  datasetsHeading: "Data this case reads",
  // An empty list is said as none shown, never as "none": the route sends no dataset to a reader holding no right (ADR-099
  // Amendment 11), so the page cannot tell a case that reads none from one whose datasets are withheld (GR1a's words).
  noDatasets: "None shown",
  composite: (members: number): string => `a composite of ${members} datasets`,
  // R90's "Who can work this case", in the prototype's words.
  whoHeading: "Who can work this case",
  who: (unit: string): string => whoParts(unit).map((part) => part.text).join(""),
  narrower: "To keep a line of work narrower, mark its items with a handling code that only the right people hold, or ask for it to be worked in its own unit.",
  historyHeading: "History",
  historyCaption: "What has happened to this case's settings",
  historyColumns: ["When", "Who", "What"],
  noHistory: "Nothing has been recorded yet.",
  noName: "An account with no name on record",
  // What each history entry says, by its action (`investigations.py`'s `_record`).
  did: {
    create: (): string => "Created the case",
    rename: (subject: string): string => `Renamed the case to ${subject}`,
    hand_over: (who: string): string => `Handed the case to ${who}`,
    change_author: (who: string): string => `An administrator made ${who} the Author`,
    grant: (): string => "Let a dashboard read the case",
    revoke: (): string => "Ended a dashboard's reading of the case",
    remove: (): string => "Removed the case",
    other: (): string => "Changed the case's settings",
  },
  unreadable: "This case's settings could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  toCase: "Back to the case",
  toSettings: "Back to Case settings",
  // Changing what a case reads (slice GR1f3). The refusals' sentences are the owner's standing (a) on GR1f3's draft.
  changeHeading: "Change what this case reads",
  chooseLegend: "Choose the dataset this case reads",
  changeSays: "Everyone who can open this case will read the dataset you choose instead. Nothing is deleted.",
  changeButton: "Change the dataset",
  nowReads: (name: string): string => `This case now reads ${name}.`,
  changed: "What this case reads has changed.",
  rightsUnread: "Whether you can change this case could not be read just now, so no change is offered.",
  noneToChoose: "Your unit has no dataset this case can read.",
  problem: "There is a problem",
  errorPrefix: "Error:",
  chooseOne: "Choose one dataset.",
  homeCase: "This case is its dataset's home case, so it keeps reading that dataset.",
  refusedDataset: "That dataset is not one this case can read.",
  onlyAuthor: "Only the case's Author can change this.",
  nothingChanged: "Nothing was changed.",
  writeFailed: "This case's settings could not be changed just now. Nothing has changed. Try again in a few minutes.",
  // Changing the name (R90's Case settings), in the prototype's words.
  renameTitle: "Change the case's name",
  renameHint: "Not the same as the dataset's name.",
  save: "Save",
  enterName: "Enter the case's name",
  nowCalled: (name: string): string => `The case is now called ${name}.`,
  // Hand over (R90), in the prototype's words.
  handTitle: "Hand the case over",
  handSays: "The new Author names the case, hands it over and sends its additions to the dataset. You keep working it as an Analyst in the unit.",
  newAuthor: "New Author",
  newAuthorHint: (unit: string): string => `An Analyst in ${unit}.`,
  enterAuthor: "Choose the new Author",
  noCandidate: (unit: string): string => `Nobody else in ${unit} who can sign in works cases, so there is no one to hand the case to.`,
  cannotBeAuthor: (unit: string): string => `That person can't be this case's Author: its Author is an Analyst in ${unit} who can sign in.`,
  homeCaseAuthor: "This case is its dataset's home case: its Authors are the dataset's owners, who change in Admin › Datasets.",
  nowAuthor: (who: string): string => `${who} is now the Author.`,
} as const;

/** The right that, with the Author level, offers the Author's changes (R90): `Right.WORK_CASES`, which the routes ask for. */
export const WORK_CASES = "work_cases";
/** The fields of `CaseDatasetsRequest` the change sends: `changeBody` sends no other. */
export const DATASETS_CHANGE_FIELDS = ["dataset_ids"] as const;
/** The codes of the refusals the page says in its own words. */
export const HOME_CASE_KEPT = "home_case_kept";
export const DATASET_REFUSED_CODE = "dataset_refused";
export const CANNOT_BE_THE_AUTHOR = "cannot_be_the_author";

/** One person who may be the case's Author (`GET …/author-candidates`): their account id, sent, and their name, drawn. */
export interface AuthorCandidate {
  id: string;
  name: string;
}

/** `GET …/author-candidates` (and Admin's), read strictly in the order sent; `undefined` when it is not the route's answer. */
export function authorCandidatesOf(body: unknown): AuthorCandidate[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: AuthorCandidate[] = [];
  for (const row of body as unknown[]) {
    if (typeof row !== "object" || row === null || Array.isArray(row)) return undefined;
    const { id, name } = row as Record<string, unknown>;
    if (typeof id !== "string" || id === "" || typeof name !== "string") return undefined;
    out.push({ id, name });
  }
  return out;
}

/** Each model the settings page reads: the fields it draws and the fields it leaves out (Scenario CS names the same). */
export const SETTINGS_CENSUS = {
  AccessView: { drawn: ["unit", "authors", "names"], left: ["your_level", "dashboards"] },
  AccessHistoryEntry: { drawn: ["changed_at", "changed_by", "action", "subject"], left: ["level"] },
  Dataset: { drawn: ["id", "name", "kind", "members"], left: ["owning_unit", "created_at", "created_by", "egress", "layer_of", "highest_marking", "promotion_policy"] },
} as const;

type Level = (typeof LEVELS)[number];

export interface Radio {
  htmlId: string;
  value: string;
  label: string;
  checked: boolean;
}

export interface HistoryRow {
  when: string;
  who: string;
  what: string;
}

/** Who can work a case, in the prototype's words, its two role names marked to be set in bold. */
export function whoParts(unit: string): { text: string; strong?: boolean }[] {
  return [
    { text: "Every " },
    { text: "Analyst", strong: true },
    { text: ` in ${unit} can work it, and every ` },
    { text: "Reports viewer", strong: true },
    { text: " there can read it. Inside it, each person sees only the items their clearance and handling codes allow." },
  ];
}

export interface SettingsView {
  kind: "settings";
  name: string;
  /** The case's own name, as stored: the rename form's value. */
  rawName: string;
  caseHref: string;
  datasets: string[];
  /** The ids of the datasets the case reads, as sent: which radio is checked (slice GR1f3). */
  readIds: string[];
  /** Whether the list says the reader is the case's Author (with `work_cases`, the Author's changes are offered). */
  author: boolean;
  domains: string;
  domainsFrom: string;
  level: string;
  unit: string;
  /** The case's Authors, each by name (never an id); empty for a case with none. */
  authors: string[];
  who: string;
  whoParts: { text: string; strong?: boolean }[];
  history: HistoryRow[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && (value as unknown[]).every(isText);
const isLevel = (value: unknown): value is Level => LEVELS.some((level) => level === value);
const isTime = (value: unknown): value is string => isText(value) && !Number.isNaN(new Date(value).getTime());

/** One `Dataset`, read strictly: its id and the words that name it; `undefined` when it is not one. */
function datasetRead(row: unknown): { id: string; name: string; label: string } | undefined {
  if (!isObject(row)) return undefined;
  const { id, name, owning_unit, created_at, created_by, egress, kind, members, layer_of, highest_marking, promotion_policy } = row;
  if (!isText(id) || !isText(name) || !isText(owning_unit) || !isTime(created_at) || !isText(created_by) || !isText(egress)) return undefined;
  if (!DATASET_KINDS.some((known) => known === kind) || !isTexts(members) || !isText(promotion_policy)) return undefined;
  if (!(layer_of === null || isText(layer_of)) || !(highest_marking === null || isText(highest_marking))) return undefined;
  const label = datasetLabel(id, name);
  // A composite says how many it joins, as the shared package's choice does; its members' ids are never drawn.
  return { id, name, label: kind === "composite" && members.length > 0 ? `${label}, ${SETTINGS_WORDS.composite(members.length)}` : label };
}

/** A list of `Dataset`, read strictly, every one in the order sent; `undefined` when it is not one (never none). */
function datasetReads(body: unknown): { id: string; name: string; label: string }[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: { id: string; name: string; label: string }[] = [];
  for (const row of body as unknown[]) {
    const read = datasetRead(row);
    if (read === undefined) return undefined;
    out.push(read);
  }
  return out;
}

/** Whether `GET /v1/me/rights` holds `work_cases`; `undefined` when the body is not the route's (nothing is offered). */
export function holdsWorkCases(body: unknown): boolean | undefined {
  if (!isObject(body)) return undefined;
  const rights = body["rights"];
  return isTexts(rights) ? rights.includes(WORK_CASES) : undefined;
}

/** The radios of the change, from `GET /v1/datasets`: one for each dataset, in the order sent, the one the case reads (or the one the
 * reader chose, on a form drawn again) checked. `undefined` when the body is not the route's. */
export function changeRadios(body: unknown, checkedIds: readonly string[]): Radio[] | undefined {
  const reads = datasetReads(body);
  if (reads === undefined) return undefined;
  return reads.map((read, index) => ({ htmlId: `dataset-${index + 1}`, value: read.id, label: read.label, checked: checkedIds.includes(read.id) }));
}

/** The body of `PUT /v1/investigations/{id}/datasets`: the one id chosen, and nothing else of the form. */
export const changeBody = (datasetId: string): Record<(typeof DATASETS_CHANGE_FIELDS)[number], string[]> => ({ dataset_ids: [datasetId] });

/** The name a change's answer says the case now reads (the route's answer, never the posted id); `undefined` when it cannot be read. */
export function nowReadsOf(body: unknown): string | undefined {
  const reads = datasetReads(body);
  return reads !== undefined && reads.length === 1 ? (reads[0] as { name: string }).name : undefined;
}

/** A refusal's code, wherever the route puts it: a handler's top-level `error`, or an `HTTPException`'s `detail.error`. */
export function refusalCode(body: unknown): string | undefined {
  if (!isObject(body)) return undefined;
  if (isText(body["error"])) return body["error"];
  const detail = body["detail"];
  return isObject(detail) && isText(detail["error"]) ? detail["error"] : undefined;
}

/** `AccessView`, read strictly: the case's unit and its Authors by name; `undefined` when the body is not the route's. */
function accessOf(body: unknown): { unit: string; authors: string[]; names: Record<string, string> } | undefined {
  if (!isObject(body)) return undefined;
  const { your_level, unit, authors, names, dashboards } = body;
  if (!isLevel(your_level) || !isText(unit) || !isTexts(authors) || !isObject(names)) return undefined;
  if (!Object.values(names).every(isText) || !(dashboards === null || isTexts(dashboards))) return undefined;
  const named = names as Record<string, string>;
  return { unit, names: named, authors: authors.map((id) => named[id] ?? SETTINGS_WORDS.noName) };
}

/** The history (`list[AccessHistoryEntry]`), read strictly, each entry said in words, in the order sent; `undefined` when it is not. */
function historyOf(body: unknown, names: Record<string, string>): HistoryRow[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const rows: HistoryRow[] = [];
  const nameOf = (id: string): string => names[id] ?? SETTINGS_WORDS.noName;
  for (const entry of body as unknown[]) {
    if (!isObject(entry)) return undefined;
    const { changed_at, changed_by, action, subject, level } = entry;
    if (!isTime(changed_at) || !isText(changed_by) || !isText(action) || !isText(subject) || !(level === null || isLevel(level))) return undefined;
    const did = SETTINGS_WORDS.did;
    const what =
      action === "create" ? did.create()
      : action === "rename" ? did.rename(subject)
      : action === "hand_over" ? did.hand_over(nameOf(subject))
      : action === "change_author" ? did.change_author(nameOf(subject))
      : action === "grant" ? did.grant()
      : action === "revoke" ? did.revoke()
      : action === "remove" ? did.remove()
      : did.other();
    rows.push({ when: new Date(changed_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), who: nameOf(changed_by), what });
  }
  return rows;
}

/**
 * The settings page of a case (`caseId`, the address's), from its own read (`Investigation`), the list (for the reader's level), its
 * datasets (`list[Dataset]`), its access (`AccessView`) and its history (`list[AccessHistoryEntry]`); `undefined` when any is not the
 * route's, or the list does not hold the case.
 */
export function settingsView(caseId: string, investigation: unknown, list: unknown, datasets: unknown, access: unknown, history: unknown): SettingsView | undefined {
  const read = investigationOf(investigation);
  const listings = listingsOf(list);
  const reads = datasetReads(datasets);
  const held = accessOf(access);
  if (read === undefined || listings === undefined || reads === undefined || held === undefined) return undefined;
  const rows = historyOf(history, held.names);
  const listed = listings.find((row) => row.id === caseId);
  if (rows === undefined || listed === undefined) return undefined;
  return {
    kind: "settings",
    name: caseLabel({ name: read.name, created_at: read.created_at }),
    rawName: read.name,
    // "Back to the case" opens the case's graph, which every reader of the case may open (the sweep, B8S1).
    caseHref: caseGraphHref(caseId),
    datasets: reads.map((r) => r.label),
    readIds: reads.map((r) => r.id),
    author: listed.level === "author",
    domains: domainLabels(read.domains),
    domainsFrom: SETTINGS_WORDS.domainsFrom,
    level: LEVEL_WORDS[listed.level].name,
    unit: held.unit,
    authors: held.authors,
    who: SETTINGS_WORDS.who(held.unit),
    whoParts: whoParts(held.unit),
    history: rows,
  };
}
