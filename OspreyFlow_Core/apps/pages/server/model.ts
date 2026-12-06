/**
 * The Ingest Studio's Model step, as a server-rendered page of the Default tree (slice IS2a; ADR-140 Amendment 22 items 1, 3
 * and 4; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS rows `studio-model-text` and `studio-model-proposals`). The route, and the
 * view model its template draws:
 *
 *   GET  /studio/model?dataset=<dataset>   the dataset's domain model: the draft's types and the live version's
 *   POST /studio/model                                    one form each: `open` a draft, `save` it, `discard` it
 *
 * The path is under `/studio` because decision 7 sends the Studio's paths to this service on the default theme. It takes the
 * frame's own parameters, so the frame's dataset switch works from it.
 *
 * Every read and write is made as the person (`conduit.ts`: their bearer and nothing of the browser's), and the Conduit
 * authorises each (rules 3 and 4): this page adds no access rule of its own. It says the same words for every reason it cannot
 * draw the model (a right not held, a dataset the Conduit no longer opens, one no case of the person's loads into, one that does
 * not exist), draws no row or count it was not sent, and never echoes a dataset's id.
 *
 * A save and a discard carry the version and the revision the person's copy was read at, in hidden fields, and the page hands the
 * Conduit those very values: the version alone cannot tell two copies of one draft apart (a save keeps it, and a draft discarded and
 * opened again takes it again), so the revision, which changes on every save and is never reused, is carried with it. The Conduit's
 * store refuses a draft that is no longer that copy, and the page says the copy was out of date, shows the draft as it now is
 * and keeps what the person typed (in the form, or listed where the draft is gone or is not theirs). The page does not decide for the Conduit: a stale request is
 * sent and refused there. Only the draft's creator is offered the forms (the page compares the draft's creator with the person's
 * own id, as words about who may act), and the Conduit refuses anyone else's request all the same.
 *
 * A read or a write that failed is said in an alert and never drawn as an empty model (rule 2).
 *
 * **Make live, the GOV.UK tree's alone** (slice IS2b; scenario ML; the Default twin is owed for 0.7.5):
 *
 *   GET  /studio/model?dataset=<dataset>&view=make-live   the draft's impact, read before anything changes, and the Make live form
 *   POST /studio/model  action=make-live            `version` (the one read), and at a first Make live the owners
 *
 * The impact is read as the person (`GET …/model/impact`) and drawn in words: the versions, what changes, the pipelines that will
 * need attention (the impact's, never the registry's), the cases and the composites by name, never counted (rule 7). The form
 * sends exactly `{version}`, or at the dataset's first Make live `{version, owners}`; a first Make live naming no one is refused on
 * the page and nothing is sent. Who may make it live is the Conduit's rule (the owner's O8 (a)): the page offers the form to anyone
 * who can read the impact and posts every request, so the Conduit refuses what it refuses, in its words. A Make live carried out
 * is said once, in a banner held in the session for the Model page's next view, never in the address.
 *
 * **The version history, the GOV.UK tree's alone too** (slice IS2c1; scenario ML14 to ML21; ADR-152 X6):
 *
 *   GET  /studio/model?dataset=<dataset>&view=versions   the versions made live, newest first, as a GOV.UK table
 *   POST /studio/model  action=revert              `version`: the row's own, a draft opened as a copy of it
 *
 * Read as the person (`GET …/model/versions`, then `GET …/model` for an open draft). Each previous version's row has the form
 * *Open a draft from this version*, sending exactly `{version}` of that row, unless a draft is open, which a sentence says. The
 * Conduit's refusals are said in its words; a draft opened is said once in the Model page's banner.
 *
 * **The dataset's reference lists, the GOV.UK tree's alone too** (slice IS2c2; scenario ML22 to ML30; ADR-152 X6; O9 (a)):
 *
 *   GET  /studio/model?dataset=<dataset>&view=lists   the dataset's own lists as a GOV.UK table, its subscriptions named
 *   POST /studio/model  action=add-list         `name`, `key_column`: a list made with no Make live
 *   POST /studio/model  action=list-rows        `list`, `file`: the list given its rows from one of the dataset's own files
 *
 * Read as the person: `GET …/reference-lists` (edit_target_model), `…/offered` (edit_pipelines, for the subscriptions it names)
 * and `GET …/source-files` (add_ingest_files, for the files). Each read the Conduit refuses takes away what it would have drawn and
 * says why, in one sentence; a read that failed is said, never drawn as none (rule 2). A file is named in the page by its name, never
 * its path, and found again on the server. Rows come from the dataset's own files only: there is no upload.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { refusalWords } from "./views/studioWords.js";
import { readImpact, readVersions } from "./views/modelImpact.js";
import { LIVE_WORDS } from "./views/modelLiveWords.js";
import { PANEL_WORDS, ontologyRead, packsTicked, panelsOf } from "./views/modelPanels.js";
import type { OntologyRead, Panels } from "./views/modelPanels.js";
import { MODEL_WORDS, PACK_FIELDS, packsFrom, pinsOf, readModel, revisionOf, storeWords, typeRows, versionOf, whenWords } from "./views/modelWords.js";
import type { ModelRead, ModelVersion, TypeRow } from "./views/modelWords.js";
import { modelYaml } from "./views/modelYaml.js";
import { LINK_WORDS, POLE_CLASSES, TYPE_WORDS, emptyTypeForm, entityExtension, linkEnds, linkExtension, typeFormView, typedEntity, typedLink } from "./views/modelTypeWords.js";
import type { TypeFormView } from "./views/modelTypeWords.js";

declare module "express-session" {
  interface SessionData {
    /**
     * A Make live (slice IS2b) or a draft opened from a version (slice IS2c1) just carried out: the Model page says so once, at
     * its next view of that dataset.
     */
    modelBanner?: { datasetId: string; words: string };
  }
}

/** Whether this app serves the GOV.UK tree, whose Model page alone has Make live (slice IS2b). */
const onGovuk = (req: Request): boolean => req.app.locals["tree"] === "govuk";

interface DraftView {
  version: number;
  /** The revision the copy is read at: a hidden field of each form, sent with the version. */
  revision: string;
  held: string;
  builtOn: string;
  caption: string;
  rows: TypeRow[];
  /** The forms are the person's to use: they hold the draft (or the page cannot tell, and the Conduit decides). */
  mine: boolean;
  notYours: string;
  packs: { id: string; field: string; text: string; value: string }[];
  /** The draft as YAML, read-only (batch 1, slice 6). */
  yaml: string;
}

interface LiveView {
  /** The live version as YAML, read-only (batch 1, slice 6). */
  yaml: string;
  version: string;
  builtOn: string;
  caption: string;
  rows: TypeRow[];
}

export type ModelView =
  /** Nothing of the model is drawn: the frame has already said why (no case, or the cases could not be read). */
  | { kind: "none" }
  | { kind: "refused" }
  | { kind: "unreadable" }
  | { kind: "model"; draft: DraftView | null; live: LiveView | null; kept: KeptLine[]; panels: Panels };

/** One thing the person typed that no form on the page holds now (the draft is gone, or is another person's). */
interface KeptLine {
  text: string;
}

interface Shown {
  view: ModelView;
  status: number;
  /** What the Conduit answered, when it was a model. */
  read: ModelRead | undefined;
  /** The entity types a new link may join (batch 1, R9), for the draft's holder; `null` where the deployment's were not read. */
  ends?: { names: string[]; unread: boolean };
}

