/**
 * The dataset map, drawn on the server (slice DM1; ADR-140 Amendment 23 point 8; the owner's word of 29 November 2026, reversing
 * his ruling of 20 November that the map's lines are an enhancement; `spec/09_INGEST_STUDIO.md` §1.2; Scenario DM, rows DM25 to
 * DM38). Pure: the pipelines the registry gave the person, in, and the drawing and its table, out; nothing here is a call.
 *
 * Three columns, left to right: **the sources** (each file a pipeline reads, by the file the pipeline names, and, for a reader who
 * may read the dataset's sources, by the registered source's name beside it: O13 (a)); **the pipelines** (each loading the
 * dataset, with its status in the Studio's words); and **the domain model** (each item type and link type a pipeline's row
 * template writes, items under their class, then the links). A line runs from each source to each pipeline that reads it, and
 * from each pipeline to each type it writes; **no line joins two pipelines**, stored order or not (O12 (a)). One box a source and
 * one a type, however many pipelines read or write it.
 *
 * **Nothing hidden is drawn or counted** (rules 3 and 7): the pipelines are the ones the Conduit gave this person, and every source
 * and type comes from one of them, so a pipeline they may not see adds no box and no line, and nothing says how many there are
 * besides. **Never a part of it** (rule 2): past `MAX_BOXES` the drawing is not drawn and the page says so; the table, which is
 * its twin for a reader of the drawing and with scripts off, holds every pipeline, what it reads and what it writes.
 */
import { STATUS_WORDS } from "./datasetMapWords.js";

/** The most boxes the map draws: 150, the owner's ruling R7 of 1 December 2026 (the seeded dataset draws 65). */
export const MAX_BOXES = 150;

export const DRAWING_WORDS = {
  heading: "Where the data comes from and goes",
  caption: "Where this dataset's data comes from and where it goes: each source a pipeline reads, each pipeline, and each item and link of the domain model a pipeline writes. Each box opens its detail. The table below says the same.",
  columns: ["Sources", "Pipelines", "Domain model"] as const,
  tooLarge: `This map has more than ${MAX_BOXES} boxes, so it is not drawn: the tables below show every pipeline, what it reads and what it writes.`,
  tableCaption: "What each pipeline reads and writes",
  tableColumns: ["Pipeline", "Reads", "Writes"] as const,
  nothingRead: "No source recorded",
  notRecorded: "File not recorded",
  nothingWritten: "Nothing yet",
  source: "Source",
  pipeline: "Pipeline",
  item: "Domain model item",
  link: "Domain model link",
  links: "Links",
  reads: (source: string, pipeline: string) => `${pipeline} reads ${source}.`,
  writes: (pipeline: string, type: string) => `${pipeline} writes ${type}.`,
  linesHeading: "What each line joins",
  // The whole domain model (batch 1, slice 2; gaps rows 16 and 17; ruling R9).
  mapped: "mapped",
  notMapped: "not mapped yet",
  count: (mapped: number, of: number) => `${mapped} of ${of} types in the domain model are mapped.`,
  notMappedList: "Not mapped yet:",
  modelUnread: "The domain model's types could not be read just now, so only the types a pipeline writes are drawn. Try again in a few minutes.",
  // The filter on the pipelines' column (batch 1, slice 4; the design's §5.3: readable at 19 pipelines).
  filterLabel: "Show the pipelines whose name holds",
  filterButton: "Filter the pipelines",
  filtered: (shown: number, of: number, text: string) => `Showing ${shown} of the ${of} pipelines you can see: those whose name holds “${text}”.`,
  showEvery: "Show every pipeline",
  chooseHint: "Choose a box on the map to see its detail here.",
  // Add a pipeline (batch 1, slice 3; gaps rows 18 and 20).
  addPipeline: "Add a pipeline",
  // After a load (batch 1, slice 16): each pipeline's last run, in words.
  ran: "last run ran",
  failed: "last run failed",
  running: "running",
  notRun: "not run",
  addFromSource: "Add a pipeline from this source",
} as const;

