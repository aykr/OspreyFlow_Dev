/**
 * The Ingest Studio's Pipelines page, read-only, as a server-rendered page of both trees (slice IS4a; ADR-140 Amendment 22 items 1
 * and 2; ADR-152 decisions 6, 7 and 12; FUNCTIONS row `studio-pipelines-place`; scenario PP of `spec/08_ACCEPTANCE_SCENARIOS.md`):
 *
 *   GET  /studio/pipelines?case=<case>[&dataset=<dataset>]   the pipelines that load the dataset
 *   GET  /studio/pipelines?case=<case>&pipeline=<pipeline>   one pipeline's steps, in order, left to right
 *   GET  /studio/pipelines                                   GOV.UK tree: the cases the person holds, each a link to its pipelines
 *
 * On the Default tree the page stands in the Studio's frame (its dataset switch, readiness strip and five places). The GOV.UK tree
 * has the Studio frame too (slice GS0), and its 3 Pipelines place links to this page. The page itself still stands on its own there,
 * as that tree's other pages do, and the case is chosen on it: its dataset is the one the case loads into, as the frame's is.
 *
 * **Access control is the Conduit's, and this page adds none and takes none away** (rules 3, 4 and 7). Every read is made as the
 * person (`conduit.ts`: their bearer and nothing the browser sent): the case's list of pipelines (`.../ingest/recipe-registry`) and
 * one pipeline's own read (`.../ingest/recipes/{recipe_id}`), each of which asks Edit pipelines and reads only the person's unit's
 * pipelines in the case's datasets. A pipeline is asked for only when that list holds it as one of this dataset's, so an identifier
 * out of an address that the list did not give is never sent on. A pipeline that is not there and one the person may not see get one
 * answer: the same words and status (the Default tree), or the page of a path nothing serves (the GOV.UK tree). A read that fails is
 * said, never drawn as an empty list or a pipeline with no steps (rule 2).
 *
 * It writes nothing and takes GET alone. No script is needed. Editing, the preview, Test, Deploy and the definition are later parts
 * of IS4; until then the page links to the Studio in the workspace.
 *
 * **A step's drawer, on the GOV.UK tree** (slice IS4b; `spec/09_INGEST_STUDIO.md` §1.5; Scenario PD):
 *
 *   GET  /studio/pipelines?case=<case>&pipeline=<pipeline>&step=<step id>|&item=<n>|&link=<n>
 *
 * Each step, and each item and link the pipeline makes, is a link to the same page with it chosen, and the chosen one's settings are
 * said in a drawer beside the steps (`views/pipelineWords.ts`). The drawer is drawn from the pipeline's own read, which the page has
 * already made, so it asks the Conduit for nothing more and its access control is that read's. The Default tree's page has none of
 * it until its twin (0.7.5).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { MAX_FORM_BYTES } from "./pages.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { context, loadFrame, one, pagePathOf } from "./studio.js";
import type { Frame } from "./studio.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { VERIFY_WORDS } from "./views/verifyWords.js";
import { PIPELINES_PATH, PIPELINES_WORDS, isListed, pipelineHref, pipelineLinks, readPipeline, readRegistry } from "./views/pipelinesWords.js";
import type { DrawnPipeline, DrawnStep, PipelineLink } from "./views/pipelinesWords.js";
import { DEFINITION_WORDS, definitionOf, saveDefinition } from "./pipelineDefinition.js";
import { editorPage } from "./pipelineEditor.js";
import { MAP_WORDS, drawnData, mapAsked } from "./mapStep.js";
import type { EditView } from "./pipelineEditor.js";
import { EDIT_WORDS } from "./pipelineEditing.js";
import { ACTION_WORDS, isAction, runAction } from "./pipelineActions.js";
import { CANVAS_WORDS, canvasOf } from "./views/pipelineCanvasWords.js";
import type { CanvasView } from "./views/pipelineCanvasWords.js";
import type { Action, ActionOutcome } from "./pipelineActions.js";
import { TARGET_WORDS, templateIn, writesSomething } from "./pipelineTargets.js";
import type { DefinitionView } from "./pipelineDefinition.js";
import { PREVIEW_WORDS, previewGraphData, previewOf } from "./pipelinePreview.js";
import type { PreviewView } from "./pipelinePreview.js";
import { DRAWER_WORDS, KEY_LABELS, chosenOf, drawerOf, isWholePipeline, madeThings } from "./views/pipelineWords.js";
import type { Chosen, DrawerView, MadeThing } from "./views/pipelineWords.js";
import { currentDataset, studioDatasets, workspaceStudioHref } from "./views/studioWords.js";
import type { CaseListing } from "./views/studioWords.js";

/** The page's identity, the same in both trees: a page and its twin are one function (`pages.ts`). */
// The page names its Studio place (slice F1), as Model and Releases do: the frame's Pipelines tab is read from it, in each tree.
const PAGE = { id: "studio-pipelines-place", path: "/studio/pipelines", methods: ["GET"], place: { area: "studio", id: "pipelines" } } as const;

