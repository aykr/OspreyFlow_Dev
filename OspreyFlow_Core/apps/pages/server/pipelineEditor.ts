/**
 * The pipeline editor's page on the GOV.UK tree (slice IS4c1): what the editing forms draw, and what each POST does with the
 * working copy (`pipelineEditing.ts` holds the edits, the reads and the save). `pipelines.ts` calls `editorPage` for
 * `&view=edit` and for a POST that carries `working`.
 */
import type { Request } from "express";

import type { Conduit } from "./conduit.js";
import {
  DERIVE_SETTINGS,
  EDIT_WORDS,
  FILTER_CHOICES,
  ONE_INPUT,
  SETTABLE,
  columnsOf,
  editAsSql,
  sqlCheckOf,
  EXPERT,
  EXPERT_RIGHT,
  lineTo,
  linesInto,
  unlineFrom,
  TEXT_ADAPTERS,
  addTo,
  applyTo,
  canonical,
  gateOf,
  offeredOf,
  readWorking,
  removeFrom,
  rightsOf,
  savePipeline,
  sourcesOf,
} from "./pipelineEditing.js";
import type { Columns, Edited, Gate, OfferedList, Source } from "./pipelineEditing.js";
import { KIND_NAMES } from "./views/datasetMapWords.js";
import { DERIVE_OPERATIONS, FUZZY_BLOCKS, FUZZY_METHODS, KEY_LABELS, SETTING_LABELS, drawerOf } from "./views/pipelineWords.js";
import { readPipeline } from "./views/pipelinesWords.js";
import { ITEM_TIP, LINK_TIP, SOURCE_TIP, STEP_TIPS, canvasOf, withArticle } from "./views/pipelineCanvasWords.js";
import type { CanvasView } from "./views/pipelineCanvasWords.js";
import type { DrawnStep } from "./views/pipelinesWords.js";
import { TARGET_WORDS, addTargetItem, addTargetLink, applyItem, chooseLink, lineIntoTargets, modelOf, readTemplate, removeTarget, tableName, templateIn, writesSomething } from "./pipelineTargets.js";
import type { TargetEdit } from "./pipelineTargets.js";
import { actionsView } from "./pipelineActions.js";
import { catalogueOf, columnsOf as mapColumnsOf, handlingOf, mapActionOf, mapCarried, mapViewOf, readUnmapped } from "./mapStep.js";
import type { MapState, MapView, Template as MapTemplate } from "./mapStep.js";
import type { ActionsView } from "./pipelineActions.js";
import { PREVIEW_WORDS, previewOf } from "./pipelinePreview.js";
import { ConduitUnreachable, v1 } from "./conduit.js";
import { readProfile } from "./views/sourcePageWords.js";

/** The pipeline's own source's columns, from its own profile (`GET …/profile`) as the person may read it (slice 10); null when not read. */
async function ownProfileColumns(conduit: Conduit, at: { caseId: string; pipelineId: string }): Promise<string[] | null> {
  try {
    const reply = await conduit({ path: v1("investigations", at.caseId, "ingest", "recipes", at.pipelineId, "profile") });
    const json = reply.json as { columns?: unknown } | undefined;
    if (reply.status !== 200 || !Array.isArray(json?.columns)) return null;
    const names = (json.columns as unknown[]).map((c) => (c as { name?: unknown } | null)?.name).filter((n): n is string => typeof n === "string");
    return names.length > 0 ? names : null;
  } catch (error) {
    if (error instanceof ConduitUnreachable) return null;
    throw error;
  }
}

/** A registered source's columns, from its profile as the person may read it (batch 1, slice 10); null when not read. */
async function profileColumns(conduit: Conduit, datasetId: string, sourceId: string): Promise<string[] | null> {
  try {
    const reply = await conduit({ path: v1("datasets", datasetId, "sources", sourceId, "profile") });
    const profile = reply.status === 200 ? readProfile(reply.json) : undefined;
    return profile === undefined ? null : profile.columns.map((c) => c.name);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return null;
    throw error;
  }
}
import type { PreviewView } from "./pipelinePreview.js";

type Graph = { nodes?: { id: string; kind: string; label: string; config?: Record<string, unknown> }[]; edges?: { source: string; target: string }[] };

export type Field =
  | { kind: "text"; name: string; label: string; value: string; hint?: string }
  | { kind: "select"; name: string; label: string; value: string; options: { value: string; label: string }[] }
  | { kind: "legend"; text: string }
  | { kind: "radios"; name: string; label: string; value: string; options: { value: string; label: string }[] }
  | { kind: "check"; name: string; label: string; checked: boolean }
  | { kind: "hidden"; name: string; value: string }
  | { kind: "words"; text: string }
  | { kind: "textarea"; name: string; label: string; value: string; hint?: string }
  | { kind: "code"; label: string; value: string };

