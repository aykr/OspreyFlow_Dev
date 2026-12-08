/**
 * The pipeline editor's words on the GOV.UK tree, and the plain logic its drawer is drawn from (slice IS4b, the first part of the
 * editor chain; ADR-140 Amendments 22 and 23; `spec/09_INGEST_STUDIO.md` §1.5; Scenario PD). Every later part of the chain adds its
 * words here. Nothing here is a page or a call: a word, or a function from what the Conduit answered to what a template draws.
 *
 * **The words are the React Studio's**, copied, because the pages cannot import a React file: each kind's name is
 * `datasetMapWords.ts`'s `KIND_NAMES` (itself held to `PipelineCanvas.tsx`), each key's label and each choice's words are
 * `StagingDrawer.tsx`'s, `ExpertStepDrawer.tsx`'s, `stagePanels.tsx`'s and `NodeDrawer.tsx`'s, and a target item's three choices
 * are ADR-140 Amendment 23 point 5's (which replace `ElementInspector.tsx`'s two). `tests/glass_trees/
 * test_govuk_pipeline_drawer_scenario.py` holds each word to its source, so a word changed there, or here, is red. The word is
 * Pipeline, never recipe; the definition, never YAML.
 *
 * **What a drawer reads.** Only the pipeline's own read (`GET …/ingest/recipes/{id}`), which the page has already made: the chosen
 * step's `config`, or the chosen item or link of the row template, and the pipeline's other steps' names (for the tables a step
 * reads). It reads nothing per step and asks the Conduit for nothing. Access control is the Conduit's (rules 3 and 4): the page
 * reads this pipeline only once the case's list holds it.
 *
 * **The reader is strict** (rule 2). A body missing a required field of `StudioRecipeDraft` is "could not be read", never a
 * drawer with blanks. A setting the drawer has a label for and the pipeline does not hold is "not set"; a setting it has no label
 * for is shown under its key as stored, so nothing the step holds is left out unseen.
 */
import { identifier } from "../plainName.js";
import { KIND_NAMES } from "./datasetMapWords.js";

/** The drawer's own words. */
export const DRAWER_WORDS = {
  /** `NodeDrawer.tsx`: the drawer's way out is "Close", named "Close the drawer". */
  close: "Close",
  closeLabel: "Close the drawer",
  /** `NodeDrawer.tsx`'s two views. */
  settings: "Settings",
  preview: "Preview",
  drawerLabel: (name: string) => `The drawer of ${name}`,
  readOnly: "This drawer shows the step's settings. Nothing here changes the pipeline.",
  /** One notice for a step, an item or a link the pipeline does not hold, and for one the reader may not see. */
  notInPipeline: "That step is not in this pipeline.",
  unreadable: "This pipeline could not be read just now. Try again in a few minutes.",
  notSet: "not set",
  none: "none",
  asStored: "shown as stored",
  unknownKind: "This build does not know this kind of step, so its settings are shown as stored.",
  unnamed: "Unnamed step",
  /** What the pipeline makes: the row template's items and links (ADR-140 Amendment 23 point 2), after its steps. */
  makesHeading: "What this pipeline makes",
  makesNothing: "This pipeline makes no item or link of the domain model yet.",
  item: (n: number) => `Item ${n}`,
  link: (n: number) => `Link ${n}`,
  itemKind: "Item",
  linkKind: "Link",
  /** `NodeDrawer.tsx`'s Load panel and button. */
  loadWrites: (dataset: string) => `Writes into this case's dataset, ${dataset}, idempotent and revertible by load.`,
  loadRules: "Open load rules",
  loadRulesElsewhere: "Its load rules are set in the Studio in the workspace.",
  /** `NodeDrawer.tsx`'s Profile and Map panels. */
  profile: "Run and read the source's profile.",
  map: "Bind the source's columns to the domain model. The pipeline stays across the top.",
  /** `stagePanels.tsx`'s domain model panel. */
  domain: "What this pipeline's data means. The pack adds its types over the POLE core.",
  /** `StagingDrawer.tsx`'s Union words. */
  union: "Stacks tables with the same columns; each row keeps where it came from.",
} as const;

