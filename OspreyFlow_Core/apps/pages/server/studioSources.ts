/**
 * The Studio's Sources place, as a page of the GOV.UK tree (slices IS5b1 and IS5b2; ADR-140 decision 7 and Amendments 4 and 13;
 * ADR-110 Amendment 13; ADR-152 decisions 6, 7 and 12; FUNCTIONS row `studio-sources`; scenario SN). The route, and what it draws:
 *
 *   GET  /studio/sources?dataset=<dataset>                         the dataset's registered sources, as a GOV.UK table (IS5b1)
 *   GET  /studio/sources?dataset=<dataset>&source=<id>             one source: governance, default marking, profile, lineage (IS5b2)
 *   POST /studio/sources                                     the refresh, by form: `dataset`, `source`, `action` (read, pause or
 *                                                            resume) and, to pause, `reason`
 *   GET  /studio/sources?dataset=<dataset>&source=<id>&edit=…      its governance or its default marking as a form (IS5b3,
 *                                                            `sourceGovernance.ts`), posted with `action` governance or
 *                                                            default-marking
 *   GET  /studio/sources?dataset=<dataset>&register=1&step=…       registering a source, a step at a time (IS5b4,
 *                                                            `sourceRegister.ts`), registered by posting `action` register
 *   GET  /studio/sources?dataset=<dataset>&register=files          the files loaded but not registered, registered in one step
 *                                                            (batch 1, slice 7b, `sourceRegisterFiles.ts`), by posting `action`
 *                                                            register-files
 *
 * In the Studio's frame, with Sources as the open place. Every read and write is made as the person (`conduit.ts`) and the Conduit
 * authorises each (rules 3 and 4): the right (to add ingest files, or to schedule pipelines for the pause), the dataset's gate, the
 * Source author role and the source itself. A refusal by any of them is one sentence (`refusalWords`), alike for each, with nothing
 * of a source drawn and never the right or the role the Conduit named. A refresh form is always posted, never skipped on a guess of
 * the person's rights, and sends exactly what the route takes: nothing for a read or a resume, `{reason}` or nothing for a pause; never
 * the anti-forgery token or the case. Its outcome is said once in a banner held in the session for the source's next view, never in the
 * address. A read that failed, or an answer the page cannot read whole, is said in words and never drawn in part or as none (rule 2).
 *
 * One module for the list, a source's page and registering one, because a tree may not give one FUNCTIONS id to two pages. The list
 * links to *Register a source* and, under React's heading, to the case's add-a-file form (GG3e's, `/cases/document?dataset=…&add=1`).
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import {
  SOURCE_PAGE_WORDS,
  fullMarkingOf,
  onDate,
  readLineage,
  readProfile,
  readSource,
  refreshInWords,
  statusWords,
} from "./views/sourcePageWords.js";
import type { LineageRow, ProfileView, SourceDetail } from "./views/sourcePageWords.js";
import { SOURCES_WORDS, basisOf, fileOf, markingOf, readSources } from "./views/studioSourcesWords.js";
import { refusalWords, whyNot } from "./views/studioWords.js";
import { editPost, showEdit } from "./sourceGovernance.js";
import type { EditWhat } from "./sourceGovernance.js";
import { GOVERNANCE_WORDS } from "./views/sourceGovernanceWords.js";
import { registerPost, showStep } from "./sourceRegister.js";
import { filesPost, showFiles, takeRegisteredBanner, unregisteredFor } from "./sourceRegisterFiles.js";
import type { Unregistered } from "./sourceRegisterFiles.js";
import { REGISTER_FILES_WORDS } from "./views/sourceRegisterFilesWords.js";
import { SOURCE_LEAF_VIEWS, SOURCE_LEAF_WORDS, emptyWords, findingOf, kindOf, looksLike } from "./views/sourceLeavesWords.js";
import type { SourceLeafView } from "./views/sourceLeavesWords.js";
import { REGISTER_WORDS, STEPS, answersFrom } from "./views/sourceRegisterWords.js";
import type { Step } from "./views/sourceRegisterWords.js";

declare module "express-session" {
  interface SessionData {
    /** A refresh just carried out: the source's page says so once, at its next view of that source (slice IS5b2). */
    sourceChanged?: { datasetId: string; sourceId: string; words: string };
  }
}

