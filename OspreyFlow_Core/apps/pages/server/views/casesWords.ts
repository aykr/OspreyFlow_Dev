/**
 * The cases page's words and the views it is drawn from (slices GR1a and GR1e; New case, slice GR1b; ADR-152 decisions 5, 6 and 12;
 * FUNCTIONS row `cases-and-views`; scenario CS). Nothing here is a call or an access rule: a word, a function from what the Conduit
 * answered to what the template draws, or, for New case, from what the form posted to the body the Conduit is sent.
 *
 * What the page says of a level, a domain pack, an untitled case and a moment is the shared package's (`packages/glass-shared`): the
 * Help page's level names, the Studio's pack labels, the case picker's untitled name and its way of writing a moment, imported and never
 * written again here. `apps/pages/scripts/build.mjs` bundles this file with the package, as it does `helpWords.ts`.
 *
 * **The strict reader.** A body is read field by field against the route's model: `InvestigationListing` (`services/api/app.py`),
 * `Investigation` (`services/api/investigations.py`), `CaseBrief`, `BriefRequirement` and `BriefAttachment`
 * (`services/api/case_brief.py`) and `HistoryStepSummary` (`services/api/history.py`, GR1e). Every field the route sends (`REQUIRED`) must be there, of its type; a body missing one, or with one of
 * another shape, is not a view (`undefined`), said as "could not be read", never as a zero, an empty list or an empty brief (rule 2).
 * **The field census.** `CENSUS` names, for each model, the fields the page draws and the fields it leaves out; Scenario CS's "Left out,
 * by field name" sentence names the same, and `tests/glass_trees/test_govuk_cases_scenario.py` holds both to the models' own fields.
 *
 * The views keep every case, every requirement and every step the Conduit sent, in the order it sent them: nothing here removes, cuts, sorts or
 * counts (decision 5; rule 3 stays with the Conduit and its adapters, and the brief's route already leaves out an attachment the reader
 * may not read). Plain words, British English.
 *
 * **New case** (the owner's rulings of 26 November 2026): `GET /v1/datasets` is read as strictly (`datasetsOf`, `NEW_CASE_CENSUS`), every
 * dataset sent is offered, in the order sent, and what a new case sends (`createCaseBody`) is `CREATE_FIELDS`, built one at a time
 * from the form: nothing else of the post goes on, its anti-forgery token least of all.
 */
import { DOMAIN_PACKS, LEVEL_WORDS, POLE_LABEL, UNTITLED_CASE, caseLabel, datasetChoiceLabel, domainLabels, utcStampOf } from "@ospreyflow/glass-shared";
import type { DomainPack } from "@ospreyflow/glass-shared";

/** The case picker's way of writing a moment, for the saved views' words too (`caseViewsWords.ts`, slice GR1d): this file is the one
 * the build bundles with the shared package, so the views' words reach it through here and are not bundled again. */
export { utcStampOf };

