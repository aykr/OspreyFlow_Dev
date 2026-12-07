/**
 * Editing a pipeline by form on the GOV.UK tree (slice IS4c1; ADR-140 Amendments 12, 22 and 23; the owner's O7 (a);
 * `spec/09_INGEST_STUDIO.md` §1.5; Scenario PE). The forms are the scripts-off twin of the palette and the drag (IS4g2a), which
 * submit the same forms.
 *
 * **The working copy** is the graph being edited, carried in the page as one hidden field (`working`, a `PipelineGraph`'s JSON),
 * with `base` (the stored graph the editing began from) and `changes` (how many edits it holds). It is the person's own and is
 * never trusted: every form re-reads it here (a size cap, its JSON, every node a kind the Studio knows with a unique id, every
 * line between two of them), and the Conduit judges it again at Save. Nothing is kept on the server between two forms.
 *
 * **Each edit** is one of `glass-shared`'s pure functions (`pipelineEdit.ts`, React's own logic, ported): a source's whole branch;
 * a one-input step (Lookup, Filter, Derive, Dedupe) reading the box chosen, the lines redrawn as React redraws them; a step's
 * settings from their catalogues alone (rule 8: no expression); a removal, refused for the domain root and for a source a step
 * reads. After each, the save gate is asked for what it would refuse (`POST …/staging-preview`, which judges the pipeline sent and
 * writes nothing). That route previews a step, so with no step yet the gate is not asked, and the page says so.
 *
 * **Save** (`PUT …/pipeline`) reads the stored pipeline again just before it, and refuses in words if it is no longer `base` (O7
 * (a): the PUT carries no expected version, so this is not atomic). Every refusal is the Conduit's, in its words, the copy kept.
 *
 * Access control is the Conduit's (rules 3 and 4): every read is the person's own, the sources list asked only of a holder of
 * `add_ingest_files`, and an editor drawn only where the Conduit would let the person save (Edit pipelines, the editor's level, a
 * draft). A forged save is sent and its refusal said; the page never refuses on a guess of a right.
 */
import { pipelineEdit } from "@ospreyflow/glass-shared";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import { KIND_NAMES } from "./views/datasetMapWords.js";
import { FILTER_TESTS, FUZZY_BLOCKS, FUZZY_METHODS, KEY_LABELS } from "./views/pipelineWords.js";
import { PIPELINES_WORDS } from "./views/pipelinesWords.js";