const PATH = "/studio/sources";
const MAX_ID_CHARS = 200;
const MAX_REASON_CHARS = 500;
const READ_NEEDS = ["add_ingest_files"] as const;
const SCHEDULE_NEEDS = ["schedule_pipelines"] as const;

type Action = "read" | "pause" | "resume";

interface ListView {
  kind: "none" | "refused" | "unreadable" | "list";
  problem: string | null;
  rows: { name: string; href: string; cells: string[] }[];
  /** Register a source's first step (slice IS5b4). */
  registerHref?: string;
  /**
   * The add-a-file form, which is a case's Documents page (`/cases/document?dataset=…&add=1`): Load data is keyed by the dataset and
   * reads no case (R102, FC14), so it is not linked from here until that form has a dataset of its own to add to.
   */
  addFilesHref?: string;
  /** The dataset's screening lists, their own page (slice IS5c1). */
  listsHref?: string;
  /** Connect, for a new pipeline draft from a file (slice IS5f1). */
  connectHref?: string;
  /** The files loaded but not registered, offered in one step (batch 1, slice 7b); null when there is nothing to say. */
  unregistered?: Unregistered | null;
  /** The files just registered in one step, said once. */
  banner?: string | null;
}

interface SourceView {
  kind: "refused" | "unreadable" | "source";
  problem: string | null;
  /** The field the problem is about, for the error summary's link. */
  problemHref: string | null;
  banner: string | null;
  back: string;
  source: SourceDetail | null;
  governance: [string, string][];
  defaultLine: string;
  profile: ProfileView | null;
  profileLine: string | null;
  lineage: { label: string; cells: string[] }[] | null;
  pipelinesHref: string;
  /** The pause's reason as typed, kept when the form is drawn again. */
  reason: string;
  whyRead: string | null;
  whySchedule: string | null;
  /** The governance's and the default marking's edits (slice IS5b3). */
  editGovernance: string;
  editDefault: string;
}

const listHref = (datasetId: string): string => `${PATH}?dataset=${encodeURIComponent(datasetId)}`;
const sourceHref = (datasetId: string, sourceId: string): string => `${PATH}?${new URLSearchParams({ dataset: datasetId, source: sourceId }).toString()}`;
const plainId = (value: string | undefined): string | null =>
  value !== undefined && value !== "" && value.length <= MAX_ID_CHARS && /^[A-Za-z0-9._:-]+$/.test(value) && !/^\.+$/.test(value) ? value : null;

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** The status of a refusal by the right, the gate, the role or the source (401, 403 or 404); null for any other answer. */
const refusedStatus = (reply: Reply | undefined): number | null =>
  reply?.status === 401 || reply?.status === 403 || reply?.status === 404 ? reply.status : null;

// ------------------------------------------------------------------------------------------------------ the list (IS5b1)

function renderList(req: Request, res: Response, frame: Frame, view: ListView, status = 200): void {
  res.status(status).render("studio/sources", context(req, frame, { title: SOURCES_WORDS.title, sv: view, sw: SOURCES_WORDS, rw: REGISTER_WORDS, fw: REGISTER_FILES_WORDS }));
}

async function showList(req: Request, res: Response, frame: Frame): Promise<void> {
  if (frame.datasetId === null || frame.conduit === undefined) {
    // No case, or a case that loads into no dataset: nothing is read.
    renderList(req, res, frame, { kind: "none", problem: null, rows: [] });
    return;
  }
  const reply = await ask(frame.conduit, { path: v1("datasets", frame.datasetId, "sources") });
  const refused = refusedStatus(reply);
  if (refused !== null) {
    renderList(req, res, frame, { kind: "refused", problem: refusalWords(refused, undefined, SOURCES_WORDS.refusedWhat), rows: [] }, refused);
    return;
  }
  const list = reply?.status === 200 ? readSources(reply.json) : undefined;
  if (list === undefined) {
    renderList(req, res, frame, { kind: "unreadable", problem: SOURCES_WORDS.unreadable, rows: [] }, 502);
    return;
  }
  const datasetId = frame.datasetId;
  const unregistered = await unregisteredFor(frame, list.map((s) => s.location));
  renderList(req, res, frame, {
    kind: "list",
    unregistered,
    banner: takeRegisteredBanner(req, frame.datasetId),
    problem: null,
    rows: list.map((s) => ({ name: s.name, href: sourceHref(datasetId, s.id), cells: [fileOf(s.location), markingOf(s), basisOf(s), String(s.version), refreshCell(s.refresh)] })),
    registerHref: `${PATH}?${new URLSearchParams({ dataset: datasetId, register: "1", step: "connection" }).toString()}`,
    listsHref: `/studio/screening-lists?${new URLSearchParams({ dataset: datasetId }).toString()}`,
    connectHref: `/studio/connect?${new URLSearchParams({ dataset: datasetId }).toString()}`,
  });
}

