/**
 * The query builder, a page of the GOV.UK tree, scripts off (slice GG4i1; ADR-030, ADR-121, ADR-032/036/040; ADR-152 decisions 1, 4, 5,
 * 6, 7 and 12; FUNCTIONS row `query-builder`; scenario PQ): draw a pattern by forms, see its count first, run it, see the set it found,
 * add it to the case's graph, and save and load it.
 *
 *   GET  /cases/patterns?case=<id>                      the builder: `GET /v1/me/rights`, the case's read (its gate), the reader's cases
 *                                                       (`GET /v1/investigations`, for their level), `GET /v1/ontology` and the reader's
 *                                                       saved patterns (`GET .../patterns`), read once each, in that order
 *   GET  /cases/patterns?case=<id>&pattern=<id>         the same, then one of the reader's saved patterns (`GET .../patterns/{id}`)
 *                                                       and one run of each pinned part alone, to name it as the reader may see it
 *   POST /cases/patterns?case=<id>                      a step (`step=`): add-part, find, pin, link, condition, uncondition, remove,
 *                                                       count, run, add or save; each form posts the whole pattern back (`pattern`);
 *                                                       and (slice GA1f) ask, with `question`, and restore
 *
 * **A step writes nothing and answers `200` with the next state** (the brief's question 2 (a)): the pattern is in the page, in one hidden
 * field, and nowhere else between steps, so there is no store to clean up and the back button never lies. Only the add and the save
 * write, and each is post-then-`303` (GG4c's rule): the add back to the builder with its banner and the pattern it came from, held in
 * the person's session for that one page; the save to the saved pattern's own address, which loads it, with "Saved as version N.".
 *
 * **Count first** (question 4 (a)): *Count the matches* asks the preview route; *Run the pattern* is offered only after a count below
 * the pattern's limit, and a run, however it is posted, counts again first and never sends a run at or above it. A run the route still
 * hands to a job is said as too many to show, never as an empty result. Nothing is cut (rule 2): the page shows a whole result or none.
 * A job's result has no read route (`spec/03`'s `GET /v1/jobs/{id}/events` is served by nothing): the owner's question 4 (b), raised.
 *
 * **Checked before anything is sent**, by the shared logic (`packages/glass-shared/src/patterns/store.ts`, question 5 (a)): no part, a
 * part of more than three conditions, and a part the compiler could not reach (`unpinnedSecondaryRoots`, which mirrors the adapter's
 * own rule) are each refused in the page's words, naming the part, and the route is not called: its 500 for an open second root is
 * never reached. Everything else is the route's to refuse: a condition the ontology does not allow is its 422, said by its reason.
 *
 * It reads and writes through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the
 * browser's. The Conduit authorises every call (rules 3 and 4): each count, run and find is the principal-filtered answer, and the page
 * filters nothing after an answer, caches nothing and counts nothing of its own (decision 5). The add and the save are offered only when
 * the rights hold `investigate` and the case is the reader's at Editor or Author; the routes refuse a post from anyone else all the same,
 * and the page says it.
 *
 * What the page answers:
 *  - a `case` (or a `pattern`) missing, empty, repeated, a dot segment or holding a slash, any other name in the address, a post that is
 *    not one of the page's steps or whose pattern the page cannot read (a part of a type, or a link of a type, the ontology does not
 *    hold): the 404 page of a path nothing serves, and nothing is sent;
 *  - the rights without `investigate`, the case's gate refusing, a route's 403 for the right, and another's or a missing pattern (the
 *    route's 404 `pattern_not_found`): the same 404 page;
 *  - a route's 403 for the level (a Viewer's add or save): the page's words (a 403), nothing written;
 *  - the add past the cap (409 `limit_exceeded`): the canvas's sentence, nothing added, a 409, with the pattern kept to narrow;
 *  - a 401: the Studio's words, to sign in again (a 401);
 *  - a read of the builder that fails or that the strict reader cannot draw from: could not be read (a 502); a step's call that fails:
 *    that it could not be done, nothing changed (a 502), with no part of a result.
 *
 * **Ask to search** (slice GA1f, the part GG4i1's brief called GG4i1b, retired; it merges after WS4b, through GG4i1). Offered, above the
 * pattern, when the rights the builder already reads hold `ask_model` (no other call): *Ask in words*, a question and *Propose a pattern*.
 * The step reads the frame, checks the question (empty, spaces alone, more than 1,000 characters: said, nothing sent), and hands it to
 * `patternsAsk.ts`, which sends `{"question": …}` alone under GA1b's own 16-minute signal. The proposal is drawn into the builder's forms
 * as if the person had drawn it, with who proposed it, the model's words and the route's count above it; **nothing runs** (rule 5): no
 * count and no run is sent until the person presses *Count the matches* or *Run the pattern*. The proposal is a new pattern, so it carries
 * no saved pattern's id, and what it replaced (with its id) is offered back once by *Restore the previous pattern* (step `restore`, which
 * draws what it posts and asks nothing), as the panel offers it. The form's address ends `#pattern-heading`, so the page opens at the drawn
 * pattern. The route's refusals are said as `patternsAsk.ts` says them, the question kept in its field and the pattern as it was.
 *
 * It is the GOV.UK tree's alone: a service started for the Default tree answers `/cases/patterns` as a path nothing serves. Its id is the
 * `query-builder` row's, whose route stays empty until GG4i4 merges (the row is GG4i's four).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { askToSearch } from "./patternsAsk.js";
import { caseHref } from "./views/casesWords.js";
import { caseNameOf } from "./views/liveGraphWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import {
  ADD_FORM_BUDGET,
  ASK_WORDS,
  MAX_NAME,
  MAX_PARTS,
  MAX_QUERY,
  MAX_VALUE,
  PATTERNS_WORDS,
  STEPS,
  asksModel,
  builderHref,
  capOf,
  conditionRefusedOf,
  conditionable,
  countSaid,
  emptyPattern,
  fitsOntology,
  foundOf,
  investigates,
  loadHref,
  notShownOf,
  ontologyOf,
  partSaid,
  patternOf,
  pinnedAlone,
  plain,
  previewOf,
  questionProblem,
  resultCaption,
  runOf,
  savedOf,
  savedRowsOf,
  sendProblems,
  wireOf,
  writesIn,
} from "./views/patternsWords.js";
import type { Item, Ontology, Proposed, SavedRow } from "./views/patternsWords.js";
import { refusalWords } from "./views/studioWords.js";
import type { PatternBuilderState } from "@ospreyflow/glass-shared";

declare module "express-session" {
  interface SessionData {
    /** What the query builder says once after a write (slice GG4i1): the add's banner and the pattern it came from, or the save's
     * version for the saved pattern's own page. */
    patternsSaid?: { caseId: string; pattern?: string; says: string; toGraph: boolean; state?: PatternBuilderState };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const refusedHere = (reply: Reply): boolean => reply.status === 403 || reply.status === 404;

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function conduitAs(req: Request): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return undefined;
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: query builder: the person's access could not be prepared (502)");
    return undefined;
  }
}