/** What the Conduit's reads come to, before either tree draws it. */
type Outcome =
  | { kind: "list"; caption: string; rows: PipelineLink[] }
  | { kind: "empty" }
  | { kind: "pipeline"; pipeline: DrawnPipeline; body: unknown }
  | { kind: "refused" }
  | { kind: "unreadable" }
  | { kind: "ended" };

/** The pipeline an address asks for: `null` when it asks for none; no `id` when what it gives is not one plain name. */
type Asked = { id: string | undefined } | null;

const askedOf = (req: Request): Asked => askedIn(req.query);
const askedIn = (q: Record<string, unknown>): Asked => (q["pipeline"] === undefined ? null : { id: identifier(q["pipeline"]) });

/** What a POST of the GOV.UK tree's page asks (slice IS4d): its form's case and pipeline, on the definition's view. */
function postedQuery(req: Request): Record<string, unknown> {
  const body = (req.body ?? {}) as Record<string, unknown>;
  // A form that carries a working copy is the editor's (slice IS4c1); any other is the definition's save (slice IS4d).
  // A form naming one of the editor's three actions is that action (slice IS4e).
  if (body["working"] === undefined && isAction(body["action"])) return { case: body["case"], pipeline: body["pipeline"], view: "actions" };
  return { case: body["case"], pipeline: body["pipeline"], view: body["working"] === undefined ? "definition" : "edit" };
}

interface Answer {
  /** 0 for a Conduit that could not be reached. */
  status: number;
  /** The body, when the status was 200. */
  json: unknown;
}

async function readAs(conduit: Conduit, path: string): Promise<Answer> {
  try {
    const reply = await conduit({ path });
    return { status: reply.status, json: reply.status === 200 ? reply.json : undefined };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return { status: 0, json: undefined };
    throw error;
  }
}

/** What a status that is not 200 comes to: a 4xx is the Conduit saying no, which no retry changes; anything else is a failure. */
function failed(status: number): Outcome {
  if (status === 401) return { kind: "ended" };
  return status >= 400 && status < 500 ? { kind: "refused" } : { kind: "unreadable" };
}

interface Place {
  conduit: Conduit;
  caseId: string;
  datasetId: string;
  datasetName: string;
}

/**
 * The list, or the one pipeline asked for, from the case's list as the Conduit answered it (`registry`). The pipeline's own read is
 * made only when the list holds it as one of this dataset's.
 */
