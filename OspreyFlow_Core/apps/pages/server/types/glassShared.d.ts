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
 * For the search page's words (`server/views/searchWords.ts`; slice GG3a): an alert is named by its typology's words,
 * `packages/glass-shared/src/alerts/names.ts`'s. `test/govuk/search.test.ts` holds it to the package's own type.
 */
export const TYPOLOGY_LABELS: Record<string, string>;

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