export const EDIT_WORDS = {
  backToMap: "Back to the dataset map",
  link: "Edit the pipeline",
  heading: (name: string) => `Editing ${name}`,
  lede: "Each change is held on this page until you save it. The save gate judges the whole pipeline when you save.",
  notSaved: (n: number) => (n === 0 ? "No changes yet." : `Not saved yet: ${n} ${n === 1 ? "change" : "changes"}`),
  stepsHeading: "Steps",
  open: "Open",
  gateHeading: "What the save gate refuses",
  gateNone: "The save gate refuses nothing in this pipeline.",
  gateNotAsked: "The save gate is asked once the pipeline has a transformation. Save the pipeline asks it too.",
  gateFailed: "The save gate could not be asked just now, so what it would refuse is not known. Try again in a few minutes.",
  addHeading: "Add to the pipeline",
  addLabel: "What to add",
  sources: "Sources",
  transformations: "Transformations",
  reads: "Reads",
  readsHint: "The box the new step reads. A source added starts a branch of its own.",
  add: "Add",
  sourcesNeedRight: "Adding a source needs the right to add files, which you do not hold.",
  sourcesUnreadable: "The dataset's sources could not be read just now, so none can be added. Try again in a few minutes.",
  listsUnreadable: "The lists this dataset offers could not be read just now, so a Lookup's list cannot be chosen. Try again in a few minutes.",
  settingsHeading: (name: string) => `Settings of ${name}`,
  apply: "Apply step settings",
  // The design's words for the window on the right (batch 1, slice 17).
  remove: "Remove from the canvas",
  save: "Save the pipeline",
  discard: "Discard changes",
  saved: "The pipeline is saved.",
  noSettings: "This step's settings are not set by form here yet.",
  condition: (n: number) => `Condition ${n}`,
  column: (n: number) => `Column ${n}`,
  nameIt: (n: number) => `Name it (optional) ${n}`,
  test: (n: number) => `Test ${n}`,
  value: (n: number) => `Value ${n}`,
  valueHint: "For is one of, separate values with |.",
  noneChosen: "None",
  problemTitle: "There is a problem",
  notSavedTitle: "The pipeline was not saved.",
  tampered: "The changes this page was holding could not be read, so nothing was changed. Discard them and edit the pipeline again.",
  stale: "Someone changed this pipeline since you began editing it, so nothing was saved. Your changes are kept below: discard them to see the change.",
  removeRoot: "The domain model is the pipeline's root and cannot be removed.",
  removeRead: (label: string) => `${label} cannot be removed while a step reads it: change that step first.`,
  // What an add or a remove did, said in the status region (slice IS4g2a): the canvas's gestures and the forms alike.
  added: (what: string, box: string) => `Added ${what} reading ${box}.`,
  addedAlone: (what: string) => `Added ${what}.`,
  removed: (what: string) => `Removed ${what}.`,
  lined: (from: string, to: string) => `Joined ${from} to ${to}.`,
  unlined: (from: string, to: string) => `Removed the line from ${from} to ${to}.`,
  removeBranch: (label: string) => `${label} is part of a source's branch: remove the source instead.`,
  notOffered: (label: string) => `${label}: that is not one the Studio offers, so the step was not changed.`,
  notInCopy: "That step is not in the pipeline you are editing.",
  // Slice IS4h: the expert steps.
  editAsSql: "Edit as SQL",
  checkSql: "Check SQL",
  sqlLabel: "SELECT",
  sqlHint: "One SELECT over the tables it reads, carrying each row's _ref. You write it; the Studio never writes or translates it.",
  summaryLabel: "What it does, in plain words",
  summaryNeeded: "A SQL step needs a summary in plain words of what it does.",
  sqlReads: "An SQL step reads at least one table: tick the tables it reads.",
  selectTooLong: "A SELECT holds at most 20,000 characters.",
  checkClean: "The sandbox's gate refuses nothing in this SELECT.",
  checkHeading: "What the sandbox's gate refuses",
  checkNeedsRight: "Checking SQL needs the right to write SQL transforms, which you do not hold.",
  checkFailed: "The SQL could not be checked just now. Try again in a few minutes.",
  expertReadOnly: "Editing this step needs the right to write SQL transforms, which you do not hold.",
  fuzzyWrites: "A fuzzy match writes a scored SAME_AS link between the two items, marked inferred until a person confirms it, never a merge. Rows below the threshold are kept, unmatched, and counted.",
  comparisonNeeded: "A fuzzy match compares at least one pair of columns: fill in its first comparison.",
  thresholdWords: "The threshold is a number between 0 and 1, not 0 or 1.",
  sameAsNeeded: "Choose the two items the SAME_AS link joins: the left row's element and the matched row's.",
  // Slice IS4c2: the two-input steps and the line form.
  reads2: "Right (for a Join or a Union)",
  reads2Hint: "A Join reads two boxes, its left and its right; a Union stacks this box under the other.",
  twoBoxes: "A Join or a Union reads two different boxes: choose a second box that is not the first.",
  keysNeeded: "A Join joins on a declared key on each side, never a guessed one: choose the left key column and the right key column.",
  howNeeded: "Choose which rows a Join keeps: only rows that match, or every left row.",
  twoOrMore: "A Union stacks two or more tables: tick at least two.",
  how: "Keep",
  howInner: "Keep only rows that match",
  howLeft: "Keep every left row",
  bringAcross: "Columns to bring across, from the right",
  noColumns: "The columns of this box could not be read for you, so none is named here.",
  typeColumns: "This box's columns are not known until the pipeline is saved and profiled: type each one.",
  lineHeading: "Join two boxes",
  lineFromLabel: "From",
  lineToLabel: "To",
  lineSide: "Which side (for a Join)",
  lineAdd: "Add the line",
  // A template literal: the build's import check reads the word before a quoted string as an import (buildLayout.test.ts).
  linesIn: `Joined from`,
  unline: "Remove join",
  previewHeading: "Preview at this step",
  definition: "Definition",
  definitionLink: "Open the pipeline's definition",
  definitionNote: "The whole pipeline, its steps and the lines between them, as the Studio keeps them.",
  noLinesIn: "Nothing feeds this step yet.",
  notABox: "That box is not in this pipeline.",
  lineFrom: (from: string, to: string) => `A line from ${from} to ${to} is refused: a line starts from a source or a step.`,
  lineInto: (from: string, to: string) => `A line from ${from} to ${to} is refused: ${to} is not a step, and only a step reads a box.`,
  cycle: (from: string, to: string) => `A line from ${from} to ${to} is refused: ${from} already reads ${to}, so the line would make a cycle.`,
  sideNeeded: (to: string) => `${to} reads two boxes: choose its left or its right side for the line.`,
  already: (from: string, to: string) => `${to} already reads ${from}.`,
  replaced: (to: string, was: string, now: string) => `${to} read ${was}; it now reads ${now}.`,
  viewer: "You may not change this pipeline: it needs rights you do not hold.",
  deployed: "This pipeline is deployed, so it is not changed here: open a new version of it to change it.",
  refused: "This pipeline is no longer one of this dataset's, so it was not saved.",
  notSent: "The pipeline could not be saved just now. Nothing has changed. Try again in a few minutes.",
  ended: PIPELINES_WORDS.ended,
  notReady: "This pipeline's source is not ready to map yet: choose its source and run its profile first.",
} as const;

/** The text adapters a key may be normalised with (`knowledge_adapters.derive.text_adapters()`; the scenario test holds the two). */
export const TEXT_ADAPTERS = ["account_ref", "email", "iban", "imei", "imsi", "msisdn", "postcode"] as const;

/** The one-input steps this part adds and sets (Join and Union are IS4c2's; the expert steps IS4h's). */
export const ONE_INPUT: readonly StagingKind[] = ["lookup", "filter", "derive", "dedupe"];

/** The two-input steps (slice IS4c2): a Join of two tables on declared keys, and a Union stacking two or more. */
export const TWO_INPUT: readonly StagingKind[] = ["join", "union"];
/** The expert steps (slice IS4h; ADR-140 decisions 12 and 13): offered by form to holders of `write_sql_transforms` alone. */
export const EXPERT: readonly StagingKind[] = ["sql", "fuzzy_match"];
export const EXPERT_RIGHT = "write_sql_transforms";
/** Every step this editor sets by form. Who is offered the expert steps is the page's; who may save them, the Conduit's. */
export const SETTABLE: readonly StagingKind[] = [...ONE_INPUT, ...TWO_INPUT, ...EXPERT];

/** The most characters a working copy may hold: far past any pipeline, well inside the page's 1 MiB form. */
export const WORKING_MAX = 200_000;