const unreadable = (res: Response, status = 502): void =>
  void res.status(status).render("patterns", { title: PATTERNS_WORDS.titleOnly, page: "patterns", words: PATTERNS_WORDS, view: { kind: "unreadable" } });
const ended = (res: Response): void =>
  void res.status(401).render("patterns", { title: PATTERNS_WORDS.titleOnly, page: "patterns", words: PATTERNS_WORDS, view: { kind: "ended" }, ended: refusalWords(401, undefined, "") });

interface Frame {
  caseId: string;
  name: string;
  writes: boolean;
  /** Whether the rights hold `ask_model` (slice GA1f): the ask's form is offered on it alone. */
  asks: boolean;
  ontology: Ontology;
  saved: SavedRow[];
}

/** The builder's reads, once each, in order: the rights (the page is not there without `investigate`), the case (its gate), the reader's
 * cases (their level), the ontology and their saved patterns. `undefined` when the page has answered. */
async function frameOf(res: Response, conduit: Conduit, caseId: string): Promise<Frame | undefined> {
  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights === undefined) return void unreadable(res);
  if (rights.status === 401) return void ended(res);
  const may = rights.status === 200 ? investigates(rights.json) : undefined;
  if (may === undefined) return void unreadable(res);
  if (!may) return void notFound(res);
  const asks = asksModel(rights.json);
  const read = await ask(conduit, { path: v1("investigations", caseId) });
  if (read === undefined) return void unreadable(res);
  if (read.status === 401) return void ended(res);
  if (refusedHere(read)) return void notFound(res);
  const name = read.status === 200 ? caseNameOf(caseId, read.json) : undefined;
  if (name === undefined) return void unreadable(res);
  const listed = await ask(conduit, { path: v1("investigations") });
  if (listed === undefined) return void unreadable(res);
  if (listed.status === 401) return void ended(res);
  const writes = listed.status === 200 ? writesIn(listed.json, caseId) : undefined;
  if (writes === undefined) return void unreadable(res);
  const schema = await ask(conduit, { path: v1("ontology") });
  if (schema === undefined) return void unreadable(res);
  if (schema.status === 401) return void ended(res);
  const ontology = schema.status === 200 ? ontologyOf(schema.json) : undefined;
  if (ontology === undefined) return void unreadable(res);
  const patterns = await ask(conduit, { path: v1("investigations", caseId, "patterns") });
  if (patterns === undefined) return void unreadable(res);
  if (patterns.status === 401) return void ended(res);
  if (refusedHere(patterns)) return void notFound(res);
  const saved = patterns.status === 200 ? savedRowsOf(patterns.json, caseId) : undefined;
  if (saved === undefined) return void unreadable(res);
  return { caseId, name, writes, asks, ontology, saved };
}