/** The deployment's entity types' names (`GET /v1/ontology`, as the person), or `null` for a read that did not work. */
/** The deployment's ontology as the person reads it (`GET /v1/ontology`): the link form's ends and the panels' types; null when unread. */
async function readOntology(conduit: Conduit): Promise<OntologyRead | null> {
  const reply = await ask(conduit, { path: v1("ontology") });
  return reply?.status === 200 ? ontologyRead(reply.json) : null;
}

// --------------------------------------------------------------------------------------------------------------- reading

/** A call to the Conduit as the person, or `undefined` when it could not be reached: a failure is never an answer. */
async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const modelPath = (datasetId: string): string => v1("datasets", datasetId, "model");

/** The dataset's model as the frame read it for its strip on this GET (R102), else asked now: one read a page, never two. */
async function modelReadOf(frame: Frame & { conduit: Conduit; datasetId: string }): Promise<{ status: number; json: unknown } | undefined> {
  return frame.modelRead ?? (await ask(frame.conduit, { path: modelPath(frame.datasetId) }));
}
const draftPath = (datasetId: string): string => v1("datasets", datasetId, "model", "draft");

function draftView(frame: Frame, draft: ModelVersion, typed: Record<string, string> | undefined): DraftView {
  const pins = pinsOf(draft.packs);
  return {
    version: draft.version,
    revision: draft.revision ?? "",
    held: MODEL_WORDS.held(draft.version, draft.created_by, whenWords(draft.created_at)),
    builtOn: MODEL_WORDS.builtOn(draft.packs),
    caption: MODEL_WORDS.draftCaption(frame.datasetName),
    yaml: modelYaml(draft),
    rows: typeRows(draft.extensions),
    mine: frame.meId === null || draft.created_by === frame.meId,
    notYours: MODEL_WORDS.notYours(draft.created_by),
    packs: PACK_FIELDS.map((pack) => ({
      id: pack.id,
      field: pack.field,
      text: MODEL_WORDS.packLabel(pack.label),
      value: typed?.[pack.field] ?? pins[pack.field] ?? "",
    })),
  };
}

function keptLines(typed: Record<string, string>): KeptLine[] {
  return PACK_FIELDS.filter((pack) => typed[pack.field] !== undefined).map((pack) => ({ text: MODEL_WORDS.keptLine(pack.label, typed[pack.field] as string) }));
}

function liveView(frame: Frame, live: ModelVersion): LiveView {
  return {
    version: MODEL_WORDS.liveVersion(live.version, live.made_live_by ?? null, live.made_live_at ? whenWords(live.made_live_at) : null),
    builtOn: MODEL_WORDS.builtOn(live.packs),
    caption: MODEL_WORDS.liveCaption(frame.datasetName),
    yaml: modelYaml(live),
    rows: typeRows(live.extensions),
  };
}

/**
 * What the page draws for the dataset the frame is open on, and the status it is sent with. A 4xx is the Conduit saying no (a
 * right not held, a dataset it no longer opens): one sentence for every such reason. Anything else that is not a model is a
 * failing service, which says to try again and never draws an empty model.
 */
async function showModel(frame: Frame, typed?: Record<string, string>): Promise<Shown> {
  if (frame.datasetId === null || frame.datasetsProblem !== null) return { view: { kind: "none" }, status: 200, read: undefined };
  // A dataset asked for that no case of the person's loads into, a case that is not theirs or loads into none: one answer.
  if (frame.switchProblem !== null || frame.datasetId === null || frame.conduit === undefined) {
    return { view: { kind: "refused" }, status: 200, read: undefined };
  }
  const reply = await modelReadOf({ ...frame, conduit: frame.conduit, datasetId: frame.datasetId });
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) return { view: { kind: "refused" }, status: 403, read: undefined };
  const read = reply?.status === 200 ? readModel(reply.json) : undefined;
  if (read === undefined) return { view: { kind: "unreadable" }, status: 502, read: undefined };
  const draft = read.draft === null ? null : draftView(frame, read.draft, typed);
  // The deployment's ontology: the panels' types (batch 1, slice 15) and, for the draft's holder, the link form's ends (R9).
  const ontology = await readOntology(frame.conduit);
  const deployment = ontology === null ? null : ontology.entities.map((t) => t.name);
  const ends = draft?.mine ? { names: linkEnds(deployment ?? [], read.draft), unread: deployment === null } : undefined;
  const shownModel = read.draft ?? read.live;
  return {
    ...(ends === undefined ? {} : { ends }),
    view: {
      kind: "model",
      draft,
      live: read.live === null ? null : liveView(frame, read.live),
      // What was typed is drawn back into the save form; where there is no form (no draft, or one that is not theirs) it is
      // listed, so a save that could not be made never loses what the person typed.
      kept: typed !== undefined && (draft === null || !draft.mine) ? keptLines(typed) : [],
      panels: panelsOf(shownModel ?? { packs: {}, extensions: [], reference_lists: [] }, read.live, read.draft !== null, ontology),
    },
    status: 200,
    read,
  };
}

function render(req: Request, res: Response, frame: Frame, shown: Shown, extra: { problem?: string | null; notice?: string | null; status?: number; madeLive?: string | null; addType?: TypeFormView; addLink?: TypeFormView }): void {
  // The frame's own note about a pipelines read that did not work belongs to the pipelines' pages; this page says what it read.
  frame.pipelinesProblem = null;
  res.status(shown.view.kind === "model" ? (extra.status ?? shown.status) : shown.status).render(
    "studio/model",
    context(req, frame, {
      title: MODEL_WORDS.title,
      mv: shown.view,
      modelWords: MODEL_WORDS,
      liveWords: LIVE_WORDS,
      panelWords: PANEL_WORDS,
      makeLiveHref: frame.datasetId === null ? null : `/studio/model?${new URLSearchParams({ dataset: frame.datasetId, view: "make-live" }).toString()}`,
      versionsHref: frame.datasetId === null ? null : `/studio/model?${new URLSearchParams({ dataset: frame.datasetId, view: "versions" }).toString()}`,
      listsHref: frame.datasetId === null ? null : listsHref(frame.datasetId),
      // Make live is the GOV.UK tree's alone: the Default tree's template draws none of it.
      offerMakeLive: onGovuk(req),
      madeLive: extra.madeLive ?? null,
      problem: extra.problem ?? null,
      notice: extra.notice ?? null,
      // Adding a type is the GOV.UK tree's alone (batch 1, slice 1): the Default tree's template draws none of it.
      addType: onGovuk(req) ? (extra.addType ?? emptyTypeForm()) : null,
      typeWords: TYPE_WORDS,
      poleClasses: POLE_CLASSES,
      addLink: onGovuk(req) ? (extra.addLink ?? typeFormView({}, [])) : null,
      linkWords: LINK_WORDS,
      linkEnds: shown.ends ?? { names: [], unread: false },
    }),
  );
}

async function modelGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: "/studio/model",
    place: "model",
    dataset: one(req.query["dataset"]),
  });
  if (frame === "sent") return;
  if (onGovuk(req) && one(req.query["view"]) === "make-live") {
    await showMakeLive(req, res, frame);
    return;
  }
  if (onGovuk(req) && one(req.query["view"]) === "versions") {
    await showVersions(req, res, frame);
    return;
  }
  if (onGovuk(req) && one(req.query["view"]) === "lists") {
    await showLists(req, res, frame);
    return;
  }
  // The banner of a Make live just carried out is the session's, once, and only for the dataset it was made in.
  const held = req.session.modelBanner;
  if (held !== undefined) delete req.session.modelBanner;
  render(req, res, frame, await showModel(frame), { madeLive: held !== undefined && held.datasetId === frame.datasetId ? held.words : null });
}