// ------------------------------------------------------------------------------------------- one source's page (IS5b2)

function renderSource(req: Request, res: Response, frame: Frame, view: SourceView, status = 200): void {
  res
    .status(status)
    .render("studio/source", context(req, frame, { title: SOURCE_PAGE_WORDS.title, pv: view, pw: SOURCE_PAGE_WORDS, sw: SOURCES_WORDS, gw: GOVERNANCE_WORDS }));
}

function bareSource(frame: Frame, kind: SourceView["kind"], problem: string | null): SourceView {
  return {
    kind,
    problem,
    problemHref: null,
    banner: null,
    back: listHref(frame.datasetId ?? ""),
    source: null,
    governance: [],
    defaultLine: "",
    profile: null,
    profileLine: null,
    lineage: null,
    pipelinesHref: "",
    reason: "",
    whyRead: null,
    whySchedule: null,
    editGovernance: "",
    editDefault: "",
  };
}

function governanceOf(s: SourceDetail): [string, string][] {
  const k = SOURCE_PAGE_WORDS.keys;
  const rows: [string, string][] = [
    [k.marking, fullMarkingOf(s)],
    [k.basis, basisOf(s)],
    [k.refresh, refreshInWords(s.refresh)],
  ];
  if (s.refresh.trigger === "watch") {
    rows.push([k.runsAs, s.refresh.owner ?? SOURCE_PAGE_WORDS.nobodyRunsAs]);
    rows.push([k.state, s.refresh.paused ? SOURCE_PAGE_WORDS.paused(s.refresh.paused_reason) : SOURCE_PAGE_WORDS.running]);
  }
  return rows;
}

function defaultLineOf(s: SourceDetail): string {
  if (s.default_marking === null || s.default_marking === "") return SOURCE_PAGE_WORDS.noDefault;
  const on = s.default_marking_set_at === null ? null : onDate(s.default_marking_set_at);
  return SOURCE_PAGE_WORDS.declared(s.default_marking, s.default_marking_set_by, on);
}

const lineageOf = (rows: LineageRow[]): SourceView["lineage"] => rows.map((l) => ({ label: l.label, cells: [String(l.version), statusWords(l.status)] }));

/** A source's refresh in a word or two, for the table (batch 1, slice 7): by hand, watched for a file, or paused and why. */
function refreshCell(refresh: { trigger?: unknown; pattern?: unknown; paused?: unknown; paused_reason?: unknown } | undefined): string {
  if (refresh === undefined || refresh.trigger !== "watch") return SOURCES_WORDS.refreshByHand;
  if (refresh.paused === true) return SOURCES_WORDS.refreshPaused(typeof refresh.paused_reason === "string" ? refresh.paused_reason : null);
  return SOURCES_WORDS.refreshWatched(typeof refresh.pattern === "string" ? refresh.pattern : "");
}

/**
 * Reads the source, its profile and its lineage (three reads, side by side) and draws the page. A refusal of any of them is the one
 * sentence; a source that cannot be read is said and nothing of it drawn; a profile or a lineage that cannot be read is said in its
 * own place, never as none.
 */
