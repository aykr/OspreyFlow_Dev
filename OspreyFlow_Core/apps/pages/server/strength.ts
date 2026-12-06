/**
 * Connection strength, a page of the GOV.UK tree (slice RM4a; ADR-139 decisions 1, 3 and 7 and Amendment 2; ADR-152 decisions 5, 6, 7
 * and 12; FUNCTIONS row `connection-strength`; scenario CN; the reports and alerts briefs of 28 November 2026, every question answered (a)):
 *
 *   GET  /connection-strength?case={case id}[&done=saved]   the influencers in force in the case, in words; the Author's override form
 *   POST /connection-strength?case={case id}                 the override changed (`PUT …/strength-influencers`), then a 303 back
 *
 * Reads, as the person: `GET /v1/investigations/{id}/strength-influencers` (`investigate`, a Viewer's level). Its refusal for want of the
 * right (`right_required`) names the right in words, a 403 (O2 of the sweep's review, REQ-044); any other refusal of it is the unknown
 * path's page. The override's form is drawn only where the route says the reader may override (`can_override`, the case's Author;
 * not a gate: the route decides). On a change, the page reads the case afresh and sends **the case's own added influencers back exactly as
 * read** (Q2 (a): the `PUT` replaces the whole override, so a switch-off never drops one; adding one is RM4b2's), with the influencers
 * switched off, the composition and why. A refused influencer is said against its row in the route's words; the level's refusal is the
 * page's own sentence. The page adds no access rule.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { caseGraphHref } from "./views/casesWords.js";
import { rightName } from "./views/helpWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import {
  COMPOSITIONS,
  FORM_WORDS,
  SET_WORDS,
  STRENGTH_WORDS,
  idFor,
  inForceOf,
  influencerLine,
  readDatasets,
  readHistory,
  readOntology,
  readStrength,
} from "./views/strengthWords.js";
import type { OntologyChoices } from "./views/strengthWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const PATH = "/connection-strength";
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const pageHref = (caseId: string, tail = ""): string => `${PATH}?case=${encodeURIComponent(caseId)}${tail}`;

function draw(res: Response, status: number, view: Record<string, unknown>): void {
  res.status(status).render("connection-strength", { title: STRENGTH_WORDS.title, page: "connection-strength", words: STRENGTH_WORDS, view });
}

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function open(req: Request, res: Response, settings: Settings): Promise<Conduit | undefined> {
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    draw(res, 503, { kind: "unreadable" });
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    draw(res, 502, { kind: "unreadable" });
    return undefined;
  }
}

/** The right a Conduit answer refuses for, when it is a `403` whose detail is `right_required` naming one. */
function rightRequiredOf(reply: Reply): string | undefined {
  const body = reply.json as Record<string, unknown> | undefined;
  const detail = reply.status === 403 && typeof body === "object" && body !== null ? body["detail"] : undefined;
  if (typeof detail !== "object" || detail === null) return undefined;
  const { error, right } = detail as Record<string, unknown>;
  return error === "right_required" && typeof right === "string" && /^[a-z][a-z_]*$/.test(right) ? right : undefined;
}

/** The case's influencers read as the person, or `undefined` once the page's own answer is sent. */
async function readCase(conduit: Conduit, caseId: string, res: Response, settings: Settings): Promise<ReturnType<typeof readStrength>> {
  const reply = await ask(conduit, { path: v1("investigations", caseId, "strength-influencers") });
  if (reply === undefined || reply.status >= 500) return void draw(res, 502, { kind: "unreadable" });
  if (reply.status === 401) return void draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  // O2 of the sweep's review (REQ-044): the route's refusal for want of a right (`require_right`, which the Conduit checks before it looks
  // at the case, so it is the same for any case and says nothing of this one) names the right in words, with the case's graph as the way
  // on; any other refusal (no level, no such case) stays the unknown path's page.
  const right = rightRequiredOf(reply);
  if (right !== undefined) return void draw(res, 403, { kind: "right", says: STRENGTH_WORDS.needsRight(rightName(right).toLowerCase()), graph: caseGraphHref(caseId) });
  if (reply.status >= 400) return void notFound(res);
  const read = reply.status === 200 ? readStrength(reply.json) : undefined;
  if (read === undefined) {
    settings.log("pages: connection strength could not be read (502)");
    return void draw(res, 502, { kind: "unreadable" });
  }
  return read;
}

