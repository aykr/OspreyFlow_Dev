/**
 * What the compiled service's build is told `@ospreyflow/glass-shared` exports, for the two files that import it
 * (`server/views/helpWords.ts`, slice GR2a; `server/views/packTrendsWords.ts`, slice GR4a). `tsconfig.build.json` maps the package's name to this file, so that `tsc` checks the
 * server against these types and never reads the shared package's own source (its relative imports are written for a bundler, and
 * it uses the browser's types, which this service's build does not have). The package's real source is what runs: `apps/pages/scripts/build.mjs`
 * bundles each of the two with it after `tsc`, so the compiled service imports no workspace package at run time.
 *
 * Only what the service uses is declared. The root `npm run typecheck` reads the real package, not this file, and
 * `test/govuk/help.test.ts` and `test/govuk/pack-trends.test.ts` hold each declaration below to the package's own type (a type-level check that fails the
 * typecheck when `roles.ts` changes a shape this file still says is the old one).
 */
export type PlaceKey = "glass" | "ingest" | "rules" | "admin";

export const HELP_TITLE: string;
export const PLACE_WORDS: Readonly<Record<PlaceKey, { readonly name: string; readonly says: string }>>;
export const ROLE_WORDS: Readonly<Record<string, { name: string; says: string; places: PlaceKey[] }>>;
export const LEVEL_WORDS: Readonly<Record<"viewer" | "editor" | "author", { readonly name: string; readonly says: string }>>;
export const TEAM_WORDS: {
  readonly team: string;
  readonly lead: string;
  readonly authors: string;
  readonly through: (team: string) => string;
};
export const RIGHT_WORDS: Readonly<Partial<Record<string, string>>>;
export function rightName(right: string): string;
export function rightSays(right: string): string;

/** The shared package's words for a pack and a trend (`packages/glass-shared/src/reports/packText.ts`), for another server file
 * that imports the package (`server/views/packTrendsWords.ts`: trends shown together, slice GR4a), bundled with it as `helpWords.ts` is. */
// The generated `TrendFigures` (`packages/schemas/generated/TrendFigures.ts`), written out here rather than imported: an import would put
// that source file into this build's program and `tsc` would write it out beside itself. `test/govuk/pack-trends.test.ts` holds this
// shape to the package's own, both ways (but for the two lists the page never reads), so a field the schema adds, drops or changes fails
// `npm run typecheck`.
export type TrendFigures = {
  definition: {
    title: string;
    source?: "events" | "alerts";
    // The two bounded lists the page never reads, as the empty list each may be (their own types are tuples up to 12 and 5 long).
    event_types?: [];
    measure?: "count" | "sum";
    measure_field?: string | null;
    interval?: "week" | "month";
    weeks?: number;
    group_by?: string | null;
    filters?: [];
    [k: string]: unknown;
  };
  result: {
    interval: "week" | "month";
    measure: "count" | "sum";
    points: { period_start: string; series?: string | null; value: number; [k: string]: unknown }[];
    series?: string[];
    total: number;
    events: number;
    unvalued?: number;
    classifications?: string[];
    handlings?: { classification: string; handling_code: string; owning_unit: string; originator: string; [k: string]: unknown }[];
    [k: string]: unknown;
  };
  as_of: string;
  window_start: string;
  marking?: string | null;
  [k: string]: unknown;
};
export const WITHHELD_ITEMS_SENTENCE: string;

/*
 * The marking order (slice F2): `packages/glass-shared/src/marking/highestMarking.ts`, moved out of the React strip's file, for the
 * GOV.UK tree's marking strip (`tree-govuk/macros/marking.njk`; SB2 places it). `test/govuk/macros.test.ts` holds each to the package's
 * own type.
 */
export function highestMarking(classifications: readonly string[], order: readonly string[]): string;
export function screenMarking(classifications: readonly string[], order: readonly string[], floor: string | null): string;
export function formatDay(iso: string): string;
export function formatNumber(n: number): string;
export function periodKey(start: string): string;
export function periodsOf(figures: TrendFigures): string[];
export function trendSentence(figures: TrendFigures): string;