// ------------------------------------------------------------------------------------------------------------ Make live

/** Who the person named to answer for the dataset, as the form held it. */
interface Owners {
  me: boolean;
  team: string;
}

export type MakeLiveView =
  | { kind: "none" }
  | { kind: "refused"; words: string }
  | { kind: "unreadable" }
  | { kind: "nodraft" }
  | {
      kind: "impact";
      heading: string;
      versions: string;
      whose: string;
      changes: { key: string; value: string }[];
      pipelines: { label: string; writes: string; what: string }[];
      cases: string[];
      composites: string[];
      version: number;
      askOwners: boolean;
      meId: string | null;
      owners: Owners;
      readOnly: boolean;
    };

interface MakeLiveOver {
  problem?: string | null;
  status?: number;
  owners?: Owners;
  /** The Conduit asked for owners the page did not know to ask for. */
  askOwners?: boolean;
  /** A composite's model: no form after its refusal. */
  readOnly?: boolean;
}

const impactPath = (datasetId: string): string => v1("datasets", datasetId, "model", "impact");
const makeLivePath = (datasetId: string): string => v1("datasets", datasetId, "model", "make-live");

/** The words for a read the Conduit refused: one sentence for the right and the dataset's gate, alike (rule 3). */
const refusedWords = (status: number): string => (status === 401 ? refusalWords(401, undefined, "") : MODEL_WORDS.refused);

/** The impact and the draft, read as the person, and what the page draws of them. */
async function makeLiveView(frame: Frame, over: MakeLiveOver): Promise<{ view: MakeLiveView; status: number }> {
  if (frame.datasetId === null || frame.datasetsProblem !== null) return { view: { kind: "none" }, status: 200 };
  if (frame.switchProblem !== null || frame.datasetId === null || frame.conduit === undefined) {
    return { view: { kind: "refused", words: MODEL_WORDS.refused }, status: 403 };
  }
  const reply = await ask(frame.conduit, { path: impactPath(frame.datasetId) });
  if (reply !== undefined && [401, 403, 404].includes(reply.status)) return { view: { kind: "refused", words: refusedWords(reply.status) }, status: reply.status };
  if (reply?.status === 409) return { view: { kind: "nodraft" }, status: 200 };
  const impact = reply?.status === 200 ? readImpact(reply.json) : undefined;
  if (impact === undefined) return { view: { kind: "unreadable" }, status: 502 };
  // The draft itself, for whose it is and whether this is the dataset's first Make live (no live version yet).
  const modelReply = await modelReadOf({ ...frame, conduit: frame.conduit, datasetId: frame.datasetId });
  if (modelReply !== undefined && [401, 403, 404].includes(modelReply.status)) {
    return { view: { kind: "refused", words: refusedWords(modelReply.status) }, status: modelReply.status };
  }
  const read = modelReply?.status === 200 ? readModel(modelReply.json) : undefined;
  if (read === undefined) return { view: { kind: "unreadable" }, status: 502 };
  if (read.draft === null) return { view: { kind: "nodraft" }, status: 200 };
  const version = impact.draft_version;
  return {
    view: {
      kind: "impact",
      heading: LIVE_WORDS.heading(version),
      versions: LIVE_WORDS.versions(version, impact.live_version),
      whose: LIVE_WORDS.whose(read.draft.version, read.draft.created_by, whenWords(read.draft.created_at)),
      changes: LIVE_WORDS.changes(impact),
      pipelines: impact.pipelines.map((p) => ({ label: p.label, writes: p.writes.join(", "), what: LIVE_WORDS.whatHappens(LIVE_WORDS.flagReason(version, p.writes)) })),
      cases: impact.cases.map((c) => LIVE_WORDS.caseName(c.name)),
      // Names only, never a count (rule 7): the Conduit has left out every composite the person may not read.
      composites: impact.composites,
      version,
      // A first Make live (no live version yet) asks who answers for the dataset, unless the Conduit has said otherwise.
      askOwners: over.askOwners ?? read.live === null,
      meId: frame.meId,
      owners: over.owners ?? { me: frame.meId !== null, team: "" },
      readOnly: over.readOnly === true,
    },
    status: 200,
  };
}

async function showMakeLive(req: Request, res: Response, frame: Frame, over: MakeLiveOver = {}): Promise<void> {
  frame.pipelinesProblem = null;
  const shown = await makeLiveView(frame, over);
  const status = shown.view.kind === "impact" || shown.view.kind === "nodraft" ? (over.status ?? shown.status) : shown.status;
  const datasetId = frame.datasetId;
  res.status(status).render(
    "studio/model-make-live",
    context(req, frame, {
      title: MODEL_WORDS.title,
      lv: shown.view,
      liveWords: LIVE_WORDS,
      problem: shown.view.kind === "refused" ? null : (over.problem ?? null),
      back: datasetId === null ? null : `/studio/model?${new URLSearchParams({ dataset: datasetId }).toString()}`,
    }),
  );
}

/** The owners the form names: the box "Me" only as the person's own id, a team by its name. */
function ownersOf(fields: Record<string, string>, meId: string | null): Owners {
  return { me: meId !== null && fields["owner_me"] === meId, team: (fields["owner_team"] ?? "").trim().slice(0, 200) };
}

async function makeLivePost(req: Request, res: Response, frame: Frame, fields: Record<string, string>): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const version = versionOf(fields["version"]);
  if (version === undefined) {
    await showMakeLive(req, res, frame, { status: 400, problem: MODEL_WORDS.notUnderstood });
    return;
  }
  const askOwners = fields["owners_asked"] === "1";
  const owners = ownersOf(fields, frame.meId);
  if (askOwners && !owners.me && owners.team === "") {
    await showMakeLive(req, res, frame, { status: 422, problem: LIVE_WORDS.noOwner, owners, askOwners: true });
    return;
  }
  const json: Record<string, unknown> = { version };
  if (askOwners) json["owners"] = { people: owners.me ? [frame.meId] : [], ...(owners.team === "" ? {} : { team: owners.team }) };
  const reply = await ask(conduit, { method: "POST", path: makeLivePath(datasetId), json });
  const said = reply?.json as { error?: unknown; detail?: unknown; live?: { version?: unknown }; flagged?: unknown } | undefined;
  if (reply?.status === 200) {
    const live = typeof said?.live?.version === "number" ? said.live.version : version;
    const flagged = Array.isArray(said?.flagged) ? said.flagged.length : 0;
    req.session.modelBanner = { datasetId, words: LIVE_WORDS.banner(live, flagged) };
    res.redirect(303, `/studio/model?${new URLSearchParams({ dataset: datasetId }).toString()}`);
    return;
  }
  if (reply !== undefined && [401, 403, 404].includes(reply.status)) {
    // The right or the dataset's gate: one sentence, and nothing of the impact.
    res.status(reply.status).render(
      "studio/model-make-live",
      context(req, frame, { title: MODEL_WORDS.title, lv: { kind: "refused", words: refusedWords(reply.status) }, liveWords: LIVE_WORDS, problem: null, back: `/studio/model?${new URLSearchParams({ dataset: datasetId }).toString()}` }),
    );
    return;
  }
  const detail = typeof said?.detail === "string" && said.detail.trim() !== "" ? said.detail : null;
  if (reply?.status === 409 && detail !== null) {
    const error = said?.error;
    if (error === "composite_read_only") await showMakeLive(req, res, frame, { status: 409, problem: detail, readOnly: true });
    else if (error === "owner_needed") {
      // The Conduit's word on whether owners are asked is the last one: a dataset that already has its owners (set before its
      // first live version, in Admin) is not asked again, so the next Make live sends none; any other refusal asks again.
      const owned = askOwners && detail.startsWith(LIVE_WORDS.alreadyOwned);
      await showMakeLive(req, res, frame, { status: 409, problem: detail, owners, askOwners: !owned });
    }
    else if (error === "model_refused" || error === "no_model_yet") await showMakeLive(req, res, frame, { status: 409, problem: detail, owners, askOwners });
    else await showMakeLive(req, res, frame, { status: 409, problem: LIVE_WORDS.refusedWith(409), owners, askOwners });
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    await showMakeLive(req, res, frame, { status: reply.status, problem: LIVE_WORDS.refusedWith(reply.status), owners, askOwners });
    return;
  }
  await showMakeLive(req, res, frame, { status: 502, problem: LIVE_WORDS.failed, owners, askOwners });
}