interface Drawn {
  status?: number;
  state: PatternBuilderState;
  savedId?: string | undefined;
  errors?: { text: string; href?: string }[];
  banner?: { says: string; toGraph: boolean };
  cap?: string;
  found?: { q: string; items: Omit<Item, "pinned">[]; more: boolean };
  count?: { said: string; runnable: boolean };
  job?: boolean;
  result?: Item[];
  typed?: Record<string, string>;
  /** A proposal just drawn (slice GA1f): who proposed it, the model's words and the route's count, said above the pattern. */
  proposed?: Omit<Proposed, "state">;
  /** The pattern a proposal replaced, and its saved id, for *Restore the previous pattern*. */
  previous?: { pattern: string; savedId: string | undefined };
}

/** The builder drawn from the frame and the state: every form carries the pattern, and the controls the reader may use. */
function draw(res: Response, frame: Frame, d: Drawn): void {
  const state = d.state;
  const pattern = JSON.stringify(state);
  const vars = state.nodes.map((n) => n.var);
  const edgeLabel = (name: string): string => frame.ontology.edges.find((e) => e.name === name)?.label ?? name;
  const result = d.result;
  let add: { ids: string[] } | undefined;
  let tooLargeToAdd = false;
  if (frame.writes && result !== undefined && result.length > 0) {
    const ids = result.map((i) => i.id);
    const fields: [string, string][] = [["_csrf", "x".repeat(64)], ["step", "add"], ["pattern", pattern], ...(d.savedId ? ([["saved", d.savedId]] as [string, string][]) : []), ...ids.map((id): [string, string] => ["id", id])];
    const size = new URLSearchParams(fields).toString().length;
    if (size <= ADD_FORM_BUDGET) add = { ids };
    else tooLargeToAdd = true;
  }
  const errors = d.errors ?? [];
  res.status(d.status ?? 200).render("patterns", {
    askWords: ASK_WORDS,
    title: `${errors.length > 0 || d.cap ? `${PATTERNS_WORDS.errorPrefix} ` : ""}${PATTERNS_WORDS.title(frame.name)}`,
    page: "patterns",
    words: PATTERNS_WORDS,
    view: {
      kind: "builder",
      heading: PATTERNS_WORDS.title(frame.name),
      action: builderHref(frame.caseId),
      pattern,
      savedId: d.savedId,
      errors,
      banner: d.banner,
      cap: d.cap,
      saveSmaller: `/cases?case=${encodeURIComponent(frame.caseId)}#saved-views`,
      toGraph: `/cases/graph?case=${encodeURIComponent(frame.caseId)}`,
      parts: state.nodes.map((n) => ({ var: n.var, says: partSaid(n), conditions: Object.keys(n.where) })),
      links: state.edges.map((e) => ({ key: `${e.fromVar} to ${e.toVar}`, says: `${e.fromVar} is linked to ${e.toVar} by ${edgeLabel(e.edgeType)}` })),
      types: frame.ontology.types,
      edges: frame.ontology.edges,
      vars,
      conditionForms: state.nodes.map((n) => ({ var: n.var, properties: conditionable(frame.ontology, n.entityType) })).filter((f) => f.properties.length > 0),
      canLink: vars.length >= 2,
      found: d.found ? { ...d.found, caption: PATTERNS_WORDS.foundCaption(d.found.q) } : undefined,
      count: d.count,
      job: d.job === true,
      result: result === undefined ? undefined : { caption: resultCaption(result), items: result },
      add,
      tooLargeToAdd,
      writes: frame.writes,
      saved: frame.saved,
      typed: d.typed ?? {},
      ask: frame.asks ? { action: `${builderHref(frame.caseId)}#pattern-heading` } : undefined,
      proposed: d.proposed,
      previous: d.previous,
      startAgain: builderHref(frame.caseId),
      toCase: caseHref(frame.caseId),
    },
  });
}

