/**
 * Target items and links on the GOV.UK editor (slice IS4c3; ADR-140 Amendment 23 points 2 to 5; ADR-152 X4, built by IS4f;
 * `spec/09_INGEST_STUDIO.md` §1.5, items 6 to 8; Scenario PE, rows PE31 to PE45).
 *
 * The domain model's items and links are the pipeline's last columns: the recipe's one row template, an item a template entity
 * and a link a template edge (Amendment 23 point 2). The working copy carries the template beside the graph (`template`, and
 * `baseTemplate`, the stored one it began from), re-read and never trusted, as the graph is. The edits are `glass-shared`'s pure
 * functions; the types an item may take and the link types between two items are the domain model's (`GET /v1/ontology`, read as
 * the person), a system, probabilistic, `SAME_AS` or `NOT_SAME_AS` type never offered.
 *
 * **The three choices** (point 5): "use it, or create" (`reference`), "use it only" (`reference_only`), "create" (`create`), none
 * chosen for the person; the first two match on an identifier or an indexed property of the type, and nothing else is offered.
 * **One table for every target** (point 3): every item and link reads the last step's table (or each source's rows where there
 * is no step), named above them, and a line into them from any other box is refused in words naming that table. **The finish
 * rule** (point 4): while the template holds no item and no link, the page says so; the draft may still be saved.
 */
import { pipelineEdit } from "@ospreyflow/glass-shared";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";

const { addItem, addLink, linkTypesBetween, removeItem, removeLink, renameItem, withItem, writesSomething, stepInputs } = pipelineEdit;
type RowTemplate = pipelineEdit.RowTemplate;
type PipelineGraph = pipelineEdit.PipelineGraph;

export const TARGET_WORDS = {
  heading: "What this pipeline makes",
  domainModel: "Domain model",
  item: (n: number) => `Item ${n}`,
  link: (n: number) => `Link ${n}`,
  itemKind: "Item",
  linkKind: "Link",
  addLink: "A link between two items",
  linkFrom: "From item",
  linkTo: "To item",
  linkType: "Link type for this link",
  addTheLink: "Add the link",
  noLinkType: "No ontology edge type connects these two entity types.",
  // Slice IS4g2c: what an item or a link added did, and the save refused while an item's choice is not made.
  linked: (type: string, from: string, to: string) => `Added the link ${type} from ${from} to ${to}.`,
  nowWrites: "This pipeline now finishes in an item, so once it is saved it may be tested.",
  choiceMissing: (ref: string) => `Choose what happens when a record matches ${ref} before saving: use it, or create; use it only; or create.`,
  chooseLinkType: "Choose the link type: the domain model allows these between the two items.",
  table: (name: string) => `Every item and link reads ${name}.`,
  tableOfStep: (label: string) => `the table of ${label}`,
  eachSource: "each source's rows",
  intoTargets: "The domain model's items and links",
  lineIntoTargets: (table: string, box: string) => `A line into the items and links comes from ${table}, which every item and link reads: ${box} is another box.`,
  alreadyTargets: (table: string) => `The items and links already read ${table}.`,
  writesNothing: "This pipeline writes nothing yet. A pipeline must finish in at least one item or link of the domain model.",
  itemName: "Name",
  itemNameHint: "The name the item's links and its bindings use. Lower case letters, digits and underscores.",
  type: "Entity type",
  poleClass: "POLE class",
  onMatch: "When a record matches",
  /** ADR-140 Amendment 23 point 5's words, each with what a miss does. */
  choices: [
    { value: "reference", label: "Use it, or create", hint: "If the item is already held, it is used. If it is not, one is created." },
    { value: "reference_only", label: "Use it only", hint: "If the item is already held, it is used. If it is not, the row writes nothing and is held for a person, with its reason." },
    { value: "create", label: "Create", hint: "A new item is created for every row." },
  ],
  matchOn: "Match on",
  matchOnHint: "An identifier or an indexed property of the type: what the item is found by.",
  chooseNeeded: "Choose what happens when a record matches: use it, or create; use it only; or create.",
  matchNeeded: "Choose what the item is matched on: an item used, or used only, is found by an identifier or an indexed property.",
  notFindable: (property: string, type: string) => `${type} cannot be found by ${property}: choose an identifier or an indexed property.`,
  nameTaken: (name: string) => `Another item is already called ${name}.`,
  badName: "An item's name is lower case letters, digits and underscores, starting with a letter.",
  notInTemplate: "That item or link is not in the pipeline you are editing.",
  notAType: "That type is not one the domain model offers.",
  notALinkType: "That link type is not one the domain model allows between these two items.",
  modelUnreadable: "The domain model's types could not be read just now, so no item can be added. Try again in a few minutes.",
  stepsSavedOnly: "The pipeline's steps were saved; its items and links were not.",
  removeItem: "Remove from the canvas",
  linkFromTo: (type: string, from: string, to: string) => `${type}: ${from} to ${to}`,
} as const;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The most characters a template may hold in the page: inside the page's 1 MiB form with the graph beside it. */
export const TEMPLATE_MAX = 200_000;
const REF = /^[a-z][a-z0-9_]{0,63}$/;
/**
 * A link's `from` end, read as a property: `buildLayout.test.ts`'s check of the bundled file for a package import reads the word
 * from followed by a quoted string as one, so the key is never written here as a quoted string.
 */