export const CASES_WORDS = {
  listTitle: "Your cases",
  lede: "The cases you hold a level on. Open a case to work on it: its name opens its graph.",
  // R121: for a reader whose cases open on their reports.
  ledeReports: "The cases you hold a level on. Open a case to read its reports: its name opens them.",
  // Beside each case's name (R54): its own page, with its brief, history, saved views and settings. Its case is said to a screen reader.
  aboutLink: "About this case",
  // REQ-064 (slice C3): beside the name of the case the person last opened.
  lastOpened: "You last opened this case",
  caption: "Your cases",
  // The last column holds each case's About this case (R54), its own page: the name opens its graph.
  columns: ["Case", "Your level", "Domains", "Datasets", "Made", "Details"],
  closed: "You closed this case's tab",
  noCases: "You have no cases to show.",
  /** The context bar's search of your cases (0.7.5 group 4, the owner's ruling (a)): what the Conduit's filter kept, and the way back. */
  searched: (kept: number, words: string): string =>
    kept === 0 ? `None of your cases has “${words}” in its name.` : `${kept} ${kept === 1 ? "case has" : "cases have"} “${words}” in ${kept === 1 ? "its" : "their"} name.`,
  showAll: "Show all your cases",
  // An empty list is said as none shown, never as "none": the route sends no dataset to a reader holding no right (ADR-099
  // Amendment 11, `services/api/datasets.py`), so the page cannot tell a case that reads none from one whose datasets are withheld.
  noDatasets: "None shown",
  about: "About this case",
  level: "Your level",
  domains: "Domains",
  datasets: "Datasets",
  made: "Made",
  brief: "Brief",
  priority: "Priority information requirement",
  noPriority: "No priority information requirement is set.",
  requirements: "Information requirements",
  noRequirements: "No information requirements yet.",
  noBrief: "This case has no brief yet.",
  open: "Open",
  answered: "Answered",
  answeredOn: (when: string): string => `Answered on ${when}`,
  attached: "Attached to it",
  contentsTitle: "Contents",
  // The case page's parts, in order: each an address on the page (its heading's id) and the words of its link.
  // The page is titled About this case (R54), so the section of its facts is named for what it holds.
  facts: "Case details",
  contents: [
    { href: "#about", text: "Case details" },
    { href: "#parts", text: "What you can do in this case" },
    { href: "#brief", text: "Brief" },
    { href: "#history", text: "History" },
    { href: "#saved-views", text: "Saved views" },
  ],
  history: "History",
  historyLede: "This page only shows the steps. It restores none.",
  historyCaption: "Changes to this case, in the order the case records them",
  historyColumns: ["Step", "When", "Restore"],
  canRestore: "Can be restored",
  cannotRestore: "Cannot be restored",
  noHistory: "Nothing has changed in this case yet.",
  kinds: { trend: "A saved trend", pattern: "A saved pattern", assessment: "An assessment", view: "A canvas view" },
  unreadableList: "Your cases could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  unreadableCase: "This case could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  // The case's drawing boards (slice GG4a; scenario BD): a link to the boards page, which reads the boards' own route.
  boards: "Whiteboards in this case",
  // The case's timeline (slice GG3c; scenario TL): a link to the timeline page, which reads the case's own counts.
  timeline: "The case's timeline",
  // The case's settings and access (slice GR1f1): a link with the case's facts, after its boards.
  settings: "Settings and access",
  // Changing the brief (slice GR1g1): a link under the brief, for the case's Author, to the brief's own page in the case's query.
  changeBrief: "Change the brief",
  // The case's assessment (slice AE1; scenario AS): a link to the assessment page, which reads the assessment's own routes.
  assessment: "The case's assessment",
  // The case's Explore figures and Find connections (slice GG4g; scenario EX): a link to each page.
  explore: "Explore the case's data",
  connections: "Find connections",
  toCases: "Back to your cases",
  back: "Back to Home",
  // New case (slice GR1b). The two refusals, "You cannot make cases", the banner and the data question's two choices are the owner's
  // ruled words (26 November 2026) and `spec/02`'s.
  newCase: "New case",
  rightsUnread: "Whether you can make cases could not be read just now, so New case is not offered.",
  // The review's M1 (R54): About this case reads the case's brief, which needs the right to investigate; it is offered only to a holder
  // of the right, and a reader without it is told which right (REQ-044). Said in the list and in the case bar alike.
  aboutNeedsRight: "About this case needs the right to investigate, which your account does not hold. Ask an administrator to give it to you.",
  aboutUnread: "Whether you may read About this case could not be read just now, so it is not offered.",
  cannot: "You cannot make cases",
  caseName: "Case name",
  caseNameHint: `Left empty, the case is called ${UNTITLED_CASE}.`,
  // R86 (the owner's ruling, 5 December 2026): a new case reads one existing dataset of the person's unit, and never makes one: new
  // datasets come only through Load data.
  dataQuestion: "Which dataset does this case read?",
  datasetHint: "One of your unit's datasets. The case reads this dataset only; its Author can change it later.",
  unitOf: (unit: string): string => `Unit: ${unit}`,
  noDatasetToRead: "Your unit has no dataset yet. A data engineer loads data in Load data; then you can start a case on it.",
  domainsLegend: "Domain models",
  // Said when the form is drawn with no box ticked, and true whatever is ticked afterwards: there is no script to take it away.
  noneTicked: `With no box ticked: ${POLE_LABEL}`,
  createButton: "Create case",
  errorTitle: "There is a problem",
  errorPrefix: "Error:",
  chooseDataset: "Choose the dataset this case reads",
  datasetRefused: "That dataset cannot be used for a new case",
  formUnreadable: "The new case form could not be read just now. Nothing has changed. Try again in a few minutes.",
  notMadeTitle: "The case was not made",
  // The owner's ruling: a lost or failed answer says nothing was made. The list of cases is linked under it.
  notMade: "The case could not be made just now. Nothing was made. Try again in a few minutes.",
  bannerTitle: "Success",
  caseMade: "Case made.",
} as const;