/** RM4b1: the installation set's history, for a holder of `manage_strength_influencers` alone (the route's own right; not a gate here). */
async function readSet(conduit: Conduit): Promise<ReturnType<typeof readHistory> | null> {
  const rights = await ask(conduit, { path: v1("me", "rights") });
  const held = rights?.status === 200 && typeof rights.json === "object" && rights.json !== null ? (rights.json as Record<string, unknown>)["rights"] : undefined;
  if (!Array.isArray(held) || !held.includes("manage_strength_influencers")) return null;
  const me = await ask(conduit, { path: v1("me") });
  const id = me?.status === 200 && typeof me.json === "object" && me.json !== null ? (me.json as Record<string, unknown>)["id"] : undefined;
  const history = await ask(conduit, { path: v1("strength-influencers") });
  if (history?.status !== 200) return null;
  return readHistory(history.json, typeof id === "string" ? id : undefined);
}

function drawCase(res: Response, status: number, caseId: string, read: NonNullable<ReturnType<typeof readStrength>>, more: Record<string, unknown>): void {
  const off = new Set(read.switchedOff);
  const composition = typeof read.override?.["composition"] === "string" ? (read.override["composition"] as string) : "";
  draw(res, status, {
    kind: "page",
    action: pageHref(caseId),
    influencers: read.influencers.map((i) => ({ ...i, off: off.has(i.id) })),
    // Switched off in this case: the installation's and the shipped influencers the legend no longer holds.
    offIds: read.switchedOff,
    said: read.said,
    canOverride: read.canOverride,
    choosable: read.influencers.filter((i) => i.layerKey !== "case").map((i) => ({ id: i.id, label: i.label, checked: off.has(i.id) })),
    compositions: COMPOSITIONS.map((c) => ({ ...c, checked: c.value === composition })),
    words: typeof read.override?.["words"] === "string" ? read.override["words"] : "",
    // RM4b2: the form's own entry points; each step's reads are the route's to refuse.
    addCase: pageHref(caseId, "&add=case"),
    addSet: pageHref(caseId, "&add=set"),
    ...more,
  });
}

async function drawPage(req: Request, res: Response, caseId: string, conduit: Conduit, status: number, more: Record<string, unknown>): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const read = await readCase(conduit, caseId, res, settings);
  if (read === undefined) return;
  const set = await readSet(conduit);
  const done = typeof req.query["done"] === "string" ? req.query["done"] : undefined;
  const problem = typeof req.query["problem"] === "string" && Object.hasOwn(SET_WORDS.problems, req.query["problem"]) ? SET_WORDS.problems[req.query["problem"]] : undefined;
  drawCase(res, status, caseId, read, {
    done: done === "saved" ? STRENGTH_WORDS.saved : done !== undefined && Object.hasOwn(SET_WORDS.done, done) ? SET_WORDS.done[done] : undefined,
    problem,
    set: set ?? undefined,
    setWords: SET_WORDS,
    ...more,
  });
}

async function strengthGet(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  await drawPage(req, res, caseId, conduit, 200, {});
}