const { DERIVE_OPERATIONS, STAGING_KIND_NAMES, addSourceChain, addStagingStep, removeNode, removeStagingStep, rewireStaging, stepInputs, withNodeConfig, withStepRecord } = pipelineEdit;
type PipelineGraph = pipelineEdit.PipelineGraph;
type PipelineNode = pipelineEdit.PipelineNode;
type StagingKind = pipelineEdit.StagingKind;

// ------------------------------------------------------------------------------------------------ the working copy

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const KNOWN = new Set(Object.keys(KIND_NAMES));

/** The working copy read back from the page, or `undefined` for anything that is not a whole pipeline this build knows. */
export function readWorking(text: unknown): PipelineGraph | undefined {
  if (typeof text !== "string" || text.length === 0 || text.length > WORKING_MAX) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isObject(parsed) || !Array.isArray(parsed["nodes"]) || !Array.isArray(parsed["edges"]) || Object.keys(parsed).some((k) => k !== "nodes" && k !== "edges")) return undefined;
  const ids = new Set<string>();
  const nodes: PipelineNode[] = [];
  for (const n of parsed["nodes"] as unknown[]) {
    if (!isObject(n) || typeof n["id"] !== "string" || n["id"] === "" || ids.has(n["id"]) || typeof n["kind"] !== "string" || !KNOWN.has(n["kind"]) || typeof n["label"] !== "string") return undefined;
    if (n["config"] !== undefined && !isObject(n["config"])) return undefined;
    ids.add(n["id"]);
    nodes.push({ id: n["id"], kind: n["kind"], label: n["label"], config: (n["config"] as Record<string, unknown> | undefined) ?? {} });
  }
  const edges: { source: string; target: string }[] = [];
  for (const e of parsed["edges"] as unknown[]) {
    if (!isObject(e) || typeof e["source"] !== "string" || typeof e["target"] !== "string" || !ids.has(e["source"]) || !ids.has(e["target"])) return undefined;
    edges.push({ source: e["source"], target: e["target"] });
  }
  return { nodes, edges };
}

/** A graph as JSON with its keys in order, so that two copies of one graph compare equal whoever wrote them. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (isObject(value)) return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

// ------------------------------------------------------------------------------------------------ the edits

/** A registered source, as `GET /v1/datasets/{id}/sources` gives it, the fields an added branch takes. */
export interface Source {
  id: string;
  name: string;
  location: string;
  connector_profile: string;
}
export interface OfferedList {
  id: string;
  name: string;
}

export type Edited = { graph: PipelineGraph; changed: boolean; notice: string | null; open: string | null; refused: boolean; said?: string };
const unchanged = (graph: PipelineGraph, notice: string | null, open: string | null = null): Edited => ({ graph, changed: false, notice, open, refused: notice !== null });

const nodes = (g: PipelineGraph): PipelineNode[] => g.nodes ?? [];
const nodeOf = (g: PipelineGraph, id: string): PipelineNode | undefined => nodes(g).find((n) => n.id === id);
const isStaging = (n: PipelineNode): boolean => Object.hasOwn(STAGING_KIND_NAMES, n.kind);

/** Add a source's whole branch, a one-input step reading `reads`, or a Join or a Union of `reads` and `reads2`. */
export function addTo(graph: PipelineGraph, add: unknown, reads: unknown, sources: readonly Source[] | null, reads2?: unknown): Edited {
  if (typeof add !== "string") return unchanged(graph, EDIT_WORDS.notOffered(EDIT_WORDS.addLabel));
  if (add.startsWith("source:")) {
    const source = (sources ?? []).find((s) => `source:${s.id}` === add);
    if (source === undefined) return unchanged(graph, EDIT_WORDS.notOffered(EDIT_WORDS.addLabel));
    const before = new Set(nodes(graph).map((n) => n.id));
    const grown = addSourceChain(graph, source.name);
    const added = nodes(grown).find((n) => !before.has(n.id) && n.kind === "source") as PipelineNode;
    const set = withNodeConfig(grown, added.id, { connector_profile: source.connector_profile, source_location: source.location, source_id: source.id });
    return { graph: rewireStaging(set), changed: true, notice: null, open: null, refused: false };
  }
  const kind = add.startsWith("step:") ? (add.slice(5) as StagingKind) : undefined;
  if (kind === undefined || !SETTABLE.includes(kind)) return unchanged(graph, EDIT_WORDS.notOffered(EDIT_WORDS.addLabel));
  const after = typeof reads === "string" ? nodeOf(graph, reads) : undefined;
  if (after === undefined || !(after.kind === "source" || isStaging(after))) return unchanged(graph, EDIT_WORDS.notOffered(EDIT_WORDS.reads));
  if (TWO_INPUT.includes(kind) || kind === "fuzzy_match") {
    // A Join or a Union reads two different boxes; a Join's how is left for the person to choose, none ticked for them.
    const other = typeof reads2 === "string" ? nodeOf(graph, reads2) : undefined;
    if (other === undefined || other.id === after.id || !(other.kind === "source" || isStaging(other))) return unchanged(graph, EDIT_WORDS.twoBoxes);
    const { graph: grown, id } = addStagingStep(graph, kind, after.id);
    const record = (nodeOf(grown, id)?.config ?? {}) as Record<string, unknown>;
    const set =
      kind === "join"
        ? (({ how: _how, ...rest }) => ({ ...rest, right: other.id }))(record)
        : kind === "fuzzy_match"
          ? { ...record, right: other.id, block_on: [] }
          : { ...record, inputs: [after.id, other.id] };
    return { graph: withStepRecord(grown, id, set), changed: true, notice: null, open: id, refused: false };
  }
  const { graph: grown, id } = addStagingStep(graph, kind, after.id);
  return { graph: grown, changed: true, notice: null, open: id, refused: false };
}