export interface EditView {
  heading: string;
  /** Back to the dataset map (batch 1, slice 8; ruling R9): the map of the pipeline's own dataset, with the pipeline chosen. */
  backToMapHref: string;
  notSaved: string;
  working: string;
  base: string;
  changes: number;
  gate: Gate;
  /** An edit refused, in words. */
  notice: string | null;
  /** A save refused, each line one of the Conduit's words. */
  problems: string[];
  steps: (DrawnStep & { action: string; slug: string })[];
  add: { sources: { value: string; label: string }[] | null; sourcesWords: string | null; steps: { value: string; label: string }[] };
  reads: { value: string; label: string }[];
  open: {
    id: string;
    heading: string;
    fields: Field[];
    settable: boolean;
    words: string | null;
    lines: { from: string; name: string; side: string; action: string }[];
    /** Whether the step may be removed here: not an expert step, for a person without the right (slice IS4h). */
    removable: boolean;
    /** Edit as SQL, for a holder of `write_sql_transforms` alone (slice IS4h; O5 (a)). */
    editAsSql: boolean;
    /** An SQL step's Check SQL, for a holder alone. */
    checkSql: boolean;
    /** The window's preview at this step (batch 1, slice 17): of the working copy, as the person may read it. */
    preview: PreviewView;
    /** The pipeline's definition, folded away beneath the window: its own view. */
    definitionHref: string;
  } | null;
  /** What Check SQL said: the sandbox's gate's words, or that it refuses nothing, or why it could not be asked. */
  sqlCheck: { problems: string[]; clean: boolean; refused: string | null } | null;
  /** The line form (slice IS4c2): from any source or step, into any step, with the side for a Join. */
  line: { from: { value: string; label: string }[]; to: { value: string; label: string }[] };
  /** What an edit did that the person should know (a line that replaced what a step read). */
  said: string | null;
  targets: TargetsView;
  /** Test, Deploy, and Deploy and run now (slice IS4e): what is offered, by right, over a saved pipeline that writes something. */
  actions: ActionsView;
  discardHref: string;
  /** The canvas of the working copy (slice IS4g2a), its boxes naming the buttons above that open and remove each. */
  canvas: CanvasView | "tooLarge" | null;
  /** The columns ignored, carried in every form (slice IS4m1a), and the Map step when it is open. */
  unmapped: string;
  map: MapView | null;
}

/** The targets as the editor draws them (slice IS4c3): each item and link a button to its drawer, and their one table. */
export interface TargetsView {
  table: string;
  writesNothing: boolean;
  things: { heading: string; kind: string; name: string; action: string; slug: string }[];
  types: { group: string; options: { value: string; label: string }[] }[] | null;
  typesWords: string | null;
  items: { value: string; label: string }[];
  /** An item's or a link's drawer, when one is open. */
  open:
    | { kind: "item"; ref: string; heading: string; name: string; type: string; poleClass: string; choice: string; matchOn: string; findable: string[] }
    | { kind: "link"; index: number; heading: string; type: string; from: string; to: string }
    | null;
  /** The link chooser, after From and To were chosen. */
  newLink: { from: string; to: string; fromName: string; toName: string; types: string[] } | null;
  template: string;
  baseTemplate: string;
}

export type EditorAnswer = { kind: "page"; status: number; view: EditView } | { kind: "saved"; location: string } | { kind: "tampered" };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown): string => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The fields of an open step's settings form, its stored values filled in, each repeating group with one blank row more. */
/** A key column of one side: a select of the box's columns where they are known, a sentence where they are withheld, else a field. */
function keyField(name: string, label: string, value: string, columns: Columns | undefined): Field[] {
  if (columns?.kind === "withheld") return [{ kind: "words", text: `${label}: ${EDIT_WORDS.noColumns}` }];
  if (columns?.kind === "known") return [{ kind: "select", name, label, value, options: [{ value: "", label: EDIT_WORDS.noneChosen }, ...columns.columns.map((c) => ({ value: c, label: c }))] }];
  return [{ kind: "text", name, label, value, hint: EDIT_WORDS.typeColumns }];
}

