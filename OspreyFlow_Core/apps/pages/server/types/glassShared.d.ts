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
export function datasetLabel(id: string, name: string): string;
export const FROM_THE_DATASET: string;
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

/*
 * For the assessment page's export (`server/views/assessmentExport.ts`; slice AE2): the React panel's own builders of the subgraph's and
 * the report's files and its file name, moved unchanged to `packages/glass-shared/src/export/`, and the route's mark and manifest as the
 * package types them. `test/govuk/assessment-export.test.ts` holds each declaration to the package's own type.
 */
export interface ExportMark {
  osprey_mark: "OspreyFlow";
  investigation_id: string;
  exported_at: string;
  resolution_threshold: number;
  handling_level: string;
}
export interface ExportManifest {
  policy: "disclose" | "omit";
  withheld: boolean | null;
}
export interface ElementSnapshot {
  id: string;
  data?: Record<string, unknown>;
}
export interface SubgraphArtefact {
  mark: ExportMark;
  manifest: ExportManifest;
  nodes: Array<{ id: string; [key: string]: unknown }>;
  edges: Array<{ id: string; [key: string]: unknown }>;
}
export function buildSubgraphArtefact(nodes: readonly ElementSnapshot[], edges: readonly ElementSnapshot[], mark: ExportMark, manifest: ExportManifest): SubgraphArtefact;
export function serialiseSubgraphArtefact(artefact: SubgraphArtefact): string;
export type ArtefactKind = "chart" | "subgraph" | "report";
export function artefactFilename(kind: ArtefactKind, mark: Pick<ExportMark, "exported_at" | "investigation_id">): string;
export interface ReportArtefactInput {
  judgements: never[];
  gaps: never[];
  assumptions: never[];
  yardstick: { name: string; bands: { label: string; lower: number; upper: number }[] };
  mark: ExportMark;
  manifest: ExportManifest;
  caseName?: string;
  citationLabel?: (id: string) => string;
}
export function buildReportArtefact(input: ReportArtefactInput): string;

/** The Ask page's question (slice GA1b; `server/views/askWords.ts`): the Glass's own bound on a call that waits for a model, and its
 * words when no answer came in it (`packages/glass-shared/src/models/modelDeadline.ts`). `test/govuk/ask-post.test.ts` holds each to
 * the package's own type. */
export const MODEL_DEADLINE_MS: number;
export const MODEL_DEADLINE_WORDS: string;
/**
 * The pipeline editor's pure edits (`packages/glass-shared/src/ingest/pipelineEdit.ts`, slice IS4c1), for `server/pipelineEditing.ts`,
 * which is bundled with the package as `helpWords.ts` is. Only what the service uses is declared; `test/govuk/pipeline-editing.test.ts`
 * holds each declaration to the package's own type.
 */
export declare namespace pipelineEdit {
  interface PipelineNode {
    id: string;
    kind: string;
    label: string;
    config?: Record<string, unknown>;
  }
  interface PipelineEdge {
    source: string;
    target: string;
  }
  interface PipelineGraph {
    nodes?: PipelineNode[];
    edges?: PipelineEdge[];
  }
  type StagingKind = "lookup" | "join" | "filter" | "derive" | "union" | "dedupe" | "sql" | "fuzzy_match";
  const STAGING_KIND_NAMES: Record<StagingKind, string>;
  const DERIVE_OPERATIONS: readonly ["concat", "split", "substring", "date_parse", "arithmetic", "case_when", "normalise"];
  function addSourceChain(graph: PipelineGraph, label: string): PipelineGraph;
  function addStagingStep(graph: PipelineGraph, kind: StagingKind, afterId: string | null): { graph: PipelineGraph; id: string };
  function removeNode(graph: PipelineGraph, nodeId: string): PipelineGraph;
  function removeStagingStep(graph: PipelineGraph, stepId: string): PipelineGraph;
  function rewireStaging(graph: PipelineGraph): PipelineGraph;
  function stepInputs(node: PipelineNode): string[];
  function withNodeConfig(graph: PipelineGraph, nodeId: string, config: Record<string, unknown>): PipelineGraph;
  function withStepRecord(graph: PipelineGraph, stepId: string, config: Record<string, unknown>, label?: string): PipelineGraph;
  // The targets (slice IS4c3).
  interface TemplateItem {
    ref: string;
    pole_class: string;
    type: string;
    match_on?: string | null;
    on_match?: "reference" | "reference_only" | "create";
    [key: string]: unknown;
  }
  interface TemplateLink {
    type: string;
    from: string;
    to: string;
    [key: string]: unknown;
  }
  interface RowTemplate {
    entities: TemplateItem[];
    edges: TemplateLink[];
  }
  interface EdgeTypeShape {
    name: string;
    from: readonly string[];
    to: readonly string[];
    system?: boolean;
    basis?: "direct" | "probabilistic" | null;
  }
  function linkTypesBetween(edgeTypes: readonly EdgeTypeShape[], fromType: string, toType: string): EdgeTypeShape[];
  function addItem(template: RowTemplate, type: string, poleClass: string): { template: RowTemplate; ref: string };
  function addLink(template: RowTemplate, type: string, from: string, to: string): RowTemplate;
  function renameItem(template: RowTemplate, ref: string, to: string): RowTemplate | null;
  function withItem(template: RowTemplate, ref: string, fields: Partial<TemplateItem>): RowTemplate;
  function removeItem(template: RowTemplate, ref: string): RowTemplate;
  function removeLink(template: RowTemplate, index: number): RowTemplate;
  function writesSomething(template: RowTemplate): boolean;
}