/** Remove a step, or a source no step reads (with its own profile); the root and a source a step reads are refused. */
export function removeFrom(graph: PipelineGraph, id: string): Edited {
  const node = nodeOf(graph, id);
  if (node === undefined) return unchanged(graph, EDIT_WORDS.notInCopy);
  if (node.kind === "domain_model") return unchanged(graph, EDIT_WORDS.removeRoot);
  if (isStaging(node)) return { graph: removeStagingStep(graph, id), changed: true, notice: null, open: null, refused: false };
  if (node.kind !== "source") return unchanged(graph, EDIT_WORDS.removeBranch(node.label || KIND_NAMES[node.kind] || node.kind));
  if (nodes(graph).some((n) => isStaging(n) && stepInputs(n).includes(id))) return unchanged(graph, EDIT_WORDS.removeRead(node.label || "This source"));
  // The source's own profile, map and load (those its branch alone feeds), then the lines redrawn.
  const own = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const n of nodes(graph)) {
      if (own.has(n.id) || n.kind === "domain_model" || isStaging(n)) continue;
      const feeders = (graph.edges ?? []).filter((e) => e.target === n.id).map((e) => e.source);
      if (feeders.length > 0 && feeders.every((f) => own.has(f))) {
        own.add(n.id);
        grew = true;
      }
    }
  }
  let shrunk = graph;
  for (const gone of own) shrunk = removeNode(shrunk, gone);
  return { graph: rewireStaging(shrunk), changed: true, notice: null, open: null, refused: false };
}

const text = (fields: Record<string, unknown>, key: string): string => (typeof fields[key] === "string" ? (fields[key] as string).trim() : "");

/** Numbered rows of a form (`<prefix><n>_<key>`), from 1, until the first absent row; blank rows are left out. */
function rows(fields: Record<string, unknown>, prefix: string, key: string): number[] {
  const found: number[] = [];
  for (let n = 1; n <= 50 && fields[`${prefix}${n}_${key}`] !== undefined; n += 1) if (text(fields, `${prefix}${n}_${key}`) !== "") found.push(n);
  return found;
}

/** Derive's settings, typed per operation, as `schemas/staging.py`'s `_DERIVE_SETTINGS` declares them; no other key is taken. */
export const DERIVE_SETTINGS: Record<string, readonly string[]> = {
  concat: ["separator"],
  split: ["delimiter", "part"],
  substring: ["start", "length"],
  date_parse: ["date_order", "tz"],
  arithmetic: ["op", "constant"],
  case_when: ["otherwise"],
  normalise: ["adapter"],
};
const NUMERIC = new Set(["part", "start", "length"]);