function fieldsOf(node: NonNullable<Graph["nodes"]>[number], graph: Graph, lists: OfferedList[] | null, sides: { left?: Columns; right?: Columns } = {}, refs?: string[]): { fields: Field[]; words: string | null } {
  const L = KEY_LABELS;
  const c = node.config ?? {};
  const tables = (graph.nodes ?? [])
    .filter((n) => n.id !== node.id && (n.kind === "source" || Object.hasOwn(KIND_NAMES, n.kind)) && n.kind !== "domain_model" && n.kind !== "profile" && n.kind !== "map" && n.kind !== "load")
    .map((n) => ({ value: n.id, label: `${n.label || n.id} (${KIND_NAMES[n.kind] ?? n.kind})` }));
  const head: Field[] = [
    { kind: "text", name: "s_label", label: L.stepName, value: node.label },
    { kind: "select", name: "s_input", label: L.reads, value: str(c["input"]), options: tables },
  ];
  const columnRows = (prefix: string, values: string[], legend: string): Field[] => [
    { kind: "legend", text: legend },
    ...[...values, ""].map((v, i): Field => ({ kind: "text", name: `${prefix}${i + 1}_column`, label: EDIT_WORDS.column(i + 1), value: v })),
  ];
  switch (node.kind) {
    case "lookup": {
      const added = list(c["add"]).filter(isObject);
      return {
        words: lists === null ? EDIT_WORDS.listsUnreadable : null,
        fields: [
          ...head,
          { kind: "select", name: "s_list", label: L.referenceList, value: str(c["list"]), options: [{ value: "", label: EDIT_WORDS.noneChosen }, ...(lists ?? []).map((l) => ({ value: l.id, label: l.name }))] },
          { kind: "text", name: "s_on", label: L.matchOnColumn, value: str(c["on"]) },
          { kind: "select", name: "s_normalise", label: L.normaliseKey, value: str(c["normalise"]), options: [{ value: "", label: EDIT_WORDS.noneChosen }, ...TEXT_ADAPTERS.map((a) => ({ value: a, label: a }))] },
          { kind: "legend", text: L.bringAcross },
          ...[...added, {}].flatMap((a, i): Field[] => [
            { kind: "text", name: `a${i + 1}_column`, label: EDIT_WORDS.column(i + 1), value: str((a as Record<string, unknown>)["column"]) },
            { kind: "text", name: `a${i + 1}_as`, label: EDIT_WORDS.nameIt(i + 1), value: str((a as Record<string, unknown>)["as"]) },
          ]),
        ],
      };
    }
    case "filter": {
      const keep = list(c["keep"]).filter(isObject);
      return {
        words: null,
        fields: [
          ...head,
          ...[...keep, {}].flatMap((k, i): Field[] => {
            const cond = k as Record<string, unknown>;
            const test = cond["is"] !== undefined ? str(cond["is"]) : cond["in"] !== undefined ? "in" : cond["equals"] !== undefined ? "equals" : "equals";
            const value = cond["in"] !== undefined ? list(cond["in"]).map(str).join("|") : str(cond["equals"]);
            return [
              { kind: "legend", text: EDIT_WORDS.condition(i + 1) },
              { kind: "text", name: `c${i + 1}_field`, label: EDIT_WORDS.column(i + 1), value: str(cond["field"]) },
              { kind: "select", name: `c${i + 1}_test`, label: EDIT_WORDS.test(i + 1), value: test, options: FILTER_CHOICES.map((f) => ({ value: f.value, label: f.words })) },
              { kind: "text", name: `c${i + 1}_value`, label: EDIT_WORDS.value(i + 1), value, hint: EDIT_WORDS.valueHint },
            ];
          }),
        ],
      };
    }
    case "derive": {
      const operation = str(c["operation"]) || "concat";
      const settings = isObject(c["settings"]) ? c["settings"] : {};
      const typed: Field[] = (DERIVE_SETTINGS[operation] ?? []).map((key): Field => {
        const label = SETTING_LABELS[key] ?? key;
        if (key === "date_order") return { kind: "select", name: `d_${key}`, label, value: str(settings[key]), options: [{ value: "", label: "ISO 8601 (year first)" }, { value: "dmy", label: "Day, month, year" }, { value: "mdy", label: "Month, day, year" }] };
        if (key === "op") return { kind: "select", name: `d_${key}`, label, value: str(settings[key]) || "add", options: ["add", "subtract", "multiply", "divide"].map((v) => ({ value: v, label: v[0]?.toUpperCase() + v.slice(1) })) };
        if (key === "adapter") return { kind: "select", name: `d_${key}`, label, value: str(settings[key]), options: TEXT_ADAPTERS.map((a) => ({ value: a, label: a })) };
        return { kind: "text", name: `d_${key}`, label, value: str(settings[key]) };
      });
      const cases = operation === "case_when" ? [...list(settings["cases"]).filter(isObject), {}].flatMap((w, i): Field[] => [
        { kind: "text", name: `w${i + 1}_equals`, label: `When the value is ${i + 1}`, value: str((w as Record<string, unknown>)["equals"]) },
        { kind: "text", name: `w${i + 1}_then`, label: `Write ${i + 1}`, value: str((w as Record<string, unknown>)["then"]) },
      ]) : [];
      return {
        words: null,
        fields: [
          ...head,
          { kind: "text", name: "s_column", label: L.newColumn, value: str(c["column"]) },
          { kind: "select", name: "s_operation", label: L.operation, value: operation, options: (Object.keys(DERIVE_OPERATIONS) as string[]).map((o) => ({ value: o, label: DERIVE_OPERATIONS[o] as string })) },
          ...columnRows("k", list(c["columns"]).map(str), L.columnsItReads),
          ...(typed.length > 0 ? [{ kind: "legend", text: L.operationSettings } as Field, ...typed] : []),
          ...cases,
        ],
      };
    }
    case "dedupe":
      return { words: null, fields: [...head, ...columnRows("k", list(c["on"]).map(str), L.sameRowWhen)] };
    case "join": {
      const added = list(c["add"]).filter(isObject);
      const takes: Field[] =
        sides.right?.kind === "known"
          ? sides.right.columns.flatMap((col, i): Field[] => {
              const was = added.find((a) => a["column"] === col);
              return [
                { kind: "hidden", name: `t${i + 1}_column`, value: col },
                { kind: "check", name: `t${i + 1}_take`, label: col, checked: was !== undefined },
                { kind: "text", name: `t${i + 1}_as`, label: EDIT_WORDS.nameIt(i + 1), value: str(was?.["as"]) },
              ];
            })
          : sides.right?.kind === "withheld"
            ? [{ kind: "words", text: EDIT_WORDS.noColumns }]
            : [...added, {}].flatMap((a, i): Field[] => [
                { kind: "text", name: `a${i + 1}_column`, label: EDIT_WORDS.column(i + 1), value: str((a as Record<string, unknown>)["column"]) },
                { kind: "text", name: `a${i + 1}_as`, label: EDIT_WORDS.nameIt(i + 1), value: str((a as Record<string, unknown>)["as"]) },
              ]);
      return {
        words: null,
        fields: [
          { kind: "text", name: "s_label", label: L.stepName, value: node.label },
          { kind: "select", name: "s_left", label: L.leftTable, value: str(c["left"]), options: [{ value: "", label: EDIT_WORDS.noneChosen }, ...tables] },
          { kind: "select", name: "s_right", label: L.rightTable, value: str(c["right"]), options: [{ value: "", label: EDIT_WORDS.noneChosen }, ...tables] },
          ...keyField("s_left_key", L.leftKey, str(c["left_key"]), sides.left),
          ...keyField("s_right_key", L.rightKey, str(c["right_key"]), sides.right),
          { kind: "select", name: "s_normalise", label: L.normaliseBoth, value: str(c["normalise"]), options: [{ value: "", label: EDIT_WORDS.noneChosen }, ...TEXT_ADAPTERS.map((a) => ({ value: a, label: a }))] },
          { kind: "radios", name: "s_how", label: EDIT_WORDS.how, value: str(c["how"]), options: [{ value: "inner", label: EDIT_WORDS.howInner }, { value: "left", label: EDIT_WORDS.howLeft }] },
          { kind: "legend", text: EDIT_WORDS.bringAcross },
          ...takes,
        ],
      };
    }
    case "sql": {
      const inputs = new Set(list(c["inputs"]).map(str));
      return {
        words: null,
        fields: [
          { kind: "text", name: "s_label", label: L.stepName, value: node.label },
          { kind: "legend", text: L.tablesItReads },
          ...tables.map((t): Field => ({ kind: "check", name: `u_${t.value}`, label: t.label, checked: inputs.has(t.value) })),
          { kind: "textarea", name: "s_select", label: EDIT_WORDS.sqlLabel, value: str(c["select"]), hint: EDIT_WORDS.sqlHint },
          { kind: "text", name: "s_summary", label: EDIT_WORDS.summaryLabel, value: str(c["summary"]) },
        ],
      };
    }
    case "fuzzy_match": {
      const compare = list(c["compare"]).filter(isObject);
      const blocks = list(c["block_on"]).filter(isObject);
      const same = isObject(c["same_as"]) ? c["same_as"] : {};
      const items = [{ value: "", label: EDIT_WORDS.noneChosen }, ...(refs ?? []).map((r) => ({ value: r, label: r }))];
      const pairRows = (prefix: string, rowsIn: Record<string, unknown>[], methods: Record<string, string>, legend: string): Field[] => [
        { kind: "legend", text: legend },
        ...[...rowsIn, {}].flatMap((r, i): Field[] => [
          { kind: "text", name: `${prefix}${i + 1}_left`, label: `Left column ${i + 1}`, value: str((r as Record<string, unknown>)["left"]) },
          { kind: "text", name: `${prefix}${i + 1}_right`, label: `Right column ${i + 1}`, value: str((r as Record<string, unknown>)["right"]) },
          { kind: "select", name: `${prefix}${i + 1}_method`, label: prefix === "cmp" ? `Compared by ${i + 1}` : `Pairs agree on ${i + 1}`, value: str((r as Record<string, unknown>)["method"]), options: Object.entries(methods).map(([v, w]) => ({ value: v, label: w })) },
        ]),
      ];
      const added = list(c["add"]).filter(isObject);
      return {
        words: EDIT_WORDS.fuzzyWrites,
        fields: [
          { kind: "text", name: "s_label", label: L.stepName, value: node.label },
          { kind: "select", name: "s_left", label: L.leftTable, value: str(c["left"]), options: [{ value: "", label: EDIT_WORDS.noneChosen }, ...tables] },
          { kind: "select", name: "s_right", label: L.rightTable, value: str(c["right"]), options: [{ value: "", label: EDIT_WORDS.noneChosen }, ...tables] },
          ...pairRows("cmp", compare, FUZZY_METHODS, L.comparisons),
          ...pairRows("blk", blocks, FUZZY_BLOCKS, L.blocking),
          { kind: "text", name: "s_threshold", label: L.threshold, value: str(c["threshold"]) },
          { kind: "legend", text: L.bringAcross },
          ...[...added, {}].flatMap((a, i): Field[] => [
            { kind: "text", name: `a${i + 1}_column`, label: EDIT_WORDS.column(i + 1), value: str((a as Record<string, unknown>)["column"]) },
            { kind: "text", name: `a${i + 1}_as`, label: EDIT_WORDS.nameIt(i + 1), value: str((a as Record<string, unknown>)["as"]) },
          ]),
          { kind: "legend", text: L.sameAs },
          { kind: "select", name: "s_same_left", label: L.leftElement, value: str(same["left"]), options: items },
          { kind: "select", name: "s_same_right", label: L.matchedElement, value: str(same["right"]), options: items },
        ],
      };
    }
    case "union": {
      const inputs = new Set(list(c["inputs"]).map(str));
      return {
        words: null,
        fields: [
          { kind: "text", name: "s_label", label: L.stepName, value: node.label },
          { kind: "legend", text: L.tablesToStack },
          ...tables.map((t): Field => ({ kind: "check", name: `u_${t.value}`, label: t.label, checked: inputs.has(t.value) })),
        ],
      };
    }
    default:
      return { words: EDIT_WORDS.noSettings, fields: [] };
  }
}