/** The suggested mapping's rule (`packages/glass-shared/src/ingest/suggestMapping.ts`, slice IS4m1b), for `mapStep.ts`. */
export declare namespace suggestedMapping {
  const SUGGESTION_THRESHOLD: number;
  interface SuggestColumn {
    name: string;
    matches: { adapter: string; rate: number }[];
  }
  interface Suggestion {
    field: string;
    column: string;
    adapter: string;
    rate: number;
  }
  function suggestMapping(fields: readonly string[], columns: readonly SuggestColumn[], taken: ReadonlySet<string>, catalogue: readonly { name: string; arity: number; parts: readonly string[] }[]): Suggestion[];
}

/** The pipeline canvas's layout (`packages/glass-shared/src/ingest/pipelineLayout.ts`, slice IS4g1), for `views/pipelineCanvasWords.ts`. */
export declare namespace pipelineCanvas {
  interface LayoutGraph {
    nodes?: { id: string; kind?: string }[];
    edges?: { source: string; target: string }[];
  }
  interface CanvasBox {
    key: string;
    kind: "step" | "item" | "link" | "end";
    id: string;
    nodeKind: string;
    column: number;
    row: number;
    expert: boolean;
  }
  interface CanvasLayout {
    boxes: CanvasBox[];
    lines: { from: string; to: string }[];
    columns: number;
    rows: number;
  }
  function canvasLayout(graph: LayoutGraph, template: { entities: { ref: string }[]; edges: { from: string; to: string }[] } | null): CanvasLayout;
}

/*
 * For the Ownership page's words (`server/views/ownershipWords.ts`; slice GG4h): a share, a chain in words and an owner's notes are
 * `packages/glass-shared/src/ownership/words.ts`'s (moved there from the React place), a party's name is
 * `packages/glass-shared/src/alerts/names.ts`'s and a day is `formatDay` above. Each shape is only what the function reads: the page passes
 * the route's own bodies, read strictly. `test/govuk/ownership.test.ts` holds each to the package's own type: the package's type is
 * assignable to the shape declared here, so a field the package's function would read that the shape leaves out fails the typecheck.
 */
export interface ChainEdge {
  type: string;
  source: string;
  target: string;
  properties?: { [k: string]: unknown };
}
export interface NotedOwner {
  share_unknown?: boolean;
  controls?: boolean;
  beneficial_owner?: boolean;
  possible_beneficial_owner?: boolean;
}
export interface NamedNode {
  id: string;
  type: string;
  properties?: { [k: string]: unknown };
}
export function percent(value: number): string;
export function describeChain(linkIds: string[], edges: Map<string, ChainEdge>, names: Map<string, string>): string;
export function ownerNotes(owner: NotedOwner): string[];
export function nodeName(node: NamedNode): string;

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

/*
 * Admin › Datasets' layer words (slice AD3j): `packages/glass-shared/src/admin/layerWords.ts`, moved out of the React
 * `admin/sections/Datasets.tsx`. `test/govuk/admin-dataset-cases.test.ts` holds each to the package's own type.
 */
export function sizeWords(bytes: number): string;
export function doneWhere(action: "merge" | "delete"): string;

