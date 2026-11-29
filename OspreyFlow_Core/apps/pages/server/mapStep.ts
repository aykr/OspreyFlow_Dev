/**
 * The Map step's bindings by form, in the GOV.UK pipeline editor (slice IS4m1a; ADR-140 Amendment 23; `spec/09_INGEST_STUDIO.md`
 * §4 and §1.5; Scenario MF). `pipelineEditor.ts` calls `mapActionOf` for the Map step's own actions and `mapViewOf` to draw it;
 * `tree-govuk/studio/map-step.njk` draws what `mapViewOf` gives.
 *
 * **What it binds.** One item's fields (its type's identifiers, then its properties) or one link's time, each to columns of the one
 * table every target reads (with no step, the pipeline's own source's), **through a Knowledge Adapter of the Conduit's catalogue
 * and never an expression** (rule 8): the adapter is chosen first, from `GET /v1/ingest/transforms`; then as many columns as the
 * adapter's arity, each from a list, leaving out a column the profile tried that adapter on and found none of its values fit; then,
 * for a structured adapter, its part (`person_name(part=family)`), never the bare transform. A link's time is *Not recorded* or
 * *From a column*, saved only as chosen (§4). The columns no binding reads are counted and named, and each may be ignored with a
 * note, which the save sends in `unmapped_fields`. The sample is read one row at a time (`GET …/map/sample-rows/{i}`).
 *
 * **What it reads**, each as the person: the profile (`GET …/profile`), one sample row, and the catalogue. A read refused (403,
 * 404) is one sentence for the whole step, with no column's name, value or count and no binding of the stored template, since a
 * binding names columns (rule 4); a read that failed is an alert, never an empty list (rule 2).
 *
 * **The suggested mapping** (slice IS4m1b; Amendment 23 point 7; O10 (a)): `glass-shared`'s `suggestMapping`, worked out each time
 * the step is drawn from the profile's recognised patterns, drawn beside each field it fits as "Suggested: contact_number (msisdn,
 * 98%)" with *Use this suggestion*, a form that binds that one field as the person's own binding would. Nothing is bound until
 * that one is used, nothing is stored, and there is no "accept all". **Preview handling** asks the Conduit what the item's or
 * link's handling and provenance resolve to for the current sample row (`POST …/map/handling-preview`), and says them in words.
 *
 * **Where it writes.** Into the editor's working copy's template and its ignored columns; nothing is sent until *Save the
 * pipeline* (IS4c3's two-part save), whose refusals are the Conduit's (a Document's file, a viewer, a composite case).
 */
import { suggestedMapping } from "@ospreyflow/glass-shared";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import type { Model } from "./pipelineTargets.js";