/** A step's record from its settings form, judged against the catalogues; `string` is the words of what was not offered. */
export function settingsOf(kind: string, fields: Record<string, unknown>, graph: PipelineGraph, stepId: string, lists: readonly OfferedList[] | null): Record<string, unknown> | string {
  const L = KEY_LABELS;
  const tables = new Set(nodes(graph).filter((n) => n.id !== stepId && (n.kind === "source" || isStaging(n))).map((n) => n.id));
  const input = text(fields, "s_input");
  if (input !== "" && !tables.has(input)) return EDIT_WORDS.notOffered(L.reads);
  const added = (prefix: string): Record<string, string>[] =>
    rows(fields, prefix, "column").map((n): Record<string, string> => {
      const column = text(fields, `${prefix}${n}_column`);
      const as = text(fields, `${prefix}${n}_as`);
      return as === "" ? { column } : { column, as };
    });
  const named = (prefix: string): string[] => rows(fields, prefix, "column").map((n) => text(fields, `${prefix}${n}_column`));
  switch (kind) {
    case "lookup": {
      const list = text(fields, "s_list");
      if (list !== "" && !(lists ?? []).some((l) => l.id === list)) return EDIT_WORDS.notOffered(L.referenceList);
      const normalise = text(fields, "s_normalise");
      if (normalise !== "" && !(TEXT_ADAPTERS as readonly string[]).includes(normalise)) return EDIT_WORDS.notOffered(L.normaliseKey);
      return { input, list, on: text(fields, "s_on"), ...(normalise === "" ? {} : { normalise }), add: added("a") };
    }
    case "filter": {
      const keep: Record<string, unknown>[] = [];
      for (const n of rows(fields, "c", "field")) {
        const field = text(fields, `c${n}_field`);
        const test = text(fields, `c${n}_test`);
        const value = typeof fields[`c${n}_value`] === "string" ? (fields[`c${n}_value`] as string) : "";
        if (test === "not_null" || test === "null") keep.push({ field, is: test });
        else if (test === "equals") keep.push({ field, equals: value });
        else if (test === "in") keep.push({ field, in: value.split("|").map((v) => v.trim()).filter((v) => v !== "") });
        else return EDIT_WORDS.notOffered(EDIT_WORDS.test(n));
      }
      return { input, keep };
    }
    case "derive": {
      const operation = text(fields, "s_operation");
      if (!(DERIVE_OPERATIONS as readonly string[]).includes(operation)) return EDIT_WORDS.notOffered(L.operation);
      const settings: Record<string, unknown> = {};
      for (const key of DERIVE_SETTINGS[operation] ?? []) {
        const raw = typeof fields[`d_${key}`] === "string" ? (fields[`d_${key}`] as string) : "";
        if (raw === "" && key !== "separator") continue;
        if (key === "adapter" && !(TEXT_ADAPTERS as readonly string[]).includes(raw)) return EDIT_WORDS.notOffered(L.operation);
        settings[key] = NUMERIC.has(key) ? Number(raw) : raw;
      }
      if (operation === "case_when") {
        settings["cases"] = rows(fields, "w", "equals").map((n) => ({ equals: text(fields, `w${n}_equals`), then: text(fields, `w${n}_then`) }));
      }
      return { input, column: text(fields, "s_column"), operation, columns: named("k"), settings };
    }
    case "dedupe":
      return { input, on: named("k") };
    case "join": {
      const left = text(fields, "s_left");
      const right = text(fields, "s_right");
      if (left !== "" && !tables.has(left)) return EDIT_WORDS.notOffered(L.leftTable);
      if (right !== "" && !tables.has(right)) return EDIT_WORDS.notOffered(L.rightTable);
      if (left !== "" && left === right) return EDIT_WORDS.twoBoxes;
      const leftKey = text(fields, "s_left_key");
      const rightKey = text(fields, "s_right_key");
      if (leftKey === "" || rightKey === "") return EDIT_WORDS.keysNeeded;
      const how = text(fields, "s_how");
      if (how !== "inner" && how !== "left") return EDIT_WORDS.howNeeded;
      const normalise = text(fields, "s_normalise");
      if (normalise !== "" && !(TEXT_ADAPTERS as readonly string[]).includes(normalise)) return EDIT_WORDS.notOffered(L.normaliseBoth);
      // The columns brought across: each right column ticked (`t_<n>` naming it), with its optional name.
      const add: Record<string, string>[] = [];
      for (let n = 1; n <= 200 && fields[`t${n}_column`] !== undefined; n += 1) {
        if (fields[`t${n}_take`] === undefined) continue;
        const column = text(fields, `t${n}_column`);
        const as = text(fields, `t${n}_as`);
        if (column !== "") add.push(as === "" ? { column } : { column, as });
      }
      for (const row of added("a")) add.push(row);
      return { left, right, left_key: leftKey, right_key: rightKey, ...(normalise === "" ? {} : { normalise }), how, add };
    }
    case "union": {
      const inputs = [...tables].filter((t) => fields[`u_${t}`] !== undefined);
      if (inputs.length < 2) return EDIT_WORDS.twoOrMore;
      return { inputs };
    }
    case "sql": {
      // The SELECT is the person's own, as typed (never written for them); the sandbox's gate judges it (Check SQL, and at save).
      const inputs = [...tables].filter((t) => fields[`u_${t}`] !== undefined);
      if (inputs.length === 0) return EDIT_WORDS.sqlReads;
      const select = typeof fields["s_select"] === "string" ? (fields["s_select"] as string).replace(/\r\n?/g, "\n") : "";
      const summary = text(fields, "s_summary");
      if (summary === "") return EDIT_WORDS.summaryNeeded;
      if (select.length > 20_000) return EDIT_WORDS.selectTooLong;
      return { inputs, select, summary };
    }
    case "fuzzy_match": {
      const left = text(fields, "s_left");
      const right = text(fields, "s_right");
      if (!tables.has(left) || !tables.has(right) || left === right) return EDIT_WORDS.twoBoxes;
      const pairs = (prefix: string, methods: Record<string, string>, label: string): Record<string, string>[] | string => {
        const found: Record<string, string>[] = [];
        for (const n of rows(fields, prefix, "left")) {
          const method = text(fields, `${prefix}${n}_method`);
          if (!Object.hasOwn(methods, method)) return EDIT_WORDS.notOffered(label);
          found.push({ left: text(fields, `${prefix}${n}_left`), right: text(fields, `${prefix}${n}_right`), method });
        }
        return found;
      };
      const compare = pairs("cmp", FUZZY_METHODS, KEY_LABELS.comparisons);
      if (typeof compare === "string") return compare;
      if (compare.length === 0) return EDIT_WORDS.comparisonNeeded;
      const blockOn = pairs("blk", FUZZY_BLOCKS, KEY_LABELS.blocking);
      if (typeof blockOn === "string") return blockOn;
      const raw = text(fields, "s_threshold");
      const threshold = /^0?\.\d+$/.test(raw) ? Number(raw) : Number.NaN;
      if (!(threshold > 0 && threshold < 1)) return EDIT_WORDS.thresholdWords;
      const sameLeft = text(fields, "s_same_left");
      const sameRight = text(fields, "s_same_right");
      if (sameLeft === "" || sameRight === "" || sameLeft === sameRight) return EDIT_WORDS.sameAsNeeded;
      return { left, right, compare, block_on: blockOn, threshold, add: added("a"), same_as: { left: sameLeft, right: sameRight } };
    }
    default:
      return EDIT_WORDS.noSettings;
  }
}

/** Apply a step's settings form to the working copy. */
export function applyTo(graph: PipelineGraph, id: string, fields: Record<string, unknown>, lists: readonly OfferedList[] | null): Edited {
  const node = nodeOf(graph, id);
  if (node === undefined) return unchanged(graph, EDIT_WORDS.notInCopy);
  if (!SETTABLE.includes(node.kind as StagingKind)) return unchanged(graph, EDIT_WORDS.noSettings, id);
  const record = settingsOf(node.kind, fields, graph, id, lists);
  if (typeof record === "string") return unchanged(graph, record, id);
  const label = text(fields, "s_label");
  return { graph: withStepRecord(graph, id, record, label === "" ? undefined : label), changed: true, notice: null, open: id, refused: false };
}