/** The address of the New case form, and where it posts (one page is one row in a tree: `pages.ts`). */
export const NEW_CASE_HREF = "/cases?new=1";
/** The right that offers *New case*: `Right.CREATE_CASE`, which the create's route asks for. */
export const CREATE_CASE = "create_case";
/** The code of the create's one dataset refusal, which carries no detail (`_dataset_refused_handler`). */
export const DATASET_REFUSED = "dataset_refused";
/** The fields of `CreateInvestigationInput` the page sends: `createCaseBody` sends no other. */
export const CREATE_FIELDS = ["name", "dataset_ids", "domains"] as const;

/** `Dataset` as the new case form reads it: the fields it draws (the id as a radio's value only) and those it leaves out. */
export const NEW_CASE_CENSUS = {
  Dataset: { drawn: ["id", "name", "kind", "members", "owning_unit"], left: ["created_at", "created_by", "egress", "layer_of", "highest_marking", "promotion_policy"] },
} as const;

/** Each model the page reads: the fields it draws and the fields it leaves out (Scenario CS names the same). */
export const CENSUS = {
  InvestigationListing: { drawn: ["id", "name", "level", "created_at", "domains", "tab_hidden", "datasets"], left: ["created_by", "dataset_ids"] },
  Investigation: { drawn: ["name", "created_at", "domains"], left: ["id", "created_by", "owning_unit", "domains_chosen"] },
  CaseBrief: { drawn: ["priority", "requirements"], left: [] },
  BriefRequirement: { drawn: ["text", "status", "answered_at", "attachments"], left: ["id"] },
  BriefAttachment: { drawn: ["kind"], left: ["id", "title"] },
  HistoryStepSummary: { drawn: ["label", "created_at", "restorable"], left: ["id"] },
} as const;

/** A field of a model that is never on the wire (`exclude=True`): the reader does not ask for it. */
export const NOT_SENT: readonly string[] = ["domains_chosen"];

type Model = keyof typeof CENSUS;

/** Every field each model sends: the strict reader asks for each one. */
export const REQUIRED = Object.fromEntries(
  Object.entries(CENSUS).map(([model, { drawn, left }]) => [model, [...drawn, ...left].filter((field) => !NOT_SENT.includes(field))]),
) as Record<Model, string[]>;

// The values each closed field may take: the models' own (`AccessLevel`, `DomainPack`, `RequirementStatus`, `AttachmentKind`), which
// `tests/glass_trees/test_govuk_cases_scenario.py` holds these lists to, so a value added to a model fails that test, not a reader's page.
export const LEVELS = ["viewer", "editor", "author"] as const;
export const PACKS: readonly string[] = ["fibo", "niem", "stix"];
export const STATUSES = ["open", "answered"] as const;
export const KINDS = ["trend", "pattern", "assessment", "view"] as const;
// The labels `GET /history` can send: `history_labels.py`'s fixed labels and `Changed`, which the route sends for any stored label that is
// not one of them. The page draws a label as sent and never in words of its own; a label outside this list is a body it does not draw
// from (could not be read). The scenario test holds this list to that file.
export const HISTORY_LABELS: readonly string[] = ["Seeded", "Expanded", "Showed links among the view", "Removed", "Ran a starter question", "Showed two who share contacts", "Opened from an alert", "Showed an ownership structure", "Opened an alert", "Edited the brief", "Edited the purpose or questions", "Changed"];
export const DATASET_KINDS = ["source", "composite", "analyst_layer", "drawn"] as const;

type Level = (typeof LEVELS)[number];
type Kind = (typeof KINDS)[number];

export interface CaseRow {
  href: string;
  name: string;
  closed: boolean;
  level: string;
  domains: string;
  datasets: string[];
  made: string;
}

export type ListView = { kind: "empty" } | { kind: "table"; rows: CaseRow[] };

export interface RequirementRow {
  /** Its id, for the brief's forms alone (slice GR1g1): a hidden field's value or an address's, never words. */
  id: string;
  /** Its status as sent, for the brief's status form (slice GR1g1). */
  answeredNow: boolean;
  text: string;
  status: string;
  answered: string | undefined;
  attachments: string[];
}