/*
 * Admin › Connections' words (slice AD3k1): `packages/glass-shared/src/admin/connectionWords.ts`, moved out of the React
 * `admin/sections/Connections.tsx`. The connection is `Connection`'s shape as far as these read it. `test/govuk/admin-connections.test.ts`
 * holds each to the package's own type.
 */
export type ConnectionKind = "files" | "sql" | "api" | "json" | "s3" | "athena";
export const CONNECTION_KINDS: { id: ConnectionKind; label: string }[];
export interface ConnectionShape {
  kind: ConnectionKind;
  settings?:
    | { kind: "sql"; host: string; port?: number; database: string; secret: string }
    | { kind: "api"; base_url: string; secret?: string | null }
    | { kind: "json" }
    | { kind: "s3"; region: string; bucket: string; prefix?: string }
    | { kind: "athena"; region: string; workgroup?: string; catalog?: string; databases: string[] }
    | null;
}
export function connectionWhere(c: ConnectionShape): string;
export function connectionSecretOf(c: ConnectionShape): string;

/*
 * Naming a connection (slice AD3k2): `packages/glass-shared/src/admin/connectionForm.ts`, moved out of the React
 * `admin/sections/Connections.tsx`. The body is `ConnectionInput`'s shape as far as the service sends it. `test/govuk/admin-connections-new.test.ts`
 * holds each to the package's own type.
 */
export const CLOUD_ROLE_TIP: string;
export const SECRET_NAME: RegExp;
export const SECRET_TIP: string;
export const REACH_TIP: string;
export interface ConnectionFields {
  host: string;
  port: string;
  database: string;
  user: string;
  secret: string;
  tls: "verify-full" | "require";
  schemas: string;
  ca: string;
  baseUrl: string;
  auth: "none" | "bearer";
  pagination: "none" | "page" | "next_link";
  pageParam: string;
  nextAt: string;
  region: string;
  bucket: string;
  prefix: string;
  workgroup: string;
  catalog: string;
  databases: string;
  resultsLocation: string;
}
export const EMPTY_CONNECTION_FIELDS: ConnectionFields;
export function connectionBody(kind: ConnectionKind, name: string, datasets: string[], f: ConnectionFields): { kind?: string; name: string; datasets?: string[]; settings?: unknown };
export function notYet(kind: ConnectionKind, name: string, datasets: string[], f: ConnectionFields): string | null;

/*
 * Admin › Operations' words (slice AD3l): `packages/glass-shared/src/admin/operationsWords.ts`, the run ledger's words moved out of the
 * React `admin/Schedules.tsx` and `admin/OperationsFigures.tsx`. `ScheduleRunView` is the fields of the generated type the words read.
 * `test/govuk/admin-operations.test.ts` holds each to the package's own type.
 */
export interface ScheduleRunView {
  run_id: string;
  trigger: "manual" | "schedule" | "watch" | "release" | "source_refresh" | "external" | "dataset_load";
  slot?: string | null;
  started_at: string;
  finished_at?: string | null;
  outcome: "running" | "succeeded" | "failed" | "refused" | "blocked" | "skipped" | "missed";
  run_as: string;
  withheld?: boolean;
  rows_read?: number | null;
  nodes_created?: number | null;
  nodes_referenced?: number | null;
  edges_created?: number | null;
  rows_rejected?: number | null;
  rows_held?: number | null;
  load_id?: string | null;
  failure?: string | null;
  file?: string | null;
  metering?: {
    wall_ms: number;
    rows_read: number;
    rows_staged?: number | null;
    parquet_bytes?: number | null;
    object_store_bytes?: number | null;
    graph_writes: number;
    [k: string]: unknown;
  } | null;
  [k: string]: unknown;
}
export const OPERATIONS_WORDS: {
  readonly withheld: string;
  readonly withheldNote: string;
  readonly noRuns: string;
  readonly noExternal: string;
  readonly noQuota: string;
  readonly quotaRight: string;
};
export const TRIGGER_WORDS: Record<string, string>;
export const COUNTS_WITHHELD_REASON: string;
export function runInWords(run: ScheduleRunView): string;
export function triggerInWords(run: ScheduleRunView): string;