// ------------------------------------------------------------------------------------------------ GET

async function patternsGet(req: Request, res: Response): Promise<void> {
  const names = Object.keys(req.query);
  const caseId = req.query["case"];
  const patternId = req.query["pattern"];
  // The M-R1 review's M1: a rule's page opens the version of its pattern it pinned (`&version=N`, a whole number from 1, with a pattern).
  const version = req.query["version"];
  const versionOk = version === undefined || (patternId !== undefined && typeof version === "string" && /^[1-9][0-9]{0,8}$/.test(version));
  if (!plain(caseId) || names.some((n) => n !== "case" && n !== "pattern" && n !== "version") || (patternId !== undefined && !plain(patternId)) || !versionOk) return notFound(res);
  const conduit = await conduitAs(req);
  if (conduit === undefined) return unreadable(res, 503);
  const frame = await frameOf(res, conduit, caseId);
  if (frame === undefined) return;
  const said = req.session.patternsSaid;
  const ours = said !== undefined && said.caseId === caseId && said.pattern === patternId ? said : undefined;
  if (said !== undefined && said.caseId === caseId) delete req.session.patternsSaid;
  if (patternId === undefined) {
    const kept = ours?.state !== undefined && fitsOntology(ours.state, frame.ontology) ? ours.state : emptyPattern();
    return draw(res, frame, { state: kept, ...(ours ? { banner: { says: ours.says, toGraph: ours.toGraph } } : {}) });
  }
  const loaded = await ask(conduit, { path: v1("investigations", caseId, "patterns", patternId), ...(typeof version === "string" ? { query: { version } } : {}) });
  if (loaded === undefined) return unreadable(res);
  if (loaded.status === 401) return ended(res);
  if (refusedHere(loaded)) return notFound(res);
  const saved = loaded.status === 200 ? savedOf(loaded.json, patternId) : undefined;
  if (saved === undefined || !fitsOntology(saved.state, frame.ontology)) return unreadable(res);
  // Each pinned part named by its own run, as the reader may see it now: a saved pattern holds no name, and no route reads one item.
  const nodes = [];
  for (const part of saved.state.nodes) {
    if (part.pinnedNodeId === null) {
      nodes.push(part);
      continue;
    }
    const ran = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "patterns", "run"), json: pinnedAlone(part) });
    if (ran === undefined) return unreadable(res);
    if (ran.status === 401) return ended(res);
    if (refusedHere(ran)) return notFound(res);
    const read = ran.status === 200 ? runOf(ran.json, []) : undefined;
    if (read === undefined || read.kind !== "items") return unreadable(res);
    const item = read.items.find((i) => i.id === part.pinnedNodeId);
    nodes.push({ ...part, pinnedLabel: item === undefined ? null : item.name });
  }
  draw(res, frame, { state: { ...saved.state, nodes }, savedId: saved.patternId, ...(ours ? { banner: { says: ours.says, toGraph: ours.toGraph } } : {}) });
}