async function outcomeOf(place: Place, registry: Answer, asked: Asked): Promise<Outcome> {
  if (registry.status !== 200) return failed(registry.status);
  const listed = readRegistry(registry.json);
  if (listed === undefined) return { kind: "unreadable" };
  if (asked === null) {
    const rows = pipelineLinks(listed, place.datasetId, place.caseId);
    return rows.length === 0 ? { kind: "empty" } : { kind: "list", caption: PIPELINES_WORDS.caption(place.datasetName), rows };
  }
  if (asked.id === undefined || !isListed(listed, place.datasetId, asked.id)) return { kind: "refused" };
  const reply = await readAs(place.conduit, v1("investigations", place.caseId, "ingest", "recipes", asked.id));
  if (reply.status !== 200) return failed(reply.status);
  const pipeline = readPipeline(reply.json, place.datasetId, asked.id);
  if (pipeline === "refused") return { kind: "refused" };
  // The body is kept for the GOV.UK tree's drawer (slice IS4b), which reads the chosen step from it; no template is given it.
  return pipeline === "unreadable" ? { kind: "unreadable" } : { kind: "pipeline", pipeline, body: reply.json };
}

// ------------------------------------------------------------------------------------------------- the Default tree

/** What the Default tree's template draws in the frame's place: `none` when the frame has already said why there is nothing. */
type StudioView = Exclude<Outcome, { kind: "refused" | "unreadable" | "ended" }> | { kind: "none" } | { kind: "message"; words: string; alert: boolean };

/** The words and status of an outcome in the Studio's frame. Every refusal of a pipeline has one status, whatever its reason. */
function inFrame(outcome: Outcome, asked: Asked): { view: StudioView; status: number } {
  if (outcome.kind === "refused") {
    const words = asked === null ? PIPELINES_WORDS.listRefused : PIPELINES_WORDS.oneRefused;
    return { view: { kind: "message", words, alert: false }, status: asked === null ? 403 : 404 };
  }
  if (outcome.kind === "unreadable") {
    const words = asked === null ? PIPELINES_WORDS.listUnreadable : PIPELINES_WORDS.oneUnreadable;
    return { view: { kind: "message", words, alert: true }, status: 502 };
  }
  if (outcome.kind === "ended") return { view: { kind: "message", words: PIPELINES_WORDS.ended, alert: true }, status: 401 };
  // The Default tree draws no drawer (its twin is owed for 0.7.5), so the pipeline's body goes no further.
  return { view: outcome.kind === "pipeline" ? { ...outcome, body: undefined } : outcome, status: 200 };
}

async function studioView(frame: Frame, asked: Asked): Promise<{ view: StudioView; status: number }> {
  if (frame.caseId === null || frame.casesProblem !== null) return { view: { kind: "none" }, status: 200 };
  // A dataset asked for that no case of the person's loads into, a case that is not theirs or loads into none: refused.
  if (frame.switchProblem !== null || frame.datasetId === null || frame.conduit === undefined || frame.registry === null) {
    const refused = inFrame({ kind: "refused" }, asked);
    // The list's refusal keeps the frame's own status here, as the dataset map's does; a pipeline's has its one status.
    return asked === null ? { view: refused.view, status: 200 } : refused;
  }
  const place = { conduit: frame.conduit, caseId: frame.caseId, datasetId: frame.datasetId, datasetName: frame.datasetName };
  return inFrame(await outcomeOf(place, { status: frame.registry.status, json: frame.registry.list }, asked), asked);
}

async function studioPipelinesGet(req: Request, res: Response): Promise<void> {
  const wanted = one(req.query["dataset"]);
  const frame = await loadFrame(req, res, {
    path: PIPELINES_PATH,
    place: "pipelines",
    caseId: one(req.query["case"]),
    ...(wanted === undefined ? {} : { wantsDataset: wanted }),
  });
  if (frame === "sent") return;
  // The frame's own note about a pipelines read that did not work is this page's to say, once.
  frame.pipelinesProblem = null;
  const { view, status } = await studioView(frame, askedOf(req));
  res.status(status).render(
    "studio/pipelines",
    context(req, frame, {
      title: PIPELINES_WORDS.title,
      pv: view,
      pw: PIPELINES_WORDS,
      listHref: frame.caseId === null ? null : pipelineHref(frame.caseId),
      workspaceHref: frame.caseId === null ? null : workspaceStudioHref(frame.caseId),
    }),
  );
}