export const MAP_WORDS = {
  open: "Map its fields",
  heading: (name: string, type: string) => `Map: ${name} (${type})`,
  lede: "Bind each field to columns of the table the items and links read, through one of the Studio's adapters. Nothing is saved until Save the pipeline.",
  close: "Close the Map step",
  columnsHeading: "The table's columns",
  columnsCaption: "Each column, what the profile recognised it as, its value in this row of the sample, and what reads it",
  columnHeads: ["Column", "Recognised as", "This row's value", "Mapped"],
  recognised: (adapter: string, rate: number) => `${adapter} (${Math.round(rate * 100)}%)`,
  notRecognised: "Nothing recognised",
  unmapped: (count: number, names: string[]) => `${count} ${count === 1 ? "column" : "columns"} not mapped: ${names.join(", ")}.`,
  allMapped: "Every column is mapped or ignored.",
  boundTo: (where: string[]) => `Bound: ${where.join("; ")}`,
  ignored: (note: string) => (note === "" ? "Ignored." : `Ignored: ${note}`),
  notMapped: "Not mapped",
  ignore: (column: string) => `Ignore ${column}`,
  noteLabel: (column: string) => `Note on ignoring ${column}`,
  unignore: (column: string) => `Map ${column} again`,
  rowOf: (n: number) => `Row ${n + 1} of the sample`,
  previous: "Previous row",
  next: "Next row",
  masked: "The values are shape-masked for you: they are shown as the Conduit sent them.",
  fieldsHeading: "Its fields",
  fieldsCaption: "The type's identifiers, then its properties, and what each is bound to",
  fieldHeads: ["Field", "Kind", "Bound to"],
  identifier: "Identifier",
  property: "Property",
  notBound: "Not bound",
  bound: (columns: string[], adapter: string) => (adapter === "" ? columns.join(", ") : `${columns.join(", ")} through ${adapter}`),
  bindField: (field: string) => `Bind ${field}`,
  unbindField: (field: string) => `Remove the binding of ${field}`,
  editorHeading: (field: string) => `Bind ${field}`,
  adapter: "Adapter",
  adapterHint: "Choose the adapter first: it says how many columns it reads, and which part of a structured value the field takes.",
  noAdapter: "None: the column as it is",
  chooseAdapter: "Choose this adapter",
  column: (n: number, of: number) => (of === 1 ? "Column" : `Column ${n} of ${of}`),
  part: "Part",
  partHint: "A structured value is bound one part at a time.",
  bind: "Bind the field",
  timeHeading: "When it occurred",
  timeNone: "Not recorded",
  timeColumn: "From a column",
  timeColumnLabel: "The column it occurred at",
  setTime: "Set the time",
  // Refusals, each in words; nothing is changed.
  notAnAdapter: "That adapter is not one the Studio offers.",
  notAColumn: "That column is not one of the table's.",
  notAField: "That field is not one of this item's.",
  arity: (adapter: string, n: number) => `${adapter} takes ${n} columns: choose all ${n}.`,
  partNeeded: (adapter: string) => `${adapter} is bound one part at a time: choose its part.`,
  notAPart: (adapter: string) => `That part is not one of ${adapter}'s.`,
  noParts: (adapter: string) => `${adapter} has no parts: leave Part empty.`,
  unfit: (adapter: string, column: string) => `${adapter} does not fit ${column}: the profile found none of its sampled values parse as ${adapter}.`,
  timeNeeded: "Choose when it occurred: Not recorded, or From a column.",
  timeColumnNeeded: "Choose the column it occurred at.",
  // Reads.
  refused: "The source's columns cannot be shown to you here.",
  failed: "The source's columns could not be read just now. Try again in a few minutes.",
  adaptersRefused: "The adapters cannot be shown to you here.",
  adaptersFailed: "The adapters could not be read just now. Try again in a few minutes.",
  // The suggested mapping and the handling preview (slice IS4m1b).
  suggested: (column: string, adapter: string, rate: number) => `Suggested: ${column} (${adapter}, ${Math.round(rate * 100)}%)`,
  useSuggestion: "Use this suggestion",
  useSuggestionFor: (field: string) => ` for ${field}`,
  previewHandling: "Preview handling",
  handlingIs: (row: number, what: string, classification: string, code: string, owner: string, state: string) =>
    `For row ${row + 1} of the sample, this ${what} is marked ${classification}, handling code ${code}, owned by ${owner}; its provenance is ${state}.`,
  handlingRefused: "The handling cannot be shown to you here.",
  handlingFailed: "The handling could not be read just now. Try again in a few minutes.",
  // The row template drawn (slice IS4m2a).
  drawnHeading: "What one row becomes",
  needsScripts: "The drawing needs scripts; the forms below do the same job.",
  canvasLabel: (row: number) => `What row ${row + 1} of the sample becomes, drawn: each item and link of the template. The arrow keys move between them; Enter opens one's fields.`,
  inferred: "inferred",
  elementSaid: (label: string, values: string) => (values === "" ? `${label}.` : `${label}. ${values}.`),
  valueSaid: (field: string, value: string) => `${field}: ${value}`,
  // Binding by drag and by keyboard (slice IS4m2b).
  choose: (column: string) => `Choose ${column}`,
  held: (column: string) => `${column} chosen: choose the field it binds, or let it go.`,
  letGo: "Let go",
  letGone: (column: string) => `${column} let go.`,
  bindHere: (column: string) => `Bind ${column} here`,
  noFreeField: (ref: string, column: string) => `No field of ${ref} is free for ${column}: each is bound.`,
  notInTemplate: "That item or link is not in the pipeline you are editing.",
} as const;

/** What the Map step has open: an item or a link, the sample row, and the field being bound with its adapter. */
export interface MapState {
  target: { kind: "item"; ref: string } | { kind: "link"; index: number };
  row: number;
  field: string | null;
  /** The adapter chosen for the field being bound: `""` for none (the column as it is), `null` before one is chosen. */
  adapter: string | null;
  /** The column held by Choose, or by a drop where several fields fit (slice IS4m2b); `null` for none. */
  held?: string | null;
}