// ------------------------------------------------------------------------------------------------ POST

const STEP_FIELDS: Record<string, readonly string[]> = {
  "add-part": ["type"],
  find: ["q"],
  pin: ["node", "type", "label"],
  link: ["from", "edge", "to"],
  condition: ["part", "property", "value"],
  uncondition: ["part", "property"],
  remove: ["part"],
  count: [],
  run: [],
  add: ["id"],
  save: ["name"],
  ask: ["question"],
  restore: [],
};

/** The form as posted: one of the page's steps, its own fields each once (the add's `id` repeated), the pattern and the saved pattern's
 * id if any; `undefined` for anything else. */
function formOf(body: unknown): { step: string; state: PatternBuilderState; savedId: string | undefined; fields: Record<string, string>; ids: string[] } | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const posted = body as Record<string, unknown>;
  const step = posted["step"];
  if (typeof step !== "string" || !(step in STEP_FIELDS)) return undefined;
  const allowed = new Set(["_csrf", "step", "pattern", "saved", ...(STEP_FIELDS[step] as readonly string[])]);
  if (Object.keys(posted).some((k) => !allowed.has(k))) return undefined;
  const fields: Record<string, string> = {};
  let ids: string[] = [];
  for (const name of STEP_FIELDS[step] as readonly string[]) {
    const value = posted[name];
    if (step === "add" && name === "id") {
      ids = typeof value === "string" ? [value] : Array.isArray(value) ? (value as unknown[]).filter((v): v is string => typeof v === "string") : [];
      if (ids.length === 0 || ids.length !== (Array.isArray(value) ? value.length : 1) || ids.length > 1000 || !ids.every(plain)) return undefined;
      continue;
    }
    if (typeof value !== "string") return undefined;
    fields[name] = value;
  }
  const saved = posted["saved"];
  if (saved !== undefined && !plain(saved)) return undefined;
  const state = patternOf(posted["pattern"]);
  if (state === undefined) return undefined;
  return { step, state, savedId: saved as string | undefined, fields, ids };
}

