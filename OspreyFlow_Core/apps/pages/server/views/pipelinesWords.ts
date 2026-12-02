/**
 * The Studio's Pipelines page's words and the plain logic its pages are drawn from (slice IS4a; ADR-140 Amendment 22 items 1 and 2;
 * ADR-152 decisions 6 and 12; scenario PP). Both trees' pages read this one file. Nothing here is a page or a call: a word, or a
 * function from what the Conduit answered to what a template draws, so each is a test's to read.
 *
 * **What is drawn of a step in the row is its kind and its name, and nothing else.** A step as the Conduit sends it also holds what
 * it is set up with (a source's file, a SQL step's text, the dataset a load writes), which the reader below never takes, so it cannot
 * be drawn in the row (rule 7). Of the pipeline itself: its name, status and version. On the GOV.UK tree the chosen step's settings
 * are said in its drawer (slice IS4b), which `pipelineWords.ts` reads from the same answer, for that one step alone.
 *
 * **The drawing.** The steps stand in one row, left to right, in the order the pipeline canvas lays them out (`stageIds`, which
 * `test/server/datasetMapLayout.test.ts` holds to the React canvas's `pipelineLayout`). Each step has a column of the same width, so
 * a join is a line drawn above the row from its step's column to the column of the step it feeds: every join the pipeline has, and no
 * other, with no graph library and no inline style. The column's width is written here and in the stylesheet
 * (`packages/design/primitives.css`, `.pipeline-step-item`), and `test/govuk/pipelines.test.ts` holds the two in step. What the
 * lines show is also said in words under each step ("Fed by: step 1, …"), which is what a screen reader reads.
 *
 * **The readers are strict.** A body that is not a pipeline is "could not be read", never a pipeline with no steps or with fewer
 * (rule 2). Every step the Conduit sent is drawn: none is left out and none is counted. `test/govuk/pipelinesAnswers.test.ts`
 * holds that, with each answer the page must not draw, another pipeline's among them.
 */
import { KIND_NAMES, mapRows, stageIds } from "./datasetMapWords.js";
import { refusalWords } from "./studioWords.js";
import type { Pipeline } from "./studioWords.js";

export const PIPELINES_PATH = "/studio/pipelines";

export const PIPELINES_WORDS = {
  title: "Ingest Studio · Pipelines",
  heading: "Pipelines",
  caption: (datasetName: string) => `Pipelines loading ${datasetName}`,
  columns: ["Pipeline", "Status", "Version"] as const,
  sorted: "Sorted by pipeline name.",
  intro: "Choose a pipeline to see its steps.",
  readOnly: "This page only shows pipelines.",
  changeLater: "Changing a pipeline on these pages comes with the Ingest Studio's pages.",
  empty: "No pipeline loads this dataset yet.",
  facts: (status: string, version: string) => `Status: ${status}. Version: ${version}.`,
  order: "The steps are in order from left to right. Each line joins a step to a step it feeds.",
  stepsLabel: (name: string) => `Steps of ${name}`,
  step: (number: number) => `Step ${number}`,
  fedBy: (feeders: readonly { number: number; name: string }[]) =>
    feeders.length === 0 ? "Nothing feeds this step." : `Fed by: ${feeders.map((f) => `step ${f.number}, ${f.name}`).join("; ")}.`,
  noSteps: "This pipeline has no steps yet.",
  unnamedStep: "Unnamed step",
  allPipelines: "All pipelines of this dataset",
  listUnreadable: "The pipelines of this dataset could not be read just now. Try again in a few minutes.",
  oneUnreadable: "This pipeline could not be read just now. Try again in a few minutes.",
  /**
   * One sentence for every reason the list is not drawn on the Default tree (a right not held, a case the Conduit no longer opens, a
   * dataset that is not the person's), and one for every reason a pipeline is not (those, and a pipeline that is not there, is another
   * unit's, is another dataset's or is a previous version): the Conduit answers a thing a person may not see as one that does not
   * exist, and so does this page (rule 3: no oracle). The GOV.UK tree answers each as a path nothing serves.
   */
  listRefused: refusalWords(403, undefined, "The list of pipelines"),
  oneRefused: "This pipeline is not available to you: it needs rights you do not hold, or it is not one of this dataset's pipelines.",
  ended: refusalWords(401, undefined, ""),
  // The GOV.UK tree's page, which stands on its own (that tree has no Studio frame yet): the case is chosen on it.
  casesLede: "Choose a case to see the pipelines that load its dataset.",
  noCases: "You do not hold any case yet.",
  casesUnreadable: "The list of your cases could not be read. Try again in a few minutes.",
  noDataset: "This case loads into no dataset, so it has no pipelines.",
  allCases: "All cases",
  back: "Back to Home",
  unavailable: {
    title: "The pipelines are not available",
    message: "The pipelines cannot reach the service just now. Nothing has changed. Try again in a few minutes.",
  },
} as const;