/** RM4b1: a waiting version approved (asked first) or sent back with words, by a holder of the right who did not propose it. */
async function setPost(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const action = fieldsOf(req.body, "action")[0];
  const versionText = fieldsOf(req.body, "version")[0] ?? "";
  if (!/^\d{1,6}$/.test(versionText)) return notFound(res);
  const version = Number(versionText);
  const confirmed = fieldsOf(req.body, "confirm")[0] === "1";
  const why = (fieldsOf(req.body, "words")[0] ?? "").trim();
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  if (action === "approve" && !confirmed) return drawPage(req, res, caseId, conduit, 200, { confirmVersion: version });
  if (action === "send-back" && (why === "" || why.length > 500)) return drawPage(req, res, caseId, conduit, 400, { errors: [SET_WORDS.whyNeeded] });
  const sent = await ask(conduit, {
    method: "POST",
    path: v1("strength-influencers", String(version), action === "approve" ? "approve" : "send-back"),
    ...(action === "send-back" ? { json: { words: why } } : {}),
  });
  if (sent === undefined || sent.status >= 500) return draw(res, 502, { kind: "unreadable" });
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200) return res.redirect(303, pageHref(caseId, action === "approve" ? "&done=approved" : "&done=sentBack"));
  const body = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>) : {};
  const detail = typeof body["detail"] === "object" && body["detail"] !== null ? (body["detail"] as Record<string, unknown>) : body;
  if (sent.status === 403 && detail["error"] === "own_change") return res.redirect(303, pageHref(caseId, "&problem=ownChange"));
  if (sent.status === 409) return res.redirect(303, pageHref(caseId, "&problem=notWaiting"));
  return notFound(res);
}

const fieldsOf = (body: unknown, name: string): string[] => {
  const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : typeof value === "string" ? [value] : [];
};

// ------------------------------------------------------------------------------------------------ an influencer written by form (RM4b2)
//
// A form in steps with no script (Q1 (a)): what is chosen so far is carried in the address (each step is a GET form) and, on the last,
// in hidden fields of the POST; the page keeps nothing between requests, and the last post is checked whole again, against the reads made
// afresh for it. Every blank is a closed choice from the ontology (`GET /v1/ontology`, as the person), a dataset of the person's own cases
// (`GET /v1/investigations`, as the person: `/v1/me` names none), a number the page bounds as the schema does, or a value of the record's
// property: never an expression (rule 8, Q2 (a)). A choice not offered, posted by hand, is the unknown path's page, and nothing is sent.
//
// Where it goes: for a holder of `manage_strength_influencers`, into a new installation version (`POST /v1/strength-influencers`: the set
// in force, as the history read sent it, plus this one); for the case's Author, into the case's own (`PUT …/strength-influencers`: the
// added influencers, switch-offs, composition and words as read, plus this one). The route decides each: a refusal of the history read is
// the unknown path's page, and the case's own `can_override` the level's sentence.

const SHARED_VALUE = "SHARED_VALUE";
const WHENS = ["record", "dataset", "always"];
const CHANGES = ["add", "multiply", "floor", "exclude"];
const BOUNDS: Record<string, (n: number) => boolean> = { add: (n) => n > 0 && n <= 2, multiply: (n) => n >= 0.1 && n <= 5, floor: (n) => n > 0 && n <= 1 };

type Target = "set" | "case";
type Step = "start" | "type" | "property" | "detail" | "final";
type Fields = Record<string, unknown>;

interface FormState {
  add: Target;
  stage: string;
  label: string | undefined;
  when: string | undefined;
  type: string | undefined;
  property: string | undefined;
  values: string[];
  datasets: string[];
  types: string[];
  change: string | undefined;
  size: string;
  composition: string;
  rarity: string;
  words: string;
}

function stateOf(source: unknown): FormState | undefined {
  const one = (name: string): string | undefined => fieldsOf(source, name)[0];
  const add = one("add");
  if (add !== "set" && add !== "case") return undefined;
  const label = one("label")?.trim();
  return {
    add,
    stage: one("stage") ?? "",
    label: label === "" ? undefined : label,
    when: one("when"),
    type: one("type"),
    property: one("property"),
    values: fieldsOf(source, "values").flatMap((v) => v.split(/\r?\n/)).map((v) => v.trim()).filter((v) => v !== ""),
    datasets: fieldsOf(source, "datasets"),
    types: fieldsOf(source, "types"),
    change: one("change"),
    size: (one("size") ?? "").trim(),
    composition: one("composition") ?? "",
    rarity: one("rarity") ?? "",
    words: (one("words") ?? "").trim(),
  };
}