async function patternsPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  if (!plain(caseId) || Object.keys(req.query).length !== 1) return notFound(res);
  const form = formOf(req.body);
  if (form === undefined) return notFound(res);
  const conduit = await conduitAs(req);
  if (conduit === undefined) return unreadable(res, 503);
  const { step, state, savedId, fields } = form;
  const keep = { savedId };

  // The two writes: the call first (the route decides who may), then a 303, or the builder drawn with the refusal.
  if (step === "add") return addPost(req, res, conduit, caseId, state, form.ids, savedId);
  if (step === "save") return savePost(req, res, conduit, caseId, state, fields["name"] as string, savedId);

  const frame = await frameOf(res, conduit, caseId);
  if (frame === undefined) return;
  if (!fitsOntology(state, frame.ontology)) return notFound(res);
  const refuse = (text: string, href?: string, typed?: Record<string, string>): void =>
    draw(res, frame, { status: 422, state, ...keep, errors: [{ text, ...(href ? { href } : {}) }], ...(typed ? { typed } : {}) });
  const part = (name: string | undefined) => state.nodes.find((n) => n.var === name);

  switch (step) {
    case "add-part": {
      if (!frame.ontology.types.includes(fields["type"] as string)) return notFound(res);
      if (state.nodes.length >= MAX_PARTS) return refuse(PATTERNS_WORDS.fullPattern);
      return draw(res, frame, { state: STEPS.addVariableNode(state, fields["type"] as string), ...keep });
    }
    case "pin": {
      const { node, type, label } = fields as { node: string; type: string; label: string };
      if (!plain(node) || !frame.ontology.types.includes(type) || label === "" || label.length > 500) return notFound(res);
      if (state.nodes.length >= MAX_PARTS) return refuse(PATTERNS_WORDS.fullPattern);
      return draw(res, frame, { state: STEPS.pinNode(state, type, node, label), ...keep });
    }
    case "link": {
      const { from, edge, to } = fields as { from: string; edge: string; to: string };
      if (part(from) === undefined || part(to) === undefined || !frame.ontology.edges.some((e) => e.name === edge)) return notFound(res);
      if (from === to) return refuse(PATTERNS_WORDS.sameParts, "#link-from");
      return draw(res, frame, { state: STEPS.addEdge(state, edge, from, to), ...keep });
    }
    case "condition": {
      const { part: name, property, value } = fields as { part: string; property: string; value: string };
      const target = part(name);
      if (target === undefined || property === "" || property.length > 100) return notFound(res);
      if (value.trim() === "") return refuse(PATTERNS_WORDS.emptyValue, `#condition-value-${name}`);
      if (value.trim().length > MAX_VALUE) return refuse(PATTERNS_WORDS.longValue, `#condition-value-${name}`);
      if (!(property in target.where) && Object.keys(target.where).length >= 3) return refuse(PATTERNS_WORDS.fullPart(name));
      return draw(res, frame, { state: STEPS.addCondition(state, name, property, value), ...keep });
    }
    case "uncondition": {
      const target = part(fields["part"]);
      if (target === undefined || !((fields["property"] as string) in target.where)) return notFound(res);
      return draw(res, frame, { state: STEPS.removeCondition(state, target.var, fields["property"] as string), ...keep });
    }
    case "remove": {
      if (part(fields["part"]) === undefined) return notFound(res);
      return draw(res, frame, { state: STEPS.removeElement(state, fields["part"] as string), ...keep });
    }
    case "ask":
      return askPost(req, res, conduit, frame, state, savedId, fields["question"] as string);
    case "restore":
      // What a proposal replaced, drawn again as it was posted: nothing is asked (slice GA1f).
      return draw(res, frame, { state, ...keep });
    case "find": {
      const q = (fields["q"] as string).trim();
      if (q === "") return refuse(PATTERNS_WORDS.emptyFind, "#find-words", { q: fields["q"] as string });
      if (q.length > MAX_QUERY) return refuse(PATTERNS_WORDS.longFind, "#find-words", { q: fields["q"] as string });
      const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "search"), json: { query: q } });
      const failed = stepFailed(res, frame, state, savedId, reply);
      if (failed !== "go") return;
      const found = foundOf((reply as Reply).json, q);
      if (found === undefined) return draw(res, frame, { status: 502, state, ...keep, errors: [{ text: PATTERNS_WORDS.failed }] });
      return draw(res, frame, { state, ...keep, found: { q, ...found }, typed: { q } });
    }
    default:
      return countOrRun(res, conduit, frame, state, savedId, step === "run");
  }
}

/** *Ask to search* (slice GA1f): the question checked, then one ask (`patternsAsk.ts`), and the proposal drawn into the forms with nothing
 * run, or the refusal said with the question and the pattern kept. */
async function askPost(req: Request, res: Response, conduit: Conduit, frame: Frame, state: PatternBuilderState, savedId: string | undefined, typed: string): Promise<void> {
  const kept = (status: number, text: string, field: boolean): void =>
    draw(res, frame, { status, state, savedId, errors: [{ text, ...(field ? { href: "#ask-question" } : {}) }], typed: { question: typed } });
  const problem = questionProblem(typed);
  if (problem !== undefined) return kept(422, problem, true);
  const question = typed.trim();
  const asked = await askToSearch(req, conduit, frame.caseId, question);
  if (asked.kind === "ended") return ended(res);
  if (asked.kind === "not-found") return notFound(res);
  if (asked.kind === "refused") return kept(asked.status, asked.text, asked.field);
  const { state: proposal, ...said } = asked.proposed;
  if (!fitsOntology(proposal, frame.ontology)) return kept(502, ASK_WORDS.undrawable, false);
  // A new pattern: it takes no saved pattern's id; what it replaced is kept, to be restored, when there was one.
  const previous = state.nodes.length > 0 || savedId !== undefined ? { pattern: JSON.stringify(state), savedId } : undefined;
  draw(res, frame, { state: proposal, proposed: said, ...(previous ? { previous } : {}), typed: { question } });
}