type Binding = { field?: string; fields?: string[]; transform?: string };
type Entity = { ref: string; type: string; properties?: Record<string, unknown> } & Record<string, unknown>;
type Link = { type: string; to: string; temporal?: unknown; properties?: Record<string, unknown> } & Record<string, unknown>;
export interface Template {
  entities: Entity[];
  edges: Link[];
}
export interface Unmapped {
  field: string;
  action: "ignore";
  note: string | null;
}
export interface Transform {
  name: string;
  arity: number;
  parts: string[];
}
interface Column {
  name: string;
  matches: { adapter: string; rate: number }[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const PLAIN = /^[A-Za-z0-9_.-]{1,64}$/;

/** The state a GET asks for (`&view=map&item=<ref>` or `&link=<n>`, counted from 1), or `null`. */
export function mapAsked(q: Record<string, unknown>): MapState | null {
  if (q["view"] !== "map") return null;
  const ref = str(q["item"]);
  if (PLAIN.test(ref)) return { target: { kind: "item", ref }, row: 0, field: null, adapter: null };
  const n = Number(str(q["link"]));
  return Number.isInteger(n) && n >= 1 && n <= 500 ? { target: { kind: "link", index: n - 1 }, row: 0, field: null, adapter: null } : null;
}

/** The state a Map step's form carries back (`map`, `row`, `madapter`), or `null` for a form that carries none. */
export function mapCarried(form: Record<string, unknown>): MapState | null {
  const map = str(form["map"]);
  const target = map.startsWith("item:") && PLAIN.test(map.slice(5)) ? { kind: "item" as const, ref: map.slice(5) } : map.startsWith("link:") && /^\d{1,3}$/.test(map.slice(5)) ? { kind: "link" as const, index: Number(map.slice(5)) } : null;
  if (target === null) return null;
  const row = Number(str(form["row"]));
  const held = str(form["mheld"]);
  return { target, row: Number.isInteger(row) && row >= 0 && row < 10_000 ? row : 0, field: null, adapter: null, held: /^[A-Za-z0-9_.-]{1,128}$/.test(held) ? held : null };
}

/** The ignored columns a form carries (`unmapped`), re-read and never trusted; `undefined` for one that is not a list of them. */
export function readUnmapped(text: unknown): Unmapped[] | undefined {
  if (typeof text !== "string" || text.length > 64_000) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text === "" ? "[]" : text);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed)) return undefined;
  const out: Unmapped[] = [];
  for (const u of parsed) {
    if (!isObject(u) || typeof u["field"] !== "string" || (u["note"] !== null && u["note"] !== undefined && typeof u["note"] !== "string")) return undefined;
    out.push({ field: u["field"], action: "ignore", note: typeof u["note"] === "string" && u["note"] !== "" ? u["note"] : null });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ the reads

type Read<T> = { kind: "read"; value: T } | { kind: "refused" } | { kind: "failed" } | { kind: "ended" };
async function readOf(conduit: Conduit, path: string): Promise<Read<unknown>> {
  try {
    const reply = await conduit({ path });
    if (reply.status === 200) return { kind: "read", value: reply.json };
    if (reply.status === 401) return { kind: "ended" };
    return reply.status === 403 || reply.status === 404 ? { kind: "refused" } : { kind: "failed" };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return { kind: "failed" };
    throw error;
  }
}

/** The catalogue (`GET /v1/ingest/transforms`), each adapter's arity and parts, or why it is not offered. */
export async function catalogueOf(conduit: Conduit): Promise<Transform[] | "refused" | "failed"> {
  const read = await readOf(conduit, v1("ingest", "transforms"));
  if (read.kind !== "read") return read.kind === "refused" ? "refused" : "failed";
  if (!Array.isArray(read.value)) return "failed";
  return read.value.filter(isObject).map((t) => ({ name: str(t["name"]), arity: typeof t["arity"] === "number" ? t["arity"] : 1, parts: Array.isArray(t["parts"]) ? t["parts"].map(String) : [] }));
}

// ------------------------------------------------------------------------------------------------ the edits

export interface MapEdit {
  template: Template;
  unmapped: Unmapped[];
  state: MapState | null;
  changed: boolean;
  notice: string | null;
  /** What was done that is not a refusal, in words (a column let go: slice IS4m2b). */
  said?: string | null;
}

const boundColumns = (b: unknown): string[] => (isObject(b) ? [...(typeof b["field"] === "string" ? [b["field"]] : []), ...(Array.isArray(b["fields"]) ? b["fields"].map(String) : [])] : []);

/** The columns a template reads, each with where (`delivery.delivered_at`, `SUPPLIED_BY's time`). */
function readers(template: Template): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (column: string, where: string): void => void out.set(column, [...(out.get(column) ?? []), where]);
  for (const e of template.entities) {
    for (const [name, b] of Object.entries(e.properties ?? {})) for (const c of boundColumns(b)) add(c, `${e.ref}.${name}`);
    if (isObject(e["content"]) && typeof e["content"]["field"] === "string") add(e["content"]["field"], `${e.ref}'s content`);
  }
  for (const l of template.edges) {
    for (const [name, b] of Object.entries(l.properties ?? {})) for (const c of boundColumns(b)) add(c, `${l.type}.${name}`);
    if (isObject(l.temporal)) for (const key of ["at", "valid_to"]) for (const c of boundColumns(l.temporal[key])) add(c, `${l.type}'s time`);
    if (isObject(l["content"]) && typeof l["content"]["field"] === "string") add(l["content"]["field"], `${l.type}'s content`);
  }
  return out;
}

/** The fields of an item: its type's identifiers, then its properties, each once. */
function fieldsOf(model: Model | null, type: string): { name: string; identifier: boolean }[] {
  const t = model?.types.find((x) => x.name === type);
  if (t === undefined) return [];
  const seen = new Set<string>();
  const out: { name: string; identifier: boolean }[] = [];
  for (const name of t.identifiers) if (!seen.has(name)) (seen.add(name), out.push({ name, identifier: true }));
  for (const name of t.properties) if (!seen.has(name)) (seen.add(name), out.push({ name, identifier: false }));
  return out;
}

/** The adapter a column is bound through when a drop or Bind here binds it: the profile's best recognised plain adapter, or none. */
function adapterFor(columns: Column[], column: string, catalogue: Transform[] | "refused" | "failed" | null): string {
  const plain = new Set((Array.isArray(catalogue) ? catalogue : []).filter((t) => t.arity === 1 && t.parts.length === 0).map((t) => t.name));
  const best = [...(columns.find((c) => c.name === column)?.matches ?? [])].filter((m) => m.rate >= 0.6 && plain.has(m.adapter)).sort((a, b) => b.rate - a.rate)[0];
  return best?.adapter ?? "";
}

/**
 * The fields of an item a column fits (slice IS4m2b): its free fields (none bound) whose name is the column's, or the adapter the
 * profile recognised it as; where none is named so, every free field, for the person to choose; none when every field is bound.
 */