async function showSource(
  req: Request,
  res: Response,
  frame: Frame,
  sourceId: string | null,
  over: { problem?: string | null; problemHref?: string | null; reason?: string; status?: number } = {},
): Promise<void> {
  if (frame.datasetId === null || frame.conduit === undefined) {
    renderList(req, res, frame, { kind: "none", problem: null, rows: [] });
    return;
  }
  const refusedWords = refusalWords(404, undefined, SOURCES_WORDS.refusedWhat);
  if (sourceId === null) {
    // An id the page cannot use is a source that is not there: the same sentence as the Conduit's for one.
    renderSource(req, res, frame, bareSource(frame, "refused", refusedWords), 404);
    return;
  }
  const base = v1("datasets", frame.datasetId, "sources", sourceId);
  const [sourceReply, profileReply, lineageReply] = await Promise.all([
    ask(frame.conduit, { path: base }),
    ask(frame.conduit, { path: `${base}/profile` }),
    ask(frame.conduit, { path: `${base}/lineage` }),
  ]);
  const refused = [sourceReply, profileReply, lineageReply].map(refusedStatus).find((status) => status !== null);
  if (refused !== undefined && refused !== null) {
    renderSource(req, res, frame, bareSource(frame, "refused", refusalWords(refused, undefined, SOURCES_WORDS.refusedWhat)), refused);
    return;
  }
  const s = sourceReply?.status === 200 ? readSource(sourceReply.json) : undefined;
  if (s === undefined) {
    renderSource(req, res, frame, bareSource(frame, "unreadable", SOURCE_PAGE_WORDS.unreadableSource), 502);
    return;
  }
  const profile = profileReply?.status === 200 ? (readProfile(profileReply.json) ?? null) : null;
  const lineage = lineageReply?.status === 200 ? readLineage(lineageReply.json) : undefined;
  // The banner is the session's, once, and only for the source it was said of.
  const held = req.session.sourceChanged;
  if (held !== undefined) delete req.session.sourceChanged;
  const banner = held !== undefined && held.datasetId === frame.datasetId && held.sourceId === s.id ? held.words : null;
  renderSource(
    req,
    res,
    frame,
    {
      kind: "source",
      problem: over.problem ?? null,
      problemHref: over.problemHref ?? null,
      banner,
      back: listHref(frame.datasetId),
      source: s,
      governance: governanceOf(s),
      defaultLine: defaultLineOf(s),
      profile,
      profileLine: profile === null ? null : SOURCE_PAGE_WORDS.profileLine(profile),
      lineage: lineage === undefined ? null : lineageOf(lineage),
      // The Pipelines place: its page in this tree where there is one, else the workspace's Studio (slice F1's tabs).
      pipelinesHref: frame.tabs.find((tab) => tab.id === "pipelines")?.href ?? "",
      reason: over.reason ?? "",
      whyRead: whyNot(frame.rights, READ_NEEDS),
      whySchedule: whyNot(frame.rights, SCHEDULE_NEEDS),
      editGovernance: `${sourceHref(frame.datasetId, s.id)}&edit=governance`,
      editDefault: `${sourceHref(frame.datasetId, s.id)}&edit=default-marking`,
    },
    over.status ?? 200,
  );
}

// ------------------------------------------------------------------------------------------- R125's Sources leaves

const leafHref = (datasetId: string, view: SourceLeafView | "markings", sourceId?: string): string =>
  `${PATH}?${new URLSearchParams({ dataset: datasetId, ...(sourceId === undefined ? {} : { source: sourceId }), view }).toString()}`;

function renderLeaf(req: Request, res: Response, frame: Frame, view: SourceLeafView, lv: Record<string, unknown>, status = 200): void {
  const title = view === "settings" ? SOURCE_LEAF_WORDS.settingsTitle : view === "profile" ? SOURCE_LEAF_WORDS.profileTitle : SOURCE_LEAF_WORDS.markingsTitle;
  res.status(status).render("studio/source-leaf", context(req, frame, { title, lv, leafWords: SOURCE_LEAF_WORDS }));
}

/** A leaf opened with no source: the dataset's sources, each a link to the same view. One read, the list's; nothing of a source. */
async function showChooser(req: Request, res: Response, frame: Frame, view: SourceLeafView): Promise<void> {
  if (frame.datasetId === null || frame.conduit === undefined) {
    renderList(req, res, frame, { kind: "none", problem: null, rows: [] });
    return;
  }
  const reply = await ask(frame.conduit, { path: v1("datasets", frame.datasetId, "sources") });
  const refused = refusedStatus(reply);
  if (refused !== null) {
    renderSource(req, res, frame, bareSource(frame, "refused", refusalWords(refused, undefined, SOURCES_WORDS.refusedWhat)), refused);
    return;
  }
  const list = reply?.status === 200 ? readSources(reply.json) : undefined;
  const datasetId = frame.datasetId;
  renderLeaf(req, res, frame, view, {
    kind: "choose",
    problem: list === undefined ? SOURCES_WORDS.unreadable : null,
    lede: view === "settings" ? SOURCE_LEAF_WORDS.chooseSettings : view === "profile" ? SOURCE_LEAF_WORDS.chooseProfile : SOURCE_LEAF_WORDS.chooseMarkings,
    sources: (list ?? []).map((s) => ({ name: s.name, href: leafHref(datasetId, view, s.id) })),
  }, list === undefined ? 502 : 200);
}