// -------------------------------------------------------------------------------------------------- the list

export interface PipelineLink {
  name: string;
  status: string;
  version: string;
  href: string;
}

/** The address of one pipeline's page, or of the list when no pipeline is named. */
export function pipelineHref(caseId: string, pipelineId?: string): string {
  const query = new URLSearchParams(pipelineId === undefined ? { case: caseId } : { case: caseId, pipeline: pipelineId });
  return `${PIPELINES_PATH}?${query.toString()}`;
}

/** The registry as a list of pipelines, or `undefined` when the answer is not one (a failing service is never an empty list). */
export function readRegistry(body: unknown): Pipeline[] | undefined {
  return Array.isArray(body) && body.every(isObject) ? (body as Pipeline[]) : undefined;
}

/**
 * The list's rows for `datasetId`: the dataset map's own rule (`mapRows`: this dataset's, no previous version, sorted by name), each
 * a link to its page.
 */
export function pipelineLinks(registry: readonly Pipeline[], datasetId: string, caseId: string): PipelineLink[] {
  return mapRows(registry, datasetId).map((row) => ({
    name: row.name,
    status: row.status,
    version: row.version,
    href: pipelineHref(caseId, row.id),
  }));
}

/** Whether the list the Conduit gave holds `pipelineId` as one of this dataset's pipelines: only then is the pipeline asked for. */
export function isListed(registry: readonly Pipeline[], datasetId: string, pipelineId: string): boolean {
  return mapRows(registry, datasetId).some((row) => row.id === pipelineId);
}

// ------------------------------------------------------------------------------------------------ one pipeline