export function fieldsFitting(model: Model | null, entity: { type: string; properties?: Record<string, unknown> }, columns: Column[], column: string): string[] {
  const free = fieldsOf(model, entity.type).filter((f) => boundColumns((entity.properties ?? {})[f.name]).length === 0).map((f) => f.name);
  const recognised = new Set((columns.find((c) => c.name === column)?.matches ?? []).filter((m) => m.rate >= 0.6).map((m) => m.adapter));
  const named = free.filter((f) => f === column || recognised.has(f));
  return named.length > 0 ? named : free;
}

/** Choose, Let go, Bind here and a drop (slice IS4m2b), each through the Map step's own bind and its checks. */
function heldActionOf(action: string, form: Record<string, unknown>, at: Parameters<typeof mapActionOf>[2]): MapEdit {
  const state = at.state as MapState;
  const keep = (notice: string | null, next: MapState | null = state, said: string | null = null): MapEdit => ({ template: at.template, unmapped: at.unmapped, state: next, changed: false, notice, said });
  const columns = at.columns ?? [];
  const isColumn = (c: string): boolean => columns.some((x) => x.name === c);
  if (action === "letgo") return keep(null, { ...state, held: null }, state.held ? MAP_WORDS.letGone(state.held) : null);
  if (action.startsWith("choose:")) {
    const column = action.slice(7);
    return isColumn(column) ? keep(null, { ...state, held: column, field: null, adapter: null }) : keep(MAP_WORDS.notAColumn);
  }
  const bindAs = (target: MapState, field: string, column: string): MapEdit => {
    const done = mapActionOf(`bind:${field}`, { madapter: adapterFor(columns, column, at.catalogue), m_col1: column }, { ...at, state: { ...target, field, adapter: null } });
    if (done === null) return keep(MAP_WORDS.notAField);
    return done.changed ? { ...done, state: { ...target, held: null, field: null, adapter: null } } : { ...done, state: { ...target, held: column } };
  };
  if (action.startsWith("bindhere:")) {
    const column = state.held ?? "";
    if (!isColumn(column)) return keep(MAP_WORDS.notAColumn, { ...state, held: null });
    return bindAs(state, action.slice(9), column);
  }
  // drop:item:<ref>, with the column the drag carried (`mheld`).
  const ref = action.slice(10);
  const entity = at.template.entities.find((e) => e.ref === ref);
  if (entity === undefined) return keep(MAP_WORDS.notInTemplate);
  const column = str(form["mheld"]);
  const target: MapState = { target: { kind: "item", ref }, row: state.row, field: null, adapter: null, held: null };
  if (!isColumn(column)) return keep(MAP_WORDS.notAColumn, target);
  const fits = fieldsFitting(at.model, entity, columns, column);
  if (fits.length === 0) return keep(MAP_WORDS.noFreeField(ref, column), target);
  if (fits.length === 1) return bindAs(target, fits[0] as string, column);
  return keep(null, { ...target, held: column });
}

/** A column the profile tried `adapter` on and found none of its sampled values fit. */
const unfit = (columns: Column[], column: string, adapter: string): boolean => columns.find((c) => c.name === column)?.matches.some((m) => m.adapter === adapter && m.rate === 0) === true;

/**
 * One of the Map step's actions applied to the working copy's template and ignored columns: open an item or a link, page the
 * sample, open a field's editor, choose its adapter, bind or unbind it, ignore a column or map it again, or set a link's time.
 * `null` for an action that is not the Map step's.
 */