/**
 * One source's leaf: its settings (the source and its lineage) or its profile (the source and its profile), each read as the person.
 * A refusal of any read is the source page's one sentence, with nothing of the source; a source that cannot be read is said.
 */
async function showLeaf(req: Request, res: Response, frame: Frame, sourceId: string | null, view: SourceLeafView): Promise<void> {
  if (frame.datasetId === null || frame.conduit === undefined) {
    renderList(req, res, frame, { kind: "none", problem: null, rows: [] });
    return;
  }
  if (sourceId === null) {
    renderSource(req, res, frame, bareSource(frame, "refused", refusalWords(404, undefined, SOURCES_WORDS.refusedWhat)), 404);
    return;
  }
  const base = v1("datasets", frame.datasetId, "sources", sourceId);
  const [sourceReply, moreReply] = await Promise.all([
    ask(frame.conduit, { path: base }),
    ask(frame.conduit, { path: `${base}/${view === "settings" ? "lineage" : "profile"}` }),
  ]);
  const refused = [sourceReply, moreReply].map(refusedStatus).find((status) => status !== null);
  if (refused !== undefined && refused !== null) {
    renderSource(req, res, frame, bareSource(frame, "refused", refusalWords(refused, undefined, SOURCES_WORDS.refusedWhat)), refused);
    return;
  }
  const s = sourceReply?.status === 200 ? readSource(sourceReply.json) : undefined;
  if (s === undefined) {
    renderSource(req, res, frame, bareSource(frame, "unreadable", SOURCE_PAGE_WORDS.unreadableSource), 502);
    return;
  }
  const datasetId = frame.datasetId;
  if (view === "settings") {
    const lineage = moreReply?.status === 200 ? readLineage(moreReply.json) : undefined;
    const k = SOURCE_LEAF_WORDS.keys;
    const edit = `${sourceHref(datasetId, s.id)}&edit=governance`;
    const change = (hidden: string) => ({ href: edit, text: SOURCE_LEAF_WORDS.change, hidden });
    const pipelines = lineage === undefined ? SOURCE_LEAF_WORDS.unreadableLineage : lineage.length === 0 ? SOURCE_LEAF_WORDS.noPipeline : lineage.map((l) => l.label).join(", ");
    renderLeaf(req, res, frame, view, {
      kind: "settings",
      name: s.name,
      rows: [
        { key: k.kind, value: kindOf(s) },
        { key: k.marking, value: fullMarkingOf(s), action: change(SOURCE_LEAF_WORDS.changeWhat.marking) },
        { key: k.basis, value: basisOf(s), action: change(SOURCE_LEAF_WORDS.changeWhat.basis) },
        { key: k.refreshed, value: refreshInWords(s.refresh), action: change(SOURCE_LEAF_WORDS.changeWhat.refreshed) },
        { key: k.pipelines, value: pipelines },
      ],
      profileHref: leafHref(datasetId, "profile", s.id),
      markingsHref: leafHref(datasetId, "markings", s.id),
    });
    return;
  }
  const profile = moreReply?.status === 200 ? (readProfile(moreReply.json) ?? null) : null;
  renderLeaf(req, res, frame, view, {
    kind: "profile",
    name: s.name,
    profile: profile !== null,
    readFrom: profile === null ? "" : SOURCE_LEAF_WORDS.readFrom(profile),
    columns: (profile?.columns ?? []).map((c) => ({
      name: c.name,
      looks: looksLike(c.inferred_type),
      empty: emptyWords(c.null_count, profile?.rows_sampled ?? 0),
      distinct: c.distinct_count.toLocaleString("en-GB"),
      finding: findingOf(c.null_count, profile?.rows_sampled ?? 0),
    })),
    settingsHref: leafHref(datasetId, "settings", s.id),
  });
}