// ------------------------------------------------------------------------------------------------------------ the versions

export type VersionsView =
  | { kind: "none" }
  | { kind: "refused"; words: string }
  | { kind: "unreadable" }
  | {
      kind: "versions";
      rows: { name: string; state: string; by: string; when: string; holds: string; version: number; previous: boolean }[];
      /** The open draft's version, when there is one: no draft may be opened from a version while it is. */
      draftOpen: number | null;
      readOnly: boolean;
    };

const versionsPath = (datasetId: string): string => v1("datasets", datasetId, "model", "versions");
const revertPath = (datasetId: string): string => v1("datasets", datasetId, "model", "revert");

/** The versions and the open draft, read as the person (slice IS2c1), and what the page draws of them. */
async function versionsView(frame: Frame, readOnly: boolean): Promise<{ view: VersionsView; status: number }> {
  if (frame.datasetId === null || frame.datasetsProblem !== null) return { view: { kind: "none" }, status: 200 };
  if (frame.switchProblem !== null || frame.datasetId === null || frame.conduit === undefined) {
    return { view: { kind: "refused", words: MODEL_WORDS.refused }, status: 403 };
  }
  const reply = await ask(frame.conduit, { path: versionsPath(frame.datasetId) });
  if (reply !== undefined && [401, 403, 404].includes(reply.status)) return { view: { kind: "refused", words: refusedWords(reply.status) }, status: reply.status };
  const versions = reply?.status === 200 ? readVersions(reply.json) : undefined;
  if (versions === undefined) return { view: { kind: "unreadable" }, status: 502 };
  const modelReply = await modelReadOf({ ...frame, conduit: frame.conduit, datasetId: frame.datasetId });
  if (modelReply !== undefined && [401, 403, 404].includes(modelReply.status)) {
    return { view: { kind: "refused", words: refusedWords(modelReply.status) }, status: modelReply.status };
  }
  const read = modelReply?.status === 200 ? readModel(modelReply.json) : undefined;
  if (read === undefined) return { view: { kind: "unreadable" }, status: 502 };
  return {
    view: {
      kind: "versions",
      rows: versions.map((v) => ({
        name: LIVE_WORDS.versionName(v.version),
        state: LIVE_WORDS.stateWords(v.state),
        by: v.made_live_by ?? "",
        when: v.made_live_at === null ? "" : whenWords(v.made_live_at),
        holds: LIVE_WORDS.holds(v.packs, v.extensions, v.reverted_from),
        version: v.version,
        previous: v.state === "previous",
      })),
      draftOpen: read.draft === null ? null : read.draft.version,
      readOnly,
    },
    status: 200,
  };
}

async function showVersions(req: Request, res: Response, frame: Frame, over: { problem?: string | null; status?: number; readOnly?: boolean } = {}): Promise<void> {
  frame.pipelinesProblem = null;
  const shown = await versionsView(frame, over.readOnly === true);
  const status = shown.view.kind === "versions" ? (over.status ?? shown.status) : shown.status;
  const datasetId = frame.datasetId;
  res.status(status).render(
    "studio/model-versions",
    context(req, frame, {
      title: MODEL_WORDS.title,
      vv: shown.view,
      liveWords: LIVE_WORDS,
      problem: shown.view.kind === "refused" ? null : (over.problem ?? null),
      back: datasetId === null ? null : `/studio/model?${new URLSearchParams({ dataset: datasetId }).toString()}`,
    }),
  );
}

async function revertPost(req: Request, res: Response, frame: Frame, fields: Record<string, string>): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  // The row's own version, as its form carries it: never one the page picks.
  const version = versionOf(fields["version"]);
  if (version === undefined) {
    await showVersions(req, res, frame, { status: 400, problem: MODEL_WORDS.notUnderstood });
    return;
  }
  const reply = await ask(conduit, { method: "POST", path: revertPath(datasetId), json: { version } });
  const said = reply?.json as { error?: unknown; detail?: unknown; version?: unknown } | undefined;
  if (reply?.status === 201 || reply?.status === 200) {
    const draft = typeof said?.version === "number" ? said.version : null;
    req.session.modelBanner = { datasetId, words: LIVE_WORDS.reverted(version, draft) };
    res.redirect(303, `/studio/model?${new URLSearchParams({ dataset: datasetId }).toString()}`);
    return;
  }
  if (reply !== undefined && [401, 403, 404].includes(reply.status)) {
    res.status(reply.status).render(
      "studio/model-versions",
      context(req, frame, { title: MODEL_WORDS.title, vv: { kind: "refused", words: refusedWords(reply.status) }, liveWords: LIVE_WORDS, problem: null, back: `/studio/model?${new URLSearchParams({ dataset: datasetId }).toString()}` }),
    );
    return;
  }
  const detail = typeof said?.detail === "string" && said.detail.trim() !== "" ? said.detail : null;
  if (reply?.status === 409 && detail !== null) {
    await showVersions(req, res, frame, { status: 409, problem: detail, readOnly: said?.error === "composite_read_only" });
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    await showVersions(req, res, frame, { status: reply.status, problem: LIVE_WORDS.revertRefusedWith(reply.status) });
    return;
  }
  await showVersions(req, res, frame, { status: 502, problem: LIVE_WORDS.revertFailed });
}

// ------------------------------------------------------------------------------------------------------------ the reference lists

interface ListRow {
  id: string;
  name: string;
  key: string;
  /** R125's columns, in words: the rows kept, the pipelines that look it up (or withheld), when it was last given rows. */
  rowCount: string;
  usedBy: string;
  changed: string;
  /** No rows kept yet: its first import sends its name and key column. */
  first: boolean;
}

export type ListsView =
  | { kind: "none" }
  | { kind: "refused"; words: string }
  | { kind: "unreadable" }
  | {
      kind: "lists";
      rows: ListRow[];
      /** The deployment-wide lists it subscribes to, by name; `null` with `subscribedNote` saying why they are not named. */
      subscribed: string[] | null;
      subscribedNote: string | null;
      /** The dataset's own files, by name; `null` with `filesNote` saying why no list can be given rows here. */
      files: string[] | null;
      filesNote: string | null;
      typed: { name: string; key: string };
      readOnly: boolean;
      banner: string | null;
    };

interface OwnListRead {
  id: string;
  name: string;
  key_column: string | null;
  version: number | null;
  /** R125: the version's rows and when it was kept (none before its first rows), and the pipelines that look it up, `null` withheld. */
  rows: number | null;
  changed_at: string | null;
  used_by: string[] | null;
}