/*
 * For the cases page's words (`server/views/casesWords.ts`; slice GR1a): a level's name is `LEVEL_WORDS` above; a domain pack's label,
 * the core model's name and the case picker's untitled name are `packages/glass-shared/src/investigation/cases.ts`'s, and a moment is
 * written by `packages/glass-shared/src/time/utcStamp.ts`. `test/govuk/cases.test.ts` holds each to the package's own type.
 */
export type DomainPack = "fibo" | "niem" | "stix";
export const DOMAIN_PACKS: readonly { name: DomainPack; label: string }[];
export const POLE_LABEL: string;
export function domainLabels(domains: readonly DomainPack[]): string;
export function caseLabel(entry: { name: string; created_at: string }): string;
export function utcStampOf(iso: string): string;

// New case (slice GR1b): the untitled name the page sends in the route's place, and how a dataset is offered in a choice (its name
// alone; a composite says how many it joins). `test/govuk/cases-new.test.ts` holds both to the package's own types.
export const UNTITLED_CASE = "Untitled case";
export function datasetChoiceLabel(dataset: { id: string; name: string; owning_unit: string; kind?: "source" | "composite"; members?: string[] }): string;

/*
 * For the Ask & Chat page's words (`server/views/askWords.ts`; slice GA1a): a proposal's name and where it came from are
 * `packages/glass-shared/src/inspector/linkEventsApi.ts`'s, and a moment is `utcStampOf` above. `test/govuk/ask.test.ts` holds each to
 * the package's own type, both ways for the candidate.
 */
export interface EmailCandidate {
  id: string;
  document_id: string;
  entity_type: string;
  properties: Record<string, unknown>;
  confidence: number;
  status: "pending" | "accepted" | "rejected";
  model?: string;
  locator?: string;
  excerpt_hash?: string;
  node_id?: string | null;
}
export function candidateLabel(candidate: EmailCandidate): string;
export function candidateSource(candidate: EmailCandidate): string;

/*
 * For the search page's words (`server/views/searchWords.ts`; slice GG3a): an alert is named by its typology's words,
 * `packages/glass-shared/src/alerts/names.ts`'s. `test/govuk/search.test.ts` holds it to the package's own type.
 */
export const TYPOLOGY_LABELS: Record<string, string>;

/** The Ask page's question (slice GA1b; `server/views/askWords.ts`): the Glass's own bound on a call that waits for a model, and its
 * words when no answer came in it (`packages/glass-shared/src/models/modelDeadline.ts`). `test/govuk/ask-post.test.ts` holds each to
 * the package's own type. */
export const MODEL_DEADLINE_MS: number;
export const MODEL_DEADLINE_WORDS: string;

/*
 * For the saved view page's Matrix (`server/views/matrixWords.ts` and `server/views/savedViewWords.ts`; slices GG2b and GG2d): the
 * Matrix's rows (`packages/glass-shared/src/matrix/matrixRows.ts`) and the default label (`packages/glass-shared/src/canvas/defaultLabel.ts`),
 * moved to the package from the workspace. Only the parts the page reads of a node and a link are written here (the generated `Node` and
 * `Edge` would put the schemas' sources into this build's program); the page builds its rows from the view's lists, never a graph. `test/govuk/view-matrix.test.ts`
 * holds the row types, the sort, the page, the provenance words and the label to the package's own types.
 */