interface Reads {
  ontology: OntologyChoices | undefined;
  datasets: { id: string; name: string }[];
  /** The set in force, for a new version. */
  inForce: ReturnType<typeof inForceOf> | undefined;
  /** The case's own override as read, for an addition to the case. */
  override: Fields | null;
}

/** The form's reads, as the person, or `undefined` once the page's own answer is sent. The target's read comes first: the route decides. */
async function formReads(conduit: Conduit, caseId: string, state: FormState, res: Response, settings: Settings): Promise<Reads | undefined> {
  const reads: Reads = { ontology: undefined, datasets: [], inForce: undefined, override: null };
  if (state.add === "set") {
    const history = await ask(conduit, { path: v1("strength-influencers") });
    if (history === undefined || history.status >= 500) return void draw(res, 502, { kind: "unreadable" });
    if (history.status === 401) return void draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
    if (history.status !== 200) return void notFound(res);
    if (readHistory(history.json, undefined) === undefined) return void draw(res, 502, { kind: "unreadable" });
    reads.inForce = inForceOf(history.json);
  } else {
    const read = await readCase(conduit, caseId, res, settings);
    if (read === undefined) return undefined;
    if (!read.canOverride) return void draw(res, 403, { kind: "level" });
    reads.override = read.override;
  }
  if (state.label === undefined || !WHENS.includes(state.when ?? "")) return reads;
  const ontology = await ask(conduit, { path: v1("ontology") });
  if (ontology?.status === 401) return void draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  reads.ontology = ontology?.status === 200 ? readOntology(ontology.json) : undefined;
  if (reads.ontology === undefined) return void draw(res, 502, { kind: "unreadable" });
  if (state.when === "dataset") {
    const listing = await ask(conduit, { path: v1("investigations") });
    // R109 (the adviser's answer of 6 December, 13:05, point 2): for the case's own influencers, only the case's own datasets; for the
    // installation's set, those of the reader's own cases, as before.
    const listed =
      listing?.status === 200 && state.add === "case" && Array.isArray(listing.json)
        ? (listing.json as unknown[]).filter((c) => typeof c === "object" && c !== null && (c as Record<string, unknown>)["id"] === caseId)
        : listing?.json;
    const datasets = listing?.status === 200 ? readDatasets(listed) : undefined;
    if (datasets === undefined) return void draw(res, 502, { kind: "unreadable" });
    reads.datasets = datasets;
  }
  return reads;
}

interface Plan {
  step: Step;
  errors: string[];
  /** A choice not offered, posted by hand: the unknown path's page. */
  refused?: true;
}