export function mapActionOf(
  action: string,
  form: Record<string, unknown>,
  at: { template: Template; unmapped: Unmapped[]; state: MapState | null; model: Model | null; columns: Column[] | null; catalogue: Transform[] | "refused" | "failed" | null },
): MapEdit | null {
  const keep = (notice: string | null, state: MapState | null = at.state): MapEdit => ({ template: at.template, unmapped: at.unmapped, state, changed: false, notice });
  if (action.startsWith("map:item:")) {
    const ref = action.slice(9);
    return at.template.entities.some((e) => e.ref === ref) ? keep(null, { target: { kind: "item", ref }, row: 0, field: null, adapter: null }) : keep(MAP_WORDS.notInTemplate, null);
  }
  if (action.startsWith("map:link:")) {
    const index = Number(action.slice(9));
    return Number.isInteger(index) && index >= 0 && index < at.template.edges.length ? keep(null, { target: { kind: "link", index }, row: 0, field: null, adapter: null }) : keep(MAP_WORDS.notInTemplate, null);
  }
  const state = at.state;
  const isMapAction = /^(maprow:|mapfield:|mapadapter:|bind:|use:|unbind:|ignore:|unignore:|choose:|bindhere:|drop:item:)/.test(action) || ["time", "mapclose", "maphandling", "letgo"].includes(action);
  if (!isMapAction) return null;
  if (state === null) return keep(MAP_WORDS.notInTemplate, null);
  if (action === "mapclose") return keep(null, null);
  // Binding by drag and by keyboard (slice IS4m2b): a column held, let go, bound here, or dropped on an element.
  if (action.startsWith("choose:") || action === "letgo" || action.startsWith("bindhere:") || action.startsWith("drop:item:")) return heldActionOf(action, form, at);
  // Preview handling changes nothing: the editor asks it once the step is drawn (`handlingOf`).
  if (action === "maphandling") return keep(null);
  if (action.startsWith("maprow:")) {
    const n = Number(action.slice(7));
    return keep(null, { ...state, row: Number.isInteger(n) && n >= 0 && n < 10_000 ? n : 0 });
  }
  const entity = state.target.kind === "item" ? at.template.entities.find((e) => e.ref === (state.target as { ref: string }).ref) : undefined;
  const link = state.target.kind === "link" ? at.template.edges[state.target.index] : undefined;
  if (entity === undefined && link === undefined) return keep(MAP_WORDS.notInTemplate, null);
  const columnNames = new Set((at.columns ?? []).map((c) => c.name));

  if (action.startsWith("ignore:") || action.startsWith("unignore:")) {
    const column = action.slice(action.indexOf(":") + 1);
    if (!columnNames.has(column)) return keep(MAP_WORDS.notAColumn);
    const rest = at.unmapped.filter((u) => u.field !== column);
    if (action.startsWith("unignore:")) return { ...keep(null), unmapped: rest, changed: rest.length !== at.unmapped.length };
    const note = str(form[`m_note_${column}`]).trim().slice(0, 500);
    return { ...keep(null), unmapped: [...rest, { field: column, action: "ignore", note: note === "" ? null : note }], changed: true };
  }

  if (action === "time") {
    if (link === undefined) return keep(MAP_WORDS.notInTemplate);
    const choice = str(form["m_time"]);
    const index = (state.target as { index: number }).index;
    const withTime = (temporal: unknown): Template => ({ ...at.template, edges: at.template.edges.map((l, i) => (i !== index ? l : temporal === null ? (({ temporal: _gone, ...rest }) => rest)(l) as Link : { ...l, temporal })) });
    if (choice === "none") return { ...keep(null), template: withTime(null), changed: true };
    if (choice !== "column") return keep(MAP_WORDS.timeNeeded);
    const column = str(form["m_time_column"]);
    if (column === "") return keep(MAP_WORDS.timeColumnNeeded);
    if (!columnNames.has(column)) return keep(MAP_WORDS.notAColumn);
    return { ...keep(null), template: withTime({ at: { field: column } }), changed: true };
  }

  // A field of the item: its editor opened, its adapter chosen, then bound; or its binding removed.
  if (entity === undefined) return keep(MAP_WORDS.notAField);
  const field = action.slice(action.indexOf(":") + 1);
  if (!fieldsOf(at.model, entity.type).some((f) => f.name === field)) return keep(MAP_WORDS.notAField);
  const setBinding = (binding: Binding | null): Template => ({
    ...at.template,
    entities: at.template.entities.map((e) => {
      if (e.ref !== entity.ref) return e;
      const { [field]: _gone, ...others } = e.properties ?? {};
      return { ...e, properties: binding === null ? others : { ...others, [field]: binding } };
    }),
  });
  if (action.startsWith("unbind:")) return { ...keep(null, { ...state, field: null, adapter: null }), template: setBinding(null), changed: true };
  if (action.startsWith("mapfield:")) return keep(null, { ...state, field, adapter: null });
  const catalogue = Array.isArray(at.catalogue) ? at.catalogue : [];
  const adapterName = action.startsWith("mapadapter:") ? str(form["m_adapter"]) : str(form["madapter"]);
  const adapter = adapterName === "" ? null : catalogue.find((t) => t.name === adapterName);
  if (adapter === undefined) return keep(MAP_WORDS.notAnAdapter, { ...state, field, adapter: null });
  if (action.startsWith("mapadapter:")) return keep(null, { ...state, field, adapter: adapterName });
  // bind:<field>, or use:<field>, a suggestion used: the same checks, the suggestion's adapter and column as its form carries them.
  const arity = adapter?.arity ?? 1;
  const chosen = Array.from({ length: arity }, (_, i) => str(form[`m_col${i + 1}`]));
  const held = { ...state, field, adapter: adapterName };
  if (chosen.some((c) => c === "")) return keep(arity === 1 ? MAP_WORDS.notAColumn : MAP_WORDS.arity(adapterName, arity), held);
  if (chosen.some((c) => !columnNames.has(c))) return keep(MAP_WORDS.notAColumn, held);
  const misfit = adapter === null ? undefined : chosen.find((c) => unfit(at.columns ?? [], c, adapterName));
  if (misfit !== undefined) return keep(MAP_WORDS.unfit(adapterName, misfit), held);
  const part = str(form["m_part"]);
  if (adapter !== null && adapter.parts.length > 0 && part === "") return keep(MAP_WORDS.partNeeded(adapterName), held);
  if (adapter !== null && adapter.parts.length > 0 && !adapter.parts.includes(part)) return keep(MAP_WORDS.notAPart(adapterName), held);
  if ((adapter === null || adapter.parts.length === 0) && part !== "") return keep(adapter === null ? MAP_WORDS.notAPart("the column as it is") : MAP_WORDS.noParts(adapterName), held);
  const transform = adapter === null ? undefined : part === "" ? adapterName : `${adapterName}(part=${part})`;
  const binding: Binding = arity === 1 ? { field: chosen[0] as string, ...(transform === undefined ? {} : { transform }) } : { fields: chosen, ...(transform === undefined ? {} : { transform }) };
  return { ...keep(null, { ...state, field: null, adapter: null }), template: setBinding(binding), changed: true };
}

// ------------------------------------------------------------------------------------------------ the view