interface Graph {
  nodes: { id: string; kind: string; label: string }[];
  edges: { source: string; target: string }[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A graph's steps (id, kind and label, and nothing else of each) and joins, or `undefined` for anything that is not one. */
function readGraph(body: unknown): Graph | undefined {
  if (!isObject(body) || !Array.isArray(body["nodes"]) || !Array.isArray(body["edges"])) return undefined;
  const nodes: Graph["nodes"] = [];
  const ids = new Set<string>();
  for (const item of body["nodes"] as unknown[]) {
    if (!isObject(item)) return undefined;
    const { id, kind, label } = item;
    if (typeof id !== "string" || typeof kind !== "string" || kind === "" || typeof label !== "string" || ids.has(id)) return undefined;
    ids.add(id);
    nodes.push({ id, kind, label });
  }
  const edges: Graph["edges"] = [];
  for (const item of body["edges"] as unknown[]) {
    if (!isObject(item)) return undefined;
    const { source, target } = item;
    if (typeof source !== "string" || typeof target !== "string") return undefined;
    edges.push({ source, target });
  }
  return { nodes, edges };
}

export interface DrawnStep {
  /** The step's id in the pipeline, which the GOV.UK tree's drawer is asked for by (slice IS4b); never drawn as words. */
  id: string;
  number: number;
  heading: string;
  kind: string;
  name: string;
  fed: string;
}

/** One join as it is drawn: the line from one step's column to another's, and the head of the arrow where it arrives. */
export interface DrawnJoin {
  line: string;
  head: string;
}

export interface Drawing {
  width: string;
  viewBox: string;
  joins: DrawnJoin[];
  steps: DrawnStep[];
}

/** A step's column in the drawing's own units, and in the stylesheet's: sixteen units to the rem, so nothing is stretched. */
const CELL = 192;
export const CELL_REM = 12;
const HEIGHT = 64;
/** How far from the middle of its column a line leaves a step, and arrives at one: apart, so an arrow's head hides no line. */
const OFFSET = 24;

/** The line over the row from the step in column `from` to the one in column `to` (both from 0): a longer join arches higher. */
function joinPath(from: number, to: number): DrawnJoin {
  const towards = to >= from ? 1 : -1;
  const x1 = from * CELL + CELL / 2 + OFFSET * towards;
  const x2 = to * CELL + CELL / 2 - OFFSET * towards;
  // The top of the curve is three quarters of the way to its control points.
  const rise = Math.min(20 + 12 * (Math.abs(to - from) - 1), 45);
  const y = HEIGHT - Math.round((rise * 4) / 3);
  return {
    line: `M ${x1} ${HEIGHT} C ${x1} ${y}, ${x2} ${y}, ${x2} ${HEIGHT}`,
    head: `M ${x2 - 5} ${HEIGHT - 8} L ${x2} ${HEIGHT} L ${x2 + 5} ${HEIGHT - 8} Z`,
  };
}

/** The graph as it is drawn, or `null` when it has no step. A join that names a step the graph does not hold is not drawn. */
function drawingOf(graph: Graph): Drawing | null {
  if (graph.nodes.length === 0) return null;
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const order = stageIds(graph);
  const column = new Map(order.map((id, at) => [id, at]));
  const nameOf = (label: string): string => (label.trim() === "" ? PIPELINES_WORDS.unnamedStep : label);
  /** For each column, the columns that feed it, in order: one join once, however often the graph names it. */
  const feeders = order.map(() => new Set<number>());
  for (const { source, target } of graph.edges) {
    const from = column.get(source);
    const to = column.get(target);
    if (from !== undefined && to !== undefined && from !== to) feeders[to]?.add(from);
  }
  const sorted = feeders.map((set) => [...set].sort((a, b) => a - b));
  return {
    width: `${order.length * CELL_REM}rem`,
    viewBox: `0 0 ${order.length * CELL} ${HEIGHT}`,
    joins: sorted.flatMap((froms, to) => froms.map((from) => joinPath(from, to))),
    steps: order.map((id, at) => {
      const node = nodes.get(id) as Graph["nodes"][number];
      return {
        id,
        number: at + 1,
        heading: PIPELINES_WORDS.step(at + 1),
        kind: Object.hasOwn(KIND_NAMES, node.kind) ? (KIND_NAMES[node.kind] as string) : node.kind,
        name: nameOf(node.label),
        fed: PIPELINES_WORDS.fedBy(
          (sorted[at] as number[]).map((from) => ({ number: from + 1, name: nameOf((nodes.get(order[from] as string) as Graph["nodes"][number]).label) })),
        ),
      };
    }),
  };
}

export interface DrawnPipeline {
  name: string;
  facts: string;
  stepsLabel: string;
  /** `null` for a pipeline with no step: said in words, with no drawing. */
  drawing: Drawing | null;
}

/**
 * One pipeline as the Conduit's own read of it answers (`GET /v1/investigations/{id}/ingest/recipes/{recipe_id}`, which reads a
 * pipeline kept without a graph as its chain of stages). `"refused"` for one that is not this dataset's, or is a previous version;
 * `"unreadable"` for an answer that is not the pipeline that was asked for.
 */
export function readPipeline(body: unknown, datasetId: string, pipelineId: string): DrawnPipeline | "refused" | "unreadable" {
  if (!isObject(body) || body["recipe_id"] !== pipelineId) return "unreadable";
  // The list's own rule (`mapRows`: this dataset's, and not a previous version), made again on this answer, because the pipeline
  // can change between the two reads. It comes before the steps are read, so a pipeline that fails it is refused whatever its graph
  // holds. The row also gives the name, status and version in the list's words; the stages it would word are not wanted here.
  const row = mapRows([{ ...(body as Pipeline), pipeline: null }], datasetId)[0];
  if (row === undefined) return "refused";
  const graph = readGraph(body["pipeline"]);
  if (graph === undefined) return "unreadable";
  return {
    name: row.name,
    facts: PIPELINES_WORDS.facts(row.status, row.version),
    stepsLabel: PIPELINES_WORDS.stepsLabel(row.name),
    drawing: drawingOf(graph),
  };
}