export type ProvenanceState = "asserted" | "inferred" | "unresolved";
export type SortDirection = "ascending" | "descending";
export interface MatrixNode {
  id: string;
  type: string;
  properties?: { [k: string]: unknown };
  provenance: { state: ProvenanceState };
  handling?: { classification: string } | null;
}
export interface MatrixEdge {
  id: string;
  type: string;
  source: string;
  target: string;
  provenance: { state: ProvenanceState };
  handling?: { classification: string } | null;
}
export interface EntityRow {
  id: string;
  name: string;
  type: string;
  marking: string | null;
  provenance: ProvenanceState;
  links: number;
  dimmed: boolean;
}
export interface LinkRow {
  id: string;
  type: string;
  from: string;
  fromId: string;
  to: string;
  toId: string;
  marking: string | null;
  provenance: ProvenanceState;
  dimmed: boolean;
  strength: number | null;
  rarity: number | null;
}
export interface Page<R> {
  rows: R[];
  page: number;
  pages: number;
  first: number;
  last: number;
  total: number;
}
export function entityRowsOf(nodes: readonly MatrixNode[], edges: readonly MatrixEdge[], label: (node: MatrixNode) => string): EntityRow[];
export function linkRowsOf(nodes: readonly MatrixNode[], edges: readonly MatrixEdge[], edgeTypes: readonly { name: string; label?: string | null }[], label: (node: MatrixNode) => string): LinkRow[];
export function sortRows<R extends { id: string }>(rows: readonly R[], key: keyof R & string, direction: SortDirection): R[];
export function pageOf<R>(rows: readonly R[], page: number, size?: number): Page<R>;
export function provenanceText(state: ProvenanceState): string;
export function namedLabel(node: { type: string; properties?: { [k: string]: unknown } }): string | null;

/** The cap's one sentence and the add-by-list counts (`packages/glass-shared/src/canvas/capSentence.ts`, slice GG2f1a;
 * `packages/glass-shared/src/search/addFromListApi.ts`), for the batch and add-by-list pages' words (`server/views/batchWords.ts`, slice GG2f2), bundled with the
 * package as `helpWords.ts` is. `test/govuk/batch-expansion.test.ts` holds these to the package's own types. */
export interface CapFigure {
  cap_kind?: string;
  cap: number;
  would_be: number;
}
export function capSentence(refused: CapFigure): string;
export interface IdentifierCounts {
  read: number;
  found: number;
  matched_nothing: number;
  repeated: number;
  undecided?: number;
  records?: number;
}
export function countSentence(counts: IdentifierCounts): string;

/*
 * For *Save a smaller view* (`server/viewOverCap.ts`; slice GG2f3): the body `POST …/views` takes, in the route's own names, from
 * `packages/glass-shared/src/views/viewsApi.ts`, so the page sends the filter as the workspace does. `test/govuk/view-over-cap.test.ts`
 * holds the body sent to the fixture's refusals.
 */
export interface ViewToSave {
  name: string;
  nodeIds?: string[];
  filter?: { entityTypes?: string[]; validFrom?: string; validTo?: string };
  layout?: Record<string, { x: number; y: number }>;
  window?: { validFrom: string; validTo: string | null } | null;
  threshold?: number | null;
}
export function viewBody(view: ViewToSave): Record<string, unknown>;

/*
 * For the timeline page (`server/timeline.ts` and `server/views/timelineWords.ts`; slice GG3c): where a case's events are when it holds
 * none, as the fixed words and each case named (`packages/glass-shared/src/analytics/eventsElsewhere.ts`). The route's `CaseEvents` is
 * written out here, not imported, as `TrendFigures` above is. `test/govuk/timeline.test.ts` holds both to the package's own types.
 */
export type EventsElsewhereParts = { lead: string; cases: { investigation_id: string; name: string; after: string }[] };
export function eventsElsewhereParts(found: { has_events: boolean; held_by?: { investigation_id: string; name?: string | null }[] } | null): EventsElsewhereParts | null;

/*
 * The invite's offer (slice AD3d): `packages/glass-shared/src/admin/roleOffer.ts`, moved out of the React `admin/sections/People.tsx`,
 * and `admin/inviter.ts`'s two functions. `test/govuk/admin-people-invite.test.ts` holds each to the package's own type.
 */
export const ROLES: { id: string; label: string }[];
/** The Super user preset (slice AD3e1): three roles given together, never one. */
export const SUPER_USER: string[];
export const WITHHELD_RULE: string;
export interface RoleOfferContext {
  custom: readonly { id: string; rights: readonly string[] }[];
  builtIn: Record<string, readonly string[]>;
  giver?: ReadonlySet<string> | null;
}
export function withheldRights(roles: Iterable<string>, held: Iterable<string>, ctx: RoleOfferContext): string[];
export function withheldWords(label: string, rights: string[]): string;
export interface Inviter {
  clearance: string;
  codes: string[];
}
export function givableLevels(levels: string[], inviter: Inviter): string[];
export function givableCodes(codes: string[], inviter: Inviter): string[];