// The Studio place each tree's page is (slice F1: a place is said on its page's module; the merge of IS4a with GS0 and F1).
export const studioPipelines: PageModule = { ...PAGE, place: { area: "studio", id: "pipelines" }, handler: studioPipelinesGet };

// ------------------------------------------------------------------------------------------------- the GOV.UK tree

/** What the app keeps for the pages that call the Conduit (`app.ts`: the Conduit's address and the log), settings and never a request's own. */
interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** A step of the GOV.UK tree's page: a link to the same page with the step chosen, and whether it is the chosen one (slice IS4b). */
type GovukStep = DrawnStep & { href: string; current: boolean };

/** One pipeline on the GOV.UK tree: its steps, what it makes, and the drawer of the step chosen, or the notice that it is not there. */
interface GovukPipeline {
  kind: "pipeline";
  pipeline: DrawnPipeline;
  steps: GovukStep[];
  made: MadeThing[];
  drawer: DrawerView | null;
  notice: string | null;
  /** Whether the address asks for the chosen step's preview (`&view=preview`). */
  previewAsked: boolean;
  /** The chosen step's preview, when asked for and the drawer is drawn (slice PV1). */
  preview: PreviewView | null;
  /** The pipeline's definition, on `&view=definition` (slice IS4d). */
  definition: DefinitionView | null;
  /** The address of the definition's view. */
  definitionHref: string;
  /** The pipeline's id and its page, for the definition's form and its way back. */
  pipelineId: string;
  backHref: string;
  /** The editor (slice IS4c1), on `&view=edit`; or the words for why there is none; and its link, where the person may edit. */
  editor: EditView | null;
  editWords: string | null;
  editHref: string | null;
  savedBanner: string | null;
  /** Whether the pipeline makes no item and no link yet: the finish rule's warning (slice IS4c3). */
  writesNothing: boolean;
  /** What an action from the editor came to (slice IS4e): Test's report, or the deploy's and the run's words. */
  actionOutcome: ActionOutcome | null;
  /** The pipeline drawn by the server (slice IS4g1), or that it is too large to draw, or nothing to draw. */
  canvas: CanvasView | "tooLarge" | null;
}

/** Whether the Conduit would let a person at this level save this pipeline: the editor's level or above, and a draft. */
const may = (level: string | undefined, status: unknown): boolean => level !== undefined && level !== "viewer" && status === "draft";

type GovukView =
  | Extract<Outcome, { kind: "list" | "empty" }>
  | GovukPipeline
  | { kind: "cases"; cases: { name: string; href: string }[] }
  | { kind: "message"; words: string; alert?: boolean };

/** A refusal of any kind: the words and the status of a path nothing serves, the same page for every reason (rule 7). */
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

function draw(res: Response, status: number, view: GovukView, caseId: string | null): void {
  res.status(status).render("pipelines", {
    title: view.kind === "pipeline" ? `${view.pipeline.name} · ${PIPELINES_WORDS.heading}` : PIPELINES_WORDS.heading,
    page: "pipelines",
    pv: view,
    pw: PIPELINES_WORDS,
    dw: DRAWER_WORDS,
    prw: PREVIEW_WORDS,
    dfw: DEFINITION_WORDS,
    ew: EDIT_WORDS,
    tw: TARGET_WORDS,
    aw: ACTION_WORDS,
    cw: CANVAS_WORDS,
    mw: MAP_WORDS,
    // The Map step's drawn row template (slice IS4m2a): its data block, when the step is open and read.
    mapData: view.kind === "pipeline" && view.editor?.map?.drawn ? drawnData(view.editor.map.drawn) : null,
    // The graph preview (slice PV2): its data block, when the preview is a graph with something to draw.
    previewData: view.kind === "pipeline" && view.preview?.kind === "graph" && view.preview.drawing.nodes.length > 0 ? previewGraphData(view.preview.drawing) : null,
    vw: VERIFY_WORDS,
    kl: KEY_LABELS,
    caseId,
    pipelineId: view.kind === "pipeline" ? view.pipelineId : null,
    backHref: view.kind === "pipeline" ? view.backHref : null,
    listHref: caseId === null ? null : pipelineHref(caseId),
    workspaceHref: caseId === null ? null : workspaceStudioHref(caseId),
    pagePath: PIPELINES_PATH,
  });
}