// ------------------------------------------------------------------------------------------------------- the GET and POST

async function sourcesGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: PATH,
    place: "sources",
    dataset: one(req.query["dataset"]),
  });
  if (frame === "sent") return;
  if (one(req.query["register"]) === "files" && frame.datasetId !== null && frame.conduit !== undefined) {
    // The files loaded but not registered, in one form (batch 1, slice 7b).
    await showFiles(req, res, frame);
    return;
  }
  if (one(req.query["register"]) === "1") {
    // Registering a source (slice IS5b4): a step, with the answers the address carries; the dataset is always the case's.
    if (frame.datasetId === null || frame.conduit === undefined) {
      await showList(req, res, frame);
      return;
    }
    const asked = one(req.query["step"]);
    const step: Step = (STEPS as readonly string[]).includes(asked ?? "") ? (asked as Step) : "connection";
    const query: Record<string, string> = {};
    for (const [key, value] of Object.entries(req.query)) if (typeof value === "string") query[key] = value;
    await showStep(req, res, frame, step, answersFrom(query));
    return;
  }
  const asked = req.query["source"];
  // R125: a source's leaves (`&view=settings|profile`); with no source chosen, the dataset's sources to choose from.
  const leaf = one(req.query["view"]);
  if (leaf !== undefined && (SOURCE_LEAF_VIEWS as readonly string[]).includes(leaf)) {
    const chosen = plainId(one(asked));
    if (asked === undefined) await showChooser(req, res, frame, leaf as SourceLeafView);
    // The markings leaf is the source's own governance form (IS5b3): the marking and the handling code first, judged by the route;
    // a source id the page cannot use is the 404, said here and not left to a view that has no markings of its own (the review's S5).
    else if (leaf === "markings" && chosen === null) renderSource(req, res, frame, bareSource(frame, "refused", refusalWords(404, undefined, SOURCES_WORDS.refusedWhat)), 404);
    else if (leaf === "markings" && chosen !== null && frame.datasetId !== null && frame.conduit !== undefined)
      await showEdit(req, res, frame, chosen, "governance", { lede: SOURCE_LEAF_WORDS.markingsLede, leafTitle: SOURCE_LEAF_WORDS.markingsTitle });
    else await showLeaf(req, res, frame, chosen, leaf as SourceLeafView);
    return;
  }
  if (asked === undefined) {
    await showList(req, res, frame);
    return;
  }
  const editing = one(req.query["edit"]);
  const sourceId = plainId(one(asked));
  if ((editing === "governance" || editing === "default-marking") && sourceId !== null && frame.datasetId !== null && frame.conduit !== undefined) {
    await showEdit(req, res, frame, sourceId, editing as EditWhat);
    return;
  }
  await showSource(req, res, frame, sourceId);
}