/** Which step is next, and what is wrong with what was given; on the last post (`last`), every earlier step is checked as if posted. */
function planOf(state: FormState, reads: Reads, last: boolean): Plan {
  const E = FORM_WORDS.errors;
  const refused: Plan = { step: "start", errors: [], refused: true };
  const started: string[] = [];
  if (state.label === undefined) started.push(E.label);
  else if (state.label.length > 80) started.push(E.labelLong);
  if (!WHENS.includes(state.when ?? "")) started.push(E.when);
  if (started.length > 0) return { step: "start", errors: last || state.stage === "start" ? started : [] };
  const ontology = reads.ontology as OntologyChoices;
  let declared: string[] | null = null;
  if (state.when === "record") {
    if (state.type === undefined) return { step: "type", errors: last || state.stage === "type" ? [E.type] : [] };
    const kind = ontology.types.find((t) => t.name === state.type);
    if (kind === undefined) return refused;
    if (state.property === undefined) return { step: "property", errors: last || state.stage === "property" ? [E.property] : [] };
    const property = kind.properties.find((p) => p.name === state.property);
    if (property === undefined) return refused;
    declared = property.values;
  }
  const detailed = last || state.stage === "detail" || state.types.length > 0 || state.change !== undefined;
  if (!detailed) return { step: "detail", errors: [] };
  const errors: string[] = [];
  if (state.when === "record") {
    const values = state.values;
    if (values.length === 0) errors.push(E.values);
    else if (values.length > 20) errors.push(E.valuesMany);
    else if (new Set(values).size !== values.length) errors.push(E.valuesTwice);
    else if (declared !== null && values.some((v) => !(declared as string[]).includes(v))) return refused;
  }
  if (state.when === "dataset") {
    const datasets = state.datasets;
    if (datasets.length === 0) errors.push(E.datasets);
    else if (datasets.length > 20) errors.push(E.datasetsMany);
    else if (new Set(datasets).size !== datasets.length || datasets.some((d) => !reads.datasets.some((o) => o.id === d))) return refused;
  }
  const types = state.types;
  if (types.length === 0) errors.push(E.types);
  else if (types.length > 30) errors.push(E.typesMany);
  else if (new Set(types).size !== types.length || types.some((t) => t !== SHARED_VALUE && !ontology.links.some((l) => l.name === t))) return refused;
  if (!CHANGES.includes(state.change ?? "")) errors.push(E.change);
  else if (types.includes(SHARED_VALUE) && (state.when === "record" || state.change !== "add")) errors.push(E.shared);
  if (errors.length > 0) return { step: "detail", errors };
  if (!last) return { step: "final", errors: [] };
  const change = state.change as string;
  if (change !== "exclude") {
    if (!/^\d{1,3}(\.\d{1,6})?$/.test(state.size)) errors.push(E.sizeNumber);
    else if (!(BOUNDS[change] as (n: number) => boolean)(Number(state.size))) errors.push(E.size[change] as string);
  }
  if (state.add === "set") {
    if (!COMPOSITIONS.some((c) => c.value === state.composition) || !FORM_WORDS.rarities.some((r) => r.value === state.rarity)) return refused;
    if (state.words.length > 500) errors.push(E.wordsLong);
  }
  return { step: "final", errors };
}

/** The influencer the form describes, as the page sends it; its id made from its label, distinct from those it joins. */
function influencerOf(state: FormState, taken: readonly string[]): Fields {
  const trigger =
    state.when === "record" ? { kind: "record", entity_type: state.type, property: state.property, values: state.values }
    : state.when === "dataset" ? { kind: "dataset", datasets: state.datasets }
    : null;
  return {
    id: idFor(state.label as string, taken),
    label: state.label,
    trigger,
    link_types: state.types,
    change: state.change,
    size: state.change === "exclude" ? 0 : Number(state.size),
    enabled: true,
  };
}

const ids = (list: readonly Fields[]): string[] => list.map((i) => i["id"]).filter((i): i is string => typeof i === "string");
const listOf = (value: unknown): Fields[] => (Array.isArray(value) ? (value as Fields[]) : []);

/** The fields a step carries from those before it, as hidden fields. */
function carriedOf(state: FormState, step: Step): [string, string][] {
  const out: [string, string][] = [];
  if (step === "start") return out;
  out.push(["label", state.label as string], ["when", state.when as string]);
  if (step === "type") return out;
  if (state.type !== undefined) out.push(["type", state.type]);
  if (step === "property") return out;
  if (state.property !== undefined) out.push(["property", state.property]);
  if (step === "detail") return out;
  for (const v of state.values) out.push(["values", v]);
  for (const d of state.datasets) out.push(["datasets", d]);
  for (const t of state.types) out.push(["types", t]);
  out.push(["change", state.change as string]);
  return out;
}