const isTextList = (value: unknown): boolean => value === undefined || (Array.isArray(value) && value.every((v) => typeof v === "string"));

/** The cases the person holds, as the Conduit sent them, or `undefined` when the answer is not a list of cases. */
function casesOf(body: unknown): CaseListing[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const sound = (body as unknown[]).every((item) => {
    const row = item as Partial<CaseListing> | null;
    return typeof row === "object" && row !== null && typeof row.id === "string" && typeof row.name === "string" && isTextList(row.datasets) && isTextList(row.dataset_ids);
  });
  return sound ? (body as CaseListing[]) : undefined;
}

async function govukPipelinesGet(req: Request, res: Response): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    res.status(503).render("error", { ...PIPELINES_WORDS.unavailable });
    return;
  }
  // A POST is the definition's save (slice IS4d): its case and pipeline are its form's, and it always names both.
  const posted = req.method === "POST";
  const q: Record<string, unknown> = posted ? postedQuery(req) : req.query;
  const wanted: unknown = q["case"];
  const caseId = wanted === undefined || wanted === "" ? null : identifier(wanted);
  const asked = askedIn(q);
  // A case that is not one plain name, or a pipeline with no case, is no page here: nothing is asked.
  if (caseId === undefined || (caseId === null && asked !== null) || (posted && asked === null)) return notFound(res);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: pipelines: the person's access could not be prepared (502)");
    res.status(502).render("error", { ...PIPELINES_WORDS.unavailable });
    return;
  }
  const answer = await readAs(conduit, v1("investigations"));
  const cases = answer.status === 200 ? casesOf(answer.json) : undefined;
  if (cases === undefined) {
    const why = answer.status === 200 ? { kind: "unreadable" as const } : failed(answer.status);
    if (why.kind === "refused") return notFound(res);
    const ended = why.kind === "ended";
    return draw(res, ended ? 401 : 502, { kind: "message", words: ended ? PIPELINES_WORDS.ended : PIPELINES_WORDS.casesUnreadable }, null);
  }
  if (caseId === null) {
    const view: GovukView =
      cases.length === 0
        ? { kind: "message", words: PIPELINES_WORDS.noCases }
        : { kind: "cases", cases: cases.map((c) => ({ name: c.name, href: pipelineHref(c.id) })) };
    return draw(res, 200, view, null);
  }
  // A case the person does not hold is never asked about.
  if (!cases.some((c) => c.id === caseId)) return notFound(res);
  const datasetId = currentDataset(cases, caseId);
  if (datasetId === null) {
    if (asked !== null) return notFound(res);
    return draw(res, 200, { kind: "message", words: PIPELINES_WORDS.noDataset }, caseId);
  }
  // The open case's dataset comes first.
  const datasetName = studioDatasets(cases, caseId)[0]?.name ?? datasetId;
  const registry = await readAs(conduit, v1("investigations", caseId, "ingest", "recipe-registry"));
  const outcome = await outcomeOf({ conduit, caseId, datasetId, datasetName }, registry, asked);
  if (outcome.kind === "refused") return notFound(res);
  if (outcome.kind === "ended") return draw(res, 401, { kind: "message", words: PIPELINES_WORDS.ended }, caseId);
  // A drawer asked for (slice IS4b) says a pipeline that could not be read in an alert.
  // The Map step's address names its item or link (`&view=map&item=<ref>`, slice IS4m1a): that is the editor's, not a drawer.
  const chosen = asked === null ? null : q["view"] === "map" ? null : chosenOf(q);
  if (outcome.kind === "unreadable") {
    const words = asked === null ? PIPELINES_WORDS.listUnreadable : PIPELINES_WORDS.oneUnreadable;
    return draw(res, 502, chosen === null ? { kind: "message", words } : { kind: "message", words, alert: true }, caseId);
  }
  if (outcome.kind !== "pipeline") return draw(res, 200, outcome, caseId);
  // A drawer asked for reads the pipeline as a whole: an answer missing a field a pipeline must have is said, never drawn (rule 2).
  if (chosen !== null && !isWholePipeline(outcome.body)) return draw(res, 502, { kind: "message", words: DRAWER_WORDS.unreadable, alert: true }, caseId);
  const pipelineId = (asked as { id: string }).id;
  const where = { caseId, pipelineId, datasetName, loadRulesPath: pagePathOf(req, "studio-checks"), preview: q["view"] === "preview" };
  const view = govukPipeline(outcome, chosen, where);
  const level = cases.find((c) => c.id === caseId)?.level;
  const status = (outcome.body as Record<string, unknown>)["status"];
  // The editor (slice IS4c1): drawn only where the Conduit would let the person save; a form carrying a working copy is always
  // taken, so that a forged save is sent and its refusal said, never guessed.
  if ((q["view"] === "edit" || q["view"] === "map") && chosen === null) {
    if (!posted && !may(level, status)) {
      view.editWords = level === "viewer" || level === undefined ? EDIT_WORDS.viewer : EDIT_WORDS.deployed;
      return draw(res, 200, view, caseId);
    }
    const here = pipelineHref(caseId, pipelineId);
    const recipe = outcome.body as Record<string, unknown>;
    const answer = await editorPage(req, { conduit, caseId, pipelineId, datasetId, body: recipe, name: outcome.pipeline.name, here, datasetName, mapAsked: mapAsked(q) }, posted);
    if (answer.kind === "tampered") return draw(res, 400, { kind: "message", words: EDIT_WORDS.tampered, alert: true }, caseId);
    if (answer.kind === "saved") return void res.redirect(303, answer.location);
    view.editor = answer.view;
    // In the editor the canvas is the working copy's (slice IS4g2a), not the stored pipeline's.
    view.canvas = answer.view.canvas;
    return draw(res, answer.status, view, caseId);
  }
  // Test, Deploy, or Deploy and run now (slice IS4e): the Test and Deploy pages' own action, its outcome on the pipeline's page.
  if (posted && q["view"] === "actions") {
    const outcome = await runAction(conduit, caseId, pipelineId, (req.body as Record<string, unknown>)["action"] as Action);
    view.actionOutcome = outcome;
    return draw(res, outcome.kind === "report" ? 200 : outcome.status, view, caseId);
  }
  if (q["saved"] === "1" && q["view"] === undefined) view.savedBanner = EDIT_WORDS.saved;
  // The finish rule (slice IS4c3; ADR-140 Amendment 23 point 4), said on the pipeline's own page too.
  view.writesNothing = !writesSomething(templateIn(outcome.body as Record<string, unknown>));
  if (may(level, status)) view.editHref = `${pipelineHref(caseId, pipelineId)}&view=edit#editor`;
  // The definition (slice IS4d): read, or saved and then read again; a refused save keeps what was typed.
  if (q["view"] === "definition" && chosen === null) {
    const recipe = outcome.body as Record<string, unknown>;
    const at = {
      caseId,
      pipelineId,
      name: outcome.pipeline.name,
      version: String(recipe["version"] ?? ""),
      level: cases.find((c) => c.id === caseId)?.level,
      status: recipe["status"],
    };
    if (posted) {
      const form = req.body as Record<string, unknown>;
      const text = typeof form["text"] === "string" ? form["text"] : "";
      const base = typeof form["base"] === "string" ? form["base"] : undefined;
      const problems = await saveDefinition(conduit, { caseId, pipelineId }, text, base);
      if (problems === null) return void res.redirect(303, `${pipelineHref(caseId, pipelineId)}&view=definition&saved=1#definition`);
      view.definition = await definitionOf(conduit, at, { saved: false, typed: text, problems, ...(base === undefined ? {} : { base }) });
      return draw(res, 422, view, caseId);
    }
    view.definition = await definitionOf(conduit, at, { saved: q["saved"] === "1" });
  }
  // The drawer's Preview (slice PV1): asked of the Conduit only once the drawer is drawn, so only for a step, item or link it holds.
  if (where.preview && view.drawer !== null && chosen) view.preview = await previewOf(conduit, { caseId, pipelineId }, outcome.body as Record<string, unknown>, chosen);
  draw(res, 200, view, caseId);
}