function fieldsOf(req: Request): Record<string, string> {
  const fields: Record<string, string> = {};
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null) {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

const asAction = (value: string | undefined): Action | null => (value === "read" || value === "pause" || value === "resume" ? value : null);

/** A refusal's own words where the Conduit gave them: a string `detail`, or the `detail` inside a coded one (`read_refused`). */
function detailOf(json: unknown): string | null {
  const said = json as { detail?: unknown } | undefined;
  if (typeof said?.detail === "string" && said.detail.trim() !== "") return said.detail;
  const inner = said?.detail as { detail?: unknown } | undefined;
  if (typeof inner === "object" && inner !== null && typeof inner.detail === "string" && inner.detail.trim() !== "") return inner.detail;
  return null;
}

async function sourcesPost(req: Request, res: Response): Promise<void> {
  const fields = fieldsOf(req);
  const frame = await loadFrame(req, res, { path: PATH, place: "sources", dataset: fields["dataset"] });
  if (frame === "sent") return;
  if (fields["action"] === "register" && frame.datasetId !== null && frame.conduit !== undefined) {
    // Registering a source (slice IS5b4): posted whatever the page guesses, and said on the step it belongs to.
    await registerPost(req, res, frame, answersFrom(fields));
    return;
  }
  if (fields["action"] === "register-files" && frame.datasetId !== null && frame.conduit !== undefined) {
    // The files loaded but not registered, each one registration (batch 1, slice 7b): posted whatever the page guesses, and said.
    await filesPost(req, res, frame, fields);
    return;
  }
  const sourceId = plainId(fields["source"]);
  // A source's governance or default marking (slice IS5b3): posted whatever the page guesses, and said.
  if ((fields["action"] === "governance" || fields["action"] === "default-marking") && sourceId !== null && frame.datasetId !== null && frame.conduit !== undefined) {
    // R125: the markings leaf's form says so (`view=markings`), and its answer is drawn as the leaf (the leaves re-check's S1).
    const leaf = fields["action"] === "governance" && fields["view"] === "markings" ? { lede: SOURCE_LEAF_WORDS.markingsLede, leafTitle: SOURCE_LEAF_WORDS.markingsTitle } : null;
    await editPost(req, res, frame, sourceId, fields["action"], fields, leaf);
    return;
  }
  const action = asAction(fields["action"]);
  if (sourceId === null || action === null) {
    await showSource(req, res, frame, sourceId, { problem: SOURCE_PAGE_WORDS.notUnderstood, status: 400 });
    return;
  }
  const reason = (fields["reason"] ?? "").slice(0, MAX_REASON_CHARS + 1);
  // The page's own check: the reason as long as the route takes it. Nothing is sent until it is.
  if (action === "pause" && reason.trim().length > MAX_REASON_CHARS) {
    await showSource(req, res, frame, sourceId, { problem: SOURCE_PAGE_WORDS.tooLong, problemHref: "#pause-reason", reason, status: 422 });
    return;
  }
  if (frame.datasetId === null || frame.conduit === undefined) {
    await showList(req, res, frame);
    return;
  }
  const base = v1("datasets", frame.datasetId, "sources", sourceId);
  const why = reason.trim();
  const reply = await ask(
    frame.conduit,
    action === "read"
      ? { method: "POST", path: `${base}/read` }
      : action === "resume"
        ? { method: "POST", path: `${base}/refresh/resume` }
        : { method: "POST", path: `${base}/refresh/pause`, ...(why === "" ? {} : { json: { reason: why } }) },
  );
  const what = action === "read" ? SOURCE_PAGE_WORDS.readWhat : SOURCE_PAGE_WORDS.refreshWhat;
  if (reply?.status === 200) {
    const said = reply.json as { words?: unknown } | undefined;
    const words =
      action === "pause"
        ? SOURCE_PAGE_WORDS.pausedSaid
        : action === "resume"
          ? SOURCE_PAGE_WORDS.resumedSaid
          : typeof said?.words === "string" && said.words.trim() !== ""
            ? SOURCE_PAGE_WORDS.readSaid(said.words.trim())
            : SOURCE_PAGE_WORDS.readSaid("done");
    req.session.sourceChanged = { datasetId: frame.datasetId, sourceId, words };
    res.redirect(303, sourceHref(frame.datasetId, sourceId));
    return;
  }
  const detail = detailOf(reply?.json);
  if (reply?.status === 401 || reply?.status === 403 || (reply?.status === 404 && detail === "not_found")) {
    // The right, the dataset's gate, the role or the source: one sentence, and nothing of the source.
    renderSource(req, res, frame, bareSource(frame, "refused", refusalWords(reply.status, undefined, what)), reply.status);
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    // The Conduit's own refusal (a file source's read, a read over its cap, a composite or drawn dataset): its words, never "try again".
    await showSource(req, res, frame, sourceId, { problem: detail ?? refusalWords(reply.status, reply.json, what), reason, status: reply.status });
    return;
  }
  // A Conduit that failed, or an answer the page cannot read: nothing was changed, and what was typed is kept.
  await showSource(req, res, frame, sourceId, { problem: refusalWords(502, undefined, what), reason, status: 502 });
}

export const studioSources: PageModule = {
  id: "studio-sources",
  path: "/studio/sources",
  methods: ["GET", "POST"],
  // The GOV.UK tree's alone (slices IS5b1 and IS5b2; the Default twin is owed for 0.7.5).
  trees: ["govuk"],
  place: { area: "studio", id: "sources" },
  handler: async (req, res) => {
    if (req.method === "POST") await sourcesPost(req, res);
    else await sourcesGet(req, res);
  },
};