/** Each key's label, as the React drawer gives it (the file each comes from is the scenario test's to hold). */
export const KEY_LABELS = {
  // stagePanels.tsx: a source and the domain model.
  connectorProfile: "Connector profile",
  sourceLocation: "Source location",
  registeredSource: "Registered source",
  pack: "Domain pack",
  // stagePanels.tsx: Extract and Enrich.
  library: "Library",
  media: "Media kind",
  output: "Findings go to",
  geocoder: "Geocode against",
  // StagingDrawer.tsx: every staging step.
  stepName: "Step name",
  reads: "Reads",
  referenceList: "Reference list",
  matchOnColumn: "Match on column",
  normaliseKey: "Normalise the key with (optional)",
  leftTable: "Left table",
  rightTable: "Right table",
  leftKey: "Left key column",
  rightKey: "Right key column",
  normaliseBoth: "Normalise both keys with (optional)",
  keep: "Keep",
  bringAcross: "Columns to bring across",
  conditions: "Conditions",
  newColumn: "New column",
  operation: "Operation",
  columnsItReads: "Columns it reads",
  operationSettings: "Settings",
  tablesToStack: "Tables to stack",
  sameRowWhen: "Same row when this column matches",
  // ExpertStepDrawer.tsx: the SQL step and the fuzzy match.
  tablesItReads: "Tables it reads",
  select: "SELECT",
  summary: "What it does, in plain words",
  comparisons: "Comparisons",
  blocking: "Blocking keys",
  threshold: "Threshold (between 0 and 1; part of the version)",
  sameAs: "The SAME_AS it writes, between two elements of Map's template",
  leftElement: "The left row's element",
  matchedElement: "The matched row's element",
  // ElementInspector.tsx: a target item and a target link.
  itemType: "Entity type",
  itemClass: "POLE class",
  matchOn: "Match on",
  onMatch: "On match",
  linkType: "Link type for this link",
  linkFrom: "From",
  linkTo: "To",
  // NodeDrawer.tsx: the load.
  dataset: "Dataset",
  loadRules: "Load rules",
} as const;

/** A Join's `how` (`StagingDrawer.tsx`, the Keep select). */
export const JOIN_HOW: Record<string, string> = { inner: "Only left rows with a match", left: "Every left row" };

/** A Filter condition's test (`StagingDrawer.tsx`, `FILTER_TESTS`). */
export const FILTER_TESTS: Record<string, string> = { not_null: "has a value", null: "is empty", equals: "equals", in: "is one of" };

/** Derive's operations (`StagingDrawer.tsx`, `OPERATION_WORDS`). */
export const DERIVE_OPERATIONS: Record<string, string> = {
  concat: "Join columns into one",
  split: "Take one part of a column",
  substring: "Take characters from a column",
  date_parse: "Read a date",
  arithmetic: "Add, subtract, multiply or divide",
  case_when: "Write a value for each value",
  normalise: "Normalise with a Knowledge Adapter",
};

/** A fuzzy match's comparisons and blocking keys (`ExpertStepDrawer.tsx`, `METHOD_WORDS` and `BLOCK_WORDS`). */
export const FUZZY_METHODS: Record<string, string> = {
  jaro_winkler: "Name similarity (Jaro-Winkler)",
  levenshtein: "Spelling distance (Levenshtein)",
  exact: "Exactly the same",
};
export const FUZZY_BLOCKS: Record<string, string> = { exact: "the same value", soundex: "the same sound (Soundex)", year: "the same year" };

/** A target item's three choices (ADR-140 Amendment 23 point 5), none chosen for the person. */
export const ON_MATCH: Record<string, string> = { reference: "use it, or create", reference_only: "use it only", create: "create" };

/** `stagePanels.tsx`'s Extract and Enrich choices. */
export const EXTRACT_LIBRARIES: Record<string, string> = {
  stanza: "Stanza (fast recogniser)",
  spacy: "spaCy (fast recogniser)",
  transformers: "Transformers NER (fast recogniser)",
  model: "The deployment's language model (deep)",
  whisper: "faster-whisper (audio transcription)",
  vision: "The deployment's vision model (image and video)",
};
export const EXTRACT_MEDIA: Record<string, string> = { text: "Document (text)", image: "Image", audio: "Audio" };
export const EXTRACT_OUTPUT: Record<string, string> = {
  review_queue: "The review queue (bulk accept)",
  inferred_graph: "The graph, as inferred — never asserted",
};
export const GEOCODERS: Record<string, string> = {
  local_gazetteer: "The loaded gazetteers (on this deployment)",
  online_allowlist: "An allowed online provider — disclosed per run",
};