/*
 * Admin › System's words (slice AD3n): `packages/glass-shared/src/admin/systemWords.ts`, moved out of the React
 * `admin/sections/System.tsx`, and the update notice's words (`packages/glass-shared/src/admin/updateNotice.ts`). The three shapes are the generated types' fields.
 * `test/govuk/admin-system.test.ts` holds each to the package's own type.
 */
export interface EngineStatus {
  name: string;
  label: string;
  models: { [k: string]: string };
  default_for: string[];
  key_present: boolean;
  privacy_contract?: boolean;
  contract_reference?: string | null;
  [k: string]: unknown;
}
export interface ConvertedViews {
  views?: number;
  cases?: number;
  problem?: string | null;
  [k: string]: unknown;
}
export interface UpdateNotice {
  current: string;
  checked_at: string;
  latest: string | null;
  update_available: boolean;
  notes: string | null;
  url: string | null;
  problem: string | null;
  [k: string]: unknown;
}
export type OwnersMayBeValue = "people_and_teams" | "people_only" | "teams_only";
export const OWNERS_MAY_BE: { value: OwnersMayBeValue; label: string }[];
export function contractWords(engine: EngineStatus): string;
export function convertedWords(c: ConvertedViews): string[];
export function updateWords(
  version: string | null | undefined,
  update: UpdateNotice | null | undefined,
): { tone: "available" | "plain" | "problem"; headline: string; detail: string };

/*
 * Admin › Models' words (slice AD3o): `packages/glass-shared/src/admin/modelsWords.ts`, moved out of the React
 * `admin/sections/Models.tsx` and `models/ModelsUsage.tsx`. `test/govuk/admin-models.test.ts` holds each to the package's own type.
 */
export const KEY_WORDS: Record<"set" | "none" | "lost" | "iam_role", string>;
export const JOB_WORDS: Record<string, string>;
export function limitsInWords(
  limits:
    | {
        requests_per_minute?: number | null;
        tokens_per_minute?: number | null;
        budget_tokens?: number | null;
        budget_period?: "day" | "month" | null;
      }
    | undefined,
): string;

/*
 * Admin › Maps' words (slice AD3r): `packages/glass-shared/src/admin/mapsWords.ts`, moved out of the React `admin/sections/Maps.tsx`.
 * `test/govuk/admin-maps.test.ts` holds each to the package's own type.
 */
export const MAP_KEY_WORDS: Record<"set" | "env" | "none", string>;
export const MAP_TIER_WORDS: Record<number, string>;
export const MAP_SCHEDULES: { hours: 0 | 6 | 24 | 168; label: string }[];

/*
 * Admin › Grading scheme's words (slice AD3u): `packages/glass-shared/src/admin/gradingWords.ts`, moved out of the React
 * `admin/sections/GradingScheme.tsx`. `test/govuk/admin-grading.test.ts` holds each to the package's own type.
 */
export const GRADING_COMMAND: string;
export const GRADING_PARTS: { key: "source" | "intelligence" | "handling"; label: string }[];

/*
 * Admin › Audit's words and query (slice AD3v): `packages/glass-shared/src/admin/auditWords.ts`, moved out of the React
 * `admin/sections/Audit.tsx`. `test/govuk/admin-audit.test.ts` holds each to the package's own type.
 */
export interface AuditQuery {
  held_in: "case_and_admin" | "rules" | "models";
  kind?: string;
  who?: string;
  case?: string;
  dataset?: string;
  since?: string;
  until?: string;
  offset?: number;
  limit?: number;
}
export interface AuditForm {
  held_in: AuditQuery["held_in"];
  kind: string;
  who: string;
  case: string;
  dataset: string;
  since: string;
  until: string;
}
export interface AuditEntryShape {
  recorded_at: string;
  who: string;
  action: string;
  kind: "assertions" | "loads_and_promotions" | "types" | "people_and_roles" | "datasets" | "rules" | "models" | "reads_and_other";
  held_in: "case_and_admin" | "rules" | "models";
  investigation_id?: string | null;
  case_name?: string | null;
  detail?: Record<string, unknown> | null;
  words_withheld?: boolean;
  result_cardinality?: number | null;
}
export const AUDIT_RECORDS: { value: AuditQuery["held_in"]; label: string }[];
export const AUDIT_KINDS: { value: string; label: string }[];
export const AUDIT_KIND_LABEL: Record<AuditEntryShape["kind"], string>;
export const AUDIT_PAGE: number;
export function actionWords(action: string): string;
export function entryWords(entry: AuditEntryShape): string;
export function auditQueryOf(form: AuditForm, offset: number): AuditQuery;