const ownListsPath = (datasetId: string): string => v1("datasets", datasetId, "reference-lists");
const offeredPath = (datasetId: string): string => v1("datasets", datasetId, "reference-lists", "offered");
const filesPath = (datasetId: string): string => v1("datasets", datasetId, "source-files");
const importPath = (datasetId: string, listId: string): string => v1("datasets", datasetId, "reference-lists", listId, "import");
const listsHref = (datasetId: string): string => `/studio/model?${new URLSearchParams({ dataset: datasetId, view: "lists" }).toString()}`;

/** `GET …/reference-lists` read whole, or `undefined` (rule 2). */
function readOwnLists(json: unknown): OwnListRead[] | undefined {
  if (!Array.isArray(json)) return undefined;
  const out: OwnListRead[] = [];
  for (const item of json as unknown[]) {
    const r = item as Record<string, unknown> | null;
    if (r === null || typeof r !== "object" || typeof r["id"] !== "string" || typeof r["name"] !== "string") return undefined;
    const key = r["key_column"];
    const version = r["version"];
    const rows = r["rows"];
    const changed = r["changed_at"];
    const usedBy = r["used_by"];
    if ((key !== null && key !== undefined && typeof key !== "string") || (version !== null && version !== undefined && typeof version !== "number")) return undefined;
    if ((rows !== null && rows !== undefined && typeof rows !== "number") || (changed !== null && changed !== undefined && typeof changed !== "string")) return undefined;
    if (usedBy !== null && usedBy !== undefined && (!Array.isArray(usedBy) || !usedBy.every((u) => typeof u === "string"))) return undefined;
    out.push({
      id: r["id"], name: r["name"], key_column: typeof key === "string" ? key : null, version: typeof version === "number" ? version : null,
      rows: typeof rows === "number" ? rows : null, changed_at: typeof changed === "string" ? changed : null,
      // Absent or null is withheld: never drawn as "no pipeline" (rule 3).
      used_by: Array.isArray(usedBy) ? (usedBy as string[]) : null,
    });
  }
  return out;
}

/** The deployment-wide lists among `…/offered`, by name, or `undefined` when the answer is not one the page can read. */
function readSubscribed(json: unknown): string[] | undefined {
  if (!Array.isArray(json)) return undefined;
  const names: string[] = [];
  for (const item of json as unknown[]) {
    const r = item as Record<string, unknown> | null;
    if (r === null || typeof r !== "object" || typeof r["name"] !== "string" || typeof r["deployment_wide"] !== "boolean") return undefined;
    if (r["deployment_wide"]) names.push(r["name"]);
  }
  return names;
}

/** `GET …/source-files` as name and location, or `undefined`. The location stays on the server: the page names a file by its name. */
function readFiles(json: unknown): { name: string; location: string }[] | undefined {
  const files = (json as { files?: unknown } | null)?.files;
  if (!Array.isArray(files)) return undefined;
  const out: { name: string; location: string }[] = [];
  for (const item of files as unknown[]) {
    const f = item as Record<string, unknown> | null;
    if (f === null || typeof f !== "object" || typeof f["name"] !== "string" || typeof f["source_location"] !== "string") return undefined;
    out.push({ name: f["name"], location: f["source_location"] });
  }
  return out;
}

interface ListsOver {
  problem?: string | null;
  status?: number;
  typed?: { name: string; key: string };
  readOnly?: boolean;
}

async function listsView(req: Request, frame: Frame, over: ListsOver): Promise<{ view: ListsView; status: number }> {
  if (frame.datasetId === null || frame.datasetsProblem !== null) return { view: { kind: "none" }, status: 200 };
  if (frame.switchProblem !== null || frame.datasetId === null || frame.conduit === undefined) {
    return { view: { kind: "refused", words: MODEL_WORDS.refused }, status: 403 };
  }
  const reply = await ask(frame.conduit, { path: ownListsPath(frame.datasetId) });
  if (reply !== undefined && [401, 403, 404].includes(reply.status)) return { view: { kind: "refused", words: refusedWords(reply.status) }, status: reply.status };
  const own = reply?.status === 200 ? readOwnLists(reply.json) : undefined;
  if (own === undefined) return { view: { kind: "unreadable" }, status: 502 };
  // The subscriptions are named only to a reader the Conduit lets read them; never "none" for a read that did not work.
  const offered = await ask(frame.conduit, { path: offeredPath(frame.datasetId) });
  const subscribed = offered?.status === 200 ? readSubscribed(offered.json) : undefined;
  const subscribedNote =
    subscribed !== undefined ? null : offered !== undefined && offered.status >= 400 && offered.status < 500 ? LIVE_WORDS.subscribedRefused : LIVE_WORDS.subscribedUnreadable;
  const filesReply = await ask(frame.conduit, { path: filesPath(frame.datasetId) });
  const files = filesReply?.status === 200 ? readFiles(filesReply.json) : undefined;
  const filesNote =
    files !== undefined ? (files.length === 0 ? LIVE_WORDS.noFiles : null) : filesReply !== undefined && filesReply.status >= 400 && filesReply.status < 500 ? LIVE_WORDS.rowsRefused : LIVE_WORDS.filesUnreadable;
  // A list added or given rows just now is said once, for the dataset it was done in.
  const held = req.session.modelBanner;
  if (held !== undefined) delete req.session.modelBanner;
  return {
    view: {
      kind: "lists",
      rows: own.map((l) => ({
        id: l.id,
        name: l.name,
        key: l.key_column ?? "",
        rowCount: l.version === null || l.rows === null ? LIVE_WORDS.noRows : String(l.rows),
        usedBy: l.used_by === null ? LIVE_WORDS.usedByWithheld : LIVE_WORDS.usedBy(l.used_by),
        changed: l.changed_at === null ? LIVE_WORDS.notChanged : LIVE_WORDS.changedOn(l.changed_at),
        first: l.version === null,
      })),
      subscribed: subscribed ?? null,
      subscribedNote,
      files: files === undefined || files.length === 0 ? null : files.map((f) => f.name),
      filesNote,
      typed: over.typed ?? { name: "", key: "" },
      readOnly: over.readOnly === true,
      banner: held !== undefined && held.datasetId === frame.datasetId ? held.words : null,
    },
    status: 200,
  };
}

async function showLists(req: Request, res: Response, frame: Frame, over: ListsOver = {}): Promise<void> {
  frame.pipelinesProblem = null;
  const shown = await listsView(req, frame, over);
  const status = shown.view.kind === "lists" ? (over.status ?? shown.status) : shown.status;
  const datasetId = frame.datasetId;
  res.status(status).render(
    "studio/model-reference-lists",
    context(req, frame, {
      title: LIVE_WORDS.listsTitle,
      rv: shown.view,
      liveWords: LIVE_WORDS,
      problem: shown.view.kind === "refused" ? null : (over.problem ?? null),
      back: datasetId === null ? null : `/studio/model?${new URLSearchParams({ dataset: datasetId }).toString()}`,
    }),
  );
}

function listsRefused(req: Request, res: Response, frame: Frame, status: number): void {
  const datasetId = frame.datasetId as string;
  res.status(status).render(
    "studio/model-reference-lists",
    context(req, frame, { title: LIVE_WORDS.listsTitle, rv: { kind: "refused", words: refusedWords(status) }, liveWords: LIVE_WORDS, problem: null, back: `/studio/model?${new URLSearchParams({ dataset: datasetId }).toString()}` }),
  );
}

