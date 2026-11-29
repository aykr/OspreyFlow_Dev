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
import { FILTER_TESTS, KEY_LABELS } from "./views/pipelineWords.js";
import { PIPELINES_WORDS } from "./views/pipelinesWords.js";

export const EDIT_WORDS = {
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
  remove: "Remove selected",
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
  removeBranch: (label: string) => `${label} is part of a source's branch: remove the source instead.`,
  notOffered: (label: string) => `${label}: that is not one the Studio offers, so the step was not changed.`,
  notInCopy: "That step is not in the pipeline you are editing.",
  viewer: "To change this pipeline you need the editor's level on this case.",
  deployed: "This pipeline is deployed, so it is not changed here: open a new version of it to change it.",
  refused: "This pipeline is no longer one of this dataset's, so it was not saved.",
  notSent: "The pipeline could not be saved just now. Nothing has changed. Try again in a few minutes.",
  ended: PIPELINES_WORDS.ended,
} as const;

/** The text adapters a key may be normalised with (`knowledge_adapters.derive.text_adapters()`; the scenario test holds the two). */
export const TEXT_ADAPTERS = ["account_ref", "email", "iban", "imei", "imsi", "msisdn", "postcode"] as const;

/** The one-input steps this part adds and sets (Join and Union are IS4c2's; the expert steps IS4h's). */
export const ONE_INPUT: readonly StagingKind[] = ["lookup", "filter", "derive", "dedupe"];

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

export type Edited = { graph: PipelineGraph; changed: boolean; notice: string | null; open: string | null; refused: boolean };
const unchanged = (graph: PipelineGraph, notice: string | null, open: string | null = null): Edited => ({ graph, changed: false, notice, open, refused: notice !== null });

const nodes = (g: PipelineGraph): PipelineNode[] => g.nodes ?? [];
const nodeOf = (g: PipelineGraph, id: string): PipelineNode | undefined => nodes(g).find((n) => n.id === id);
const isStaging = (n: PipelineNode): boolean => Object.hasOwn(STAGING_KIND_NAMES, n.kind);

/** Add a source's whole branch, or a one-input step reading `reads`. */
export function addTo(graph: PipelineGraph, add: unknown, reads: unknown, sources: readonly Source[] | null): Edited {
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
  if (kind === undefined || !ONE_INPUT.includes(kind)) return unchanged(graph, EDIT_WORDS.notOffered(EDIT_WORDS.addLabel));
  const after = typeof reads === "string" ? nodeOf(graph, reads) : undefined;
  if (after === undefined || !(after.kind === "source" || isStaging(after))) return unchanged(graph, EDIT_WORDS.notOffered(EDIT_WORDS.reads));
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
    default:
      return EDIT_WORDS.noSettings;
  }
}

/** Apply a step's settings form to the working copy. */
export function applyTo(graph: PipelineGraph, id: string, fields: Record<string, unknown>, lists: readonly OfferedList[] | null): Edited {
  const node = nodeOf(graph, id);
  if (node === undefined) return unchanged(graph, EDIT_WORDS.notInCopy);
  if (!ONE_INPUT.includes(node.kind as StagingKind)) return unchanged(graph, EDIT_WORDS.noSettings, id);
  const record = settingsOf(node.kind, fields, graph, id, lists);
  if (typeof record === "string") return unchanged(graph, record, id);
  const label = text(fields, "s_label");
  return { graph: withStepRecord(graph, id, record, label === "" ? undefined : label), changed: true, notice: null, open: id, refused: false };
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
export async function gateOf(conduit: Conduit, at: { caseId: string; pipelineId: string }, graph: PipelineGraph): Promise<Gate> {
  const steps = nodes(graph).filter(isStaging);
  const read = new Set(steps.flatMap(stepInputs));
  const last = steps.find((s) => !read.has(s.id)) ?? steps.at(-1);
  if (last === undefined) return { kind: "notAsked" };
  const answer = await ask(conduit, { method: "POST", path: v1("investigations", at.caseId, "ingest", "recipes", at.pipelineId, "staging-preview"), json: { pipeline: graph, step: last.id } });
  const p = answer.json;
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
export async function savePipeline(conduit: Conduit, at: { caseId: string; pipelineId: string }, graph: PipelineGraph, base: string): Promise<string[] | null> {
  const now = await ask(conduit, { path: v1("investigations", at.caseId, "ingest", "recipes", at.pipelineId) });
  if (now.status === 401) return [EDIT_WORDS.ended];
  if (now.status === 403 || now.status === 404) return [EDIT_WORDS.refused];
  if (now.status !== 200 || !isObject(now.json)) return [EDIT_WORDS.notSent];
  let started: unknown;
  try {
    started = JSON.parse(base);
  } catch {
    return [EDIT_WORDS.stale];
  }
  if (canonical(now.json["pipeline"]) !== canonical(started)) return [EDIT_WORDS.stale];
  const answer = await ask(conduit, { method: "PUT", path: v1("investigations", at.caseId, "ingest", "recipes", at.pipelineId, "pipeline"), json: graph });
  if (answer.status === 200) return null;
  const said = isObject(answer.json) ? answer.json : {};
  const problems = Array.isArray(said["problems"]) ? said["problems"].filter((p): p is string => typeof p === "string") : [];
  if (problems.length > 0 && (answer.status === 422 || answer.status === 403)) return problems;
  if (answer.status === 409 && said["error"] === "composite_read_only" && typeof said["detail"] === "string") return [said["detail"]];
  if (answer.status === 409 && said["error"] === "studio_recipe_not_a_draft") return [EDIT_WORDS.deployed];
  if (answer.status === 403) return [EDIT_WORDS.viewer];
  if (answer.status === 404) return [EDIT_WORDS.refused];
  if (answer.status === 401) return [EDIT_WORDS.ended];
  return [EDIT_WORDS.notSent];
}

/** The filter tests as a select offers them. */
export const FILTER_CHOICES = Object.entries(FILTER_TESTS).map(([value, words]) => ({ value, words }));