export interface MapView {
  heading: string;
  /** The hidden fields every Map step form carries back. */
  map: string;
  row: number;
  read: "read" | "refused" | "failed";
  words: string | null;
  unmappedLine: string;
  masked: boolean;
  rowLabel: string;
  previous: number | null;
  next: number | null;
  columns: {
    name: string;
    recognised: string;
    value: string;
    state: string;
    ignored: boolean;
    ignoreAction: string;
    unignoreAction: string;
    noteName: string;
    noteLabel: string;
    ignoreLabel: string;
    unignoreLabel: string;
    /** Slice IS4m2b: whether a binding reads the column (its row outlined), and its Choose. */
    bound: boolean;
    chooseAction: string | null;
    chooseLabel: string;
  }[];
  fields: {
    name: string;
    kind: string;
    bound: string;
    bindAction: string;
    bindLabel: string;
    unbindAction: string | null;
    unbindLabel: string;
    /** The profile's suggestion for this field, never bound until the person uses it (slice IS4m1b). */
    suggestion: { words: string; adapter: string; column: string; action: string; label: string } | null;
    /** With a column held (slice IS4m2b): this field's Bind here, when the column fits it. */
    bindHere: { action: string; label: string } | null;
  }[] | null;
  /** What Preview handling said, when it was asked (slice IS4m1b). */
  handling: string | null;
  /** The column held (slice IS4m2b), its words, and what an action said that is not a refusal. */
  held: string | null;
  heldWords: string | null;
  said: string | null;
  /** The row template for the drawing (slice IS4m2a): what the forms show, for the current row, and nothing else; `null` unread. */
  drawn: DrawnTemplate | null;
  editor: {
    field: string;
    heading: string;
    adapters: { value: string; label: string; selected: boolean }[] | null;
    adaptersWords: string | null;
    adapterAction: string;
    adapter: string | null;
    columns: { name: string; label: string; options: string[] }[];
    parts: string[] | null;
    bindAction: string;
  } | null;
  time: { choice: "none" | "column" | null; column: string; options: string[] } | null;
}

/** The row template as the drawing takes it (slice IS4m2a): items, links, and only the values the forms show for this row. */
export interface DrawnTemplate {
  page: "map-template";
  row: number;
  items: { id: string; ref: string; type: string; class: string; values: { field: string; value: string }[]; inferred: boolean; action: string; label: string; said: string }[];
  links: { id: string; from: string; to: string; type: string; inferred: boolean; action: string | null; label: string; said: string }[];
}

/**
 * The drawing's data: each item (its type, its class, and each bound field's value in this row, the value the columns table shows,
 * as the Conduit sent it), each link, and each SAME_AS a fuzzy match of the working copy writes between two of its items, inferred.
 * Each element's action is the Map step's own, so the drawing opens nothing the forms do not.
 */
function drawnOf(template: Template, graph: { nodes?: { id: string; kind: string; config?: Record<string, unknown> }[] } | null, values: Record<string, unknown>, row: number): DrawnTemplate {
  const valueOf = (b: unknown): string => boundColumns(b).map((c) => str(values[c])).join(" ");
  const items = template.entities.map((e) => {
    const bound = Object.entries(e.properties ?? {}).filter(([, b]) => boundColumns(b).length > 0).map(([field, b]) => ({ field, value: valueOf(b) }));
    const label = `${str(e["pole_class"])} ${e.ref}: ${e.type}`;
    return { id: `item:${e.ref}`, ref: e.ref, type: e.type, class: str(e["pole_class"]), values: bound, inferred: false, action: `map:item:${e.ref}`, label, said: MAP_WORDS.elementSaid(label, bound.map((v) => MAP_WORDS.valueSaid(v.field, v.value)).join("; ")) };
  });
  const refs = new Set(template.entities.map((e) => e.ref));
  const links: DrawnTemplate["links"] = template.edges.map((l, i) => {
    const from = str((l as { from?: unknown }).from);
    const label = `${l.type}: ${from} to ${l.to}`;
    return { id: `link:${i}`, from: `item:${from}`, to: `item:${l.to}`, type: l.type, inferred: false, action: `map:link:${i}`, label, said: MAP_WORDS.elementSaid(label, "") };
  });
  for (const n of graph?.nodes ?? []) {
    const same = n.kind === "fuzzy_match" && isObject(n.config?.["same_as"]) ? (n.config?.["same_as"] as Record<string, unknown>) : null;
    if (same === null || !refs.has(str(same["left"])) || !refs.has(str(same["right"]))) continue;
    const label = `SAME_AS (${MAP_WORDS.inferred}): ${str(same["left"])} to ${str(same["right"])}`;
    links.push({ id: `sameas:${n.id}`, from: `item:${str(same["left"])}`, to: `item:${str(same["right"])}`, type: "SAME_AS", inferred: true, action: null, label, said: MAP_WORDS.elementSaid(label, "") });
  }
  return { page: "map-template", row, items, links };
}

/** The drawing's data block (decision 1), written so no `<` can end the element. */
export const drawnData = (drawn: DrawnTemplate): string => JSON.stringify(drawn).replace(/</g, "\\u003c");