// ------------------------------------------------------------------------------------------------ Edit as SQL (IS4h)

/**
 * Edit as SQL (the owner's O5 (a)): on an SQL step, its own form; on any other box, an SQL step added reading that box, its
 * SELECT and summary left for the person to write. It never writes SQL for the person and never translates a guided step.
 */
export function editAsSql(graph: PipelineGraph, id: string): Edited {
  const node = nodeOf(graph, id);
  if (node === undefined || !(node.kind === "source" || isStaging(node))) return unchanged(graph, EDIT_WORDS.notInCopy);
  if (node.kind === "sql") return { graph, changed: false, notice: null, open: id, refused: false };
  const { graph: grown, id: added } = addStagingStep(graph, "sql", id);
  return { graph: withStepRecord(grown, added, { inputs: [id], select: "", summary: "" }), changed: true, notice: null, open: added, refused: false };
}

/** Check SQL: the sandbox's gate on one SQL step of the copy (`POST …/sql-check`), in its words. Nothing is saved or run. */
export async function sqlCheckOf(conduit: Conduit, at: { datasetId: string; pipelineId: string }, graph: PipelineGraph, step: string): Promise<{ problems: string[] } | { refused: string }> {
  const answer = await ask(conduit, { method: "POST", path: v1("datasets", at.datasetId, "ingest", "recipes", at.pipelineId, "sql-check"), json: { pipeline: graph, step } });
  const p = answer.json;
  if (answer.status === 200 && isObject(p) && Array.isArray(p["problems"]) && p["problems"].every((x) => typeof x === "string")) return { problems: p["problems"] as string[] };
  const detail = isObject(p) && isObject(p["detail"]) ? p["detail"] : {};
  if (answer.status === 403 && detail["error"] === "right_required") return { refused: EDIT_WORDS.checkNeedsRight };
  if (answer.status === 403 || answer.status === 404) return { refused: EDIT_WORDS.viewer };
  if (answer.status === 401) return { refused: EDIT_WORDS.ended };
  return { refused: EDIT_WORDS.checkFailed };
}

// ------------------------------------------------------------------------------------------------ lines (IS4c2)

const nameOf = (n: PipelineNode): string => n.label || n.id;

/** The boxes that read `id`, directly or through other steps: a line into `id` from any of them would make a cycle. */
function downstream(graph: PipelineGraph, id: string): Set<string> {
  const found = new Set<string>();
  for (let grew = true; grew; ) {
    grew = false;
    for (const n of nodes(graph)) {
      if (found.has(n.id) || !isStaging(n)) continue;
      if (stepInputs(n).some((t) => t === id || found.has(t))) {
        found.add(n.id);
        grew = true;
      }
    }
  }
  return found;
}

/**
 * The line form's twin of the dots (slice IS4c2): a line from one box to a step sets what that step reads. A one-input step's
 * input is replaced, and the page says what it replaced; a Join's side named fills it; a Union gains the table. A line into
 * anything but a step, from anything but a source or a step, or making a cycle, is refused in words naming both boxes.
 */
export function lineTo(graph: PipelineGraph, fromId: unknown, toId: unknown, side: unknown): Edited {
  const from = typeof fromId === "string" ? nodeOf(graph, fromId) : undefined;
  const to = typeof toId === "string" ? nodeOf(graph, toId) : undefined;
  if (from === undefined || to === undefined) return unchanged(graph, EDIT_WORDS.notABox);
  if (!(from.kind === "source" || isStaging(from))) return unchanged(graph, EDIT_WORDS.lineFrom(nameOf(from), nameOf(to)));
  if (!isStaging(to)) return unchanged(graph, EDIT_WORDS.lineInto(nameOf(from), nameOf(to)));
  if (from.id === to.id || downstream(graph, to.id).has(from.id)) return unchanged(graph, EDIT_WORDS.cycle(nameOf(from), nameOf(to)));
  const c = { ...(to.config ?? {}) } as Record<string, unknown>;
  let said: string | undefined;
  if (to.kind === "join" || to.kind === "fuzzy_match") {
    if (side !== "left" && side !== "right") return unchanged(graph, EDIT_WORDS.sideNeeded(nameOf(to)), to.id);
    const was = typeof c[side] === "string" && c[side] !== "" ? nodeOf(graph, c[side] as string) : undefined;
    c[side] = from.id;
    if (was !== undefined && was.id !== from.id) said = EDIT_WORDS.replaced(nameOf(to), nameOf(was), nameOf(from));
  } else if (to.kind === "union" || to.kind === "sql") {
    const inputs = Array.isArray(c["inputs"]) ? (c["inputs"] as unknown[]).filter((t): t is string => typeof t === "string") : [];
    if (inputs.includes(from.id)) return unchanged(graph, EDIT_WORDS.already(nameOf(from), nameOf(to)), to.id);
    c["inputs"] = [...inputs, from.id];
  } else {
    const was = typeof c["input"] === "string" && c["input"] !== "" ? nodeOf(graph, c["input"] as string) : undefined;
    c["input"] = from.id;
    if (was !== undefined && was.id !== from.id) said = EDIT_WORDS.replaced(nameOf(to), nameOf(was), nameOf(from));
  }
  return { graph: withStepRecord(graph, to.id, c), changed: true, notice: null, open: to.id, refused: false, ...(said === undefined ? {} : { said }) };
}