/** The dataset's domain model as the map draws it (its own ontology, `GET /v1/datasets/{id}/ontology`): its item types with their
 * class, and the link types a pipeline could write. */
export interface DomainModel {
  items: { type: string; pole: string }[];
  links: string[];
}

/** The link types no pipeline may write, whatever the ontology says (`pipelineEdit.linkTypesBetween`'s own list). */
const NOT_WRITTEN = new Set(["SAME_AS", "NOT_SAME_AS"]);

/** `GET /v1/datasets/{id}/ontology`'s answer as the map draws it, or `null` when it is not one. */
export function domainModelOf(json: unknown): DomainModel | null {
  if (!isObject(json) || !Array.isArray(json["entity_types"]) || !Array.isArray(json["edge_types"])) return null;
  const items = (json["entity_types"] as unknown[]).filter(isObject).map((t) => ({ type: text(t["name"]), pole: text(t["pole_class"]) })).filter((t) => t.type !== "");
  const links = (json["edge_types"] as unknown[])
    .filter(isObject)
    .filter((t) => t["system"] !== true && t["hidden"] !== true && t["basis"] !== "probabilistic" && !NOT_WRITTEN.has(text(t["name"])))
    .map((t) => text(t["name"]))
    .filter((n) => n !== "");
  return { items, links };
}

/** One pipeline as the registry gives it: what the drawing reads of it. */
export interface DrawnPipeline {
  recipe_id?: unknown;
  label?: unknown;
  status?: unknown;
  source_location?: unknown;
  pipeline?: { nodes?: { id: string; kind: string; label?: string; config?: Record<string, unknown> }[] } | null;
  row_template?: unknown;
}

export interface MapBox {
  key: string;
  /** The key as the tail of the box's HTML id (`box-<slug>`), which the detail panel's Close goes back to (slice DM2). */
  slug: string;
  href: string;
  title: string;
  lines: [string, string];
  x: number;
  y: number;
  w: number;
  h: number;
  classes: string;
  /** An item type's class, as the detail panel says it (slice 2: the box's own first line also says whether it is mapped). */
  klass?: string;
}
export interface MapLine {
  from: string;
  to: string;
  d: string;
  head: string;
  /** Its classes: faded when a box is chosen and the line does not touch it (slice 4). */
  classes: string;
}
export interface MapDrawing {
  width: number;
  height: number;
  headings: { x: number; text: string }[];
  boxes: MapBox[];
  lines: MapLine[];
  said: string[];
  /** How many of the domain model's types a pipeline the person sees writes, of how many; absent when the model was not read. */
  count?: { mapped: number; of: number };
  /** The model's types no pipeline the person sees writes, by name: the drawing's twin for them, as they have no line. */
  notMapped: string[];
  /** Add a pipeline (slice 3): a new pipeline's Connect form, for a holder of Edit pipelines; drawn as a box and said as a link. */
  addHref: string | null;
}
export interface MapTableRow {
  name: string;
  reads: string[];
  writes: string[];
}

const BOX_W = 200;
const BOX_H = 52;
const COL_W = 280;
const ROW_H = 68;
const PAD = 12;
const TOP = 36;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const clip = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);
const nameOf = (p: DrawnPipeline): string => (text(p.label).trim() === "" ? "Unnamed" : text(p.label));

/** A source a pipeline reads: its key (its file, or the pipeline's own node where no file is recorded) and its file. */
interface SourceOf {
  key: string;
  file: string | null;
}
/**
 * The sources a pipeline reads: each source node's file, or, for a pipeline's one source with none recorded, the pipeline's own.
 * A source with no file recorded is that pipeline's own box, said as not recorded: two such sources are never drawn as one file.
 */