function drawForm(res: Response, status: number, caseId: string, state: FormState, plan: Plan, reads: Reads, refusedId?: string): void {
  const ontology = reads.ontology;
  const kind = ontology?.types.find((t) => t.name === state.type);
  const property = kind?.properties.find((p) => p.name === state.property);
  const typesWords = state.types.map((t) => (t === SHARED_VALUE ? STRENGTH_WORDS.sharedValue : t)).join(", ");
  const joining = state.add === "set" ? (reads.inForce?.influencers ?? []) : listOf(reads.override?.["added"]);
  const rows =
    plan.step === "final"
      ? [
          ...joining.map((i) => ({ text: influencerLine(i), refused: i["id"] === refusedId })),
          { text: FORM_WORDS.adding(state.label as string, typesWords), refused: false },
        ]
      : [];
  const composition = state.stage === "final" ? state.composition : (reads.inForce?.composition ?? "");
  const rarity = state.stage === "final" ? state.rarity : (reads.inForce?.rarity ?? "");
  res.status(status).render("connection-strength", {
    title: FORM_WORDS.title,
    page: "connection-strength",
    words: STRENGTH_WORDS,
    form: FORM_WORDS,
    view: {
      kind: "form",
      step: plan.step,
      add: state.add,
      caseId,
      path: PATH,
      postAction: pageHref(caseId),
      back: pageHref(caseId),
      to: FORM_WORDS.to[state.add],
      errors: plan.errors,
      carried: carriedOf(state, plan.step),
      label: state.label ?? "",
      whens: FORM_WORDS.whens.map((w) => ({ ...w, checked: w.value === state.when })),
      types: (ontology?.types ?? []).map((t) => ({ value: t.name, label: t.name, checked: t.name === state.type })),
      properties: (kind?.properties ?? []).map((p) => ({ value: p.name, label: p.name.replace(/_/g, " "), checked: p.name === state.property })),
      record: state.when === "record",
      enumerated: property?.values?.map((v) => ({ value: v, label: v.replace(/_/g, " "), checked: state.values.includes(v) })) ?? null,
      typedValues: property?.values ? "" : state.values.join("\n"),
      dataset: state.when === "dataset",
      datasets: reads.datasets.map((d) => ({ value: d.id, label: d.name, checked: state.datasets.includes(d.id) })),
      // R109: the case's own influencer on a case that reads one dataset asks nothing: that dataset, said and carried.
      onlyDataset: state.add === "case" && reads.datasets.length === 1 ? reads.datasets[0] : undefined,
      links: [
        ...(ontology?.links ?? []).map((l) => ({ value: l.name, label: l.label, checked: state.types.includes(l.name) })),
        { value: SHARED_VALUE, label: FORM_WORDS.sharedValue, checked: state.types.includes(SHARED_VALUE) },
      ],
      changes: FORM_WORDS.changes.map((c) => ({ ...c, checked: c.value === state.change })),
      sizeLabel: state.change !== undefined ? FORM_WORDS.size[state.change] : undefined,
      size: state.size,
      rows,
      rowsTitle: state.add === "set" ? FORM_WORDS.newVersion : FORM_WORDS.newCase,
      refusedWords: refusedId !== undefined ? plan.errors[0] : undefined,
      compositions: COMPOSITIONS.map((c) => ({ ...c, checked: c.value === composition })),
      rarities: FORM_WORDS.rarities.map((r) => ({ ...r, checked: r.value === rarity })),
      wordsValue: state.words,
    },
  });
}

async function formGet(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const state = stateOf(req.query);
  if (state === undefined) return notFound(res);
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const reads = await formReads(conduit, caseId, state, res, settings);
  if (reads === undefined) return;
  const plan = planOf(state, reads, false);
  if (plan.refused) return notFound(res);
  drawForm(res, plan.errors.length > 0 ? 400 : 200, caseId, state, plan, reads);
}