const fromOf = (value: Record<string, unknown>): unknown => (value as { from?: unknown }).from;

/** The template read back from the page, or `undefined` for anything that is not one (unique refs; each link between two of them). */
export function readTemplate(text: unknown): RowTemplate | undefined {
  if (typeof text !== "string" || text.length === 0 || text.length > TEMPLATE_MAX) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isObject(parsed) || !Array.isArray(parsed["entities"]) || !Array.isArray(parsed["edges"] ?? [])) return undefined;
  const refs = new Set<string>();
  for (const e of parsed["entities"] as unknown[]) {
    if (!isObject(e) || typeof e["ref"] !== "string" || refs.has(e["ref"]) || typeof e["type"] !== "string" || typeof e["pole_class"] !== "string") return undefined;
    refs.add(e["ref"]);
  }
  for (const l of (parsed["edges"] ?? []) as unknown[]) {
    if (!isObject(l) || typeof l["type"] !== "string" || typeof fromOf(l) !== "string" || typeof l["to"] !== "string" || !refs.has(fromOf(l) as string) || !refs.has(l["to"])) return undefined;
  }
  return { entities: parsed["entities"] as RowTemplate["entities"], edges: (parsed["edges"] ?? []) as RowTemplate["edges"] };
}

/** The template a pipeline's own read gives, or an empty one where it has none yet. */
export function templateIn(body: Record<string, unknown>): RowTemplate {
  const t = body["row_template"];
  return isObject(t) && Array.isArray(t["entities"]) ? { entities: t["entities"] as RowTemplate["entities"], edges: Array.isArray(t["edges"]) ? (t["edges"] as RowTemplate["edges"]) : [] } : { entities: [], edges: [] };
}

export interface Model {
  types: { name: string; pole_class: string; findable: string[]; identifiers: string[]; properties: string[] }[];
  edgeTypes: pipelineEdit.EdgeTypeShape[];
}

/**
 * The domain model's types and link types, as the person: the pipeline's own dataset's ontology (`GET /v1/datasets/{id}/ontology`;
 * backlog B1, ADR-140 Amendment 24, draft, decision 4), which holds the types the dataset's live model adds and no other dataset's;
 * `null` for a failed read, or for a pipeline the page cannot place in a dataset.
 */
export async function modelOf(conduit: Conduit, datasetId: string | null): Promise<Model | null> {
  if (datasetId === null) return null;
  let answer: { status: number; json: unknown };
  try {
    const reply = await conduit({ path: v1("datasets", datasetId, "ontology") });
    answer = { status: reply.status, json: reply.json };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return null;
    throw error;
  }
  const o = answer.json;
  if (answer.status !== 200 || !isObject(o) || !Array.isArray(o["entity_types"]) || !Array.isArray(o["edge_types"])) return null;
  const types = (o["entity_types"] as unknown[]).filter(isObject).map((t) => ({
    name: String(t["name"]),
    pole_class: String(t["pole_class"]),
    findable: [
      ...(Array.isArray(t["identifiers"]) ? (t["identifiers"] as unknown[]).map(String) : []),
      ...(Array.isArray(t["properties"]) ? (t["properties"] as unknown[]).filter(isObject).filter((p) => p["indexed"] === true).map((p) => String(p["name"])) : []),
    ],
    // The Map step's fields (slice IS4m1a): the type's identifiers, then its properties, each once.
    identifiers: Array.isArray(t["identifiers"]) ? (t["identifiers"] as unknown[]).map(String) : [],
    properties: Array.isArray(t["properties"]) ? (t["properties"] as unknown[]).filter(isObject).map((p) => String(p["name"])) : [],
  }));
  const edgeTypes = (o["edge_types"] as unknown[]).filter(isObject).map((t) => ({
    name: String(t["name"]),
    from: Array.isArray(fromOf(t)) ? (fromOf(t) as unknown[]).map(String) : [],
    to: Array.isArray(t["to"]) ? (t["to"] as unknown[]).map(String) : [],
    system: t["system"] === true,
    basis: t["basis"] === "probabilistic" ? ("probabilistic" as const) : null,
  }));
  return { types, edgeTypes };
}

export type TargetEdit = { template: RowTemplate; changed: boolean; notice: string | null; open: string | null; newLink?: { from: string; to: string; types: string[] } };
const keep = (template: RowTemplate, notice: string | null, open: string | null = null): TargetEdit => ({ template, changed: false, notice, open });

/** Add an item of a type the model offers, with no choice made for the person. */
export function addTargetItem(template: RowTemplate, type: string, model: Model | null): TargetEdit {
  const def = model?.types.find((t) => t.name === type);
  if (def === undefined) return keep(template, TARGET_WORDS.notAType);
  const { template: grown, ref } = addItem(template, def.name, def.pole_class);
  return { template: grown, changed: true, notice: null, open: `item:${ref}` };
}