// ------------------------------------------------------------------------------------------------------ the reader

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";

/**
 * `StudioRecipeDraft`'s required fields (`packages/schemas/ingest.py`), each with the test of its type: a body missing one, or
 * giving it the wrong type, is not a pipeline.
 */
export const REQUIRED_FIELDS: Record<string, (value: unknown) => boolean> = {
  recipe_id: isText,
  version: (v) => typeof v === "number" && Number.isInteger(v),
  status: isText,
  label: isText,
  owning_unit: isText,
  created_by: isText,
  created_at: isText,
  ready_for_profile: (v) => typeof v === "boolean",
};

/** Whether the body has every required field of a pipeline, each of its type. */
export function isWholePipeline(body: unknown): body is Record<string, unknown> {
  return isObject(body) && Object.entries(REQUIRED_FIELDS).every(([field, sound]) => Object.hasOwn(body, field) && sound(body[field]));
}

/** What the address asks the drawer to show: a step by its id, or an item or a link by its place in the row template. */
export type Chosen = { at: "step"; id: string } | { at: "item"; n: number } | { at: "link"; n: number };

/** One line of the drawer: a label and its value in words. `code` marks a value shown as written (an SQL step's SELECT). */
export interface DrawerRow {
  key: string;
  value: string;
  code?: boolean;
}

export interface DrawerView {
  /** The card's title: the step's name, and its kind beside it. */
  title: string;
  kind: string;
  label: string;
  /** Words about the step that are not a setting (React's panel text), before the rows. */
  lines: string[];
  rows: DrawerRow[];
  /** Whether this is the load, whose drawer says where its load rules are set. */
  isLoad: boolean;
  /** The load's link to its load rules, where the tree serves that page; otherwise `null`, and the drawer says so in words. */
  loadRules: { href: string; text: string } | null;
  closeHref: string;
  previewHref: string;
  /** The drawer's settings, from its preview (slice PV1): the same address without `&view=preview`. */
  settingsHref: string;
}

/** What the page draws of the pipeline's items and links, after its steps: each a link to its own drawer. */
export interface MadeThing {
  heading: string;
  kind: string;
  name: string;
  href: string;
  anchor: string;
  current: boolean;
}

interface Where {
  /** The pipeline's own page (`pipelineHref`), to which the drawer's links add their part. */
  pipelineHref: string;
  /** The name of the dataset the pipeline loads into, as the case's list names it. */
  datasetName: string;
  /** The load rules page's address for this pipeline, or `undefined` where this tree does not serve that page. */
  loadRulesHref: string | undefined;
  /** The anchor of the chosen step on the page (`step-<n>`, IS4a's), for Close. */
  anchor: string;
}

const textOr = (value: unknown, otherwise: string = DRAWER_WORDS.notSet): string =>
  isText(value) && value.trim() !== "" ? value : typeof value === "number" || typeof value === "boolean" ? String(value) : otherwise;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const wordFor = (words: Record<string, string>, value: unknown): string =>
  isText(value) && Object.hasOwn(words, value) ? (words[value] as string) : isText(value) && value !== "" ? `${value} (${DRAWER_WORDS.asStored})` : DRAWER_WORDS.notSet;

/** The graph's nodes, by id, with their kinds and labels: the names of the tables a step reads. */
function nodesOf(body: Record<string, unknown>): Map<string, { kind: string; label: string; settings: Record<string, unknown> }> {
  const found = new Map<string, { kind: string; label: string; settings: Record<string, unknown> }>();
  const graph = body["pipeline"];
  if (!isObject(graph)) return found;
  for (const node of list(graph["nodes"])) {
    if (!isObject(node) || !isText(node["id"]) || !isText(node["kind"])) continue;
    const settings = node["config"];
    found.set(node["id"], { kind: node["kind"], label: isText(node["label"]) ? node["label"] : "", settings: isObject(settings) ? settings : {} });
  }
  return found;
}