interface At {
  conduit: Conduit;
  caseId: string;
  pipelineId: string;
  datasetId: string;
  /** The pipeline as the Conduit's own read answered it: its name, status and graph. */
  body: Record<string, unknown>;
  name: string;
  here: string;
  /** The dataset the pipeline loads into, by name: the canvas's end box (slice IS4g2a). */
  datasetName: string;
  /** The Map step a GET asks for (`&view=map&item=<ref>`, slice IS4m1a), or `null`. */
  mapAsked: MapState | null;
}

/** A canvas box's key as the tail of an HTML id, as `pipelineCanvasWords.ts` makes it. */
const slugOf = (key: string): string => key.replace(/[^A-Za-z0-9_-]/g, "-");

/** The editor: the working copy read back, the action applied, the gate asked, the page drawn; or the save, or a refusal. */
export async function editorPage(req: Request, at: At, posted: boolean): Promise<EditorAnswer> {
  const form = (posted ? req.body : {}) as Record<string, unknown>;
  const stored = JSON.stringify(at.body["pipeline"] ?? { nodes: [], edges: [] });
  const working = posted ? readWorking(form["working"]) : readWorking(stored);
  const baseOk = posted ? readWorking(form["base"]) !== undefined : true;
  if (working === undefined || !baseOk) return { kind: "tampered" };
  const base = posted ? (form["base"] as string) : stored;
  const changesIn = posted ? Number(str(form["changes"])) : 0;
  const changes = Number.isInteger(changesIn) && changesIn >= 0 && changesIn < 100_000 ? changesIn : 0;
  const action = posted ? str(form["action"]) : "";
  const where = { caseId: at.caseId, pipelineId: at.pipelineId };
  // The template, carried beside the graph and re-read as it is (slice IS4c3).
  const storedTemplate = JSON.stringify(templateIn(at.body));
  const template = posted ? readTemplate(form["template"] ?? storedTemplate) : readTemplate(storedTemplate);
  const baseTemplate = posted ? str(form["baseTemplate"]) || storedTemplate : storedTemplate;
  if (template === undefined || readTemplate(baseTemplate) === undefined) return { kind: "tampered" };
  // The columns ignored (slice IS4m1a), carried beside the template and re-read as it is.
  const storedUnmapped = JSON.stringify(Array.isArray(at.body["unmapped_fields"]) ? at.body["unmapped_fields"] : []);
  let unmapped = readUnmapped(posted && typeof form["unmapped"] === "string" ? form["unmapped"] : storedUnmapped);
  if (unmapped === undefined) return { kind: "tampered" };
  let mapState: MapState | null = posted ? mapCarried(form) : at.mapAsked;
  let mapSaid: string | null = null;
  const model = await modelOf(at.conduit, at.datasetId);
  let targeted: TargetEdit = { template, changed: false, notice: null, open: null };

  const rights = (await rightsOf(at.conduit)) ?? [];
  // The right decides only what is offered (slice IS4h); the Conduit decides what is saved, and a forged post is sent.
  const expert = rights.includes(EXPERT_RIGHT);
  let sqlCheck: EditView["sqlCheck"] = null;
  const sourcesRead = await sourcesOf(at.conduit, at.datasetId, rights);
  const sources: Source[] | null = Array.isArray(sourcesRead) ? sourcesRead : null;

  let edited: Edited = { graph: working, changed: false, notice: null, open: null, refused: false };
  let problems: string[] = [];
  let lists: OfferedList[] | null = null;
  const openedLookup = (id: string): boolean => (working.nodes ?? []).find((n) => n.id === id)?.kind === "lookup";
  let savedBase = base;
  // An item whose choice is not made is never saved with one made for the person (slice IS4g2c): the save is refused in words.
  const unchosen = template.entities.filter((e) => !["reference", "reference_only", "create"].includes(str((e as { on_match?: unknown }).on_match)));
  if (action === "save" && unchosen.length > 0) {
    problems = unchosen.map((e) => TARGET_WORDS.choiceMissing(e.ref));
  } else if (action === "save") {
    const said = await savePipeline(at.conduit, where, working, base, { now: template, base: baseTemplate, unmapped });
    if (said.kind === "saved") return { kind: "saved", location: `${at.here}&saved=1` };
    problems = said.kind === "stepsOnly" ? [TARGET_WORDS.stepsSavedOnly, ...said.problems] : said.problems;
    // The steps are stored now: what the next save is held to is what this one wrote.
    if (said.kind === "stepsOnly") savedBase = JSON.stringify(working);
  } else if (MAP_ACTION.test(action)) {
    // The Map step (slice IS4m1a): its reads are the person's, made for the action that needs them.
    const columns = await mapColumnsOf(at.conduit, where);
    const catalogue = /^(mapadapter|bind|use|bindhere|drop):/.test(action) ? await catalogueOf(at.conduit) : null;
    const done = mapActionOf(action, form, { template: template as MapTemplate, unmapped, state: mapState, model, columns: Array.isArray(columns) ? columns : null, catalogue });
    if (done !== null) {
      targeted = { template: done.template as unknown as typeof template, changed: done.changed, notice: done.notice, open: null };
      unmapped = done.unmapped;
      mapState = done.state;
      mapSaid = done.said ?? null;
    }
  } else if (action === "add" && typeof form["add"] === "string" && form["add"].startsWith("item:")) {
    targeted = addTargetItem(template, form["add"].slice(5), model);
    if (targeted.changed) {
      const now = writesSomething(template) ? "" : ` ${TARGET_WORDS.nowWrites}`;
      edited = { ...edited, said: `${EDIT_WORDS.addedAlone(withArticle(form["add"].slice(5)))}${now}` };
    }
  } else if (action === "add" && form["add"] === "link") {
    targeted = chooseLink(template, form["link_from"], form["link_to"], model);
  } else if (action === "addlink") {
    targeted = addTargetLink(template, form["link_from"], form["link_to"], form["link_type"], model);
    if (targeted.changed) edited = { ...edited, said: TARGET_WORDS.linked(str(form["link_type"]), str(form["link_from"]), str(form["link_to"])) };
  } else if (action.startsWith("open:item:") || action.startsWith("open:link:")) {
    const which = action.slice(5);
    const known = which.startsWith("item:") ? template.entities.some((e) => e.ref === which.slice(5)) : Number(which.slice(5)) < template.edges.length;
    targeted = known ? { ...targeted, open: which } : { ...targeted, notice: TARGET_WORDS.notInTemplate };
  } else if (action.startsWith("apply-item:")) {
    targeted = applyItem(template, action.slice(11), form, model);
  } else if (action.startsWith("remove-item:") || action.startsWith("remove-link:")) {
    targeted = removeTarget(template, action.slice(7));
    if (targeted.changed) edited = { ...edited, said: EDIT_WORDS.removed(targetName(template, action.slice(7))) };
  } else if (action === "line" && form["to"] === "targets") {
    const line = lineIntoTargets(working, str(form["from"]));
    edited = line.refused ? { ...edited, notice: line.words, refused: true } : { ...edited, said: line.words };
  } else if (action === "add") {
    edited = addTo(working, form["add"], form["reads"], sources, form["reads2"]);
    if (edited.changed) edited = { ...edited, said: addedWords(working, edited.graph as Graph, form) };
  } else if (action === "line") {
    edited = lineTo(working, form["from"], form["to"], form["side"]);
    if (edited.changed && edited.said === undefined) edited = { ...edited, said: EDIT_WORDS.lined(nameIn(working as Graph, str(form["from"])), nameIn(working as Graph, str(form["to"]))) };
  } else if (action.startsWith("unline:")) {
    const [to = "", from = ""] = action.slice(7).split(":");
    edited = unlineFrom(working, to, from);
    if (edited.changed) edited = { ...edited, said: EDIT_WORDS.unlined(nameIn(working as Graph, from), nameIn(working as Graph, to)) };
  } else if (action.startsWith("sql:")) {
    edited = editAsSql(working, action.slice(4));
  } else if (action.startsWith("sqlcheck:")) {
    // The SQL step's form applied to the copy first, so that the check judges what the person typed; then the check, saving nothing.
    const id = action.slice(9);
    edited = applyTo(working, id, form, null);
    if (!edited.refused) {
      const said = await sqlCheckOf(at.conduit, where, edited.graph, id);
      sqlCheck = "problems" in said ? { problems: said.problems, clean: said.problems.length === 0, refused: null } : { problems: [], clean: false, refused: said.refused };
    }
  } else if (action.startsWith("open:")) {
    const id = action.slice(5);
    edited = (working.nodes ?? []).some((n) => n.id === id) ? { ...edited, open: id } : { ...edited, notice: EDIT_WORDS.notInCopy, refused: true };
  } else if (action.startsWith("apply:")) {
    const id = action.slice(6);
    if (openedLookup(id)) lists = await offeredOf(at.conduit, at.datasetId);
    edited = applyTo(working, id, form, lists);
  } else if (action.startsWith("remove:")) {
    edited = removeFrom(working, action.slice(7));
    if (edited.changed) edited = { ...edited, said: EDIT_WORDS.removed(nameIn(working as Graph, action.slice(7))) };
  } else if (posted) {
    edited = { ...edited, notice: EDIT_WORDS.notOffered(EDIT_WORDS.addLabel), refused: true };
  }
  const graph = edited.graph as Graph;
  const open = edited.open === null ? null : (graph.nodes ?? []).find((n) => n.id === edited.open) ?? null;
  if (open?.kind === "lookup" && lists === null) lists = await offeredOf(at.conduit, at.datasetId);
  const gate = await gateOf(at.conduit, where, edited.graph);
  // The chosen step's preview, of the working copy the person is editing, never the saved pipeline (batch 1, slice 17).
  const preview = open === null ? null : await previewOf(at.conduit, where, { pipeline: edited.graph }, { at: "step", id: open.id });
  const total = changes + (edited.changed ? 1 : 0) + (targeted.changed ? 1 : 0);
  const kept = targeted.template;
  const named = (ref: string): string => kept.entities.find((e) => e.ref === ref)?.ref ?? ref;
  const openTarget = targeted.open;
  const openItem = openTarget?.startsWith("item:") ? kept.entities.find((e) => e.ref === openTarget.slice(5)) : undefined;
  const openLink = openTarget?.startsWith("link:") ? kept.edges[Number(openTarget.slice(5))] : undefined;
  const classes = ["person", "object", "location", "event", "organisation"];
  const targets: TargetsView = {
    table: TARGET_WORDS.table(tableName(edited.graph)),
    writesNothing: !writesSomething(kept),
    things: [
      ...kept.entities.map((e, i) => ({ heading: TARGET_WORDS.item(i + 1), kind: TARGET_WORDS.itemKind, name: `${e.type} ${e.ref}`, action: `open:item:${e.ref}`, slug: slugOf(`item:${i + 1}`) })),
      ...kept.edges.map((l, i) => ({ heading: TARGET_WORDS.link(i + 1), kind: TARGET_WORDS.linkKind, name: TARGET_WORDS.linkFromTo(l.type, named(l.from), named(l.to)), action: `open:link:${i}`, slug: slugOf(`link:${i + 1}`) })),
    ],
    types:
      model === null
        ? null
        : classes
            .map((c) => ({ group: c[0]?.toUpperCase() + c.slice(1), options: model.types.filter((t) => t.pole_class.toLowerCase() === c).map((t) => ({ value: `item:${t.name}`, label: t.name })) }))
            .filter((g) => g.options.length > 0),
    typesWords: model === null ? TARGET_WORDS.modelUnreadable : null,
    items: kept.entities.map((e) => ({ value: e.ref, label: `${e.ref} (${e.type})` })),
    open:
      openItem !== undefined
        ? {
            kind: "item",
            ref: openItem.ref,
            heading: EDIT_WORDS.settingsHeading(openItem.ref),
            name: openItem.ref,
            type: openItem.type,
            poleClass: openItem.pole_class,
            choice: str(openItem.on_match),
            matchOn: str(openItem.match_on),
            findable: model?.types.find((t) => t.name === openItem.type)?.findable ?? [],
          }
        : openLink !== undefined
          ? { kind: "link", index: Number(openTarget?.slice(5)), heading: EDIT_WORDS.settingsHeading(openLink.type), type: openLink.type, from: openLink.from, to: openLink.to }
          : null,
    newLink:
      targeted.newLink === undefined
        ? null
        : { ...targeted.newLink, fromName: named(targeted.newLink.from), toName: named(targeted.newLink.to) },
    template: JSON.stringify(kept),
    baseTemplate,
  };

  const drawn = readPipeline({ ...at.body, pipeline: graph }, at.datasetId, at.pipelineId);
  const steps = drawn === "refused" || drawn === "unreadable" ? [] : (drawn.drawing?.steps ?? []).map((s) => ({ ...s, action: `open:${s.id}`, slug: slugOf(`step:${s.id}`) }));
  // The boxes a new step may read: a source, or a step (React's `addStagingStep` reads one of these and nothing else).
  const boxes = (graph.nodes ?? []).filter((n) => n.kind === "source" || ["lookup", "join", "filter", "derive", "union", "dedupe", "sql", "fuzzy_match"].includes(n.kind));
  // A Join's key selects list each side's columns, read as the person may read them (the staging preview, or the sample).
  const sides: { left?: Columns; right?: Columns } = {};
  if (open?.kind === "join") {
    for (const side of ["left", "right"] as const) {
      const box = str(open.config?.[side]);
      if (box !== "") sides[side] = await columnsOf(at.conduit, where, edited.graph, box);
    }
  }
  // An expert step, for a person without the right: read whole and read-only, in the drawer's own words (IS4b's), with no form.
  const readOnly = open !== null && (EXPERT as readonly string[]).includes(open.kind) && !expert;
  const fields =
    open === null
      ? null
      : readOnly
        ? { words: EDIT_WORDS.expertReadOnly, fields: readOnlyFields(at, graph, open.id) }
        : fieldsOf(open, graph, lists, sides, targeted.template.entities.map((e) => e.ref));
  const view: EditView = {
    heading: EDIT_WORDS.heading(at.name),
    backToMapHref: `/studio/dataset-map?${new URLSearchParams({ case: at.caseId, dataset: at.datasetId, chosen: `pipeline:${at.pipelineId}` }).toString()}#detail`,
    notSaved: EDIT_WORDS.notSaved(total),
    working: JSON.stringify(edited.graph),
    base: savedBase,
    changes: total,
    gate,
    notice: edited.notice ?? targeted.notice,
    problems,
    steps,
    add: {
      sources: sources === null ? null : sources.map((s) => ({ value: `source:${s.id}`, label: s.name })),
      sourcesWords: sourcesRead === null ? EDIT_WORDS.sourcesNeedRight : sourcesRead === "failed" ? EDIT_WORDS.sourcesUnreadable : null,
      // The expert steps: a fuzzy match offered to a holder alone; an SQL step is reached by Edit as SQL on a box (O5 (a)).
      steps: SETTABLE.filter((k) => k !== "sql" && (k !== "fuzzy_match" || expert)).map((k) => ({ value: `step:${k}`, label: KIND_NAMES[k] ?? k })),
    },
    reads: boxes.map((n) => ({ value: n.id, label: `${n.label || n.id} (${KIND_NAMES[n.kind] ?? n.kind})` })),
    open:
      open === null || fields === null
        ? null
        : {
            id: open.id,
            heading: EDIT_WORDS.settingsHeading(open.label || open.id),
            fields: fields.fields,
            settable: SETTABLE.includes(open.kind as (typeof SETTABLE)[number]) && !readOnly,
            removable: !readOnly,
            editAsSql: expert && open.kind !== "fuzzy_match",
            checkSql: expert && open.kind === "sql",
            words: fields.words,
            lines: linesInto(edited.graph, open.id).map((l) => ({ ...l, action: `unline:${open.id}:${l.from}` })),
            preview: preview ?? { kind: "words", words: PREVIEW_WORDS.noPreview, alert: false },
            definitionHref: `/studio/pipelines?${new URLSearchParams({ case: at.caseId, pipeline: at.pipelineId, view: "definition" }).toString()}`,
          },
    line: {
      from: boxes.map((n) => ({ value: n.id, label: `${n.label || n.id} (${KIND_NAMES[n.kind] ?? n.kind})` })),
      to: [
        ...boxes.filter((n) => n.kind !== "source").map((n) => ({ value: n.id, label: `${n.label || n.id} (${KIND_NAMES[n.kind] ?? n.kind})` })),
        { value: "targets", label: TARGET_WORDS.intoTargets },
      ],
    },
    targets,
    actions: actionsView(rights, typeof at.body["version"] === "number" ? (at.body["version"] as number) : 0, { changes: total, writesNothing: writesSomething(kept) ? null : TARGET_WORDS.writesNothing }),
    said: edited.said ?? null,
    sqlCheck,
    discardHref: at.here,
    canvas: null,
    unmapped: JSON.stringify(unmapped),
    map: null,
  };
  // The Map step, when it is open (slice IS4m1a): drawn from the working copy's template, its reads made as the person.
  if (mapState !== null && !/^(save|add|addlink|line|unline:|remove|open:|apply)/.test(action)) {
    const columns = await mapColumnsOf(at.conduit, where);
    const catalogue = mapState.field !== null ? await catalogueOf(at.conduit) : null;
    const drawn = await mapViewOf(at.conduit, where, { template: kept as unknown as MapTemplate, unmapped, state: mapState, model, columns, catalogue, graph });
    view.map = drawn === "ended" ? null : drawn;
    if (view.map !== null) view.map.said = mapSaid;
    if (view.map !== null && action === "maphandling" && view.map.read === "read") view.map.handling = await handlingOf(at.conduit, where, kept as unknown as MapTemplate, mapState);
  }
  // The canvas of the working copy (slice IS4g2a): the open drawer's box chosen and, after a change, given the focus.
  const chosenKey =
    open !== null
      ? `step:${open.id}`
      : openItem !== undefined
        ? `item:${kept.entities.indexOf(openItem) + 1}`
        : openLink !== undefined
          ? `link:${Number(openTarget?.slice(5)) + 1}`
          : null;
  // Each box's columns as the person may read them (batch 1, slice 10): the pipeline's own source's sample, a registered source's
  // profile, a Join's output once both its sides are joined. A read refused or failed lists none; nothing is guessed.
  const boxColumns: Record<string, string[]> = {};
  for (const n of graph.nodes ?? []) {
    if (n.kind === "source") {
      const first = (graph.nodes ?? []).find((m) => m.kind === "source")?.id === n.id;
      const sourceId = str(n.config?.["source_id"]);
      if (first) {
        // The pipeline's own profile (not a sample row, which the Map step reads and counts as its own).
        const named = await ownProfileColumns(at.conduit, where);
        if (named !== null) boxColumns[n.id] = named;
      } else if (sourceId !== "") {
        const named = await profileColumns(at.conduit, at.datasetId, sourceId);
        if (named !== null) boxColumns[n.id] = named;
      }
    } else if (n.kind === "join" && str(n.config?.["left"]) !== "" && str(n.config?.["right"]) !== "") {
      const c = await columnsOf(at.conduit, where, edited.graph, n.id);
      if (c.kind === "known") boxColumns[n.id] = c.columns;
    }
  }
  const nouns: Record<string, string> = {};
  for (const s of view.add.sources ?? []) nouns[s.value] = withArticle(s.label).replace(/^an? /, "the source ");
  for (const s of view.add.steps) nouns[s.value] = withArticle(s.label);
  for (const g of targets.types ?? []) for (const o of g.options) nouns[o.value] = withArticle(o.label);
  // What each is, for its tooltip in the palette (batch 1, slice 9).
  const tips: Record<string, string> = { link: LINK_TIP };
  for (const s of view.add.sources ?? []) tips[s.value] = SOURCE_TIP(s.label);
  for (const s of view.add.steps) tips[s.value] = STEP_TIPS[s.value.slice(5)] ?? s.label;
  for (const g of targets.types ?? []) for (const o of g.options) tips[o.value] = ITEM_TIP(o.label, g.group);
  view.canvas = canvasOf(
    { ...at.body, pipeline: graph, row_template: kept },
    {
      here: at.here,
      datasetName: at.datasetName,
      chosen: chosenKey,
      edit: { expertRight: expert, named: nouns, tips, columns: boxColumns, focus: focusAfter(action, edited, targeted, working as Graph, chosenKey), inputs: inputsOf(edited.graph as Graph), linkTypes: linkTypesOf(kept, model) },
    },
  );
  const refused = edited.refused || problems.length > 0 || (targeted.notice !== null && !(targeted.newLink !== undefined && targeted.notice === TARGET_WORDS.noLinkType));
  return { kind: "page", status: refused ? 422 : 200, view };
}