/** Remove the line from `fromId` into the step `toId`: the step then reads nothing on that side, which the gate names. */
export function unlineFrom(graph: PipelineGraph, toId: string, fromId: string): Edited {
  const to = nodeOf(graph, toId);
  if (to === undefined || !isStaging(to) || !stepInputs(to).includes(fromId)) return unchanged(graph, EDIT_WORDS.notABox);
  const c = { ...(to.config ?? {}) } as Record<string, unknown>;
  for (const key of ["input", "left", "right"]) if (c[key] === fromId) c[key] = "";
  if (Array.isArray(c["inputs"])) c["inputs"] = (c["inputs"] as unknown[]).filter((t) => t !== fromId);
  return { graph: withStepRecord(graph, toId, c), changed: true, notice: null, open: toId, refused: false };
}

/** The lines into a step, by the box each comes from, with the side it fills: what its drawer lists, each with Remove this line. */
export function linesInto(graph: PipelineGraph, toId: string): { from: string; name: string; side: string }[] {
  const to = nodeOf(graph, toId);
  if (to === undefined || !isStaging(to)) return [];
  const c = to.config ?? {};
  const side = (t: string): string => (c["left"] === t ? KEY_LABELS.leftTable : c["right"] === t ? KEY_LABELS.rightTable : KEY_LABELS.reads);
  return stepInputs(to)
    .filter((t) => nodeOf(graph, t) !== undefined)
    .map((t) => ({ from: t, name: nameOf(nodeOf(graph, t) as PipelineNode), side: side(t) }));
}

/** A box's columns, as the person may read them: a step's from its staging preview, the pipeline's own source's from its sample. */
export type Columns = { kind: "known"; columns: string[] } | { kind: "withheld" } | { kind: "unknown" };

export async function columnsOf(conduit: Conduit, at: { datasetId: string; pipelineId: string }, graph: PipelineGraph, box: string): Promise<Columns> {
  const node = nodeOf(graph, box);
  if (node === undefined) return { kind: "unknown" };
  const base = ["datasets", at.datasetId, "ingest", "recipes", at.pipelineId];
  if (isStaging(node)) {
    const answer = await ask(conduit, { method: "POST", path: v1(...base, "staging-preview"), json: { pipeline: graph, step: box } });
    const p = answer.json;
    if (answer.status === 403 || answer.status === 404) return { kind: "withheld" };
    if (answer.status !== 200 || !isObject(p) || !Array.isArray(p["columns"])) return { kind: "unknown" };
    if (p["values_masked"] === true && (p["columns"] as unknown[]).length === 0) return { kind: "withheld" };
    const columns = (p["columns"] as unknown[]).filter((x): x is string => typeof x === "string");
    return columns.length === 0 ? { kind: "unknown" } : { kind: "known", columns };
  }
  const first = nodes(graph).find((n) => n.kind === "source");
  if (node.kind !== "source" || first?.id !== box) return { kind: "unknown" };
  const answer = await ask(conduit, { path: v1(...base, "map", "sample-rows", "0") });
  if (answer.status === 403 || answer.status === 404) return answer.status === 404 && isObject(answer.json) && answer.json["error"] === "row_index_out_of_range" ? { kind: "unknown" } : { kind: "withheld" };
  const values = isObject(answer.json) ? answer.json["values"] : undefined;
  return answer.status === 200 && isObject(values) ? { kind: "known", columns: Object.keys(values) } : { kind: "unknown" };
}

// ------------------------------------------------------------------------------------------------ the reads and the save

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<{ status: number; json: unknown }> {
  try {
    const reply = await conduit(call);
    return { status: reply.status, json: reply.json };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return { status: 0, json: undefined };
    throw error;
  }
}

export type Gate = { kind: "list"; problems: string[] } | { kind: "notAsked" } | { kind: "failed" };

/** What the save gate would refuse in the working copy, asked of the staging preview for its last step; never asked with none. */
export async function gateOf(conduit: Conduit, at: { datasetId: string; pipelineId: string }, graph: PipelineGraph): Promise<Gate> {
  const steps = nodes(graph).filter(isStaging);
  const read = new Set(steps.flatMap(stepInputs));
  const last = steps.find((s) => !read.has(s.id)) ?? steps.at(-1);
  if (last === undefined) return { kind: "notAsked" };
  const answer = await ask(conduit, { method: "POST", path: v1("datasets", at.datasetId, "ingest", "recipes", at.pipelineId, "staging-preview"), json: { pipeline: graph, step: last.id } });
  const p = answer.json;
  // A copy with an expert step the saved pipeline does not hold, for a person without the right: the Conduit's refusal, in its words.
  if (answer.status === 403 && isObject(p) && Array.isArray(p["problems"]) && p["problems"].every((x) => typeof x === "string")) return { kind: "list", problems: p["problems"] as string[] };
  if (answer.status !== 200 || !isObject(p) || !Array.isArray(p["problems"]) || !p["problems"].every((x) => typeof x === "string")) return { kind: "failed" };
  return { kind: "list", problems: p["problems"] as string[] };
}

/** The dataset's registered sources for a holder of `add_ingest_files`, `null` for one who is not, `"failed"` for a failed read. */
export async function sourcesOf(conduit: Conduit, datasetId: string, rights: readonly string[]): Promise<Source[] | null | "failed"> {
  if (!rights.includes("add_ingest_files")) return null;
  const answer = await ask(conduit, { path: v1("datasets", datasetId, "sources") });
  if (answer.status !== 200 || !Array.isArray(answer.json)) return "failed";
  const found = (answer.json as unknown[]).filter(isObject);
  if (found.some((s) => typeof s["id"] !== "string" || typeof s["name"] !== "string" || typeof s["location"] !== "string" || typeof s["connector_profile"] !== "string")) return "failed";
  return found.map((s) => ({ id: s["id"] as string, name: s["name"] as string, location: s["location"] as string, connector_profile: s["connector_profile"] as string }));
}