/** The GOV.UK tree's pipeline: each step a link to its drawer, what the pipeline makes, and the chosen one's drawer (slice IS4b). */
function govukPipeline(
  outcome: Extract<Outcome, { kind: "pipeline" }>,
  chosen: Chosen | null | undefined,
  at: { caseId: string; pipelineId: string; datasetName: string; loadRulesPath: string | undefined; preview: boolean },
): GovukPipeline {
  const here = pipelineHref(at.caseId, at.pipelineId);
  const steps = (outcome.pipeline.drawing?.steps ?? []).map((step) => ({
    ...step,
    // A step whose id is not one plain name cannot be asked for again by its address, so it links to its own place, as IS4a's did.
    href: identifier(step.id) === undefined ? `#step-${step.number}` : `${here}&step=${encodeURIComponent(step.id)}#drawer`,
    current: chosen?.at === "step" && chosen.id === step.id,
  }));
  const made = madeThings(outcome.body, here, chosen ?? null);
  // The canvas (slice IS4g1), from the same read: the chosen step, item or link is outlined.
  const chosenKey = chosen === null || chosen === undefined ? null : chosen.at === "step" ? `step:${chosen.id}` : `${chosen.at}:${chosen.n}`;
  const body = outcome.body;
  const canvas = typeof body === "object" && body !== null ? canvasOf(body as Record<string, unknown>, { here, datasetName: at.datasetName, chosen: chosenKey }) : null;
  const view: GovukPipeline = { kind: "pipeline", pipeline: outcome.pipeline, steps, made, drawer: null, notice: null, previewAsked: at.preview, preview: null, definition: null, definitionHref: `${here}&view=definition#definition`, pipelineId: at.pipelineId, backHref: here, editor: null, editWords: null, editHref: null, savedBanner: null, writesNothing: false, actionOutcome: null, canvas };
  if (chosen === null) return view;
  const stepAnchor = (id: string): string => `step-${steps.find((s) => s.id === id)?.number ?? ""}`;
  const drawer =
    chosen === undefined || !isWholePipeline(outcome.body)
      ? null
      : drawerOf(outcome.body, chosen, {
          pipelineHref: here,
          datasetName: at.datasetName,
          loadRulesHref:
            at.loadRulesPath === undefined ? undefined : `${at.loadRulesPath}?${new URLSearchParams({ case: at.caseId, pipeline: at.pipelineId }).toString()}`,
          anchor: chosen.at === "step" ? stepAnchor(chosen.id) : `${chosen.at}-${chosen.n}`,
        });
  // One notice for every reason a drawer is not drawn: a step, item or link the pipeline does not hold, or an address naming none.
  return drawer === null ? { ...view, notice: DRAWER_WORDS.notInPipeline } : { ...view, drawer };
}