/** The words of a Conduit refusal the routes send as `{"detail": {"error", "detail"}}` (or a bare `{"error", "detail"}`). */
function refusalDetail(body: unknown): { error: unknown; detail: string } | null {
  const outer = body as { detail?: unknown; error?: unknown } | undefined;
  const inner = typeof outer?.detail === "object" && outer.detail !== null ? (outer.detail as { error?: unknown; detail?: unknown }) : outer;
  return typeof inner?.detail === "string" && inner.detail.trim() !== "" ? { error: inner.error, detail: inner.detail } : null;
}

async function addListPost(req: Request, res: Response, frame: Frame, fields: Record<string, string>): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const typed = { name: (fields["name"] ?? "").trim().slice(0, 120), key: (fields["key_column"] ?? "").trim().slice(0, 120) };
  if (typed.name === "" || typed.key === "") {
    await showLists(req, res, frame, { status: 422, problem: LIVE_WORDS.addMissing, typed });
    return;
  }
  const reply = await ask(conduit, { method: "POST", path: ownListsPath(datasetId), json: { name: typed.name, key_column: typed.key } });
  if (reply?.status === 201 || reply?.status === 200) {
    const made = (reply.json as { name?: unknown } | undefined)?.name;
    req.session.modelBanner = { datasetId, words: LIVE_WORDS.added(typeof made === "string" ? made : typed.name) };
    res.redirect(303, listsHref(frame.datasetId as string));
    return;
  }
  await listsRefusal(req, res, frame, reply, typed);
}

async function listRowsPost(req: Request, res: Response, frame: Frame, fields: Record<string, string>): Promise<void> {
  const conduit = frame.conduit as Conduit;
  const datasetId = frame.datasetId as string;
  const listId = fields["list"] ?? "";
  const file = (fields["file"] ?? "").slice(0, 400);
  // A dot segment ("." or "..") would be collapsed by the URL into the path above the list (catch-up, 29 November 2026).
  if (!/^[A-Za-z0-9._:-]{1,200}$/.test(listId) || /^\.{1,2}$/.test(listId)) {
    await showLists(req, res, frame, { status: 400, problem: MODEL_WORDS.notUnderstood });
    return;
  }
  if (file === "") {
    await showLists(req, res, frame, { status: 422, problem: LIVE_WORDS.noFileChosen });
    return;
  }
  // The file is named by the page and found again here, so no path is ever drawn in the page. A name the listing does not hold
  // is sent as it was given, and the Conduit, whose check it is, refuses it in its words. A read the Conduit refuses (the person
  // may not list the files, or the lists) guesses nothing: the import is posted all the same and the Conduit refuses what it
  // refuses. Only a read that failed stops it, since then the page cannot say which file was meant.
  const refused = (r: Reply | undefined): boolean => r !== undefined && r.status >= 400 && r.status < 500;
  const filesReply = await ask(conduit, { path: filesPath(datasetId) });
  const files = filesReply?.status === 200 ? readFiles(filesReply.json) : refused(filesReply) ? [] : undefined;
  const ownReply = await ask(conduit, { path: ownListsPath(datasetId) });
  const own = ownReply?.status === 200 ? readOwnLists(ownReply.json) : refused(ownReply) ? [] : undefined;
  if (files === undefined || own === undefined) {
    await showLists(req, res, frame, { status: 502, problem: LIVE_WORDS.listsFailed });
    return;
  }
  const location = files.find((f) => f.name === file)?.location ?? file;
  const list = own.find((l) => l.id === listId);
  // Its name and key column on its first import only (a list with no rows yet); a later import takes them from the version kept.
  const json: Record<string, unknown> = { location };
  if (list !== undefined && list.version === null) {
    json["name"] = list.name;
    if (list.key_column !== null) json["key_column"] = list.key_column;
  }
  const reply = await ask(conduit, { method: "POST", path: importPath(datasetId, listId), json });
  if (reply?.status === 200) {
    const words = (reply.json as { words?: unknown } | undefined)?.words;
    req.session.modelBanner = { datasetId, words: typeof words === "string" ? words : LIVE_WORDS.rowsGiven };
    res.redirect(303, listsHref(frame.datasetId as string));
    return;
  }
  await listsRefusal(req, res, frame, reply, undefined);
}

/** A list write the Conduit did not carry out: its words where it gave them, one sentence for a refusal, never a guess. */
async function listsRefusal(req: Request, res: Response, frame: Frame, reply: Reply | undefined, typed: { name: string; key: string } | undefined): Promise<void> {
  const keep = typed === undefined ? {} : { typed };
  if (reply !== undefined && [401, 403, 404].includes(reply.status)) {
    listsRefused(req, res, frame, reply.status);
    return;
  }
  const said = refusalDetail(reply?.json);
  if (reply !== undefined && (reply.status === 409 || reply.status === 422) && said !== null) {
    await showLists(req, res, frame, { status: reply.status, problem: said.detail, readOnly: said.error === "composite_read_only", ...keep });
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    await showLists(req, res, frame, { status: reply.status, problem: LIVE_WORDS.listRefusedWith(reply.status), ...keep });
    return;
  }
  await showLists(req, res, frame, { status: 502, problem: LIVE_WORDS.listsFailed, ...keep });
}

// -------------------------------------------------------------------------------------------------------------- writing

type Outcome = "ok" | "ended" | "refused" | "conflict" | "other" | "failed";

/** What a write's answer means to the page: it carried out, the session ended, the Conduit said no, there is a conflict, another refusal, or a failure. */
function outcomeOf(reply: Reply | undefined): Outcome {
  if (reply === undefined) return "failed";
  if (reply.status >= 200 && reply.status < 300) return "ok";
  if (reply.status === 401) return "ended";
  if (reply.status === 403 || reply.status === 404) return "refused";
  if (reply.status === 409) return "conflict";
  if (reply.status >= 400 && reply.status < 500) return "other";
  return "failed";
}

const ACTIONS = ["open", "save", "discard"] as const;
type Action = (typeof ACTIONS)[number];