/** A step's call that failed: the page has answered unless it is `"go"`. 401 ended; 403 and 404 the 404 page; anything else but a 200,
 * that it could not be done (a 502), with no part of a result. */
function stepFailed(res: Response, frame: Frame, state: PatternBuilderState, savedId: string | undefined, reply: Reply | undefined, allowed: number[] = [200]): "go" | "answered" {
  if (reply !== undefined && allowed.includes(reply.status)) return "go";
  if (reply?.status === 401) ended(res);
  else if (reply !== undefined && refusedHere(reply)) notFound(res);
  else draw(res, frame, { status: 502, state, savedId, errors: [{ text: PATTERNS_WORDS.failed }] });
  return "answered";
}

/** Count, and for a run, run: the page's own checks first, the count always first, a run only below the limit. */
async function countOrRun(res: Response, conduit: Conduit, frame: Frame, state: PatternBuilderState, savedId: string | undefined, run: boolean): Promise<void> {
  const problems = sendProblems(state, true);
  if (problems.length > 0) return draw(res, frame, { status: 422, state, savedId, errors: problems.map((text) => ({ text })) });
  const caseId = frame.caseId;
  const wire = wireOf(state);
  const refusedCondition = (reply: Reply): boolean => {
    const said = reply.status === 422 ? conditionRefusedOf(reply.json, state) : undefined;
    if (said === undefined) return false;
    draw(res, frame, { status: 422, state, savedId, errors: [{ text: said }] });
    return true;
  };
  const counted = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "patterns", "preview"), json: wire });
  if (counted !== undefined && refusedCondition(counted)) return;
  if (stepFailed(res, frame, state, savedId, counted) !== "go") return;
  const preview = previewOf((counted as Reply).json);
  if (preview === undefined) return draw(res, frame, { status: 502, state, savedId, errors: [{ text: PATTERNS_WORDS.failed }] });
  const count = countSaid(preview);
  if (!run || !count.runnable) return draw(res, frame, { state, savedId, count });
  const ran = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "patterns", "run"), json: wire });
  if (ran !== undefined && refusedCondition(ran)) return;
  if (stepFailed(res, frame, state, savedId, ran) !== "go") return;
  const pinned = state.nodes.flatMap((n) => (n.pinnedNodeId === null ? [] : [n.pinnedNodeId]));
  const result = runOf((ran as Reply).json, pinned);
  if (result === undefined) return draw(res, frame, { status: 502, state, savedId, errors: [{ text: PATTERNS_WORDS.failed }] });
  if (result.kind === "job") return draw(res, frame, { state, savedId, count: { said: count.said, runnable: false }, job: true });
  return draw(res, frame, { state, savedId, count, result: result.items });
}

/** The add: one `POST .../working-set/add-by-ids` of exactly the ids the form carried (those shown) and no link, then a 303 back. */
async function addPost(req: Request, res: Response, conduit: Conduit, caseId: string, state: PatternBuilderState, ids: string[], savedId: string | undefined): Promise<void> {
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "working-set", "add-by-ids"), json: { node_ids: ids, link_ids: [] } });
  if (reply?.status === 401) return ended(res);
  if (reply !== undefined && reply.status === 404) return notFound(res);
  const notShown = reply?.status === 200 ? notShownOf(reply.json) : undefined;
  if (notShown !== undefined) {
    const asked = new Set(ids).size;
    const says = notShown === 0 ? PATTERNS_WORDS.allAdded(asked) : PATTERNS_WORDS.someAdded(asked - notShown, asked, notShown);
    req.session.patternsSaid = { caseId, says, toGraph: true, state };
    return void res.redirect(303, builderHref(caseId));
  }
  const frame = await frameOf(res, conduit, caseId);
  if (frame === undefined) return;
  if (!fitsOntology(state, frame.ontology)) return notFound(res);
  const cap = reply?.status === 409 ? capOf(reply.json) : undefined;
  if (cap !== undefined) return draw(res, frame, { status: 409, state, savedId, cap });
  if (reply?.status === 403) {
    // A 403 for the right is a reader the page is not there for; for the level, a Viewer's add, said in words.
    if (investigatesFrom(reply) === false) return notFound(res);
    return draw(res, frame, { status: 403, state, savedId, errors: [{ text: PATTERNS_WORDS.editorToAdd }] });
  }
  draw(res, frame, { status: 502, state, savedId, errors: [{ text: PATTERNS_WORDS.failed }] });
}