/**
 * The canvas's own address (slice IS4g2c; `FUNCTIONS.yaml` `studio-pipeline-canvas`): two rows may not share a route, and the
 * canvas is the editor's, so this page reads nothing and sends the person on to the pipeline's editor, where every check is the
 * editor's own (a viewer is told why there is none). A case or a pipeline that is not one plain name goes to the Pipelines page.
 */
function canvasAddress(req: Request, res: Response): void {
  const q = req.query as Record<string, unknown>;
  const caseId = identifier(q["case"]);
  const pipelineId = identifier(q["pipeline"]);
  if (caseId === undefined) return void res.redirect(303, PAGE.path);
  if (pipelineId === undefined) return void res.redirect(303, `${PAGE.path}?${new URLSearchParams({ case: caseId }).toString()}`);
  res.redirect(303, `${pipelineHref(caseId, pipelineId)}&view=edit#editor`);
}
/**
 * The Map step's own address (slice IS4m2b; `FUNCTIONS.yaml` `studio-map-step`), as the canvas's: two rows may not share a route,
 * so this page reads nothing and sends the person on to the pipeline's Map step (`&item=<ref>` or `&link=<n>`), or its editor.
 */
function previewAddress(req: Request, res: Response): void {
  const q = req.query as Record<string, unknown>;
  const caseId = identifier(q["case"]);
  const pipelineId = identifier(q["pipeline"]);
  if (caseId === undefined) return void res.redirect(303, PAGE.path);
  if (pipelineId === undefined) return void res.redirect(303, `${PAGE.path}?${new URLSearchParams({ case: caseId }).toString()}`);
  const step = identifier(q["step"]);
  const n = (key: string): string | undefined => (typeof q[key] === "string" && /^\d{1,3}$/.test(q[key] as string) ? (q[key] as string) : undefined);
  const which = step !== undefined ? `&step=${encodeURIComponent(step)}` : n("item") !== undefined ? `&item=${n("item")}` : n("link") !== undefined ? `&link=${n("link")}` : null;
  res.redirect(303, which === null ? pipelineHref(caseId, pipelineId) : `${pipelineHref(caseId, pipelineId)}${which}&view=preview#drawer`);
}
/** The preview's own address (slice PV2; `FUNCTIONS.yaml` `studio-preview`), as the canvas's and the Map step's: it reads nothing. */
export const studioPreviewGovuk: PageModule = {
  id: "studio-preview",
  path: "/studio/pipelines/preview",
  methods: ["GET"],
  trees: ["govuk"],
  handler: previewAddress,
};