function sourcesOf(p: DrawnPipeline): SourceOf[] {
  const nodes = (p.pipeline?.nodes ?? []).filter((n) => n.kind === "source");
  const found: SourceOf[] = nodes.map((n) => {
    const file = text(n.config?.["source_location"]) || (nodes.length === 1 ? text(p.source_location) : "");
    return file !== "" ? { key: file, file } : { key: `${text(p.recipe_id)}/${n.id}`, file: null };
  });
  if (found.length === 0 && text(p.source_location) !== "") found.push({ key: text(p.source_location), file: text(p.source_location) });
  return found.filter((f, i) => found.findIndex((g) => g.key === f.key) === i);
}
const fileWords = (s: SourceOf): string => s.file ?? DRAWING_WORDS.notRecorded;

/** The types a pipeline's row template writes: its items' types, each with its class, and its links' types. */
function typesOf(p: DrawnPipeline): { items: { type: string; pole: string }[]; links: string[] } {
  const t = isObject(p.row_template) ? p.row_template : {};
  const items = (Array.isArray(t["entities"]) ? t["entities"] : []).filter(isObject).map((e) => ({ type: text(e["type"]), pole: text(e["pole_class"]) })).filter((e) => e.type !== "");
  const links = (Array.isArray(t["edges"]) ? t["edges"] : []).filter(isObject).map((l) => text(l["type"])).filter((l) => l !== "");
  return { items, links: [...new Set(links)] };
}

/**
 * How many of the domain model's types the pipelines write, of how many (batch 1, slice 2): the map's count, and Home's (ruling
 * R18). A type a pipeline writes that the model does not hold is not counted either way.
 */
export function typesMapped(pipelines: readonly DrawnPipeline[], model: DomainModel): { mapped: number; of: number } {
  const written = new Set<string>();
  for (const p of pipelines) {
    const t = typesOf(p);
    for (const i of t.items) written.add(i.type);
    for (const l of t.links) written.add(l);
  }
  const modelTypes = [...new Set([...model.items.map((i) => i.type), ...model.links])];
  return { mapped: modelTypes.filter((t) => written.has(t)).length, of: modelTypes.length };
}

/** The outcomes a run has (`RunRow["outcome"]`), as the map says them after a load (batch 1, slice 16). */
const WENT: Record<string, string> = {
  succeeded: DRAWING_WORDS.ran,
  failed: DRAWING_WORDS.failed,
  refused: DRAWING_WORDS.failed,
  blocked: DRAWING_WORDS.failed,
  running: DRAWING_WORDS.running,
  skipped: DRAWING_WORDS.notRun,
  missed: DRAWING_WORDS.notRun,
};
const DEPLOYED = new Set(["published", "flagged"]);

/**
 * How a pipeline's last run went, in words (slice 16): not run for one not deployed or never run; the last run's outcome for one
 * whose runs were read; nothing at all for one whose runs the person may not read, or that could not be read (never a guess).
 */
function lastRunWords(p: DrawnPipeline, runs: Record<string, { status: number; list: unknown[] | undefined }> | null): string | null {
  if (!DEPLOYED.has(text(p.status))) return DRAWING_WORDS.notRun;
  const read = runs?.[text(p.recipe_id)];
  if (read === undefined || read.list === undefined) return null;
  const last = read.list[0];
  if (!isObject(last)) return DRAWING_WORDS.notRun;
  return WENT[text(last["outcome"])] ?? null;
}

/** The table of the same: a row a pipeline, by name, what it reads and what it writes, in words. */
export function mapTableOf(pipelines: readonly DrawnPipeline[]): MapTableRow[] {
  return [...pipelines]
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b), "en-GB", { numeric: true, sensitivity: "base" }))
    .map((p) => {
      const { items, links } = typesOf(p);
      return { name: nameOf(p), reads: sourcesOf(p).map(fileWords), writes: [...new Set([...items.map((i) => i.type), ...links])] };
    });
}

/**
 * The drawing of the pipelines the person may see, or `"tooLarge"` past the cap, or `null` for none. `here` is the map's own
 * address with its case and dataset; `registered` names each file by its registered source's name, for a reader who may read
 * the dataset's sources, or is `null`.
 */