/*
 * Admin › Dashboard identities' words (slice AD3g): `packages/glass-shared/src/admin/dashboardWords.ts`, moved out of the React
 * `admin/sections/Dashboards.tsx`. The identity is `DashboardIdentity`'s shape as far as `feedFreshness` reads it.
 * `test/govuk/admin-dashboards.test.ts` holds each to the package's own type.
 */
export const ENTRA_DASHBOARD_ROLE: string;
export function entraRegistered(applicationId: string): string;
export interface DashboardFreshnessShape {
  last_pulled?: string | null;
  last_failure?: string | null;
  failed_at?: string | null;
  cases_pulled?: number;
}
export function feedFreshness(d: DashboardFreshnessShape): { text: string; failing: boolean };

/** The map's plain geometry steps (`packages/glass-shared/src/map/geometries.ts`, slice GG5b2), for the case map's words
 * (`server/views/caseMapWords.ts`), bundled with the package as `helpWords.ts` is. `test/govuk/case-map.test.ts` holds these to the
 * package's own types (MP33). */
export function placeableTypes(schema: { entity_types: readonly { name: string; properties?: readonly { name: string }[] | null }[] } | null): ReadonlySet<string>;
export function locationGeometryRefs(nodes: readonly { id: string; type: string; properties: { [k: string]: unknown } }[], placeable?: ReadonlySet<string>): Map<string, string>;
export function coordinatesFrom(
  refsByNode: ReadonlyMap<string, string>,
  records: readonly { geometry_ref: string; lat?: number | null; lon?: number | null; geometry_wkb?: string | null }[],
): Map<string, { lat: number; lng: number }>;

/** How close a found place is shown (`packages/glass-shared/src/map/geometries.ts`, slice GG5d1), for the case map (`server/caseMap.ts`). */
export const PLACE_ZOOM: number;

/** The site plan's shape check (`packages/glass-shared/src/site/bilinear.ts`, the workspace's own), for the site plans page's words
 * (`server/views/sitePlansWords.ts`, slice GG5e1). */
export function formsASimpleQuadrilateral(points: readonly { lon: number; lat: number }[]): boolean;

/** A site plan's own bearing (`packages/glass-shared/src/site/planBearing.ts`, slice GG5e2), for the site plans page's words. */
export function planBearing(points: readonly { lon: number; lat: number }[]): { bearing: number } | "mirrored" | undefined;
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
 * For the Packs page's alert item (`server/views/packItemWords.ts`; slice GR5a1): the shared package's words for an alert in a pack
 * (`packages/glass-shared/src/reports/packText.ts`), so the page says what the workspace and the print document say. The generated
 * `AlertSnapshot` written out as the page reads it; `test/govuk/packs.test.ts` holds each declaration to the package's own type.
 */
export type AlertEntitySnapshot = { node_id: string; entity_type: string; name: string; list_entry_on?: string | null; [k: string]: unknown };
export type AlertSnapshot = {
  alert_id: string;
  kind: "typology" | "hotlist" | "monitor" | "analyst" | "drawn_watch";
  severity: "low" | "medium" | "high";
  explanation: string;
  typology?: string | null;
  hotlist_entry?: string | null;
  window?: { valid_from: string; valid_to?: string | null; [k: string]: unknown } | null;
  raised_at: string;
  entities?: AlertEntitySnapshot[];
  links?: { edge_id: string; type: string; source_name: string; target_name: string; [k: string]: unknown }[];
  transactions?: { occurred_at: string; amount?: number | null; source_name: string; target_name: string; [k: string]: unknown }[];
  status: "open" | "claimed" | "closing" | "closed";
  outcome?: "true_positive" | "false_positive" | "duplicate" | "no_further_action" | "referred" | null;
  reason?: string | null;
  match: "inferred" | "confirmed";
  node_ids?: string[];
  [k: string]: unknown;
};
export function alertLine(alert: AlertSnapshot): string;
export function alertStatusSentence(alert: AlertSnapshot): string;
export function alertMatchSentence(alert: AlertSnapshot): string;
export function alertEntityWords(entity: AlertEntitySnapshot): string;
export function alertEvidence(alert: AlertSnapshot): string[];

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
  services: { name: string; ok: boolean; notice?: string | null }[] | null;
}
/** One case's figures, as `loadHome` read them (ruling R18's cards read the alerts and the held rows): `undefined` where the reader
 * may not read it, "unreadable" where the read failed. */