function mapAddress(req: Request, res: Response): void {
  const q = req.query as Record<string, unknown>;
  const caseId = identifier(q["case"]);
  const pipelineId = identifier(q["pipeline"]);
  if (caseId === undefined) return void res.redirect(303, PAGE.path);
  if (pipelineId === undefined) return void res.redirect(303, `${PAGE.path}?${new URLSearchParams({ case: caseId }).toString()}`);
  const item = identifier(q["item"]);
  const link = typeof q["link"] === "string" && /^\d{1,3}$/.test(q["link"]) ? q["link"] : undefined;
  if (item !== undefined) return void res.redirect(303, `${pipelineHref(caseId, pipelineId)}&view=map&item=${encodeURIComponent(item)}#map`);
  if (link !== undefined) return void res.redirect(303, `${pipelineHref(caseId, pipelineId)}&view=map&link=${link}#map`);
  res.redirect(303, `${pipelineHref(caseId, pipelineId)}&view=edit#editor`);
}
export const studioMapStepGovuk: PageModule = {
  id: "studio-map-step",
  path: "/studio/pipelines/map",
  methods: ["GET"],
  trees: ["govuk"],
  // No place of its own, as the canvas's address: it sends the person on to the Pipelines place's Map step.
  handler: mapAddress,
};

export const studioPipelineCanvasGovuk: PageModule = {
  id: "studio-pipeline-canvas",
  path: "/studio/pipelines/canvas",
  methods: ["GET"],
  trees: ["govuk"],
  // No place of its own: a place is one page, and this address only sends the person on to the Pipelines place's editor.
  handler: canvasAddress,
};

// The GOV.UK tree's page takes the definition's save by POST too (slice IS4d); the Default tree's stays GET alone.
export const studioPipelinesGovuk: PageModule = { ...PAGE, methods: ["GET", "POST"], formBytes: MAX_FORM_BYTES, trees: ["govuk"], place: { area: "studio", id: "pipelines" }, handler: govukPipelinesGet };