export type BriefView = { kind: "none" } | { kind: "brief"; priority: string | undefined; requirements: RequirementRow[] };

export interface StepRow {
  label: string;
  when: string;
  restore: string;
}

export type HistoryView = { kind: "none" } | { kind: "steps"; rows: StepRow[] };

export interface CaseView {
  kind: "case";
  name: string;
  level: string;
  domains: string;
  datasets: string[];
  made: string;
  brief: BriefView;
  history: HistoryView;
  /** The address of the case's drawing boards. */
  boards: string;
  /** The address of the case's timeline (slice GG3c). */
  timeline: string;
  /** The address of the case's settings and access (slice GR1f1). */
  settings: string;
  /** The address of the case's assessment (slice AE1). */
  assessment: string;
  /** The address of the brief's own page, for the case's Author (slice GR1g1); none for anyone else. */
  changeBrief: string | undefined;
  /** The addresses of the case's Explore figures and Find connections (slice GG4g). */
  explore: string;
  connections: string;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && (value as unknown[]).every(isText);
const isPacks = (value: unknown): value is DomainPack[] => isTexts(value) && value.every((pack) => PACKS.includes(pack));
const isLevel = (value: unknown): value is Level => LEVELS.some((level) => level === value);
const isLabel = (value: unknown): value is string => HISTORY_LABELS.some((label) => label === value);
/** A moment the page can write: a time `utcStampOf` would draw as given is a body the page does not draw from. */
const isTime = (value: unknown): value is string => isText(value) && !Number.isNaN(new Date(value).getTime());

// No separate presence check: each field is checked for its type below, and `undefined` is no field's type (`answered_at` is a time or
// `null`), so a missing field is refused by the same check as a wrong one. A presence check beside it was planted out and nothing went
// red: it could not fail on its own, so it is not here (rule 15). `test/govuk/cases.test.ts` CS10 removes each field of `REQUIRED` in turn.

/** The address of a case's page: one page with the case in its query (a page's path is a plain path: `pages.ts`). */
export const caseHref = (id: string): string => `/cases?case=${encodeURIComponent(id)}`;
/** Where a case is opened (the owner's ruling R54, as in 0.7.0): its graph. The case's own page, `caseHref`, is About this case. */
export const caseGraphHref = (id: string): string => `/cases/graph?case=${encodeURIComponent(id)}`;

/** The owner's R121 (6 December 2026): a case opens on its reports for a reader who may read reports but not investigate (a Reports
 * viewer: the graph asks investigate, R103). Rights that cannot be read (`null`), or any other reader: the graph, as R54 has it. */
export function opensOnReports(rights: ReadonlySet<string> | null | undefined): boolean {
  return rights !== null && rights !== undefined && !rights.has("investigate") && rights.has("read_reports");
}

/** Where opening a case goes for a reader with these rights: its reports (R121), else its graph (R54). */
export const caseOpenHref = (id: string, rights: ReadonlySet<string> | null | undefined): string =>
  opensOnReports(rights) ? `/reports?case=${encodeURIComponent(id)}` : caseGraphHref(id);
/** The address of a case's drawing boards (slice GG4a): the boards page, under the cases page, in the same query form. */
export const caseBoardsHref = (id: string): string => `/cases/boards?case=${encodeURIComponent(id)}`;
/** The address of a case's timeline (slice GG3c): the timeline page, under the cases page, in the same query form. */
export const caseTimelineHref = (id: string): string => `/cases/timeline?case=${encodeURIComponent(id)}`;
/** The address of a case's settings and access (slice GR1f1): a page of the case's own row, in the query, as New case's `?new=1`. */
export const caseSettingsHref = (id: string): string => `${caseHref(id)}&settings=1`;
/** The address of a case's brief page (slice GR1g1): the case's own row, in the query, as its settings' `&settings=1`. */
export const caseBriefHref = (id: string): string => `${caseHref(id)}&brief=1`;
/** The address of a case's assessment (slice AE1): the assessment page, under the cases page, in the same query form. */
export const caseAssessmentHref = (id: string): string => `/cases/assessment?case=${encodeURIComponent(id)}`;
/** The addresses of a case's Explore figures and Find connections (slice GG4g), in the same query form. */
export const caseExploreHref = (id: string): string => `/cases/explore?case=${encodeURIComponent(id)}`;
export const caseConnectionsHref = (id: string): string => `/cases/connections?case=${encodeURIComponent(id)}`;

/** One row of `GET /v1/investigations`, read strictly; `undefined` when it is not one. */
function listingOf(row: unknown):
  | { id: string; name: string; level: Level; created_at: string; domains: DomainPack[]; tab_hidden: boolean; datasets: string[] }
  | undefined {
  if (!isObject(row)) return undefined;
  const { id, name, level, created_at, created_by, domains, tab_hidden, datasets, dataset_ids } = row;
  if (!isText(id) || !isText(name) || !isLevel(level) || !isTime(created_at) || !isText(created_by)) return undefined;
  if (!isPacks(domains) || typeof tab_hidden !== "boolean" || !isTexts(datasets) || !isTexts(dataset_ids)) return undefined;
  return { id, name, level, created_at, domains, tab_hidden, datasets };
}

/** `GET /v1/investigations` as rows, every one in the order sent; `undefined` when it is not a list of listings. The settings page
 * (`caseSettingsWords.ts`, slice GR1f1) reads the reader's level on a case through it, as the case's page does. */
export function listingsOf(body: unknown): NonNullable<ReturnType<typeof listingOf>>[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const rows: NonNullable<ReturnType<typeof listingOf>>[] = [];
  for (const row of body as unknown[]) {
    const read = listingOf(row);
    if (read === undefined) return undefined;
    rows.push(read);
  }
  return rows;
}

/** The list page's view, or `undefined` when the body is not the route's (said as a failure). */
export function listView(body: unknown, rights: ReadonlySet<string> | null = null): ListView | undefined {
  const listings = listingsOf(body);
  if (listings === undefined) return undefined;
  if (listings.length === 0) return { kind: "empty" };
  return {
    kind: "table",
    rows: listings.map((row) => ({
      href: caseOpenHref(row.id, rights),
      aboutHref: caseHref(row.id),
      name: caseLabel(row),
      closed: row.tab_hidden,
      level: LEVEL_WORDS[row.level].name,
      domains: domainLabels(row.domains),
      datasets: row.datasets,
      made: utcStampOf(row.created_at),
    })),
  };
}

function attachmentOf(body: unknown): Kind | undefined {
  if (!isObject(body)) return undefined;
  const { kind, id, title } = body;
  if (!KINDS.some((known) => known === kind) || !isText(id) || !isText(title)) return undefined;
  return kind as Kind;
}

function requirementOf(body: unknown): RequirementRow | undefined {
  if (!isObject(body)) return undefined;
  const { id, text, status, answered_at, attachments } = body;
  if (!isText(id) || !isText(text) || !STATUSES.some((known) => known === status)) return undefined;
  if (!(answered_at === null || isTime(answered_at)) || !Array.isArray(attachments)) return undefined;
  const kinds: string[] = [];
  for (const attachment of attachments as unknown[]) {
    const kind = attachmentOf(attachment);
    if (kind === undefined) return undefined;
    kinds.push(CASES_WORDS.kinds[kind]);
  }
  return {
    id,
    answeredNow: status === "answered",
    text,
    status: status === "answered" ? CASES_WORDS.answered : CASES_WORDS.open,
    answered: answered_at === null ? undefined : CASES_WORDS.answeredOn(utcStampOf(answered_at)),
    attachments: kinds,
  };
}

/** The brief (`CaseBrief`), read strictly: the case's page's reader, and the brief page's (slice GR1g1). */
export function briefOf(body: unknown): BriefView | undefined {
  if (!isObject(body)) return undefined;
  const { priority, requirements } = body;
  if (!isText(priority) || !Array.isArray(requirements)) return undefined;
  const rows: RequirementRow[] = [];
  for (const requirement of requirements as unknown[]) {
    const read = requirementOf(requirement);
    if (read === undefined) return undefined;
    rows.push(read);
  }
  if (priority.trim() === "" && rows.length === 0) return { kind: "none" };
  return { kind: "brief", priority: priority.trim() === "" ? undefined : priority, requirements: rows };
}

/** One step of `GET /history` (`HistoryStepSummary`), read strictly. Whether it can be restored is the route's `restorable`, never the
 * page's guess from the label; a step without it is not read as the model's default. */
function stepOf(body: unknown): StepRow | undefined {
  if (!isObject(body)) return undefined;
  const { id, label, created_at, restorable } = body;
  if (!isText(id) || !isLabel(label) || !isTime(created_at) || typeof restorable !== "boolean") return undefined;
  return { label, when: utcStampOf(created_at), restore: restorable ? CASES_WORDS.canRestore : CASES_WORDS.cannotRestore };
}

/** `GET /history` as rows, every step in the order sent (the route's: `seq`, then the time); `undefined` when it is not a list of steps. */
function historyOf(body: unknown): HistoryView | undefined {
  if (!Array.isArray(body)) return undefined;
  const rows: StepRow[] = [];
  for (const step of body as unknown[]) {
    const read = stepOf(step);
    if (read === undefined) return undefined;
    rows.push(read);
  }
  return rows.length === 0 ? { kind: "none" } : { kind: "steps", rows };
}

/** `Investigation`, read strictly; `undefined` when the body is not one (the settings page reads its case through it too). */
export function investigationOf(body: unknown): { id: string; name: string; created_at: string; domains: DomainPack[] } | undefined {
  if (!isObject(body)) return undefined;
  const { id, name, created_at, created_by, owning_unit, domains } = body;
  if (!isText(id) || !isText(name) || !isTime(created_at) || !isText(created_by) || !isText(owning_unit) || !isPacks(domains)) return undefined;
  return { id, name, created_at, domains };
}

/**
 * One case's page (`caseId`, the address's), from its own read (`Investigation`), its brief (`CaseBrief`), its history
 * (`list[HistoryStepSummary]`) and the list (for the reader's level on it and the datasets it reads, which the case's own route does not
 * send); `undefined` when any is not the route's, or the list does not hold the case (it is never drawn without its level).
 */
export function caseView(caseId: string, investigation: unknown, brief: unknown, history: unknown, list: unknown): CaseView | undefined {
  const read = investigationOf(investigation);
  if (read === undefined) return undefined;
  const { name, created_at, domains } = read;
  const listings = listingsOf(list);
  const briefView = briefOf(brief);
  const historyView = historyOf(history);
  if (listings === undefined || briefView === undefined || historyView === undefined) return undefined;
  const listed = listings.find((row) => row.id === caseId);
  if (listed === undefined) return undefined;
  return {
    kind: "case",
    name: caseLabel({ name, created_at }),
    level: LEVEL_WORDS[listed.level].name,
    domains: domainLabels(domains),
    datasets: listed.datasets,
    made: utcStampOf(created_at),
    brief: briefView,
    history: historyView,
    boards: caseBoardsHref(caseId),
    timeline: caseTimelineHref(caseId),
    settings: caseSettingsHref(caseId),
    assessment: caseAssessmentHref(caseId),
    // An offer, not the control: the brief's routes ask for the right to share the case and the Author level whoever posts.
    changeBrief: listed.level === "author" ? caseBriefHref(caseId) : undefined,
    explore: caseExploreHref(caseId),
    connections: caseConnectionsHref(caseId),
  };
}

// ------------------------------------------------------------------------------------------------ New case (slice GR1b)

/** The id of the case a `201` says was made, from a body read as strictly as a case's own page reads it; `undefined` when it cannot be. */
export const madeCaseId = (body: unknown): string | undefined => investigationOf(body)?.id;

/** Whether `GET /v1/me/rights` offers *New case*; `undefined` when the body is not the route's (nothing is offered, and it is said). */
export function mayMakeCases(body: unknown): boolean | undefined {
  if (!isObject(body)) return undefined;
  const rights = body["rights"];
  return isTexts(rights) ? rights.includes(CREATE_CASE) : undefined;
}

/** Whether a 422's body is the create's one dataset refusal, as against a refusal of the body itself. */
export const isDatasetRefusal = (body: unknown): boolean => isObject(body) && body["error"] === DATASET_REFUSED;

export interface DatasetOption {
  value: string;
  label: string;
  /** The dataset's unit, said beside it (R89: every dataset shows its unit). */
  unit: string;
}

/** One row of `GET /v1/datasets`, read strictly, as a choice; `undefined` when it is not a `Dataset`. */
function datasetOptionOf(row: unknown): DatasetOption | undefined {
  if (!isObject(row)) return undefined;
  const { id, name, owning_unit, created_at, created_by, egress, kind, members, layer_of, highest_marking, promotion_policy } = row;
  if (!isText(id) || !isText(name) || !isText(owning_unit) || !isTime(created_at) || !isText(created_by) || !isText(egress)) return undefined;
  if (!DATASET_KINDS.some((known) => known === kind) || !isTexts(members) || !isText(promotion_policy)) return undefined;
  if (!(layer_of === null || isText(layer_of)) || !(highest_marking === null || isText(highest_marking))) return undefined;
  return { value: id, unit: owning_unit, label: datasetChoiceLabel({ id, name, owning_unit, kind: kind === "composite" ? "composite" : "source", members }) };
}

/** `GET /v1/datasets` as choices, every one in the order sent; `undefined` when it is not a list of datasets (never none). */
export function datasetsOf(body: unknown): DatasetOption[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const options: DatasetOption[] = [];
  for (const row of body as unknown[]) {
    const read = datasetOptionOf(row);
    if (read === undefined) return undefined;
    options.push(read);
  }
  return options;
}

/** What the form holds: as typed and chosen, so that a refused form is drawn again with it. */
export interface NewCaseFields {
  name: string;
  datasetId: string;
  domains: string[];
}

export const BLANK_FIELDS: NewCaseFields = { name: "", datasetId: "", domains: [] };

const typed = (value: unknown): string => (isText(value) ? value : "");

/** The posted form's fields; `undefined` when the dataset comes in a shape no post of the page's form sends (sent twice). */
export function newCaseFields(posted: unknown): NewCaseFields | undefined {
  if (!isObject(posted)) return undefined;
  const chosen = posted["dataset_id"];
  if (chosen !== undefined && !isText(chosen)) return undefined;
  const domains = posted["domains"];
  return {
    name: typed(posted["name"]),
    datasetId: typed(chosen),
    // A box ticked once arrives as a text, several as a list. What was ticked is sent as it came: the route refuses what is no pack.
    domains: isText(domains) ? [domains] : isTexts(domains) ? domains : [],
  };
}

/**
 * The body of `POST /v1/investigations`, from the form's fields: the case's name (left empty, the route's own default), the one dataset
 * chosen (`dataset_ids`; R86: never a new one), and the packs as ticked, an empty list included (a list, empty included, is a choice).
 */
export function createCaseBody(fields: NewCaseFields): Record<string, unknown> {
  return { name: fields.name.trim() || UNTITLED_CASE, dataset_ids: [fields.datasetId], domains: fields.domains };
}

export interface Choice {
  htmlId: string;
  value: string;
  label: string;
  checked: boolean;
  /** Said beside a dataset's radio, as its hint: its unit. */
  hint?: string;
}

export interface NewCaseView {
  kind: "new";
  action: string;
  name: string;
  datasets: Choice[];
  packs: Choice[];
  noneTicked: boolean;
  /** No dataset chosen (said by the page, nothing sent) or the route's dataset refusal, said against the choice. */
  error: { says: string; href: string } | undefined;
}

/** The New case form: blank, or drawn again with the person's words after no dataset was chosen (`problem` "none") or the route refused the
 * one chosen ("refused"). With no dataset to offer it has no radios and no button (the template says why). */
export function newCaseView(offered: DatasetOption[], fields: NewCaseFields, problem: "none" | "refused" | undefined): NewCaseView {
  // A radio's id is its place in the list, never the dataset's id: an id is on the page in a radio's value alone.
  const datasets = offered.map((option, index) => ({
    htmlId: `dataset-${index + 1}`,
    value: option.value,
    label: option.label,
    hint: CASES_WORDS.unitOf(option.unit),
    checked: option.value === fields.datasetId,
  }));
  const packs = DOMAIN_PACKS.map((pack) => ({ htmlId: `domains-${pack.name}`, value: pack.name, label: pack.label, checked: fields.domains.includes(pack.name) }));
  const says = problem === "none" ? CASES_WORDS.chooseDataset : problem === "refused" ? CASES_WORDS.datasetRefused : undefined;
  return {
    kind: "new",
    action: NEW_CASE_HREF,
    name: fields.name,
    datasets,
    packs,
    noneTicked: !packs.some((pack) => pack.checked),
    error: says === undefined ? undefined : { says, href: "#dataset-1" },
  };
}