export interface HomeCaseFigures {
  alerts?: { alert: { id: string; status: string; assignee: string | null } }[] | "unreadable";
  alertCounts?: { open: number; claimed: number; closing: number } | "unreadable";
  held?: { status: string }[] | "unreadable";
}
export interface HomeInputs {
  me: string;
  now: Date;
  cases: { id: string; name: string }[] | "unreadable";
  perCase: Record<string, HomeCaseFigures>;
  system?: unknown;
}
/** Whether an alert is still in its team's queue: open, claimed, or proposed for closing (`homeData.ts`). */
export function isOpenInQueue(status: string): boolean;
export function loadHome(args: { apiBaseUrl: string; bearerToken: string; rights: ReadonlySet<string>; me: string; lastCaseId: string | null; now?: Date; fetcher?: typeof fetch }): Promise<HomeInputs>;
export function summariseHome(input: HomeInputs): HomeSummary;
export function whenLabel(iso: string, now: Date): string;
// Needs your attention on Home (slice NY1): the React control's words, `packages/glass-shared/src/admin/needsYou/needsYouApi.ts`.
export const NEEDS_YOU_WORDS: { proposals: (n: number, dataset: string) => string; moreNotices: (n: number) => string };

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
  link?: { href: string; words: string; name: string; go?: string };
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
  id: "details" | "provenance" | "links" | "contacts" | "history" | "events" | "notes" | "risk" | "left-out";
  title: string;
  facts: InspectorFact[];
  says: string[];
  items: InspectorItem[];
  actions: InspectorAction[];
  groups: { title: string; says: string[]; items: InspectorItem[]; actions: InspectorAction[] }[];
  forms: InspectorForm[];
}
// PV-GRAPH item 5: the row of links under the item's heading, and its marking beside it.
export interface InspectorJump {
  kind: "map" | "relationships" | "risk";
  href: string;
  words: string;
  name: string;
}
export interface InspectorView {
  heading: string;
  marking?: string;
  jumps?: InspectorJump[];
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
/** G4 GRAPH (d): where an item came from, in plain words (`packages/glass-shared/src/inspector/inspectorView.ts`). */
export function provenancePlain(state: string): string;
export function nodeInspection(input: {
  place: InspectorPlace;
  nodeId: string;
  asks: readonly { edgeType: string; limit: number; answer: InspectorAnswer<InspectorContacts> }[];
  risk?: { may: boolean } | { unread: true };
  jumps?: { map?: string; relationships?: string };
}): InspectorView;
export function eventsNounOfPage(page: InspectorEventPage): "emails" | "messages" | "events";
// Welcome's keys on Help (slice WL1): `packages/glass-shared/src/welcome/statement.ts`, and the guide's words (`packages/glass-shared/src/home/guides.ts`).
export const CANVAS_KEYS: readonly (readonly [string, string])[];
export const CANVAS_KEYS_HEADING: string;
export const GUIDE_FOR_PLACE: Partial<Record<PlaceId, { id: string; words: string }>>;

/**
 * For the Explore and Find connections pages' words (`server/views/exploreWords.ts`; slice GG4g): a link's type by its name in sentence
 * case and its count by what it counts (`packages/glass-shared/src/canvas/linkLabel.ts`), and what an email link's count is called
 * (`packages/glass-shared/src/inspector/linkEventsApi.ts`). `test/govuk/explore.test.ts` holds these to the package's own types.
 */
export interface NamedType {
  name: string;
  label?: string | null;
}
export function linkTypeName(type: string, types: readonly NamedType[]): string;
export type EventsNoun = "emails" | "messages" | "events";
export function linkCaption(typeName: string, count: number, noun: EventsNoun): string;
export function eventsNoun(edgeType: string, source: { type: string; properties?: { [k: string]: unknown } } | undefined): EventsNoun;

/*
 * For the live graph's side column (`server/views/livePanels.ts`; slice PL8c): the workspace's four side panels in their order
 * (`packages/glass-shared/src/layout/panelOrder.ts`). `test/govuk/live-frame.test.ts` holds these to the package's own types.
 */
export const SIDE_PANEL_IDS: readonly ["inspector", "metrics", "query-builder", "connections"];
export type SidePanelId = (typeof SIDE_PANEL_IDS)[number];
/** The query builder's pattern logic (`packages/glass-shared/src/patterns/store.ts`, moved there from the workspace in slice GG4i1), for
 * the query builder page's words (`server/views/patternsWords.ts`), bundled with the package as `helpWords.ts` is. Only what the page
 * calls is declared. `test/govuk/patterns.test.ts` holds each to the package's own type: the state's shapes both ways, each function's
 * type, and the ontology and the pattern the page passes and is given, so a shape the package changes fails `npm run typecheck`. The
 * wire pattern is a type, not an interface, so the generated `PatternQuery` (which has an index signature) accepts it. */
export const MAX_CONDITIONS: number;
export interface PatternNodeState {
  var: string;
  entityType: string;
  pinnedNodeId: string | null;
  pinnedLabel: string | null;
  where: Record<string, string>;
}
export interface PatternEdgeState {
  edgeType: string;
  fromVar: string;
  toVar: string;
}
export interface PatternBuilderState {
  nodes: PatternNodeState[];
  edges: PatternEdgeState[];
}
export interface ConditionableProperty {
  name: string;
  type: string;
  indexed?: boolean;
  sensitivity?: string | null;
}
export type OntologyShape = { entity_types: { name: string; properties?: ConditionableProperty[] }[] };
export type WirePatternQuery = {
  nodes: { var: string; entity_type?: string | null; node_id?: string | null; where?: { [k: string]: string } }[];
  edges: { edge_type: string; from_var: string; to_var: string }[];
  limit?: number;
};
export function createEmptyPattern(): PatternBuilderState;
export function addVariableNode(state: PatternBuilderState, entityType: string): PatternBuilderState;
export function pinNode(state: PatternBuilderState, entityType: string, nodeId: string, label: string): PatternBuilderState;
export function addEdge(state: PatternBuilderState, edgeType: string, fromVar: string, toVar: string): PatternBuilderState;
export function removeElement(state: PatternBuilderState, nodeVar: string): PatternBuilderState;
export function addCondition(state: PatternBuilderState, nodeVar: string, property: string, value: string): PatternBuilderState;
export function removeCondition(state: PatternBuilderState, nodeVar: string, property: string): PatternBuilderState;
export function unpinnedSecondaryRoots(state: PatternBuilderState): PatternNodeState[];
export function conditionableProperties(schema: OntologyShape, entityType: string): ConditionableProperty[];
export function toPatternQuery(state: PatternBuilderState, limit?: number): WirePatternQuery;
export function fromPatternQuery(definition: WirePatternQuery): PatternBuilderState;

/** An Ask & Chat answer's items and the saved view's name offered for them (`packages/glass-shared/src/questions/answerActions.ts`, moved
 * from the workspace in slice GA1e), for the Ask & Chat page's words (`server/views/askWords.ts`), bundled with the package as
 * `helpWords.ts` is. `test/govuk/ask-actions.test.ts` holds each to the package's own type, both ways. */
export interface AnswerIds {
  nodeIds: string[];
  linkIds: string[];
}
export interface AnswerMarkers {
  graph_citations?: readonly { node_ids: readonly string[]; link_ids: readonly string[] }[] | null;
  search_citations?: readonly { node_ids: readonly string[] }[] | null;
}
export function answerIds(entry: AnswerMarkers): AnswerIds;
export function answerViewName(question: string): string;

// Promotion from a board (slice GG4f3; `server/views/boardsWords.ts`): the statuses' words, what a promotion adds, and the ticks a sheet
// starts with (`packages/glass-shared/src/boards/promotionsApi.ts`), never written again in the page. `SheetItem` is the generated
// model's shape (`packages/schemas/generated/SheetItem.ts`), written out here as `TrendFigures` is. `test/govuk/boards-promote.test.ts`
// holds the three to the package's own types.
export type SheetItem = {
  item_id: string;
  element_id: string;
  kind: "node" | "link" | "picture" | "match";
  type: string;
  label: string;
  marking: string;
  follows?: boolean;
  source?: string | null;
  target?: string | null;
  problems?: string[];
};
export const STATUS_WORDS: Readonly<Record<"awaiting_review" | "committed" | "rejected" | "reverted", string>>;
export function addsInWords(p: { nodes: number; links: number }): string;
export function startingTicks(items: readonly SheetItem[]): Set<string>;