const kindName = (kind: string): string => (Object.hasOwn(KIND_NAMES, kind) ? (KIND_NAMES[kind] as string) : kind);
const nameOf = (label: string): string => (label.trim() === "" ? DRAWER_WORDS.unnamed : label);

/** A table a step reads, by its step's or source's name where the pipeline holds it, else as stored. */
function tableName(table: unknown, nodes: ReturnType<typeof nodesOf>): string {
  if (!isText(table) || table === "") return DRAWER_WORDS.notSet;
  const node = nodes.get(table);
  return node === undefined ? `${table} (${DRAWER_WORDS.asStored})` : `${nameOf(node.label)} (${kindName(node.kind)})`;
}

/** The columns a Lookup, a Join or a fuzzy match brings across, each with the name it is given. */
function addedColumns(value: unknown): string {
  const words = list(value)
    .filter(isObject)
    .map((c) => (isText(c["as"]) && c["as"] !== "" ? `${textOr(c["column"])} as ${c["as"]}` : textOr(c["column"])));
  return words.length === 0 ? DRAWER_WORDS.none : words.join("; ");
}

const names = (value: unknown): string => {
  const words = list(value).map((v) => textOr(v));
  return words.length === 0 ? DRAWER_WORDS.none : words.join("; ");
};

function filterConditions(value: unknown): string {
  const words = list(value)
    .filter(isObject)
    .map((c) => {
      const field = textOr(c["field"]);
      if (c["is"] !== undefined && c["is"] !== null) return `${field} ${wordFor(FILTER_TESTS, c["is"])}`;
      if (c["equals"] !== undefined && c["equals"] !== null) return `${field} ${FILTER_TESTS["equals"]} ${textOr(c["equals"])}`;
      if (Array.isArray(c["in"])) return `${field} ${FILTER_TESTS["in"]} ${list(c["in"]).map((v) => textOr(v)).join(", ")}`;
      return `${field}: ${DRAWER_WORDS.notSet}`;
    });
  return words.length === 0 ? DRAWER_WORDS.none : words.join("; ");
}

/** A Derive's settings, each by its React label (`StagingDrawer.tsx`, `OperationSettings`). */
export const SETTING_LABELS: Record<string, string> = {
  separator: "Separator",
  delimiter: "Delimiter",
  part: "Part (0 is the first)",
  start: "First character (0 is the first)",
  length: "How many characters (optional)",
  date_order: "Date order",
  tz: "Time zone (optional)",
  op: "Arithmetic",
  constant: "A number in place of a second column (optional)",
  otherwise: "Otherwise (optional)",
  adapter: "Knowledge Adapter",
};
const DATE_ORDERS: Record<string, string> = { dmy: "Day, month, year", mdy: "Month, day, year" };
const ARITHMETIC: Record<string, string> = { add: "Add", subtract: "Subtract", multiply: "Multiply", divide: "Divide" };

function deriveSettings(value: unknown): string {
  if (!isObject(value)) return DRAWER_WORDS.none;
  const words: string[] = [];
  for (const [key, setting] of Object.entries(value)) {
    if (key === "cases") {
      for (const c of list(setting).filter(isObject)) words.push(`When the value is ${textOr(c["equals"])}, write ${textOr(c["then"])}`);
      continue;
    }
    const label = Object.hasOwn(SETTING_LABELS, key) ? (SETTING_LABELS[key] as string) : `${key} (${DRAWER_WORDS.asStored})`;
    const shown = key === "date_order" ? wordFor(DATE_ORDERS, setting) : key === "op" ? wordFor(ARITHMETIC, setting) : textOr(setting);
    words.push(`${label}: ${shown}`);
  }
  return words.length === 0 ? DRAWER_WORDS.none : words.join("; ");
}

function comparisons(value: unknown, words: Record<string, string>): string {
  const found = list(value)
    .filter(isObject)
    .map((c) => `${textOr(c["left"])} with ${textOr(c["right"])}: ${wordFor(words, c["method"])}`);
  return found.length === 0 ? DRAWER_WORDS.none : found.join("; ");
}

