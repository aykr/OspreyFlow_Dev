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
 * `search/addFromListApi.ts`), for the batch and add-by-list pages' words (`server/views/batchWords.ts`, slice GG2f2), bundled with the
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
 * For the live graph's inspector (`server/views/inspectorWords.ts`; slice GG3d1): the panel's one view model
 * (`packages/glass-shared/src/inspector/inspectorView.ts`), which the page's module draws too, so the server's drawing and the module's
 * hold the same words. The parts the server reads are declared; `test/govuk/inspector.test.ts` holds each to the package's own type.
 */
export type InspectorAnswer<T> = { kind: "ok"; body: T } | { kind: "not-found" } | { kind: "refused" } | { kind: "unreadable" } | { kind: "waiting" };
export interface InspectorFact {
  term: string;
  value: string;
}
export interface InspectorItem {
  text: string;
  lines: string[];
  link?: { href: string; words: string; name: string };
  links?: { href: string; words: string; name: string }[];
}
export interface InspectorForm {
  id: "add-note" | "change-note" | "remove-note";
  title: string;
  action: string;
  hidden: { name: string; value: string }[];
  textarea?: { name: string; id: string; label: string; hint: string; value: string };
  says: string[];
  error?: string;
  submit: string;
  cancel?: { href: string; words: string };
}
export interface InspectorAction {
  kind: "events" | "contacts" | "change-link";
  words: string;
  href: string;
  offset?: number;
  edgeType?: string;
  limit?: number;
}
export interface InspectorPart {
  id: "details" | "links" | "contacts" | "history" | "events" | "notes" | "risk" | "left-out";
  title: string;
  facts: InspectorFact[];
  says: string[];
  items: InspectorItem[];
  actions: InspectorAction[];
  groups: { title: string; says: string[]; items: InspectorItem[]; actions: InspectorAction[] }[];
  forms: InspectorForm[];
}
export interface InspectorView {
  heading: string;
  parts: InspectorPart[];
}
export interface InspectorPlace {
  caseId: string;
  window?: { from: string; to: string };
}
export type InspectorSnapshot = {
  type: string;
  properties: Record<string, unknown>;
  interval: { valid_from: string; valid_to: string | null } | null;
  occurrences: number;
  // The generated `Handling`, written out as `TrendFigures` is above.
  handling?: {
    classification: string;
    handling_code: string;
    action_code?: string | null;
    sanitisation_code?: string | null;
    originator: string;
    owning_unit: string;
    review_date?: string | null;
    legal_basis?: string | null;
    [k: string]: unknown;
  };
};
export type InspectorHistory = {
  changes: { id: string; investigation_id: string; edge_id: string; previous_edge_id: string; changed_by: string; changed_at: string; reason: string; before: InspectorSnapshot; after: InspectorSnapshot }[];
  truncated: boolean;
};
export type InspectorEventPage = { total: number; offset: number; limit: number; events: { event_id: string; edge_type: string; occurred_at: string; properties: Record<string, unknown> }[] };
export type InspectorNote = { id: string; body: string; created_at: string; edited_at: string | null; mine: boolean };
export interface NotesWrite {
  may: boolean;
  editing?: string;
  editingKept?: boolean;
  removing?: string;
  kept?: string;
  error?: string;
  said?: string;
}
/** GG3d2: a note's write, in words (`packages/glass-shared/src/inspector/inspectorWrite.ts`). */
export const NOTE_WORDS: { readonly added: string; readonly changed: string; readonly removed: string; readonly notYours: string };
export type NoteRefusal = { kind: "invalid"; says: string } | { kind: "not-yours"; says: string } | { kind: "not-found" } | { kind: "refused" } | { kind: "failed" };
export function noteRefusalOf(status: number, json: unknown): NoteRefusal;
export type InspectorContacts = { contacts: { node: { type: string; properties: Record<string, unknown> }; shared: number }[]; total: number };
export const CONTACTS_FIRST: number;
export const CONTACTS_MAX: number;
export const INSPECTOR_WORDS: { readonly panel: string; readonly nothing: string };
export function inspectorAnswerOf<T>(status: number, json: unknown, parse: (body: unknown) => T | undefined): InspectorAnswer<T>;
export function linkHistoryOf(body: unknown): InspectorHistory | undefined;
export function linkEventsOf(body: unknown): InspectorEventPage | undefined;
export function linkNotesOf(body: unknown): InspectorNote[] | undefined;
export function sharedContactsOf(body: unknown): InspectorContacts | undefined;
export function linkInspection(input: {
  place: InspectorPlace;
  linkId: string;
  noun: "emails" | "messages" | "events";
  history: InspectorAnswer<InspectorHistory>;
  events: InspectorAnswer<InspectorEventPage>;
  notes: InspectorAnswer<InspectorNote[]>;
  notesWrite?: NotesWrite;
}): InspectorView;
export function nodeInspection(input: {
  place: InspectorPlace;
  nodeId: string;
  asks: readonly { edgeType: string; limit: number; answer: InspectorAnswer<InspectorContacts> }[];
  risk?: { may: boolean } | { unread: true };
}): InspectorView;
export function eventsNounOfPage(page: InspectorEventPage): "emails" | "messages" | "events";