/** Preview handling: what the open item's or link's handling and provenance resolve to for the sample row, in words. */
export async function handlingOf(conduit: Conduit, where: { caseId: string; pipelineId: string }, template: Template, state: MapState): Promise<string> {
  const element = state.target.kind === "item" ? template.entities.find((e) => e.ref === (state.target as { ref: string }).ref) : template.edges[state.target.index];
  const override = element !== undefined && isObject(element["handling"]) ? element["handling"] : null;
  const provenance = element !== undefined && isObject(element["provenance"]) ? element["provenance"] : null;
  let answer: { status: number; json: unknown };
  try {
    const reply = await conduit({ method: "POST", path: v1("investigations", where.caseId, "ingest", "recipes", where.pipelineId, "map", "handling-preview"), json: { row_index: state.row, handling_override: override, provenance_override: provenance } });
    answer = { status: reply.status, json: reply.json };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return MAP_WORDS.handlingFailed;
    throw error;
  }
  if (answer.status === 403 || answer.status === 404) return MAP_WORDS.handlingRefused;
  const h = isObject(answer.json) && isObject(answer.json["handling"]) ? answer.json["handling"] : null;
  const p = isObject(answer.json) && isObject(answer.json["provenance"]) ? answer.json["provenance"] : null;
  if (answer.status !== 200 || h === null || p === null) return MAP_WORDS.handlingFailed;
  return MAP_WORDS.handlingIs(state.row, state.target.kind === "item" ? "item" : "link", str(h["classification"]), str(h["handling_code"]), str(h["owning_unit"]), str(p["state"]));
}

/** The profile's columns, as read for the person: their names and the adapters tried on each. */
export async function columnsOf(conduit: Conduit, where: { caseId: string; pipelineId: string }): Promise<Column[] | "refused" | "failed" | "ended"> {
  const read = await readOf(conduit, v1("investigations", where.caseId, "ingest", "recipes", where.pipelineId, "profile"));
  if (read.kind !== "read") return read.kind;
  if (!isObject(read.value) || !Array.isArray(read.value["columns"])) return "failed";
  return read.value["columns"].filter(isObject).map((c) => ({
    name: str(c["name"]),
    matches: (Array.isArray(c["pattern_matches"]) ? c["pattern_matches"] : []).filter(isObject).map((m) => ({ adapter: str(m["adapter"]), rate: typeof m["match_rate"] === "number" ? m["match_rate"] : 0 })),
  }));
}