/** The lists the dataset offers a Lookup, or `null` for a failed read. */
export async function offeredOf(conduit: Conduit, datasetId: string): Promise<OfferedList[] | null> {
  const answer = await ask(conduit, { path: v1("datasets", datasetId, "reference-lists", "offered") });
  if (answer.status !== 200 || !Array.isArray(answer.json)) return null;
  const found = (answer.json as unknown[]).filter(isObject);
  if (found.some((l) => typeof l["id"] !== "string" || typeof l["name"] !== "string")) return null;
  return found.map((l) => ({ id: l["id"] as string, name: l["name"] as string }));
}

/** The person's rights (`GET /v1/me/rights`), or `null` for a failed read. */
export async function rightsOf(conduit: Conduit): Promise<string[] | null> {
  const answer = await ask(conduit, { path: v1("me", "rights") });
  const held = isObject(answer.json) ? answer.json["rights"] : undefined;
  return answer.status === 200 && Array.isArray(held) && held.every((r) => typeof r === "string") ? (held as string[]) : null;
}

/** The save: the stored pipeline read again and held to `base` (O7 (a)), then one PUT of the working copy; `null` when saved. */
/** A refusal of a save, in the Conduit's words, or the page's where it names none. */
function refusedWords(answer: { status: number; json: unknown }): string[] {
  const said = isObject(answer.json) ? answer.json : {};
  const problems = Array.isArray(said["problems"]) ? said["problems"].filter((p): p is string => typeof p === "string") : [];
  if (problems.length > 0 && (answer.status === 422 || answer.status === 403)) return problems;
  if (answer.status === 409 && said["error"] === "composite_read_only" && typeof said["detail"] === "string") return [said["detail"]];
  // A refusal whose words are its `detail` (slice IS4m1b: `handling_loosened`, an override looser than the source's marking).
  if (answer.status === 422 && typeof said["error"] === "string" && typeof said["detail"] === "string") return [said["detail"]];
  if (answer.status === 409 && said["error"] === "studio_recipe_not_a_draft") return [EDIT_WORDS.deployed];
  if (answer.status === 409 && said["error"] === "recipe_not_ready_for_profile") return [EDIT_WORDS.notReady];
  if (answer.status === 403) return [EDIT_WORDS.viewer];
  if (answer.status === 404) return [EDIT_WORDS.refused];
  if (answer.status === 401) return [EDIT_WORDS.ended];
  return [EDIT_WORDS.notSent];
}

/** What a save came to: everything saved; nothing (its words); or the steps saved and the items and links not (slice IS4c3). */
export type Saved = { kind: "saved" } | { kind: "refused"; problems: string[] } | { kind: "stepsOnly"; problems: string[] };

/**
 * The save: the stored pipeline read again and held to `base`, and its template to `baseTemplate` (O7 (a): neither PUT carries an
 * expected version, so a change made meanwhile is caught here, not atomically); then one PUT of the graph, and, when the template
 * changed, one PUT of the template. If the second is refused, the steps are saved and the items and links are not, and the page
 * says exactly that: it never says both saved.
 */
export async function savePipeline(
  conduit: Conduit,
  at: { datasetId: string; pipelineId: string },
  graph: PipelineGraph,
  base: string,
  template?: { now: unknown; base: string; unmapped?: unknown[] },
): Promise<Saved> {
  const recipe = v1("datasets", at.datasetId, "ingest", "recipes", at.pipelineId);
  const now = await ask(conduit, { path: recipe });
  if (now.status !== 200 || !isObject(now.json)) return { kind: "refused", problems: now.status === 401 ? [EDIT_WORDS.ended] : now.status === 403 || now.status === 404 ? [EDIT_WORDS.refused] : [EDIT_WORDS.notSent] };
  let started: unknown;
  let startedTemplate: unknown;
  try {
    started = JSON.parse(base);
    startedTemplate = template === undefined ? undefined : JSON.parse(template.base);
  } catch {
    return { kind: "refused", problems: [EDIT_WORDS.stale] };
  }
  const storedTemplate = now.json["row_template"] ?? { entities: [], edges: [] };
  if (canonical(now.json["pipeline"]) !== canonical(started)) return { kind: "refused", problems: [EDIT_WORDS.stale] };
  if (template !== undefined && canonical(storedTemplate) !== canonical(startedTemplate)) return { kind: "refused", problems: [EDIT_WORDS.stale] };
  const answer = await ask(conduit, { method: "PUT", path: `${recipe}/pipeline`, json: graph });
  if (answer.status !== 200) return { kind: "refused", problems: refusedWords(answer) };
  // The columns ignored (slice IS4m1a): the editor's own, when it carries them; else what is stored, sent back as it is.
  const storedUnmapped = Array.isArray(now.json["unmapped_fields"]) ? now.json["unmapped_fields"] : [];
  const unmapped = template?.unmapped ?? storedUnmapped;
  if (template === undefined || (canonical(template.now) === canonical(storedTemplate) && canonical(unmapped) === canonical(storedUnmapped))) return { kind: "saved" };
  const second = await ask(conduit, { method: "PUT", path: `${recipe}/row-template`, json: { row_template: template.now, unmapped_fields: unmapped } });
  return second.status === 200 ? { kind: "saved" } : { kind: "stepsOnly", problems: refusedWords(second) };
}

/** The filter tests as a select offers them. */
export const FILTER_CHOICES = Object.entries(FILTER_TESTS).map(([value, words]) => ({ value, words }));