/** The keys each kind's drawer gives a label of its own; any other key the step holds is shown under its key, as stored. */
const OWN_KEYS: Record<string, readonly string[]> = {
  domain_model: ["pack"],
  source: ["connector_profile", "source_location", "source_id"],
  profile: [],
  map: [],
  load: ["dataset_id"],
  extract: ["library", "media", "output"],
  enrich: ["geocoder"],
  lookup: ["input", "list", "on", "normalise", "add"],
  join: ["left", "right", "left_key", "right_key", "normalise", "how", "add"],
  filter: ["input", "keep"],
  derive: ["input", "column", "operation", "columns", "settings"],
  union: ["inputs"],
  dedupe: ["input", "on"],
  sql: ["inputs", "select", "summary"],
  fuzzy_match: ["left", "right", "compare", "block_on", "threshold", "add", "same_as"],
};

function stepRows(kind: string, s: Record<string, unknown>, nodes: ReturnType<typeof nodesOf>, where: Where): { lines: string[]; rows: DrawerRow[] } {
  const L = KEY_LABELS;
  const row = (key: string, value: string, code = false): DrawerRow => (code ? { key, value, code } : { key, value });
  const tables = (value: unknown): string => {
    const found = list(value).map((t) => tableName(t, nodes));
    return found.length === 0 ? DRAWER_WORDS.none : found.join("; ");
  };
  switch (kind) {
    case "domain_model":
      return { lines: [DRAWER_WORDS.domain], rows: [row(L.pack, textOr(s["pack"]))] };
    case "source": {
      const rows = [row(L.connectorProfile, textOr(s["connector_profile"])), row(L.sourceLocation, textOr(s["source_location"]))];
      if (isText(s["source_id"]) && s["source_id"] !== "") rows.push(row(L.registeredSource, s["source_id"]));
      return { lines: [], rows };
    }
    case "profile":
      return { lines: [DRAWER_WORDS.profile], rows: [] };
    case "map":
      return { lines: [DRAWER_WORDS.map], rows: [] };
    case "load":
      return { lines: [DRAWER_WORDS.loadWrites(where.datasetName)], rows: [row(L.dataset, where.datasetName)] };
    case "extract":
      return {
        lines: [],
        rows: [row(L.library, wordFor(EXTRACT_LIBRARIES, s["library"] ?? "stanza")), row(L.media, wordFor(EXTRACT_MEDIA, s["media"] ?? "text")), row(L.output, wordFor(EXTRACT_OUTPUT, s["output"] ?? "review_queue"))],
      };
    case "enrich":
      return { lines: [], rows: [row(L.geocoder, wordFor(GEOCODERS, s["geocoder"] ?? "local_gazetteer"))] };
    case "lookup":
      return {
        lines: [],
        rows: [row(L.reads, tableName(s["input"], nodes)), row(L.referenceList, textOr(s["list"])), row(L.matchOnColumn, textOr(s["on"])), row(L.normaliseKey, textOr(s["normalise"])), row(L.bringAcross, addedColumns(s["add"]))],
      };
    case "join":
      return {
        lines: [],
        rows: [
          row(L.leftTable, tableName(s["left"], nodes)),
          row(L.rightTable, tableName(s["right"], nodes)),
          row(L.leftKey, textOr(s["left_key"])),
          row(L.rightKey, textOr(s["right_key"])),
          row(L.normaliseBoth, textOr(s["normalise"])),
          row(L.keep, wordFor(JOIN_HOW, s["how"] ?? "inner")),
          row(L.bringAcross, addedColumns(s["add"])),
        ],
      };
    case "filter":
      return { lines: [], rows: [row(L.reads, tableName(s["input"], nodes)), row(L.conditions, filterConditions(s["keep"]))] };
    case "derive":
      return {
        lines: [],
        rows: [row(L.reads, tableName(s["input"], nodes)), row(L.newColumn, textOr(s["column"])), row(L.operation, wordFor(DERIVE_OPERATIONS, s["operation"])), row(L.columnsItReads, names(s["columns"])), row(L.operationSettings, deriveSettings(s["settings"]))],
      };
    case "union":
      return { lines: [DRAWER_WORDS.union], rows: [row(L.tablesToStack, tables(s["inputs"]))] };
    case "dedupe":
      return { lines: [], rows: [row(L.reads, tableName(s["input"], nodes)), row(L.sameRowWhen, names(s["on"]))] };
    case "sql":
      return { lines: [], rows: [row(L.tablesItReads, tables(s["inputs"])), row(L.summary, textOr(s["summary"])), row(L.select, textOr(s["select"]), true)] };
    case "fuzzy_match": {
      const same = isObject(s["same_as"]) ? s["same_as"] : {};
      return {
        lines: [],
        rows: [
          row(L.leftTable, tableName(s["left"], nodes)),
          row(L.rightTable, tableName(s["right"], nodes)),
          row(L.comparisons, comparisons(s["compare"], FUZZY_METHODS)),
          row(L.blocking, comparisons(s["block_on"], FUZZY_BLOCKS)),
          row(L.threshold, textOr(s["threshold"])),
          row(L.bringAcross, addedColumns(s["add"])),
          row(L.leftElement, textOr(same["left"])),
          row(L.matchedElement, textOr(same["right"])),
        ],
      };
    }
    default:
      return { lines: [DRAWER_WORDS.unknownKind], rows: [] };
  }
}