/** The Map step as drawn: its reads made now (the sample row, and the catalogue while a field is being bound). */
export async function mapViewOf(
  conduit: Conduit,
  where: { caseId: string; pipelineId: string },
  at: {
    template: Template;
    unmapped: Unmapped[];
    state: MapState;
    model: Model | null;
    columns: Column[] | "refused" | "failed" | "ended";
    catalogue: Transform[] | "refused" | "failed" | null;
    /** The working copy's graph (slice IS4m2a): a fuzzy match's SAME_AS is drawn from it. */
    graph?: { nodes?: { id: string; kind: string; config?: Record<string, unknown> }[] } | null;
  },
): Promise<MapView | "ended"> {
  const { state } = at;
  const entity = state.target.kind === "item" ? at.template.entities.find((e) => e.ref === (state.target as { ref: string }).ref) : undefined;
  const link = state.target.kind === "link" ? at.template.edges[state.target.index] : undefined;
  const heading = entity !== undefined ? MAP_WORDS.heading(entity.ref, entity.type) : link !== undefined ? MAP_WORDS.heading(link.type, `${(link as { from?: unknown }).from === undefined ? "" : str((link as { from?: unknown }).from)} to ${link.to}`) : "";
  const base: MapView = {
    heading,
    map: state.target.kind === "item" ? `item:${state.target.ref}` : `link:${state.target.index}`,
    row: state.row,
    read: "read",
    words: null,
    unmappedLine: "",
    masked: false,
    rowLabel: MAP_WORDS.rowOf(state.row),
    previous: null,
    next: null,
    columns: [],
    fields: null,
    editor: null,
    time: null,
    handling: null,
    drawn: null,
    held: state.held ?? null,
    heldWords: state.held ? MAP_WORDS.held(state.held) : null,
    said: null,
  };
  if (at.columns === "ended") return "ended";
  // An item or a link the working copy does not hold (one removed since, or an address naming none): said, and nothing drawn.
  if (entity === undefined && link === undefined) return { ...base, heading: MAP_WORDS.open, read: "refused", words: MAP_WORDS.notInTemplate };
  if (at.columns === "refused" || at.columns === "failed") return { ...base, read: at.columns, words: at.columns === "refused" ? MAP_WORDS.refused : MAP_WORDS.failed };
  const sample = await readOf(conduit, v1("investigations", where.caseId, "ingest", "recipes", where.pipelineId, "map", "sample-rows", String(state.row)));
  if (sample.kind === "ended") return "ended";
  if (sample.kind !== "read" || !isObject(sample.value) || !isObject(sample.value["values"])) {
    const read = sample.kind === "refused" ? "refused" : "failed";
    return { ...base, read, words: read === "refused" ? MAP_WORDS.refused : MAP_WORDS.failed };
  }
  const values = sample.value["values"] as Record<string, unknown>;
  const reads = readers(at.template);
  const ignored = new Map(at.unmapped.map((u) => [u.field, u.note ?? ""]));
  const silent = at.columns.filter((c) => !reads.has(c.name) && !ignored.has(c.name)).map((c) => c.name);
  const columnNames = at.columns.map((c) => c.name);
  const view: MapView = {
    ...base,
    unmappedLine: silent.length === 0 ? MAP_WORDS.allMapped : MAP_WORDS.unmapped(silent.length, silent),
    masked: sample.value["values_masked"] === true,
    previous: state.row > 0 ? state.row - 1 : null,
    next: sample.value["is_last_row"] === true ? null : state.row + 1,
    columns: at.columns.map((c) => {
      const best = [...c.matches].filter((m) => m.rate >= 0.6).sort((a, b) => b.rate - a.rate)[0];
      return {
        name: c.name,
        recognised: best === undefined ? MAP_WORDS.notRecognised : MAP_WORDS.recognised(best.adapter, best.rate),
        value: str(values[c.name]),
        state: reads.has(c.name) ? MAP_WORDS.boundTo(reads.get(c.name) as string[]) : ignored.has(c.name) ? MAP_WORDS.ignored(ignored.get(c.name) as string) : MAP_WORDS.notMapped,
        ignored: ignored.has(c.name),
        ignoreAction: `ignore:${c.name}`,
        unignoreAction: `unignore:${c.name}`,
        noteName: `m_note_${c.name}`,
        noteLabel: MAP_WORDS.noteLabel(c.name),
        ignoreLabel: MAP_WORDS.ignore(c.name),
        unignoreLabel: MAP_WORDS.unignore(c.name),
        bound: reads.has(c.name),
        chooseAction: !reads.has(c.name) && !ignored.has(c.name) && state.held !== c.name ? `choose:${c.name}` : null,
        chooseLabel: MAP_WORDS.choose(c.name),
      };
    }),
  };
  if (entity !== undefined) {
    // The suggestions: worked out now from the profile, for the fields not bound, from the columns nobody reads or ignored.
    const catalogueForSuggestions = Array.isArray(at.catalogue) ? at.catalogue : (await catalogueOf(conduit));
    const unbound = fieldsOf(at.model, entity.type).filter((f) => boundColumns((entity.properties ?? {})[f.name]).length === 0).map((f) => f.name);
    const suggestions = Array.isArray(catalogueForSuggestions)
      ? suggestedMapping.suggestMapping(unbound, at.columns.map((c) => ({ name: c.name, matches: c.matches })), new Set([...reads.keys(), ...ignored.keys()]), catalogueForSuggestions)
      : [];
    const fitting = state.held ? fieldsFitting(at.model, entity, at.columns, state.held) : [];
    view.fields = fieldsOf(at.model, entity.type).map((f) => {
      const b = (entity.properties ?? {})[f.name];
      const columns = boundColumns(b);
      return {
        name: f.name,
        kind: f.identifier ? MAP_WORDS.identifier : MAP_WORDS.property,
        bound: columns.length === 0 ? MAP_WORDS.notBound : MAP_WORDS.bound(columns, isObject(b) ? str(b["transform"]) : ""),
        bindAction: `mapfield:${f.name}`,
        bindLabel: MAP_WORDS.bindField(f.name),
        unbindAction: columns.length === 0 ? null : `unbind:${f.name}`,
        unbindLabel: MAP_WORDS.unbindField(f.name),
        bindHere: state.held && fitting.includes(f.name) ? { action: `bindhere:${f.name}`, label: MAP_WORDS.bindHere(state.held) } : null,
        suggestion: ((s) => (s === undefined ? null : { words: MAP_WORDS.suggested(s.column, s.adapter, s.rate), adapter: s.adapter, column: s.column, action: `use:${f.name}`, label: MAP_WORDS.useSuggestion }))(suggestions.find((s) => s.field === f.name)),
      };
    });
    if (state.field !== null) {
      const catalogue = at.catalogue;
      const adapter = state.adapter === null ? null : state.adapter === "" ? "" : Array.isArray(catalogue) ? catalogue.find((t) => t.name === state.adapter) : undefined;
      const arity = adapter === null || adapter === "" || adapter === undefined ? 1 : adapter.arity;
      const name = state.adapter ?? "";
      view.editor = {
        field: state.field,
        heading: MAP_WORDS.editorHeading(state.field),
        adapters: Array.isArray(catalogue) ? [{ value: "", label: MAP_WORDS.noAdapter, selected: state.adapter === "" }, ...catalogue.map((t) => ({ value: t.name, label: t.name, selected: t.name === state.adapter }))] : null,
        adaptersWords: catalogue === "refused" ? MAP_WORDS.adaptersRefused : catalogue === "failed" ? MAP_WORDS.adaptersFailed : null,
        adapterAction: `mapadapter:${state.field}`,
        adapter: state.adapter,
        columns:
          state.adapter === null
            ? []
            : Array.from({ length: arity }, (_, i) => ({
                name: `m_col${i + 1}`,
                label: MAP_WORDS.column(i + 1, arity),
                options: columnNames.filter((c) => name === "" || !unfit(at.columns as Column[], c, name)),
              })),
        parts: adapter !== null && adapter !== "" && adapter !== undefined && adapter.parts.length > 0 ? adapter.parts : null,
        bindAction: `bind:${state.field}`,
      };
    }
  }
  view.drawn = drawnOf(at.template, at.graph ?? null, values, state.row);
  if (link !== undefined) {
    const at0 = isObject(link.temporal) && isObject(link.temporal["at"]) ? str(link.temporal["at"]["field"]) : "";
    view.time = { choice: link.temporal === undefined || link.temporal === null ? null : "column", column: at0, options: columnNames };
  }
  return view;
}