/** The form's fields that are one string each: an array or an object is not what the page's own form sends. */
function fieldsOf(req: Request): Record<string, string> {
  const fields: Record<string, string> = {};
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null) {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

/** The pin fields as typed, so a form drawn again holds what the person typed. */
const typedPins = (fields: Record<string, string>): Record<string, string> =>
  Object.fromEntries(PACK_FIELDS.filter((pack) => fields[pack.field] !== undefined).map((pack) => [pack.field, fields[pack.field] as string]));

/**
 * The words for a conflict: the page's own when the copy the person held is not the draft any more (said first, so it is not lost
 * among the store's), then the store's own. The page asked the Conduit with the person's version and it refused there; this only
 * reads the draft as it is now to say what changed.
 */
function conflictWords(did: "saved" | "discarded", expected: number, revision: string, body: unknown): (fresh: ModelRead | undefined) => string {
  return (fresh) => {
    const store = storeWords(409, body, "The draft");
    if (fresh === undefined) return store;
    const current = fresh.draft;
    if (current === null) return `${MODEL_WORDS.draftGone(did)} ${store}`;
    if (current.version !== expected) return `${MODEL_WORDS.outOfDate(current.version, did)} ${store}`;
    // The same version is not the same draft: a save keeps the number, and a draft discarded and opened again takes it again.
    if (current.revision !== revision) return `${MODEL_WORDS.changedSince(current.version, did)} ${store}`;
    return store;
  };
}

interface Finish {
  status?: number;
  problem?: string | ((fresh: ModelRead | undefined) => string | null);
  notice?: string;
  typed?: Record<string, string>;
  /** The add-type form as it is drawn again: what was typed and each field's message. */
  addType?: TypeFormView;
  /** The add-link form, the same. */
  addLink?: TypeFormView;
}

/** Draws the page after a write: the model as it now is, with what the write said and, when it kept them, what was typed. */
async function finish(req: Request, res: Response, frame: Frame, over: Finish): Promise<void> {
  const shown = await showModel(frame, over.typed);
  const problem = typeof over.problem === "function" ? over.problem(shown.read) : (over.problem ?? null);
  render(req, res, frame, shown, { problem, notice: over.notice ?? null, ...(over.status === undefined ? {} : { status: over.status }), ...(over.addType === undefined ? {} : { addType: over.addType }), ...(over.addLink === undefined ? {} : { addLink: over.addLink }) });
}

/** The page for a request the Conduit refused as a right not held or a dataset it does not open: one sentence, no model. */
function refused(req: Request, res: Response, frame: Frame): void {
  render(req, res, frame, { view: { kind: "refused" }, status: 403, read: undefined }, {});
}

async function modelPost(req: Request, res: Response): Promise<void> {
  const fields = fieldsOf(req);
  const frame = await loadFrame(req, res, { path: "/studio/model", place: "model", dataset: fields["dataset"] });
  if (frame === "sent") return;
  if (frame.datasetId === null) {
    res.status(422).render("studio/model", context(req, frame, { title: MODEL_WORDS.title, mv: { kind: "none" }, modelWords: MODEL_WORDS, problem: null, notice: null, refusal: MODEL_WORDS.notUnderstood }));
    return;
  }
  if (frame.datasetsProblem !== null) {
    render(req, res, frame, { view: { kind: "none" }, status: 502, read: undefined }, {});
    return;
  }
  const conduit = frame.conduit;
  const datasetId = frame.datasetId;
  if (frame.switchProblem !== null || datasetId === null || conduit === undefined) {
    refused(req, res, frame);
    return;
  }
  if (fields["action"] === "make-live" && onGovuk(req)) {
    await makeLivePost(req, res, frame, fields);
    return;
  }
  if (fields["action"] === "revert" && onGovuk(req)) {
    await revertPost(req, res, frame, fields);
    return;
  }
  if (fields["action"] === "add-list" && onGovuk(req)) {
    await addListPost(req, res, frame, fields);
    return;
  }
  if (fields["action"] === "list-rows" && onGovuk(req)) {
    await listRowsPost(req, res, frame, fields);
    return;
  }
  if (fields["action"] === "add-entity-type" && onGovuk(req)) {
    await addEntityPost(req, res, frame, fields, conduit, datasetId);
    return;
  }
  if (fields["action"] === "add-link-type" && onGovuk(req)) {
    await addLinkPost(req, res, frame, fields, conduit, datasetId);
    return;
  }
  if (fields["action"] === "save-starting-point" && onGovuk(req)) {
    // The starting point's tick boxes (batch 1, slice 15): each ticked pack at its pin, or at the version the deployment carries;
    // then the save it always was, with the same version, revision and the draft's own types and lists.
    const ticked = ([] as unknown[]).concat((req.body as { packs?: unknown } | undefined)?.packs ?? []).filter((p): p is string => typeof p === "string");
    const [current, ontology] = await Promise.all([ask(conduit, { path: modelPath(datasetId) }), readOntology(conduit)]);
    if (outcomeOf(current) === "refused") {
      refused(req, res, frame);
      return;
    }
    const pins = (outcomeOf(current) === "ok" ? readModel(current?.json) : undefined)?.draft?.packs ?? {};
    if (ontology === null) {
      await finish(req, res, frame, { status: 502, problem: PANEL_WORDS.ontologyUnread });
      return;
    }
    const chosen = packsTicked(ticked, pins, ontology);
    if ("problem" in chosen) {
      await finish(req, res, frame, { status: 422, problem: chosen.problem });
      return;
    }
    for (const pack of PACK_FIELDS) fields[pack.field] = chosen.packs[pack.name] === undefined ? "" : String(chosen.packs[pack.name]);
    fields["action"] = "save";
  }
  const action = ACTIONS.find((a) => a === fields["action"]) as Action | undefined;
  if (action === undefined) {
    await finish(req, res, frame, { status: 400, problem: MODEL_WORDS.notUnderstood });
    return;
  }

  if (action === "open") {
    const reply = await ask(conduit, { method: "POST", path: draftPath(datasetId) });
    const outcome = outcomeOf(reply);
    if (outcome === "ok") {
      const made = (reply?.json as { version?: unknown } | undefined)?.version;
      await finish(req, res, frame, { notice: typeof made === "number" ? MODEL_WORDS.opened(made) : "" });
    } else if (outcome === "refused") refused(req, res, frame);
    else if (outcome === "ended") await finish(req, res, frame, { status: 401, problem: refusalWords(401, undefined, "") });
    else if (outcome === "conflict") await finish(req, res, frame, { status: 409, problem: storeWords(409, reply?.json, "The draft") });
    else if (outcome === "other") await finish(req, res, frame, { status: reply?.status ?? 400, problem: MODEL_WORDS.refusedWith("The draft", reply?.status ?? 400) });
    else await finish(req, res, frame, { status: 502, problem: MODEL_WORDS.openFailed });
    return;
  }

  // Both the others carry the version and the revision the person's copy was read at: a form that does not is not one the page made.
  const expected = versionOf(fields["expected_version"]);
  const revision = revisionOf(fields["expected_revision"]);
  if (expected === undefined || revision === undefined) {
    await finish(req, res, frame, { status: 400, problem: MODEL_WORDS.notUnderstood });
    return;
  }

  if (action === "discard") {
    const reply = await ask(conduit, { method: "DELETE", path: draftPath(datasetId), query: { expected_version: expected, expected_revision: revision } });
    const outcome = outcomeOf(reply);
    if (outcome === "ok") await finish(req, res, frame, { notice: MODEL_WORDS.discarded });
    else if (outcome === "refused") refused(req, res, frame);
    else if (outcome === "ended") await finish(req, res, frame, { status: 401, problem: refusalWords(401, undefined, "") });
    else if (outcome === "conflict") await finish(req, res, frame, { status: 409, problem: conflictWords("discarded", expected, revision, reply?.json) });
    else if (outcome === "other") await finish(req, res, frame, { status: reply?.status ?? 400, problem: MODEL_WORDS.refusedWith("The draft", reply?.status ?? 400) });
    else await finish(req, res, frame, { status: 502, problem: MODEL_WORDS.discardFailed });
    return;
  }

  // ---- save: the packs as typed, the draft's own types and lists as the Conduit has them, and the person's version
  const typed = typedPins(fields);
  const given = packsFrom(typed);
  if ("problem" in given) {
    await finish(req, res, frame, { status: 422, problem: given.problem, typed });
    return;
  }
  const current = await ask(conduit, { path: modelPath(datasetId) });
  const before = outcomeOf(current);
  if (before === "refused") {
    refused(req, res, frame);
    return;
  }
  const read = before === "ok" ? readModel(current?.json) : undefined;
  if (read === undefined) {
    await finish(req, res, frame, { status: 502, problem: MODEL_WORDS.saveFailed, typed });
    return;
  }
  // No draft now is the most out-of-date copy there is: the save is sent all the same, the Conduit refuses it (there is no draft
  // to save into), and the page says the copy was out of date and keeps what was typed. The page decides nothing for the Conduit.
  const reply = await ask(conduit, {
    method: "PUT",
    path: draftPath(datasetId),
    json: {
      packs: given.packs,
      extensions: read.draft?.extensions ?? [],
      reference_lists: read.draft?.reference_lists ?? [],
      expected_version: expected,
      expected_revision: revision,
    },
  });
  const outcome = outcomeOf(reply);
  if (outcome === "ok") {
    const saved = (reply?.json as { version?: unknown } | undefined)?.version;
    await finish(req, res, frame, { notice: MODEL_WORDS.saved(typeof saved === "number" ? saved : expected) });
  } else if (outcome === "refused") refused(req, res, frame);
  else if (outcome === "ended") await finish(req, res, frame, { status: 401, problem: refusalWords(401, undefined, ""), typed });
  else if (outcome === "conflict") await finish(req, res, frame, { status: 409, problem: conflictWords("saved", expected, revision, reply?.json), typed });
  else if (outcome === "other") await finish(req, res, frame, { status: reply?.status ?? 400, problem: MODEL_WORDS.refusedWith("The draft", reply?.status ?? 400), typed });
  else await finish(req, res, frame, { status: 502, problem: MODEL_WORDS.saveFailed, typed });
}

/**
 * Adds an entity type to the draft (batch 1, slice 1): the draft read again as the person, the type checked at its fields, then the
 * draft saved with it, the version and revision the person's copy was read at, and the rest of the draft as the Conduit has it. The
 * page decides nothing for the Conduit: what it refuses is said in its words, and what was typed stays in the form.
 */
async function addEntityPost(req: Request, res: Response, frame: Frame, fields: Record<string, string>, conduit: Conduit, datasetId: string): Promise<void> {
  const typed = typedEntity(fields);
  const kept = typeFormView(typed, []);
  const expected = versionOf(fields["expected_version"]);
  const revision = revisionOf(fields["expected_revision"]);
  if (expected === undefined || revision === undefined) {
    await finish(req, res, frame, { status: 400, problem: MODEL_WORDS.notUnderstood, addType: kept });
    return;
  }
  const current = await ask(conduit, { path: modelPath(datasetId) });
  const before = outcomeOf(current);
  if (before === "refused") {
    refused(req, res, frame);
    return;
  }
  const read = before === "ok" ? readModel(current?.json) : undefined;
  if (read === undefined) {
    await finish(req, res, frame, { status: 502, problem: MODEL_WORDS.saveFailed, addType: kept });
    return;
  }
  if (read.draft === null) {
    await finish(req, res, frame, { status: 409, problem: conflictWords("saved", expected, revision, undefined), addType: kept });
    return;
  }
  const made = entityExtension(typed, read.draft);
  if ("errors" in made) {
    await finish(req, res, frame, { status: 422, addType: typeFormView(typed, made.errors) });
    return;
  }
  const reply = await ask(conduit, {
    method: "PUT",
    path: draftPath(datasetId),
    json: {
      packs: read.draft.packs,
      extensions: [...read.draft.extensions, made.extension],
      reference_lists: read.draft.reference_lists,
      expected_version: expected,
      expected_revision: revision,
    },
  });
  const outcome = outcomeOf(reply);
  if (outcome === "ok") {
    const saved = (reply?.json as { version?: unknown } | undefined)?.version;
    await finish(req, res, frame, { notice: TYPE_WORDS.added(made.extension.name, typeof saved === "number" ? saved : expected) });
  } else if (outcome === "refused") refused(req, res, frame);
  else if (outcome === "ended") await finish(req, res, frame, { status: 401, problem: refusalWords(401, undefined, ""), addType: kept });
  else if (outcome === "conflict") await finish(req, res, frame, { status: 409, problem: conflictWords("saved", expected, revision, reply?.json), addType: kept });
  else if (outcome === "other") await finish(req, res, frame, { status: reply?.status ?? 400, problem: MODEL_WORDS.refusedWith("The draft", reply?.status ?? 400), addType: kept });
  else await finish(req, res, frame, { status: 502, problem: MODEL_WORDS.saveFailed, addType: kept });
}

/**
 * Adds a link type, with its two ends, to the draft (batch 1, slice 1; ruling R9): as an entity type is added. The ends are checked
 * by the store (an end that is no entity type of the deployment or the draft is refused in its words); the page checks only that
 * each field was given and that the name is not already in the draft.
 */
async function addLinkPost(req: Request, res: Response, frame: Frame, fields: Record<string, string>, conduit: Conduit, datasetId: string): Promise<void> {
  const typed = typedLink(fields);
  const kept = typeFormView(typed, []);
  const expected = versionOf(fields["expected_version"]);
  const revision = revisionOf(fields["expected_revision"]);
  if (expected === undefined || revision === undefined) {
    await finish(req, res, frame, { status: 400, problem: MODEL_WORDS.notUnderstood, addLink: kept });
    return;
  }
  const current = await ask(conduit, { path: modelPath(datasetId) });
  const before = outcomeOf(current);
  if (before === "refused") {
    refused(req, res, frame);
    return;
  }
  const read = before === "ok" ? readModel(current?.json) : undefined;
  if (read === undefined) {
    await finish(req, res, frame, { status: 502, problem: MODEL_WORDS.saveFailed, addLink: kept });
    return;
  }
  if (read.draft === null) {
    await finish(req, res, frame, { status: 409, problem: conflictWords("saved", expected, revision, undefined), addLink: kept });
    return;
  }
  const made = linkExtension(typed, read.draft);
  if ("errors" in made) {
    await finish(req, res, frame, { status: 422, addLink: typeFormView(typed, made.errors) });
    return;
  }
  const reply = await ask(conduit, {
    method: "PUT",
    path: draftPath(datasetId),
    json: { packs: read.draft.packs, extensions: [...read.draft.extensions, made.extension], reference_lists: read.draft.reference_lists, expected_version: expected, expected_revision: revision },
  });
  const outcome = outcomeOf(reply);
  if (outcome === "ok") {
    const saved = (reply?.json as { version?: unknown } | undefined)?.version;
    const link = made.extension as { name: string; from_type?: string; to_type?: string };
    await finish(req, res, frame, { notice: LINK_WORDS.added(link.name, String(link.from_type), String(link.to_type), typeof saved === "number" ? saved : expected) });
  } else if (outcome === "refused") refused(req, res, frame);
  else if (outcome === "ended") await finish(req, res, frame, { status: 401, problem: refusalWords(401, undefined, ""), addLink: kept });
  else if (outcome === "conflict") await finish(req, res, frame, { status: 409, problem: conflictWords("saved", expected, revision, reply?.json), addLink: kept });
  else if (outcome === "other") await finish(req, res, frame, { status: reply?.status ?? 400, problem: MODEL_WORDS.refusedWith("The draft", reply?.status ?? 400), addLink: kept });
  else await finish(req, res, frame, { status: 502, problem: MODEL_WORDS.saveFailed, addLink: kept });
}

export const studioModel: PageModule = {
  id: "studio-model-text",
  path: "/studio/model",
  methods: ["GET", "POST"],
  // Both trees (slice GS1): one handler, so one set of reads, writes and refusals; each tree draws `studio/model` itself.
  trees: ["govuk"],
  place: { area: "studio", id: "model" },
  handler: async (req, res) => {
    if (req.method === "POST") await modelPost(req, res);
    else await modelGet(req, res);
  },
};