async function formPost(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const state = stateOf(req.body);
  if (state === undefined) return notFound(res);
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const reads = await formReads(conduit, caseId, state, res, settings);
  if (reads === undefined) return;
  const plan = planOf({ ...state, stage: "final" }, reads, true);
  if (plan.refused) return notFound(res);
  if (plan.errors.length > 0) return drawForm(res, 400, caseId, { ...state, stage: "final" }, plan, reads);
  const joining = state.add === "set" ? (reads.inForce?.influencers ?? []) : listOf(reads.override?.["added"]);
  const influencer = influencerOf(state, ids(joining));
  const sent =
    state.add === "set"
      ? await ask(conduit, {
          method: "POST",
          path: v1("strength-influencers"),
          json: { influencers: [...joining, influencer], composition: state.composition || null, rarity_measure: state.rarity || null, words: state.words },
        })
      : await ask(conduit, {
          method: "PUT",
          path: v1("investigations", caseId, "strength-influencers"),
          json: {
            added: [...joining, influencer],
            switched_off: Array.isArray(reads.override?.["switched_off"]) ? reads.override["switched_off"] : [],
            composition: typeof reads.override?.["composition"] === "string" ? reads.override["composition"] : null,
            words: typeof reads.override?.["words"] === "string" ? reads.override["words"] : "",
          },
        });
  if (sent === undefined || sent.status >= 500) return draw(res, 502, { kind: "unreadable" });
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200 || sent.status === 201) return res.redirect(303, pageHref(caseId, state.add === "set" ? "&done=proposed" : "&done=saved"));
  const body = typeof sent.json === "object" && sent.json !== null ? (sent.json as Fields) : {};
  if (state.add === "set" && sent.status === 409) return res.redirect(303, pageHref(caseId, "&problem=waiting"));
  if (state.add === "case" && sent.status === 403) return draw(res, 403, { kind: "level" });
  if (sent.status === 422 && body["error"] === "influencer_refused" && typeof body["influencer"] === "string" && typeof body["reason"] === "string") {
    const named = [...joining, influencer].find((i) => i["id"] === body["influencer"]);
    const label = typeof named?.["label"] === "string" ? named["label"] : STRENGTH_WORDS.someone;
    return drawForm(res, 422, caseId, { ...state, stage: "final" }, { step: "final", errors: [STRENGTH_WORDS.refused(label, body["reason"])] }, reads, body["influencer"]);
  }
  return notFound(res);
}

async function strengthPost(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const action = fieldsOf(req.body, "action")[0];
  if (action === "approve" || action === "send-back") return setPost(req, res, caseId);
  if (action === "add") return formPost(req, res, caseId);
  if (action !== undefined) return notFound(res);
  const off = fieldsOf(req.body, "off").map((id) => identifier(id));
  const composition = fieldsOf(req.body, "composition")[0] ?? "";
  const why = (fieldsOf(req.body, "why")[0] ?? "").trim();
  if (off.some((id) => id === undefined) || !COMPOSITIONS.some((c) => c.value === composition)) return notFound(res);
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const read = await readCase(conduit, caseId, res, settings);
  if (read === undefined) return;
  if (why.length > 500) return drawCase(res, 400, caseId, read, { errors: [STRENGTH_WORDS.whyTooLong] });
  // Q2 (a): the case's own added influencers, exactly as the route sent them.
  const added = Array.isArray(read.override?.["added"]) ? (read.override["added"] as unknown[]) : [];
  const body = { added, switched_off: off, composition: composition === "" ? null : composition, words: why };
  const sent = await ask(conduit, { method: "PUT", path: v1("investigations", caseId, "strength-influencers"), json: body });
  if (sent === undefined || sent.status >= 500) return draw(res, 502, { kind: "unreadable" });
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200) return res.redirect(303, pageHref(caseId, "&done=saved"));
  const refused = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>) : {};
  if (sent.status === 403) return draw(res, 403, { kind: "level" });
  if (sent.status === 422 && refused["error"] === "influencer_refused" && typeof refused["influencer"] === "string" && typeof refused["reason"] === "string") {
    const after = await readCase(conduit, caseId, res, settings);
    if (after === undefined) return;
    const named = added.find((a) => typeof a === "object" && a !== null && (a as Record<string, unknown>)["id"] === refused["influencer"]) as Record<string, unknown> | undefined;
    const label = typeof named?.["label"] === "string" ? named["label"] : STRENGTH_WORDS.someone;
    return drawCase(res, 422, caseId, after, { errors: [STRENGTH_WORDS.refused(label, refused["reason"])], refusedId: refused["influencer"] });
  }
  return notFound(res);
}

async function strengthHandler(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  if (caseId === undefined) return notFound(res);
  if (req.method === "POST") return strengthPost(req, res, caseId);
  return req.query["add"] !== undefined ? formGet(req, res, caseId) : strengthGet(req, res, caseId);
}

export const strengthPage: PageModule = {
  id: "connection-strength",
  path: "/connection-strength",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: strengthHandler,
};