/** The Map step's own actions (slice IS4m1a): `mapStep.ts`'s `mapActionOf` takes each. */
const MAP_ACTION = /^(choose:|bindhere:|drop:item:|letgo$|map:item:|map:link:|maprow:|mapfield:|mapadapter:|bind:|use:|unbind:|ignore:|unignore:|time$|mapclose$|maphandling$)/;

/** The link types the domain model allows from each item to each other (slice IS4g2c), as the link form would offer them. */
function linkTypesOf(template: Parameters<typeof chooseLink>[0], model: Parameters<typeof chooseLink>[3]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const a of template.entities) {
    for (const b of template.entities) {
      if (a.ref === b.ref) continue;
      out[`${a.ref}|${b.ref}`] = chooseLink(template, a.ref, b.ref, model).newLink?.types ?? [];
    }
  }
  return out;
}

/** Each step's lines, by the box each comes from, as its drawer lists them: the lines the canvas's L and Delete take. */
function inputsOf(graph: Graph): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const n of graph.nodes ?? []) {
    const lines = linesInto(graph as Parameters<typeof linesInto>[0], n.id);
    if (lines.length > 0) out[n.id] = lines.map((l) => l.from);
  }
  return out;
}

/**
 * The box to focus once the page is drawn again: the one an add just made (the step, its drawer open; or the source, whose
 * drawer is not; or the item), and none after any other action, so that a person working in a drawer keeps their place.
 */