/** Any key the step holds that its kind's drawer has no label for: shown under its key, as stored, so none is hidden unseen. */
function otherRows(kind: string, s: Record<string, unknown>): DrawerRow[] {
  const own = OWN_KEYS[kind] ?? [];
  return Object.entries(s)
    .filter(([key]) => !own.includes(key))
    .map(([key, value]) => ({ key: `${key} (${DRAWER_WORDS.asStored})`, value: isText(value) || typeof value === "number" || typeof value === "boolean" ? String(value) : JSON.stringify(value) }));
}

/** The row template's items and links (`RowTemplate`), as the pipeline holds them, or empty lists. */
function templateOf(body: Record<string, unknown>): { items: Record<string, unknown>[]; links: Record<string, unknown>[] } {
  const template = body["row_template"];
  if (!isObject(template)) return { items: [], links: [] };
  return { items: list(template["entities"]).filter(isObject), links: list(template["edges"]).filter(isObject) };
}

const itemName = (item: Record<string, unknown>): string => textOr(item["type"], DRAWER_WORDS.unnamed);

/** The anchor of an item or link on the page. */
export const madeAnchor = (at: "item" | "link", n: number): string => `${at}-${n}`;

/** The items and links the pipeline makes, each a link to its own drawer (`&item=<n>`, `&link=<n>`). */
export function madeThings(body: unknown, pipelineHref: string, chosen: Chosen | null): MadeThing[] {
  if (!isObject(body)) return [];
  const { items, links } = templateOf(body);
  const refs = new Map(items.map((item) => [textOr(item["ref"], ""), itemName(item)]));
  const named = (ref: unknown): string => (isText(ref) && refs.has(ref) ? (refs.get(ref) as string) : textOr(ref));
  return [
    ...items.map((item, at) => ({
      heading: DRAWER_WORDS.item(at + 1),
      kind: DRAWER_WORDS.itemKind,
      name: itemName(item),
      href: `${pipelineHref}&item=${at + 1}#drawer`,
      anchor: madeAnchor("item", at + 1),
      current: chosen?.at === "item" && chosen.n === at + 1,
    })),
    ...links.map((link, at) => ({
      heading: DRAWER_WORDS.link(at + 1),
      kind: DRAWER_WORDS.linkKind,
      name: `${textOr(link["type"], DRAWER_WORDS.unnamed)}: ${named(link["from"])} to ${named(link["to"])}`,
      href: `${pipelineHref}&link=${at + 1}#drawer`,
      anchor: madeAnchor("link", at + 1),
      current: chosen?.at === "link" && chosen.n === at + 1,
    })),
  ];
}

/**
 * The drawer of the chosen step, item or link, from the pipeline's own read, or `null` when the pipeline does not hold it (one
 * answer for every reason: the caller says `notInPipeline`). The caller has already found the body a whole pipeline.
 */
