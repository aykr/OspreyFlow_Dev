/**
 * The pipeline editor's pure edits (slice IS4c1; ADR-108 phase B and ADR-140 Amendment 12): each returns a new graph and never
 * mutates. **Ported, not moved**, from the React workspace's `apps/workspace/src/ingest/dag/pipelineGraphEdit.ts` and
 * `stagingSteps.ts` (those files are unchanged), so that the GOV.UK tree's forms and its drawn canvas (IS4g2) share one
 * implementation; `pipelineEdit.test.ts` runs React's own cases against it. The save gate (`pipeline_rule_violations` and the
 * staging gate, server-side) remains the authority on validity: these edits never break it by shape alone.
 *
 * A pipeline's staging steps are nodes of its graph, each a node whose config is its record (`schemas/staging.py`, less its id and
 * kind), and the graph's lines are kept to what the steps read, as `services/ingest/pipeline.pipeline_with_staging` draws them: a
 * line from each table a step reads, and from the last step to Map, which no source then feeds directly.
 */

export interface PipelineNode {
  id: string;
  kind: string;
  label: string;
  config?: Record<string, unknown>;
}
export interface PipelineEdge {
  source: string;
  target: string;
}
export interface PipelineGraph {
  nodes?: PipelineNode[];
  edges?: PipelineEdge[];
}

function nodesOf(graph: PipelineGraph): PipelineNode[] {
  return graph.nodes ?? [];
}

function edgesOf(graph: PipelineGraph): PipelineEdge[] {
  return graph.edges ?? [];
}