function focusAfter(action: string, edited: Edited, targeted: TargetEdit, before: Graph, chosen: string | null): string | null {
  // A line joined or removed (slice IS4g2b): the box it goes into, whose drawer the line form opens.
  if ((action === "line" || action.startsWith("unline:")) && edited.changed) return chosen;
  if (action !== "add" || !(edited.changed || targeted.changed)) return null;
  if (chosen !== null) return chosen;
  const had = new Set((before.nodes ?? []).map((n) => n.id));
  const source = ((edited.graph as Graph).nodes ?? []).find((n) => !had.has(n.id) && n.kind === "source");
  return source === undefined ? null : `step:${source.id}`;
}

/** What an add did, in words: "Added a Filter reading Orders with suppliers.", or "Added the source Deliveries." */
function addedWords(before: Graph, after: Graph, form: Record<string, unknown>): string {
  const had = new Set((before.nodes ?? []).map((n) => n.id));
  const grown = (after.nodes ?? []).filter((n) => !had.has(n.id));
  const source = grown.find((n) => n.kind === "source");
  if (source !== undefined) return EDIT_WORDS.addedAlone(`the source ${source.label || source.id}`);
  const step = grown[0];
  const what = withArticle(step === undefined ? "step" : (KIND_NAMES[step.kind] ?? step.kind));
  return EDIT_WORDS.added(what, nameIn(before, str(form["reads"])));
}
const nameIn = (graph: Graph, id: string): string => {
  const n = (graph.nodes ?? []).find((x) => x.id === id);
  return n === undefined ? id : n.label || KIND_NAMES[n.kind] || n.kind;
};
const targetName = (template: { entities: { ref: string; type: string }[]; edges: { type: string }[] }, which: string): string =>
  which.startsWith("item:") ? `the item ${which.slice(5)}` : `the link ${template.edges[Number(which.slice(5))]?.type ?? ""}`.trim();

/** An expert step's settings, read-only, in the drawer's own rows (`pipelineWords.ts`'s `drawerOf`): its SQL as a block of code. */
function readOnlyFields(at: At, graph: Graph, id: string): Field[] {
  const view = drawerOf({ ...at.body, pipeline: graph }, { at: "step", id }, { pipelineHref: at.here, datasetName: "", loadRulesHref: undefined, anchor: "" });
  return (view?.rows ?? []).map((row): Field => (row.code ? { kind: "code", label: row.key, value: row.value } : { kind: "words", text: `${row.key}: ${row.value}` }));
}

/** Whether two graphs are one: for the tests and for a caller that compares a copy with what is stored. */
export const sameGraph = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);