/** The first step of a link: its two items, and the link types the model allows between them (React's sentence when none). */
export function chooseLink(template: RowTemplate, from: unknown, to: unknown, model: Model | null): TargetEdit {
  const a = template.entities.find((e) => e.ref === from);
  const b = template.entities.find((e) => e.ref === to);
  if (a === undefined || b === undefined) return keep(template, TARGET_WORDS.notInTemplate);
  const types = linkTypesBetween(model?.edgeTypes ?? [], a.type, b.type).map((t) => t.name);
  return { template, changed: false, notice: types.length === 0 ? TARGET_WORDS.noLinkType : null, open: null, newLink: { from: a.ref, to: b.ref, types } };
}

/** The second step: the link added, of a type the model allows between the two. */
export function addTargetLink(template: RowTemplate, from: unknown, to: unknown, type: unknown, model: Model | null): TargetEdit {
  const chosen = chooseLink(template, from, to, model);
  if (chosen.newLink === undefined) return chosen;
  if (typeof type !== "string" || !chosen.newLink.types.includes(type)) return { ...chosen, notice: chosen.newLink.types.length === 0 ? TARGET_WORDS.noLinkType : TARGET_WORDS.notALinkType };
  const grown = addLink(template, type, chosen.newLink.from, chosen.newLink.to);
  return { template: grown, changed: true, notice: null, open: `link:${grown.edges.length - 1}` };
}

/** An item's drawer applied: its name, its choice and what it is matched on. */
export function applyItem(template: RowTemplate, ref: string, fields: Record<string, unknown>, model: Model | null): TargetEdit {
  const item = template.entities.find((e) => e.ref === ref);
  if (item === undefined) return keep(template, TARGET_WORDS.notInTemplate);
  const open = `item:${ref}`;
  const name = typeof fields["s_ref"] === "string" ? fields["s_ref"].trim() : ref;
  if (!REF.test(name)) return keep(template, TARGET_WORDS.badName, open);
  const choice = fields["s_on_match"];
  if (choice !== "reference" && choice !== "reference_only" && choice !== "create") return keep(template, TARGET_WORDS.chooseNeeded, open);
  const matchOn = typeof fields["s_match_on"] === "string" ? fields["s_match_on"] : "";
  const findable = model?.types.find((t) => t.name === item.type)?.findable ?? [];
  if (choice !== "create" && matchOn === "") return keep(template, TARGET_WORDS.matchNeeded, open);
  if (matchOn !== "" && !findable.includes(matchOn)) return keep(template, TARGET_WORDS.notFindable(matchOn, item.type), open);
  const renamed = renameItem(template, ref, name);
  if (renamed === null) return keep(template, TARGET_WORDS.nameTaken(name), open);
  const set = withItem(renamed, name, { on_match: choice, match_on: matchOn === "" ? null : matchOn });
  return { template: set, changed: true, notice: null, open: `item:${name}` };
}

export function removeTarget(template: RowTemplate, which: string): TargetEdit {
  if (which.startsWith("item:")) {
    const ref = which.slice(5);
    return template.entities.some((e) => e.ref === ref) ? { template: removeItem(template, ref), changed: true, notice: null, open: null } : keep(template, TARGET_WORDS.notInTemplate);
  }
  const n = Number(which.slice(5));
  return Number.isInteger(n) && n >= 0 && n < template.edges.length ? { template: removeLink(template, n), changed: true, notice: null, open: null } : keep(template, TARGET_WORDS.notInTemplate);
}

/** The table every item and link reads: the last step's (the step no other step reads), or each source's rows with no step. */
export function tableName(graph: PipelineGraph): string {
  const steps = (graph.nodes ?? []).filter((n) => ["lookup", "join", "filter", "derive", "union", "dedupe", "sql", "fuzzy_match"].includes(n.kind));
  const read = new Set(steps.flatMap(stepInputs));
  const last = steps.find((s) => !read.has(s.id));
  return last === undefined ? TARGET_WORDS.eachSource : TARGET_WORDS.tableOfStep(last.label || last.id);
}

/** A line into the targets: refused in words naming their table unless it comes from that table, which it then already reads. */
export function lineIntoTargets(graph: PipelineGraph, from: string): { refused: boolean; words: string } {
  const steps = (graph.nodes ?? []).filter((n) => ["lookup", "join", "filter", "derive", "union", "dedupe", "sql", "fuzzy_match"].includes(n.kind));
  const read = new Set(steps.flatMap(stepInputs));
  const last = steps.find((s) => !read.has(s.id));
  const box = (graph.nodes ?? []).find((n) => n.id === from);
  const table = tableName(graph);
  const fine = last !== undefined ? last.id === from : box?.kind === "source";
  return fine ? { refused: false, words: TARGET_WORDS.alreadyTargets(table) } : { refused: true, words: TARGET_WORDS.lineIntoTargets(table, box?.label || from) };
}

export { writesSomething };
export type { RowTemplate };