export function drawerOf(body: Record<string, unknown>, chosen: Chosen, where: Where): DrawerView | null {
  const nodes = nodesOf(body);
  const base = { isLoad: false, loadRules: null, closeHref: `${where.pipelineHref}#${where.anchor}` };
  if (chosen.at === "step") {
    const node = nodes.get(chosen.id);
    if (node === undefined) return null;
    const { lines, rows } = stepRows(node.kind, node.settings, nodes, where);
    const kind = kindName(node.kind);
    const label = nameOf(node.label);
    return {
      ...base,
      title: label,
      kind,
      label: DRAWER_WORDS.drawerLabel(label),
      lines,
      rows: [{ key: KEY_LABELS.stepName, value: label }, ...rows, ...otherRows(node.kind, node.settings)],
      isLoad: node.kind === "load",
      loadRules: node.kind === "load" && where.loadRulesHref !== undefined ? { href: where.loadRulesHref, text: DRAWER_WORDS.loadRules } : null,
      previewHref: `${where.pipelineHref}&step=${encodeURIComponent(chosen.id)}&view=preview#drawer`,
      settingsHref: `${where.pipelineHref}&step=${encodeURIComponent(chosen.id)}#drawer`,
    };
  }
  const { items, links } = templateOf(body);
  if (chosen.at === "item") {
    const item = items[chosen.n - 1];
    if (item === undefined) return null;
    const name = itemName(item);
    return {
      ...base,
      title: name,
      kind: DRAWER_WORDS.itemKind,
      label: DRAWER_WORDS.drawerLabel(name),
      lines: [],
      rows: [
        { key: KEY_LABELS.itemType, value: textOr(item["type"]) },
        { key: KEY_LABELS.itemClass, value: textOr(item["pole_class"]) },
        { key: KEY_LABELS.matchOn, value: textOr(item["match_on"]) },
        { key: KEY_LABELS.onMatch, value: wordFor(ON_MATCH, item["on_match"] ?? "create") },
      ],
      previewHref: `${where.pipelineHref}&item=${chosen.n}&view=preview#drawer`,
      settingsHref: `${where.pipelineHref}&item=${chosen.n}#drawer`,
    };
  }
  const link = links[chosen.n - 1];
  if (link === undefined) return null;
  const refs = new Map(items.map((item) => [textOr(item["ref"], ""), itemName(item)]));
  const named = (ref: unknown): string => (isText(ref) && refs.has(ref) ? (refs.get(ref) as string) : textOr(ref));
  const type = textOr(link["type"], DRAWER_WORDS.unnamed);
  return {
    ...base,
    title: type,
    kind: DRAWER_WORDS.linkKind,
    label: DRAWER_WORDS.drawerLabel(type),
    lines: [],
    rows: [
      { key: KEY_LABELS.linkType, value: textOr(link["type"]) },
      { key: KEY_LABELS.linkFrom, value: named(link["from"]) },
      { key: KEY_LABELS.linkTo, value: named(link["to"]) },
    ],
    previewHref: `${where.pipelineHref}&link=${chosen.n}&view=preview#drawer`,
      settingsHref: `${where.pipelineHref}&link=${chosen.n}#drawer`,
  };
}

/** The step, item or link an address asks for, or `undefined` for one that names none rightly; `null` when it asks for none. */
export function chosenOf(query: Record<string, unknown>): Chosen | null | undefined {
  const count = (value: unknown): number | undefined => (typeof value === "string" && /^[1-9][0-9]{0,4}$/.test(value) ? Number(value) : undefined);
  const { step, item, link } = query;
  const asked = [step, item, link].filter((value) => value !== undefined).length;
  if (asked === 0) return null;
  // Two at once, or one that is not one plain name or count, names nothing: the same notice as a step the pipeline lacks.
  if (asked > 1) return undefined;
  if (step !== undefined) {
    const id = identifier(step);
    return id === undefined ? undefined : { at: "step", id };
  }
  const n = count(item ?? link);
  return n === undefined ? undefined : { at: item !== undefined ? "item" : "link", n };
}