export function mapDrawingOf(
  pipelines: readonly DrawnPipeline[],
  at: {
    here: string;
    registered: ReadonlyMap<string, string> | null;
    model?: DomainModel | null;
    addHref?: string | null;
    chosen?: string | null;
    /** Each deployed pipeline's runs, as the frame read them (slice 16): its status and its list when it was read. */
    runs?: Record<string, { status: number; list: unknown[] | undefined }> | null;
  },
): MapDrawing | "tooLarge" | null {
  const addHref = at.addHref ?? null;
  // With no pipeline, the map is drawn all the same when it has something to show (slice 3): the sources, the model, Add a pipeline.
  if (pipelines.length === 0 && (at.registered?.size ?? 0) === 0 && (at.model === null || at.model === undefined) && addHref === null) return null;
  const sorted = [...pipelines].sort((a, b) => nameOf(a).localeCompare(nameOf(b), "en-GB", { numeric: true, sensitivity: "base" }));
  const files: SourceOf[] = [];
  const items = new Map<string, string>();
  const links: string[] = [];
  const written = new Set<string>();
  // The whole domain model first (slice 2), then any type a pipeline writes that the model does not hold.
  for (const i of at.model?.items ?? []) if (!items.has(i.type)) items.set(i.type, i.pole);
  for (const l of at.model?.links ?? []) if (!links.includes(l)) links.push(l);
  for (const p of sorted) {
    for (const f of sourcesOf(p)) if (!files.some((g) => g.key === f.key)) files.push(f);
    const t = typesOf(p);
    for (const i of t.items) {
      written.add(i.type);
      if (!items.has(i.type)) items.set(i.type, i.pole);
    }
    for (const l of t.links) {
      written.add(l);
      if (!links.includes(l)) links.push(l);
    }
  }
  // Every registered source too (slice 3, the design's S2 and S3), after those the pipelines read: one not yet read is drawn alone.
  for (const file of [...(at.registered?.keys() ?? [])].sort((a, b) => a.localeCompare(b))) if (!files.some((g) => g.key === file)) files.push({ key: file, file });
  const status = (type: string): string => (written.has(type) ? DRAWING_WORDS.mapped : DRAWING_WORDS.notMapped);
  const types = [...items.entries()].sort(([a, ca], [b, cb]) => ca.localeCompare(cb) || a.localeCompare(b));
  const count = files.length + sorted.length + types.length + links.length + (addHref === null ? 0 : 1);
  if (count > MAX_BOXES) return "tooLarge";
  const href = (kind: string, id: string): string => `${at.here}&chosen=${kind}:${encodeURIComponent(id)}#detail`;
  const place = (column: number, row: number): { x: number; y: number } => ({ x: PAD + column * COL_W, y: TOP + row * ROW_H });
  const boxes: MapBox[] = [];
  const add = (column: number, row: number, key: string, kind: string, id: string, title: string, lines: [string, string], cls: string): void => {
    const at0 = place(column, row);
    boxes.push({ key, slug: key.replace(/[^A-Za-z0-9_-]/g, "-"), href: href(kind, id), title, lines: [clip(lines[0], 28), clip(lines[1], 28)], ...at0, w: BOX_W, h: BOX_H, classes: `dataset-map-drawing__box dataset-map-drawing__box--${cls}` });
  };
  files.forEach((f, i) => {
    const name = f.file === null ? undefined : at.registered?.get(f.file);
    add(0, i, `source:${f.key}`, "source", f.key, name === undefined ? `${DRAWING_WORDS.source}: ${fileWords(f)}` : `${DRAWING_WORDS.source}: ${name} (${f.file})`, [name ?? DRAWING_WORDS.source, fileWords(f)], "source");
  });
  sorted.forEach((p, i) => {
    const status = STATUS_WORDS[text(p.status)] ?? text(p.status);
    const went = lastRunWords(p, at.runs ?? null);
    add(1, i, `pipeline:${text(p.recipe_id)}`, "pipeline", text(p.recipe_id), `${DRAWING_WORDS.pipeline}: ${nameOf(p)} (${status})${went === null ? "" : `, ${went}`}`, [nameOf(p), went === null ? status : `${status} · ${went}`], "pipeline");
  });
  if (addHref !== null) {
    add(1, sorted.length, "add:pipeline", "add", "pipeline", DRAWING_WORDS.addPipeline, ["", DRAWING_WORDS.addPipeline], "add");
    (boxes.at(-1) as MapBox).href = addHref;
  }
  // A type's box says whether it is mapped (slice 2) only where the whole model was read; otherwise every type drawn is written.
  const said0 = (type: string): string => (at.model ? `, ${status(type)}` : "");
  const cls = (base: string, type: string): string => (at.model && !written.has(type) ? `${base} dataset-map-drawing__box--unmapped` : base);
  types.forEach(([type, pole], i) => {
    add(2, i, `type:${type}`, "type", type, `${DRAWING_WORDS.item}: ${type} (${pole})${said0(type)}`, [at.model ? `${pole} · ${status(type)}` : pole, type], cls("item", type));
    (boxes.at(-1) as MapBox).klass = pole;
  });
  links.forEach((l, i) => add(2, types.length + i, `link:${l}`, "link", l, `${DRAWING_WORDS.link}: ${l}${said0(l)}`, [at.model ? `${DRAWING_WORDS.links} · ${status(l)}` : DRAWING_WORDS.links, l], cls("link", l)));

  const byKey = new Map(boxes.map((b) => [b.key, b]));
  const lines: MapLine[] = [];
  const said: string[] = [];
  const join = (from: string, to: string, words: string): void => {
    const a = byKey.get(from);
    const b = byKey.get(to);
    if (a === undefined || b === undefined || lines.some((l) => l.from === from && l.to === to)) return;
    const [x1, y1, x2, y2] = [a.x + a.w, a.y + a.h / 2, b.x, b.y + b.h / 2];
    const mid = Math.round((x1 + x2) / 2);
    lines.push({ from, to, d: `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2 - 6} ${y2}`, head: `M ${x2 - 8} ${y2 - 5} L ${x2} ${y2} L ${x2 - 8} ${y2 + 5} Z`, classes: "dataset-map-drawing__line" });
    said.push(words);
  };
  for (const p of sorted) {
    const key = `pipeline:${text(p.recipe_id)}`;
    for (const f of sourcesOf(p)) join(`source:${f.key}`, key, DRAWING_WORDS.reads((f.file === null ? undefined : at.registered?.get(f.file)) ?? fileWords(f), nameOf(p)));
    const t = typesOf(p);
    for (const type of [...new Set(t.items.map((i) => i.type))]) join(key, `type:${type}`, DRAWING_WORDS.writes(nameOf(p), type));
    for (const l of t.links) join(key, `link:${l}`, DRAWING_WORDS.writes(nameOf(p), l));
  }
  // A box chosen (slice 4): it is marked; what a line joins to it stays; every other box and line is faded. Nothing else changes.
  const chosen = at.chosen ?? null;
  if (chosen !== null && byKey.has(chosen)) {
    const near = new Set<string>([chosen]);
    for (const l of lines) if (l.from === chosen || l.to === chosen) near.add(l.from).add(l.to);
    for (const b of boxes) b.classes += b.key === chosen ? " dataset-map-drawing__box--chosen" : near.has(b.key) ? "" : " dataset-map-drawing__box--faded";
    for (const l of lines) if (l.from !== chosen && l.to !== chosen) l.classes += " dataset-map-drawing__line--faded";
  }
  const rows = Math.max(1, files.length, sorted.length + (addHref === null ? 0 : 1), types.length + links.length);
  const modelTypes = at.model ? [...new Set([...at.model.items.map((i) => i.type), ...at.model.links])] : [];
  return {
    ...(at.model ? { count: typesMapped(sorted, at.model) } : {}),
    notMapped: modelTypes.filter((t) => !written.has(t)),
    addHref,
    width: PAD * 2 + 3 * COL_W - (COL_W - BOX_W),
    height: TOP + rows * ROW_H - (ROW_H - BOX_H) + PAD,
    headings: DRAWING_WORDS.columns.map((t, i) => ({ x: PAD + i * COL_W, text: t })),
    boxes,
    lines,
    said,
  };
}