/** Whether a 403 is the route's want of the right (`right_required`): `false` then, `true` for the case's level. */
function investigatesFrom(reply: Reply): boolean {
  const body = reply.json as { detail?: { error?: unknown } } | undefined;
  return !(typeof body === "object" && body !== null && typeof body.detail === "object" && body.detail !== null && body.detail.error === "right_required");
}

/** The save: the page's own checks, then one `POST .../patterns/save` (the next version of a pattern already saved), then a 303 to it. */
async function savePost(req: Request, res: Response, conduit: Conduit, caseId: string, state: PatternBuilderState, typed: string, savedId: string | undefined): Promise<void> {
  const name = typed.trim();
  const problems = [...sendProblems(state, false), ...(name === "" ? [PATTERNS_WORDS.emptyName] : name.length > MAX_NAME ? [PATTERNS_WORDS.longName] : [])];
  let reply: Reply | undefined;
  if (problems.length === 0) {
    // The ontology first: a pattern of a type it does not hold would be saved and could never be loaded here again.
    const schema = await ask(conduit, { path: v1("ontology") });
    if (schema?.status === 401) return ended(res);
    const ontology = schema?.status === 200 ? ontologyOf(schema.json) : undefined;
    if (ontology === undefined) return unreadable(res);
    if (!fitsOntology(state, ontology)) return notFound(res);
    reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "patterns", "save"), json: { pattern_id: savedId ?? null, name, definition: wireOf(state) } });
    if (reply?.status === 401) return ended(res);
    if (reply?.status === 404) return notFound(res);
    const saved = reply?.status === 201 ? savedOf(reply.json, savedId) : undefined;
    if (saved !== undefined) {
      req.session.patternsSaid = { caseId, pattern: saved.patternId, says: PATTERNS_WORDS.saved(saved.version), toGraph: false };
      return void res.redirect(303, loadHref(caseId, saved.patternId));
    }
  }
  const frame = await frameOf(res, conduit, caseId);
  if (frame === undefined) return;
  if (!fitsOntology(state, frame.ontology)) return notFound(res);
  const nameHref = "#pattern-name";
  if (problems.length > 0) return draw(res, frame, { status: 422, state, savedId, errors: problems.map((text) => ({ text, ...(text === PATTERNS_WORDS.emptyName || text === PATTERNS_WORDS.longName ? { href: nameHref } : {}) })), typed: { name: typed } });
  if (reply?.status === 403) {
    if (investigatesFrom(reply) === false) return notFound(res);
    return draw(res, frame, { status: 403, state, savedId, errors: [{ text: PATTERNS_WORDS.editorToSave }], typed: { name: typed } });
  }
  const said = reply?.status === 422 ? conditionRefusedOf(reply.json, state) : undefined;
  if (said !== undefined) return draw(res, frame, { status: 422, state, savedId, errors: [{ text: said }], typed: { name: typed } });
  draw(res, frame, { status: 502, state, savedId, errors: [{ text: PATTERNS_WORDS.failed }], typed: { name: typed } });
}

export const patternsPage: PageModule = {
  id: "query-builder",
  path: "/cases/patterns",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await patternsPost(req, res);
    else await patternsGet(req, res);
  },
};