function mintId(graph: PipelineGraph, stem: string): string {
  const taken = new Set(nodesOf(graph).map((n) => n.id));
  for (let i = 1; ; i++) {
    const candidate = i === 1 ? stem : `${stem}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** A whole new branch — source → profile → map → load — wired to the domain root. */
export function addSourceChain(graph: PipelineGraph, label: string): PipelineGraph {
  const domain = nodesOf(graph).find((n) => n.kind === "domain_model");
  const source = mintId(graph, "source-b");
  const profile = `${source}-profile`;
  const map = `${source}-map`;
  const load = `${source}-load`;
  const nodes: PipelineNode[] = [
    ...nodesOf(graph),
    { id: source, kind: "source", label, config: {} },
    { id: profile, kind: "profile", label: "Profile", config: {} },
    { id: map, kind: "map", label: "Map", config: {} },
    { id: load, kind: "load", label: "Load", config: {} },
  ];
  const edges: PipelineEdge[] = [
    ...edgesOf(graph),
    ...(domain ? [{ source: domain.id, target: source }] : []),
    { source, target: profile },
    { source: profile, target: map },
    { source: map, target: load },
  ];
  return { nodes, edges };
}

/** An extract stage and its own load, fed by the named map (the save gate's placement rule). */
export function addExtractAfter(graph: PipelineGraph, mapId: string): PipelineGraph {
  const extract = mintId(graph, "extract");
  const load = `${extract}-load`;
  return {
    nodes: [
      ...nodesOf(graph),
      { id: extract, kind: "extract", label: "Extract", config: {} },
      { id: load, kind: "load", label: "Load", config: {} },
    ],
    edges: [
      ...edgesOf(graph),
      { source: mapId, target: extract },
      { source: extract, target: load },
    ],
  };
}

/** An enrich stage spliced after the named node, feeding a new load of its own. */
export function addEnrichAfter(graph: PipelineGraph, afterId: string): PipelineGraph {
  const enrich = mintId(graph, "enrich");
  const load = `${enrich}-load`;
  return {
    nodes: [
      ...nodesOf(graph),
      { id: enrich, kind: "enrich", label: "Enrich", config: {} },
      { id: load, kind: "load", label: "Load", config: {} },
    ],
    edges: [
      ...edgesOf(graph),
      { source: afterId, target: enrich },
      { source: enrich, target: load },
    ],
  };
}

export function removeNode(graph: PipelineGraph, nodeId: string): PipelineGraph {
  return {
    nodes: nodesOf(graph).filter((n) => n.id !== nodeId),
    edges: edgesOf(graph).filter((e) => e.source !== nodeId && e.target !== nodeId),
  };
}

export function connectNodes(graph: PipelineGraph, source: string, target: string): PipelineGraph {
  if (edgesOf(graph).some((e) => e.source === source && e.target === target)) return graph;
  return { nodes: nodesOf(graph), edges: [...edgesOf(graph), { source, target }] };
}

/** One node's config replaced, everything else untouched. */
export function withNodeConfig(
  graph: PipelineGraph,
  nodeId: string,
  config: Record<string, unknown>,
): PipelineGraph {
  return {
    nodes: nodesOf(graph).map((n) => (n.id === nodeId ? { ...n, config } : n)),
    edges: edgesOf(graph),
  };
}

// ------------------------------------------------------------------------------------------------ staging steps (stagingSteps.ts)

/** The closed catalogue (rule 8): guided mode offers these and no other. */
export const STAGING_KINDS = ["lookup", "join", "filter", "derive", "union", "dedupe"] as const;
export type GuidedKind = (typeof STAGING_KINDS)[number];
/** The expert steps (ADR-140 decisions 12 and 13): offered in expert mode to a holder of
 * `write_sql_transforms` only, read-only everywhere else; the server refuses them otherwise. */
export const EXPERT_KINDS = ["sql", "fuzzy_match"] as const;
export type ExpertKind = (typeof EXPERT_KINDS)[number];
export type StagingKind = GuidedKind | ExpertKind;
export const EXPERT_RIGHT = "write_sql_transforms";

export const STAGING_KIND_NAMES: Record<StagingKind, string> = {
  lookup: "Lookup",
  join: "Join",
  filter: "Filter",
  derive: "Derive",
  union: "Union",
  dedupe: "Dedupe",
  sql: "SQL transform",
  fuzzy_match: "Fuzzy match",
};

/** The Splink-backed comparisons and blocking keys (`schemas.staging.FuzzyMethod`, `FuzzyBlock`). */
export const FUZZY_METHODS = ["jaro_winkler", "levenshtein", "exact"] as const;
export const FUZZY_BLOCKS = ["exact", "soundex", "year"] as const;

/** Derive's catalogue (`knowledge_adapters.derive.DERIVE_OPERATIONS`). */
export const DERIVE_OPERATIONS = ["concat", "split", "substring", "date_parse", "arithmetic", "case_when", "normalise"] as const;

export function isStagingStep(node: Pick<PipelineNode, "kind">): boolean {
  return (STAGING_KINDS as readonly string[]).includes(node.kind) || (EXPERT_KINDS as readonly string[]).includes(node.kind);
}

const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** The tables a step reads, in order, as its record names them (`schemas.staging.step_inputs`). */
export function stepInputs(node: PipelineNode): string[] {
  const c = node.config ?? {};
  if (node.kind === "join" || node.kind === "fuzzy_match") return [text(c.left), text(c.right)].filter(Boolean);
  if (node.kind === "union" || node.kind === "sql") return (Array.isArray(c.inputs) ? c.inputs : []).map(text).filter(Boolean);
  return [text(c.input)].filter(Boolean);
}


/** A step's id is how later steps and the recipe read it: lower case, digits and underscores. */
function mintStepId(graph: PipelineGraph, kind: StagingKind): string {
  const taken = new Set(nodesOf(graph).map((n) => n.id));
  for (let i = 1; ; i++) {
    const id = i === 1 ? kind : `${kind}_${i}`;
    if (!taken.has(id)) return id;
  }
}

/** The steps that read `id`, directly or through other steps. */
function downstreamOf(graph: PipelineGraph, id: string): Set<string> {
  const steps = nodesOf(graph).filter(isStagingStep);
  const found = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of steps) {
      if (found.has(s.id)) continue;
      if (stepInputs(s).some((t) => t === id || found.has(t))) {
        found.add(s.id);
        grew = true;
      }
    }
  }
  return found;
}

/** The tables a step may read: the pipeline's sources and every other step not fed by it. */
export function tablesFor(graph: PipelineGraph, stepId: string): string[] {
  const after = downstreamOf(graph, stepId);
  return nodesOf(graph)
    .filter((n) => n.id !== stepId && (n.kind === "source" || (isStagingStep(n) && !after.has(n.id))))
    .map((n) => n.id);
}

/** The steps no other step reads: the last one is the table Map reads. */
function terminalSteps(graph: PipelineGraph): PipelineNode[] {
  const steps = nodesOf(graph).filter(isStagingStep);
  const read = new Set(steps.flatMap(stepInputs));
  return steps.filter((s) => !read.has(s.id));
}

/** The table Map reads in a staged pipeline: the step no other step reads (the first such, where
 * the save gate would refuse more than one). `null` for a pipeline with no step. */
export function lastStagingStep(graph: PipelineGraph): string | null {
  return terminalSteps(graph)[0]?.id ?? null;
}

/** The graph's lines redrawn to what its steps read (see the head of this file). */
export function rewireStaging(graph: PipelineGraph): PipelineGraph {
  const nodes = nodesOf(graph);
  const ids = new Set(nodes.map((n) => n.id));
  const kinds = new Map(nodes.map((n) => [n.id, n.kind]));
  const steps = nodes.filter(isStagingStep);
  const maps = nodes.filter((n) => n.kind === "map").map((n) => n.id);
  const stepIds = new Set(steps.map((s) => s.id));
  let edges: PipelineEdge[] = edgesOf(graph).filter((e) => !stepIds.has(e.target));
  if (steps.length > 0) {
    edges = edges.filter((e) => !(maps.includes(e.target) && ["source", "profile", ...STAGING_KINDS, ...EXPERT_KINDS].includes(kinds.get(e.source) ?? "")));
    for (const step of steps)
      for (const table of stepInputs(step)) if (ids.has(table)) edges.push({ source: table, target: step.id });
    for (const last of terminalSteps(graph)) for (const map of maps) edges.push({ source: last.id, target: map });
  } else {
    for (const map of maps)
      if (!edges.some((e) => e.target === map))
        for (const source of nodes.filter((n) => n.kind === "source")) edges.push({ source: source.id, target: map });
  }
  const seen = new Set<string>();
  edges = edges.filter((e) => {
    const key = `${e.source}\u0000${e.target}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { nodes, edges };
}

/** A new step's record with what it reads filled in and everything else for its drawer to set. */
function emptyRecord(kind: StagingKind, input: string): Record<string, unknown> {
  switch (kind) {
    case "lookup":
      return { input, list: "", on: "", add: [] };
    case "join":
      return { left: input, right: "", left_key: "", right_key: "", how: "inner", add: [] };
    case "filter":
      return { input, keep: [] };
    case "derive":
      return { input, column: "", operation: "concat", columns: [], settings: {} };
    case "union":
      return { inputs: [input] };
    case "dedupe":
      return { input, on: [] };
    case "sql":
      return { inputs: [input], select: `SELECT *\nFROM ${input || "a_table"}`, summary: "" };
    case "fuzzy_match":
      return { left: input, right: "", compare: [], threshold: 0.85, add: [], same_as: { left: "", right: "" } };
  }
}

/** A step of `kind`, reading `afterId` when that is a source or a step, else the last step or the
 * first source; Map then reads the new last step. */
export function addStagingStep(graph: PipelineGraph, kind: StagingKind, afterId: string | null): { graph: PipelineGraph; id: string } {
  const nodes = nodesOf(graph);
  const after = nodes.find((n) => n.id === afterId);
  const input =
    after && (after.kind === "source" || isStagingStep(after))
      ? after.id
      : (terminalSteps(graph)[0]?.id ?? nodes.find((n) => n.kind === "source")?.id ?? "");
  const id = mintStepId(graph, kind);
  const node: PipelineNode = { id, kind: kind as PipelineNode["kind"], label: STAGING_KIND_NAMES[kind], config: emptyRecord(kind, input) };
  return { graph: rewireStaging({ nodes: [...nodes, node], edges: edgesOf(graph) }), id };
}

/** One step's record replaced and the lines redrawn to what it now reads. */
export function withStepRecord(graph: PipelineGraph, stepId: string, config: Record<string, unknown>, label?: string): PipelineGraph {
  return rewireStaging({
    nodes: nodesOf(graph).map((n) => (n.id === stepId ? { ...n, config, ...(label ? { label } : {}) } : n)),
    edges: edgesOf(graph),
  });
}

/** A step removed, and the lines redrawn (a step that read it then reads nothing, which the save
 * gate names). */
export function removeStagingStep(graph: PipelineGraph, stepId: string): PipelineGraph {
  return rewireStaging({
    nodes: nodesOf(graph).filter((n) => n.id !== stepId),
    edges: edgesOf(graph).filter((e) => e.source !== stepId && e.target !== stepId),
  });
}

// ------------------------------------------------------------------------------------------------ targets (slice IS4c3)

/**
 * The pipeline's targets: the recipe's one row template (ADR-140 Amendment 23 point 2), an item a template entity and a link a
 * template edge, joined from its two items. Pure edits, each returning a new template; refs are minted unique; a rename carries its
 * links' ends. The save gate (`check_recipe_rules`, server-side) remains the authority on what may be written.
 */
export interface TemplateItem {
  ref: string;
  pole_class: string;
  type: string;
  match_on?: string | null;
  on_match?: "reference" | "reference_only" | "create";
  [key: string]: unknown;
}
export interface TemplateLink {
  type: string;
  from: string;
  to: string;
  [key: string]: unknown;
}
export interface RowTemplate {
  entities: TemplateItem[];
  edges: TemplateLink[];
}
export interface EdgeTypeShape {
  name: string;
  from: readonly string[];
  to: readonly string[];
  system?: boolean;
  basis?: "direct" | "probabilistic" | null;
}

/** An end declared as `*` alone means any entity type (`rowTemplate.ts`'s `WILDCARD`, as the load judges it). */
const WILDCARD = "*";

/**
 * The link types the ontology allows between two item types, ported from the workspace's `edgeTypesForEndpoints`
 * (`apps/workspace/src/ingest/map/rowTemplate.ts`), with what a pipeline may never write left out: a system type, a probabilistic
 * one, and `SAME_AS` / `NOT_SAME_AS`, which resolution alone writes (`09_INGEST_STUDIO.md` §4).
 */
export function linkTypesBetween(edgeTypes: readonly EdgeTypeShape[], fromType: string, toType: string): EdgeTypeShape[] {
  const at = (ends: readonly string[], type: string) => (ends.length === 1 && ends[0] === WILDCARD) || ends.includes(type);
  return edgeTypes.filter(
    (t) => !t.system && t.basis !== "probabilistic" && t.name !== "SAME_AS" && t.name !== "NOT_SAME_AS" && at(t.from, fromType) && at(t.to, toType),
  );
}

/** A ref for a new item of `type`: lower case, its words joined by underscores, numbered past any ref the template holds. */
function mintRef(template: RowTemplate, type: string): string {
  const stem =
    type
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .replace(/[^A-Za-z0-9]+/g, "_")
      .toLowerCase()
      .replace(/^_+|_+$/g, "") || "item";
  const taken = new Set(template.entities.map((e) => e.ref));
  for (let i = 1; ; i++) {
    const ref = i === 1 ? stem : [stem, String(i)].join("_");
    if (!taken.has(ref)) return ref;
  }
}

/** An item of `type` added, with no choice of what a match does (the person chooses it: Amendment 23 point 5). */
export function addItem(template: RowTemplate, type: string, poleClass: string): { template: RowTemplate; ref: string } {
  const ref = mintRef(template, type);
  return { template: { entities: [...template.entities, { ref, pole_class: poleClass, type, match_on: null, properties: {} }], edges: template.edges }, ref };
}

/** A link of `type` from one item to another. */
export function addLink(template: RowTemplate, type: string, from: string, to: string): RowTemplate {
  return { entities: template.entities, edges: [...template.edges, { type, from, to, properties: {} }] };
}

/** An item renamed, its links' ends with it; `null` when another item already holds the name. */
export function renameItem(template: RowTemplate, ref: string, to: string): RowTemplate | null {
  if (to === ref) return template;
  if (template.entities.some((e) => e.ref === to)) return null;
  return {
    entities: template.entities.map((e) => (e.ref === ref ? { ...e, ref: to } : e)),
    edges: template.edges.map((l) => ({ ...l, from: l.from === ref ? to : l.from, to: l.to === ref ? to : l.to })),
  };
}

/** One item's own fields replaced (its ref kept), everything else untouched. */
export function withItem(template: RowTemplate, ref: string, fields: Partial<TemplateItem>): RowTemplate {
  return { entities: template.entities.map((e) => (e.ref === ref ? { ...e, ...fields, ref } : e)), edges: template.edges };
}

/** An item removed, and every link of it. */
export function removeItem(template: RowTemplate, ref: string): RowTemplate {
  return { entities: template.entities.filter((e) => e.ref !== ref), edges: template.edges.filter((l) => l.from !== ref && l.to !== ref) };
}

/** The link at `index` (from 0) removed. */
export function removeLink(template: RowTemplate, index: number): RowTemplate {
  return { entities: template.entities, edges: template.edges.filter((_, at) => at !== index) };
}

/** Whether the template writes anything: the finish rule (Amendment 23 point 4) is that a pipeline makes at least one item or link. */
export const writesSomething = (template: RowTemplate): boolean => template.entities.length > 0 || template.edges.length > 0;