/*
 * A person's account in words (slice AD3e2): `packages/glass-shared/src/admin/personWords.ts`, moved out of the React
 * `admin/sections/People.tsx`. `test/govuk/admin-person-lifecycle.test.ts` holds each to the package's own type.
 */
export function removalWords(person: { name?: string | null; username: string }): string;
export function clearsMarking(levels: string[], clearance: string | null | undefined, marking: string): boolean;

/*
 * Admin › Roles (slice AD3f1): the administration rights only their holder may give (`admin/roleOffer.ts`) and the rights grouped by the
 * places they work in (`admin/roleGroups.ts`, moved out of the React `admin/sections/Roles.tsx`). `test/govuk/admin-roles.test.ts`
 * holds each to the package's own type.
 */
export const ADMINISTRATION_RIGHTS: readonly string[];
export function groupsFor(all: string[]): { label: string; rights: string[] }[];

// The sign-in refusals said in words (slice SI2): `packages/glass-shared/src/auth/refusals.ts`, for every page's Conduit 401.
// `test/govuk/session-words.test.ts` holds each to the package's own type.
export const CONDUIT_DISABLED_DETAIL: string;
export const DISABLED_ACCOUNT_WORDS: string;
export const ACTIONABLE_REFUSALS: readonly string[];
export function isDisabledAnswer(status: number, body: unknown): boolean;
export function actionableAnswerWords(status: number, body: unknown): string | null;
// The GOV.UK frame (slice GF2): whether the service's own public host is on gov.uk, the one thing the crown is decided by.
// `test/govuk/frame.test.ts` holds it to the package's own type.
export function isGovUkHost(hostname: string): boolean;
// The places (slice HM2): the shared table the React switcher reads, `packages/glass-shared/src/shell/places.ts`, for the GOV.UK
// header's navigation and the context banner. `test/govuk/frame-places.test.ts` holds each to the package's own type.
export type PlaceId = PlaceKey;
export const PLACE_NAME: Record<PlaceId, string>;
export const YOU_ARE_IN: Record<PlaceId, string>;
export function placesFor(rights: ReadonlySet<string> | null): PlaceId[];
// Home (slice HM1): the React Home's reads and summary, `packages/glass-shared/src/home/homeData.ts`, and the cards' words.
// `test/govuk/home.test.ts` holds each to the package's own type.
export const HOME_CARD_WORDS: Record<PlaceId, { who: string; what: string }>;
export interface HomeSummaryFact {
  tone: "ok" | "warn" | "error" | "info";
  text: string;
}
export interface HomeSummary {
  glass: HomeSummaryFact[];
  rules: HomeSummaryFact[];
  studio: HomeSummaryFact[];
  admin: HomeSummaryFact[];
  recent: { id: string; name: string; level: string; entities: number | null; created: string }[];
}
export interface HomeInputs {
  now: Date;
  cases: unknown[] | "unreadable";
}
export function loadHome(args: { apiBaseUrl: string; bearerToken: string; rights: ReadonlySet<string>; me: string; lastCaseId: string | null; now?: Date; fetcher?: typeof fetch }): Promise<HomeInputs>;
export function summariseHome(input: HomeInputs): HomeSummary;
export function whenLabel(iso: string, now: Date): string;
// Needs your attention on Home (slice NY1): the React control's words, `packages/glass-shared/src/admin/needsYou/needsYouApi.ts`.
export const NEEDS_YOU_WORDS: { proposals: (n: number, dataset: string) => string; moreNotices: (n: number) => string };
// Welcome's keys on Help (slice WL1): `packages/glass-shared/src/welcome/statement.ts`, and the guide's words (`packages/glass-shared/src/home/guides.ts`).
export const CANVAS_KEYS: readonly (readonly [string, string])[];
export const CANVAS_KEYS_HEADING: string;
export const GUIDE_FOR_PLACE: Partial<Record<PlaceId, { id: string; words: string }>>;
