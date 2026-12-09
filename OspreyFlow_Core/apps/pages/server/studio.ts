/**
 * The Ingest Studio's frame and its Releases screen, as server-rendered pages of the Default tree (slice IS5a; ADR-152
 * decisions 5, 7 and 12; ADR-140 Amendment 9 decision 4). The routes, and the view models their templates draw:
 *
 *   GET  /studio?dataset=<dataset>            the frame: the dataset switch, the readiness strip, the Needs-you reminder, the places
 *   GET  /studio/releases?dataset=<dataset>   the frame with Releases in it: export (a GET form), its files and each file's download
 *   POST /studio/releases                     the import's steps, each a form: `upload` (the folder, multipart), `check`, `import`
 *
 * Load data is keyed by the dataset, never a case (owner's ruling R102; FC14; ADR-140 Amendment 25 draft, decision 2): the datasets
 * offered are the person's unit's (`GET /v1/datasets`), a page names one with `?dataset=` (a form, with its `dataset` field), and
 * every pipeline read and write goes through the dataset's own twin route (`/v1/datasets/{id}/ingest/…`). A dataset not in the
 * unit's list is said in one set of words, the same for another unit's and one that does not exist, and nothing of it is asked.
 *
 * Every read and write is made as the person (`conduit.ts`: their bearer, the Conduit's own address) and the Conduit
 * authorises each (rules 3 and 4). The page's checks of a right are words, and they are made again on every POST so that a
 * person without the right gets the words and no data. A refusal says the same for a dataset that is not the person's and a
 * right they do not hold. The release folder is held between steps by `staging.ts` and nowhere else: never rendered into a
 * page or its data block, never in a URL, a cookie or a log line.
 */
import type { Request, Response } from "express";
import { showAccess } from "./datasetAccess.js";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { formKind } from "./csrf.js";
import type { PageModule, Places } from "./pages.js";
import type { SessionStore } from "./sessionStore.js";
import { MAX_FOLDER_BYTES, MAX_FOLDER_FILES, StagedTooLarge, heldBy } from "./staging.js";
import type { Held, Staged } from "./staging.js";
import { LOAD_DATA_NAV_WORDS, loadDataNav, stepStatuses } from "./views/loadDataNav.js";
import type { DrawnNav, StepFacts } from "./views/loadDataNav.js";
import { UploadRefusal, drainBody, readUploadForm } from "./upload.js";
import type { UploadedForm } from "./upload.js";
import {
  NEEDS_YOU_WORDS,
  PLACES,
  RELEASE_WORDS,
  STUDIO_WORDS,
  bundlePath,
  downloadName,
  isDeployed,
  placeHref,
  planView,
  refusalWords,
  releaseName,
  rightName,
  seededInWords,
  stripItems,
  stripRows,
  stateLine,
  pageHeading,
  whyNot,
  studioHomeHref,
  unitDatasets,
} from "./views/studioWords.js";
import type { Pipeline, Plan, PlanView, Run, Source, StudioPlace } from "./views/studioWords.js";
import { domainModelOf, typesMapped } from "./views/datasetMapDrawing.js";
import type { DomainModel, DrawnPipeline } from "./views/datasetMapDrawing.js";

interface Studio {
  forward: ForwardSettings | undefined;
  store: SessionStore;
  clock: () => number;
  log: (message: string) => void;
  bodyStallMs: number;
}

const studioOf = (req: Request): Studio => req.app.locals["studio"] as Studio;

/** The Studio places the pages of this app's tree name, by id, with each page's path (slice F1; `createApp` keeps them). */
const placesOfApp = (req: Request): ReadonlyMap<string, string> =>
  (req.app.locals["places"] as Places | undefined)?.studio ?? new Map<string, string>();

/** The path of the page with this FUNCTIONS id in this app's tree, or `undefined` when the tree has no such page (slice IS2d). */
export const pagePathOf = (req: Request, id: string): string | undefined =>
  (req.app.locals["pagePathsById"] as ReadonlyMap<string, string> | undefined)?.get(id);

/** A query or form value that is one string, else undefined: an array or an object is not what a page's own form sends. */
export function one(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

const MAX_ID_CHARS = 200;

// -------------------------------------------------------------------------------------------------- what is read

interface NeedsYou {
  proposals: { dataset_id: string; to_decide: number }[];
}

/** Everything the frame draws, read as the person. */
export interface Frame {
  path: string;
  /** Load data's strip and side navigation (FE9), from the pages this tree serves; null with no dataset open. */
  nav: DrawnNav | null;
  place: StudioPlace | "frame" | "dataset-map";
  conduit: Conduit | undefined;
  /** The words for a list of the unit's datasets that could not be read (or for a session that has ended); null when it was read. */
  datasetsProblem: string | null;
  /** The unit's datasets (`GET /v1/datasets`), the open one `selected`. */
  datasets: { id: string; name: string; selected: boolean }[];
  /** The dataset Load data is open on: one of `datasets`, or null (none asked on a POST, none in the list, or one refused). */
  datasetId: string | null;
  datasetName: string;
  switchProblem: string | null;
  openingNote: string | null;
  rights: ReadonlySet<string> | null;
  roles: string[] | null;
  /** The person's own principal id (`GET /v1/me`), which a draft's creator is compared with to say whether the forms are theirs to use; null when it could not be read (the Conduit decides all the same). */
  meId: string | null;
  proposed: number;
  needsUnread: boolean;
  strip: string[] | null;
  /**
   * The dataset's registered sources as the strip's own read answered them (slice DM1): their names by their files, for the dataset
   * map's drawing to name each file it draws; `null` when the read was refused or failed. No page reads the sources twice.
   */
  sourceNames: ReadonlyMap<string, string> | null;
  /** The pipelines read that did not work: a refusal says it is refused (a note, not an alert: it is the person's rights, not a fault), a failing Conduit says to try again (an alert); null when read. */
  pipelinesProblem: { words: string; refused: boolean } | null;
  /**
   * What the Conduit answered for the dataset's pipelines (the registry), kept for a page that draws them (the dataset map, slice
   * IS3): its status, and its list when it was read (200 and a list). `null` until the strip has been read.
   */
  registry: { status: number; list: Pipeline[] | undefined } | null;
  /**
   * Each deployed pipeline's runs as the strip read them, kept for the Runs place (slice IS5d1), so that no page reads them twice: by
   * recipe id, the Conduit's status and its list when it was read (200 and a list). `null` until the strip has been read.
   */
  runsByPipeline: Record<string, { status: number; list: unknown[] | undefined }> | null;
  tabs: { id: string; label: string; href: string; current: boolean }[];
  reminder: { text: string; tip: string; href: string } | null;
  /**
   * The dataset's domain model as its own ontology answered it (batch 1, slice 14: the state line's "n of m types mapped"), read
   * once for a holder of Edit pipelines and taken by the dataset map; `null` for a read that did not work, absent when not asked.
   */
  domainModel?: DomainModel | null;
  /** How many of the model's types the dataset's pipelines the person sees write, of how many; absent when not counted. */
  typesMapped?: { mapped: number; of: number };
  /**
   * The dataset's domain model (`GET /v1/datasets/{id}/model`) as the strip's own read answered it, on a GET, for the Model page to
   * take rather than read it twice (R102: the strip reads it for the live model's packs); absent when not read, or on a POST.
   */
  modelRead?: { status: number; json: unknown };
  /**
   * R208 (B5 (a)): the demo seed's loads on record (`GET /v1/datasets/{id}/loads`, every page), for a holder of Edit pipelines: how
   * many, the last one's time, and the last one's own counts (never summed: a seed run into a second case writes the same items
   * again, the review's S5), `null` where the Conduit withheld them (the review's S1); `null` when none is on record, absent when not
   * read (no right, or a read that failed: never said as none).
   */
  seeded?: { times: number; lastAt: string; last: { items: number; links: number } | null } | null;
  /** R208 item 4 (SF6): what the frame read that says where steps 1 to 3 stand. */
  stepFacts?: StepFacts;
}

/** A read the page makes, or `undefined` when it did not work: a failed read is never an empty answer (rule 2), the caller says so. */
async function read(conduit: Conduit, path: string, query?: Record<string, string>): Promise<unknown> {
  try {
    const reply = await conduit({ path, ...(query ? { query } : {}) });
    return reply.status === 200 ? reply.json : undefined;
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/**
 * A read whose refusal is told apart from a failure: `status` is the Conduit's answer (0 when it could not be reached), `json`
 * its body when it was 200. A 4xx is the Conduit saying no, which no retry changes; anything else is a failing service.
 */
async function readWithStatus(conduit: Conduit, path: string): Promise<{ status: number; json: unknown }> {
  try {
    const reply = await conduit({ path });
    return { status: reply.status, json: reply.status === 200 ? reply.json : undefined };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return { status: 0, json: undefined };
    throw error;
  }
}

const refused = (status: number): boolean => status >= 400 && status < 500;

const asList = (value: unknown): unknown[] | undefined => (Array.isArray(value) ? value : undefined);

function needsOf(value: unknown): NeedsYou | undefined {
  const body = value as { proposals?: unknown; promotions_overdue?: unknown } | undefined;
  if (!body || !Array.isArray(body.proposals) || !Array.isArray(body.promotions_overdue)) return undefined;
  return { proposals: body.proposals as NeedsYou["proposals"] };
}

/** Says the Studio cannot be shown, in words, with no answer from the Conduit in it. */
function unavailable(res: Response, status = 503): void {
  res.status(status).render("error", {
    title: "The Studio is not available",
    message: "The Studio cannot reach the service just now. Nothing has changed. Try again in a few minutes.",
  });
}

/**
 * Reads what the frame draws for the dataset a page names (`dataset`: its `?dataset=`, or a form's `dataset` field). Returns the
 * frame, or `"sent"` when it has already answered (the service being unreachable is a page of words). A GET that names no dataset
 * opens on the first of the unit's; a POST that names none opens on none, so that nothing is written to a dataset the form did not
 * name. A dataset not in the unit's list is refused in words (`switchProblem`), and nothing of it is read.
 */
export async function loadFrame(
  req: Request,
  res: Response,
  options: { path: string; place: Frame["place"]; dataset: string | undefined; opening?: string },
): Promise<Frame | "sent"> {
  const st = studioOf(req);
  const auth = req.session.auth;
  if (!auth || !st.forward) {
    unavailable(res);
    return "sent";
  }
  const asked = options.dataset !== undefined && options.dataset !== "" ? options.dataset : null;
  const empty: Frame = {
    path: options.path,
    place: options.place,
    conduit: undefined,
    datasetsProblem: null,
    datasets: [],
    datasetId: null,
    datasetName: "this dataset",
    switchProblem: null,
    openingNote: null,
    rights: null,
    roles: null,
    meId: null,
    proposed: 0,
    needsUnread: false,
    strip: null,
    sourceNames: null,
    pipelinesProblem: null,
    registry: null,
    runsByPipeline: null,
    tabs: [],
    reminder: null,
    nav: null,
  };
  // A form that names no dataset is refused by its page with nothing read: a POST never opens on one it did not name.
  if (asked === null && req.method !== "GET") return empty;
  let conduit: Conduit;
  try {
    conduit = await conduitFor(st.forward, auth, st.log);
  } catch (error) {
    // The provider would not renew the token and the session is ended: the app answers with the sign-in redirect (`app.ts`).
    if (error instanceof SessionEnded) throw error;
    st.log("pages: studio: the person's access could not be prepared (502)");
    unavailable(res, 502);
    return "sent";
  }
  const [datasetsReply, rightsRaw, meRaw, needsRaw] = await Promise.all([
    conduit({ path: v1("datasets") }).catch((error: unknown) => {
      if (error instanceof ConduitUnreachable) return undefined;
      throw error;
    }),
    // (the datasets are read for their status too: an ended session is said as one, not as an unreadable list)
    read(conduit, v1("me", "rights")),
    read(conduit, v1("me")),
    read(conduit, v1("me", "needs-you")),
  ]);
  const listed = datasetsReply?.status === 200 ? unitDatasets(datasetsReply.json) : undefined;
  const rightsList = asList((rightsRaw as { rights?: unknown } | undefined)?.rights);
  const rights = rightsList ? new Set(rightsList.filter((r): r is string => typeof r === "string")) : null;
  const rolesList = asList((meRaw as { roles?: unknown } | undefined)?.roles);
  const roles = rolesList ? rolesList.filter((r): r is string => typeof r === "string") : null;
  const meId = typeof (meRaw as { id?: unknown } | undefined)?.id === "string" ? (meRaw as { id: string }).id : null;
  const needs = needsOf(needsRaw);
  const frame: Frame = {
    ...empty,
    conduit,
    rights,
    roles,
    meId,
    needsUnread: needs === undefined,
    datasetsProblem: listed !== undefined ? null : datasetsReply?.status === 401 ? refusalWords(401, undefined, "") : STUDIO_WORDS.datasetsUnreadable,
  };
  if (listed !== undefined) {
    // The dataset asked for, when it is one of the unit's; else the words, the same for another unit's and one that does not exist,
    // and none is open. With none asked, a GET opens on the first; a POST names its dataset or opens on none.
    if (asked !== null) {
      const found = asked.length <= MAX_ID_CHARS ? listed.find((d) => d.id === asked) : undefined;
      if (found === undefined) frame.switchProblem = STUDIO_WORDS.switchRefused;
      else frame.datasetId = found.id;
    } else if (req.method === "GET") {
      frame.datasetId = listed[0]?.id ?? null;
    }
    frame.datasets = listed.map((d) => ({ ...d, selected: d.id === frame.datasetId }));
    frame.datasetName = frame.datasets.find((d) => d.id === frame.datasetId)?.name ?? "this dataset";
    if (frame.switchProblem !== null) {
      // Every Load data page, GET or POST, answers a dataset not the unit's with the frame alone: the words, the switch of the
      // unit's datasets, nothing read or sent of it, and one status (rule 3: another unit's is answered as one that does not exist).
      res.status(404).render("studio/index", context(req, frame, { title: STUDIO_WORDS.place }));
      return "sent";
    }
  }
  // What the proposals count is the Conduit's, for this dataset only: never a total, never another dataset's.
  frame.proposed = needs?.proposals.find((p) => p.dataset_id === frame.datasetId)?.to_decide ?? 0;
  if (options.opening === "model" && asked !== null && asked === frame.datasetId) {
    frame.openingNote = STUDIO_WORDS.needsYouCame(frame.proposed, frame.datasetName);
  }
  const datasetId = frame.datasetId;
  if (datasetId === null) return frame;
  await readStrip(frame, conduit, datasetId, req.method === "GET");
  frame.nav = loadDataNav(
    (req.app.locals["pagePathsById"] as ReadonlyMap<string, string> | undefined) ?? new Map<string, string>(),
    datasetId,
    options.path,
    // The open view of the page, where a leaf names one (the Model page's reference lists).
    one(req.query["view"]),
  );
  // R208 item 4 (SF6): each step's status, in words, from what the strip read.
  if (frame.stepFacts) {
    const statuses = stepStatuses(frame.stepFacts);
    frame.nav.steps = frame.nav.steps.map((step, i) => ({ ...step, ...(statuses[i] ? { status: statuses[i] } : {}) }));
  }
  // Each tab's path is the page that is the place in this tree (slice F1: said on the page's module, read once by `createApp`),
  // from the page list alone: it asks the Conduit nothing, and is the same for everyone.
  const placePaths = placesOfApp(req);
  frame.tabs = PLACES.map((place) => ({
    id: place.id,
    label: place.id === "model" && frame.proposed > 0 ? `${place.label} · ${frame.proposed} proposed` : place.label,
    href: placeHref(placePaths.get(place.id), datasetId),
    current: place.id === frame.place,
    // Model asks the workspace to open on it only while Model is not a page of this tree.
  }));
  const model = PLACES[0];
  if (frame.proposed > 0 && frame.place !== "model" && model) {
    // The proposed link types are decided on their own page where this tree has it (the GOV.UK tree since slice IS2d); elsewhere in the
    // workspace's Model tab, which the reminder asks to open on Model (owner's ruling, 20 November: the Needs-you jump is rebuilt).
    const proposals = pagePathOf(req, "studio-model-proposals");
    frame.reminder = {
      text: NEEDS_YOU_WORDS.reminder(frame.proposed),
      tip: NEEDS_YOU_WORDS.reminderTip,
      href: proposals === undefined ? studioHomeHref(datasetId) : `${proposals}?dataset=${encodeURIComponent(datasetId)}`,
    };
  }
  return frame;
}

/**
 * The readiness strip's reads: the dataset's pipelines, each deployed one's runs, the dataset's registered sources, and its live
 * model's packs (the model item: they were the case's, and Load data reads no case), each through the dataset's own routes.
 */
async function readStrip(frame: Frame, conduit: Conduit, datasetId: string, keepModel: boolean): Promise<void> {
  // A read the person's own rights say the Conduit will refuse is not made (the F1 look of 2 December, finding 4: every Studio page
  // asked an analyst's pipelines of the Conduit, which refused each time). Rights not read: the read is made, and the Conduit decides.
  const may = (right: string): boolean => frame.rights === null || frame.rights.has(right);
  const notAsked = { status: 403, json: undefined };
  const [registryReply, sourcesReply, modelReply, packsReply] = await Promise.all([
    may("edit_pipelines") ? readWithStatus(conduit, v1("datasets", datasetId, "ingest", "recipe-registry")) : Promise.resolve(notAsked),
    may("add_ingest_files") ? readWithStatus(conduit, v1("datasets", datasetId, "sources")) : Promise.resolve(notAsked),
    // The model's types, for the state line's count (batch 1, slice 14): asked only where the map's own right is held.
    may("edit_pipelines") ? readWithStatus(conduit, v1("datasets", datasetId, "ontology")) : Promise.resolve(undefined),
    // The live model's packs, for the model item, where the model's own right is held (none is asked of a person without it).
    may("edit_target_model") ? readWithStatus(conduit, v1("datasets", datasetId, "model")) : Promise.resolve(notAsked),
  ]);
  if (modelReply !== undefined) frame.domainModel = modelReply.status === 200 ? domainModelOf(modelReply.json) : null;
  if (keepModel && packsReply.status !== 0 && packsReply !== notAsked) frame.modelRead = packsReply;
  const registry = asList(registryReply.json) as Pipeline[] | undefined;
  frame.registry = { status: registryReply.status, list: registry };
  const sources = (asList(sourcesReply.json) as Source[] | undefined) ?? "unreadable";
  if (sourcesReply.status === 200 && Array.isArray(sources)) {
    const names = new Map<string, string>();
    for (const s of sources as { location?: unknown; name?: unknown }[]) {
      if (typeof s.location === "string" && typeof s.name === "string" && s.name !== "") names.set(s.location, s.name);
    }
    frame.sourceNames = names;
  }
  const runs: Record<string, Run[]> = {};
  const runsByPipeline: Record<string, { status: number; list: unknown[] | undefined }> = {};
  let runsUnread = false;
  let pipelines: Pipeline[] | "unreadable" = "unreadable";
  if (registry !== undefined) {
    pipelines = registry.filter((p) => p.status !== "superseded");
    const deployed = pipelines.filter(isDeployed);
    await Promise.all(
      deployed.map(async (p) => {
        const answered = await readWithStatus(conduit, v1("datasets", datasetId, "ingest", "recipes", String(p.recipe_id), "runs"));
        const found = asList(answered.json);
        runsByPipeline[String(p.recipe_id)] = { status: answered.status, list: found };
        // A pipeline whose runs the person may not read, or that could not be read, is not shown as never run.
        if (found !== undefined) runs[String(p.recipe_id)] = found as Run[];
        else runsUnread = true;
      }),
    );
  }
  // A refusal (the person lacks Edit pipelines, or the dataset is not theirs) is said as one and never as "try again";
  // only a failing Conduit says to try again.
  frame.pipelinesProblem =
    pipelines !== "unreadable"
      ? null
      : !may("edit_pipelines")
        ? { words: STUDIO_WORDS.readNeeds("Reading the pipelines", rightName("edit_pipelines")), refused: true }
        : refused(registryReply.status)
        ? { words: refusalWords(registryReply.status, undefined, "Reading the pipelines"), refused: true }
        : { words: STUDIO_WORDS.pipelinesUnreadable, refused: false };
  frame.runsByPipeline = runsByPipeline;
  frame.strip = stripItems({ packs: livePacks(packsReply), pipelines, sources, runs, runsUnread });
  // R208 (B5 (a)): the demo seed's loads, read where the loads' own right is held (`edit_pipelines`), every page of them.
  if (may("edit_pipelines")) {
    const seeds = await readSeedLoads(conduit, datasetId);
    if (seeds !== undefined) frame.seeded = seeds;
  }
  const packs = livePacks(packsReply);
  frame.stepFacts = {
    modelLive: packs === undefined ? null : packs.length > 0,
    deployed: pipelines === "unreadable" ? null : pipelines.filter(isDeployed).length,
    runs: pipelines === "unreadable" || runsUnread ? null : Object.values(runs).reduce((n, list) => n + list.length, 0),
    seeded: frame.seeded === undefined ? null : frame.seeded !== null,
  };
  if (frame.domainModel && pipelines !== "unreadable") {
    frame.typesMapped = typesMapped(pipelines.filter((p) => p.dataset_id === datasetId) as DrawnPipeline[], frame.domainModel);
  }
}

/**
 * R208 (B5 (a)): the dataset's loads the demo seed wrote, every page of `GET /v1/datasets/{id}/loads` (rule 2: a seed load past the
 * first page is not dropped): how many, and the last one's time and own counts, never summed (the review's S5: a seed run into a second
 * case writes the same items again); its counts `null` where the Conduit withheld them for this reader (the review's S1: a marking the
 * seed wrote at that the reader may not view). `null` when none is on record, `undefined` when any page could not be read (said as
 * nothing).
 */
async function readSeedLoads(conduit: Conduit, datasetId: string): Promise<Frame["seeded"]> {
  let before: string | null = null;
  const seeds: { started_at: string; counts: { items: number; links: number } | null }[] = [];
  for (;;) {
    const page = (await read(conduit, v1("datasets", datasetId, "loads"), before === null ? undefined : { before })) as
      | { loads?: unknown; next_before?: unknown }
      | undefined;
    if (page === undefined || !Array.isArray(page.loads)) return undefined;
    for (const line of page.loads as { started_at?: unknown; seed?: { items?: unknown; links?: unknown; withheld?: unknown } | null }[]) {
      const seed = line.seed;
      if (!seed || typeof line.started_at !== "string") continue;
      // Counts only as the Conduit gave them: withheld, or not two numbers, is no count (never 0).
      const shown = seed.withheld !== true && typeof seed.items === "number" && typeof seed.links === "number";
      seeds.push({ started_at: line.started_at, counts: shown ? { items: seed.items as number, links: seed.links as number } : null });
    }
    if (typeof page.next_before !== "string") break;
    before = page.next_before;
  }
  if (seeds.length === 0) return null;
  const last = seeds.reduce((a, b) => (b.started_at > a.started_at ? b : a));
  return { times: seeds.length, lastAt: last.started_at, last: last.counts };
}

/** The live model's packs as `GET /v1/datasets/{id}/model` answered them: none when no model is live yet (the POLE core alone). */
function livePacks(reply: { status: number; json: unknown }): string[] | undefined {
  if (reply.status !== 200) return undefined;
  const body = reply.json as { live?: unknown } | undefined;
  if (typeof body !== "object" || body === null || !("live" in body)) return undefined;
  if (body.live === null) return [];
  const packs = (body.live as { packs?: unknown } | undefined)?.packs;
  return typeof packs === "object" && packs !== null && !Array.isArray(packs) ? Object.keys(packs) : undefined;
}

// ------------------------------------------------------------------------------------------------- the templates

/** What every Studio template draws: the frame's parts, and the anti-forgery token for its forms. */
export function context(req: Request, frame: Frame, extra: Record<string, unknown>): Record<string, unknown> {
  return {
    page: "studio",
    csrfToken: req.session.auth?.csrfToken,
    words: STUDIO_WORDS,
    navWords: LOAD_DATA_NAV_WORDS,
    // The frame's heading names the place and the dataset (batch 1, slice 14; the design's row 2), and one line says where it stands.
    studioHeading: pageHeading(extra["title"]),
    // The bar's second crumb (FE9): "Load data › {dataset}", the dataset open (`places.ts`, `whereFor`).
    datasetName: frame.datasetId !== null && frame.datasetsProblem === null ? frame.datasetName : undefined,
    stateLine: frame.strip === null ? null : stateLine(frame.strip, frame.typesMapped),
    // R208 (B5 (a)): the demo seed's load in words, beside the state line; nothing when it was not read.
    seededLine: frame.seeded ? seededInWords(frame.seeded) : null,
    needsWords: NEEDS_YOU_WORDS,
    release: RELEASE_WORDS,
    // The GOV.UK tree draws the strip as a summary list (slice GS0); the Default tree's list reads `f.strip` as it is.
    stripRows,
    // Whether a Studio place is a page of this app's tree (slice F1's places): a GOV.UK page links to a place only when it is (GS2's DM10).
    placeOnPage: (id: string): boolean => placesOfApp(req).has(id),
    // The address of another page of this tree on the same dataset, or null where the tree has no such page (slice IS2d's links in).
    pageHref: (id: string): string | null => {
      const found = pagePathOf(req, id);
      return found === undefined || frame.datasetId === null ? null : `${found}?dataset=${encodeURIComponent(frame.datasetId)}`;
    },
    f: frame,
    help: {
      rolesRead: frame.roles !== null,
      roles: frame.roles ?? [],
      rights: frame.rights === null ? null : [...frame.rights].sort().map(rightName),
    },
    ...extra,
  };
}

// --------------------------------------------------------------------------------------------------- the frame page

export const studioFrame: PageModule = {
  id: "studio-frame",
  path: "/studio",
  methods: ["GET"],
  // Both trees (slice GS0): one handler, so one set of reads and refusals; each tree draws `studio/index` with its own templates.
  trees: ["govuk"],
  handler: async (req, res) => {
    const frame = await loadFrame(req, res, {
      path: "/studio",
      place: "frame",
      dataset: one(req.query["dataset"]),
      ...(one(req.query["opening"]) === undefined ? {} : { opening: one(req.query["opening"]) as string }),
    });
    if (frame === "sent") return;
    // R125: Who can work on this dataset, a view of this page (`&view=access`), the leaf of This dataset.
    if (one(req.query["view"]) === "access") {
      await showAccess(req, res, frame);
      return;
    }
    res.render("studio/index", context(req, frame, { title: STUDIO_WORDS.place }));
  },
};

// -------------------------------------------------------------------------------------------------- the Releases page

/** What the Releases template draws beyond the frame. */
interface ReleaseView {
  name: string;
  version: string;
  mayExport: boolean;
  mayImport: boolean;
  whyExport: string | null;
  whyImport: string | null;
  exported: { count: number; files: { path: string; href: string; download: string }[]; cli: string } | null;
  problem: string | null;
  staged: { count: number } | null;
  check: { view: PlanView; clean: boolean; replacesOwn: boolean; confirmed: boolean } | null;
  /** Whether Import is offered: the held folder's last check was clean. */
  clean: boolean;
  written: PlanView | null;
  /** The held folder's token, for the steps' forms (a hidden field: never an address). */
  token: string | null;
}

const EXPORT_NEEDS = ["edit_target_model", "publish_pipelines"] as const;
const IMPORT_NEEDS = ["edit_target_model", "edit_pipelines"] as const;

function releaseView(frame: Frame, over: Partial<ReleaseView> = {}): ReleaseView {
  const has = (needs: readonly string[]): boolean => frame.rights === null || needs.every((right) => frame.rights?.has(right));
  return {
    name: releaseName(frame.datasetName),
    version: "1",
    mayExport: has(EXPORT_NEEDS),
    mayImport: has(IMPORT_NEEDS),
    whyExport: whyNot(frame.rights, EXPORT_NEEDS),
    whyImport: whyNot(frame.rights, IMPORT_NEEDS),
    exported: null,
    problem: null,
    staged: null,
    check: null,
    clean: false,
    written: null,
    token: null,
    ...over,
  };
}

function renderReleases(req: Request, res: Response, frame: Frame, view: ReleaseView, status = 200): void {
  res.status(status).render("studio/releases", context(req, frame, { title: `${STUDIO_WORDS.place} · Releases`, rel: view, refusal: view.problem }));
}

/** The export, asked of the Conduit as the person: its files, or the words for why not. */
async function askExport(
  conduit: Conduit,
  datasetId: string,
  name: string,
  version: string,
): Promise<{ files: Record<string, string> } | { problem: string }> {
  try {
    const reply = await conduit({ path: v1("datasets", datasetId, "release"), query: { name, version } });
    // The Conduit no longer says how many pipelines were left out (the security batch's S9): the page says the same words whatever.
    const body = reply.json as { files?: unknown } | undefined;
    if (reply.status === 200 && body && typeof body.files === "object" && body.files !== null) {
      const files = body.files as Record<string, unknown>;
      if (Object.values(files).every((text) => typeof text === "string")) {
        return { files: files as Record<string, string> };
      }
    }
    return { problem: refusalWords(reply.status === 200 ? 502 : reply.status, reply.json, "The export") };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return { problem: refusalWords(502, undefined, "The export") };
    throw error;
  }
}

async function releasesGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: "/studio/releases",
    place: "releases",
    dataset: one(req.query["dataset"]),
  });
  if (frame === "sent") return;
  if (frame.datasetId === null || frame.conduit === undefined) {
    renderReleases(req, res, frame, releaseView(frame));
    return;
  }
  const datasetId = frame.datasetId;
  const name = (one(req.query["name"]) ?? releaseName(frame.datasetName)).trim();
  const version = (one(req.query["version"]) ?? "1").trim();
  const view = releaseView(frame, { name, version });
  const download = one(req.query["download"]);
  const asked = download !== undefined || one(req.query["export"]) === "1";
  if (!asked) {
    renderReleases(req, res, frame, view);
    return;
  }
  // The right is checked in words before the Conduit is asked, so that a person without it is not sent to a refusal; the
  // Conduit refuses all the same.
  if (!view.mayExport) {
    renderReleases(req, res, frame, view, 403);
    return;
  }
  const answer = await askExport(frame.conduit, datasetId, name, version);
  if ("problem" in answer) {
    renderReleases(req, res, frame, { ...view, problem: answer.problem }, download === undefined ? 200 : 404);
    return;
  }
  if (download !== undefined) {
    // The file is asked of the Conduit again, never kept: a name the release does not hold is not served.
    const text = Object.hasOwn(answer.files, download) ? answer.files[download] : undefined;
    if (text === undefined) {
      renderReleases(req, res, frame, { ...view, problem: RELEASE_WORDS.notInRelease }, 404);
      return;
    }
    res.status(200);
    res.set("Content-Type", "application/yaml; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="${downloadName(download)}"`);
    res.send(text);
    return;
  }
  const query = (path: string): string =>
    `/studio/releases?${new URLSearchParams({ dataset: datasetId, name, version, download: path }).toString()}`;
  const paths = Object.keys(answer.files);
  renderReleases(req, res, frame, {
    ...view,
    exported: {
      count: paths.length,
      files: paths.map((path) => ({ path, href: query(path), download: downloadName(path) })),
      cli: RELEASE_WORDS.cliHint(datasetId, name, version),
    },
  });
}

/** Whether the held folder's last check was clean, and what the page says about it. */
function stagedView(token: string, folder: Staged): Partial<ReleaseView> {
  return {
    token,
    staged: { count: Object.keys(folder.files).length },
    clean: folder.check?.clean === true,
  };
}

function checkView(plan: Plan, folder: Staged): ReleaseView["check"] {
  return {
    view: planView(plan, plan.dry_run ?? true),
    clean: (plan.refused ?? []).length === 0,
    replacesOwn: plan.replaces_own_draft === true,
    confirmed: folder.check?.confirmed === true,
  };
}

/** The import route, as the Conduit takes it: the whole folder as JSON, a dry run or not, a confirmed version or none. */
async function askImport(
  conduit: Conduit,
  datasetId: string,
  files: Record<string, string>,
  dryRun: boolean,
  replaceVersion: number | null,
): Promise<{ plan: Plan } | { problem: string }> {
  try {
    const reply = await conduit({
      method: "POST",
      path: v1("datasets", datasetId, "release", "import"),
      query: { dry_run: dryRun, ...(replaceVersion === null ? {} : { replace_own_draft: replaceVersion }) },
      json: { files },
    });
    const body = reply.json as Plan | undefined;
    // A refusal at the plan comes back as a plan too (422), with `refused` in words.
    if ((reply.status === 200 || reply.status === 422) && body && Array.isArray(body.refused)) return { plan: body };
    return { problem: refusalWords(reply.status === 200 ? 502 : reply.status, reply.json, "The import") };
  } catch (error) {
    if (error instanceof ConduitUnreachable) return { problem: refusalWords(502, undefined, "The import") };
    throw error;
  }
}

async function releasesPost(req: Request, res: Response): Promise<void> {
  const st = studioOf(req);
  const auth = req.session.auth;
  if (!auth) {
    unavailable(res);
    return;
  }
  const held = heldBy(st.store, req.session, st.clock);
  const multipart = formKind(req.headers["content-type"]) === "multipart";
  let form: UploadedForm | undefined;
  let fields: Record<string, string>;
  // The frame read before the folder's first byte (so a person without the right is refused with it unread), if it was.
  const early: { frame?: Frame | "sent" } = {};

  const gate = (frame: Frame): string | null => {
    if (frame.datasetId === null) return RELEASE_WORDS.noDataset;
    return releaseView(frame).mayImport ? null : RELEASE_WORDS.noImport;
  };

  const frameFor = (dataset: string | undefined): Promise<Frame | "sent"> =>
    loadFrame(req, res, { path: "/studio/releases", place: "releases", dataset });

  if (multipart) {
    try {
      form = await readUploadForm(req, {
        auth,
        maxBytes: MAX_FOLDER_BYTES,
        maxFiles: MAX_FOLDER_FILES,
        stallMs: st.bodyStallMs,
        tooLarge: RELEASE_WORDS.tooLarge,
        tooMany: RELEASE_WORDS.tooMany,
        // Before a byte of the folder is taken in: a person without the right is refused, with their folder unread.
        beforeFiles: async (found) => {
          early.frame = await frameFor(found["dataset"]);
          if (early.frame === "sent") throw new UploadRefusal(403, RELEASE_WORDS.noImport);
          const why = gate(early.frame);
          if (why !== null) throw new UploadRefusal(403, why);
        },
      });
    } catch (error) {
      if (!(error instanceof UploadRefusal)) throw error;
      drainBody(req);
      if (error.token) {
        // The anti-forgery check: the page for a refused request, with none of the form in it.
        res.status(403).render("error", {
          title: "Request not carried out",
          message: "This request could not be checked, so it was not carried out. Go back, reload the page and try again.",
        });
        return;
      }
      if (early.frame === "sent") return;
      const frame = early.frame ?? (await frameFor(undefined));
      if (frame === "sent") return;
      renderReleases(req, res, frame, releaseView(frame, { problem: error.words }), error.status);
      return;
    }
    fields = form.fields;
  } else {
    const body: unknown = req.body;
    fields = {};
    if (typeof body === "object" && body !== null) {
      for (const [key, value] of Object.entries(body as Record<string, unknown>)) if (typeof value === "string") fields[key] = value;
    }
  }

  const frame = early.frame ?? (await frameFor(fields["dataset"]));
  if (frame === "sent") return;
  const closed = gate(frame);
  if (closed !== null) {
    renderReleases(req, res, frame, releaseView(frame, { problem: closed }), frame.datasetId === null ? 422 : 403);
    return;
  }
  const datasetId = frame.datasetId as string;
  const conduit = frame.conduit as Conduit;
  const base = releaseView(frame);

  // ---- the folder sent as a form: read, its paths made, held for the check
  if (form !== undefined) {
    const named = form.files.filter((file) => file.filename !== "");
    if (named.length === 0) {
      renderReleases(req, res, frame, base);
      return;
    }
    const files: Record<string, string> = {};
    for (const file of named) {
      const path = bundlePath(file.filename);
      if (path === null) {
        renderReleases(req, res, frame, { ...base, problem: RELEASE_WORDS.badName }, 422);
        return;
      }
      files[path] = file.data.toString("utf8");
    }
    const folder: Staged = { v: 1, subject: auth.subject, datasetId, files };
    let token: string;
    try {
      token = await held.put(folder);
    } catch (error) {
      if (!(error instanceof StagedTooLarge)) throw error;
      const said = notHeld(error);
      renderReleases(req, res, frame, { ...base, problem: said.words }, said.status);
      return;
    }
    renderReleases(req, res, frame, { ...base, ...stagedView(token, folder) });
    return;
  }

  // ---- the steps after it: a form with the held folder's token
  const action = fields["action"];
  if (action !== "check" && action !== "import" && action !== "replace") {
    renderReleases(req, res, frame, { ...base, problem: "That request was not understood." }, 400);
    return;
  }
  const token = fields["staged"] ?? "";
  const folder = await held.get(token);
  // A folder held for another dataset is not this page's to use.
  if (folder === null || folder.datasetId !== datasetId) {
    renderReleases(req, res, frame, { ...base, problem: RELEASE_WORDS.gone }, 410);
    return;
  }
  // "replace" is the replace form's own button: a check, with the importer's confirmation given by pressing it.
  await continueSteps({
    req,
    res,
    frame,
    conduit,
    held,
    token,
    folder,
    base,
    action: action === "import" ? "import" : "check",
    replace: action === "replace" || fields["replace"] === "1",
  });
}

/** A folder that cannot be held, in words: a folder over what is held is said as large; a session with under a second left, as ending. */
function notHeld(error: StagedTooLarge): { words: string; status: number } {
  const ending = error.reason === "session";
  return { words: ending ? RELEASE_WORDS.sessionEnding : RELEASE_WORDS.tooLarge, status: ending ? 503 : 413 };
}

/** Writes the folder's last check down; false, with the page already sent in words, when it cannot be held (a session about to end). */
async function saveChecked(input: { req: Request; res: Response; frame: Frame; held: Held; token: string; folder: Staged; base: ReleaseView }): Promise<boolean> {
  try {
    await input.held.save(input.token, input.folder);
    return true;
  } catch (error) {
    if (!(error instanceof StagedTooLarge)) throw error;
    const said = notHeld(error);
    renderReleases(input.req, input.res, input.frame, { ...input.base, problem: said.words }, said.status);
    return false;
  }
}

async function continueSteps(input: {
  req: Request;
  res: Response;
  frame: Frame;
  conduit: Conduit;
  held: Held;
  token: string;
  folder: Staged;
  base: ReleaseView;
  action: "check" | "import";
  replace: boolean;
}): Promise<void> {
  const { req, res, frame, conduit, held, token, folder, base, action } = input;
  const datasetId = frame.datasetId as string;
  const shown = (over: Partial<ReleaseView>): ReleaseView => ({ ...base, ...stagedView(token, folder), ...over });

  if (action === "check") {
    // What is confirmed is the importer's own tick, with the version the last check named: never a number the form sent.
    const confirmed = input.replace;
    const version = confirmed ? (folder.check?.ownDraftVersion ?? null) : null;
    const answer = await askImport(conduit, datasetId, folder.files, true, version);
    if ("problem" in answer) {
      renderReleases(req, res, frame, shown({ problem: answer.problem }));
      return;
    }
    folder.check = { clean: (answer.plan.refused ?? []).length === 0, ownDraftVersion: answer.plan.own_draft_version ?? null, confirmed };
    if (!(await saveChecked({ req, res, frame, held, token, folder, base }))) return;
    renderReleases(req, res, frame, shown({ check: checkView(answer.plan, folder), clean: folder.check.clean }));
    return;
  }

  // Import: only after a clean check of this folder, which the page holds and the form cannot claim.
  if (folder.check?.clean !== true) {
    renderReleases(req, res, frame, shown({ problem: RELEASE_WORDS.checkFirst }));
    return;
  }
  const confirmed = folder.check.confirmed;
  const answer = await askImport(conduit, datasetId, folder.files, false, confirmed ? folder.check.ownDraftVersion : null);
  if ("problem" in answer) {
    renderReleases(req, res, frame, shown({ problem: answer.problem }));
    return;
  }
  if ((answer.plan.refused ?? []).length > 0) {
    // A refusal at the write (a draft someone opened since the check, say) wrote nothing: it is shown as a refused check, so a
    // new check goes on from it.
    folder.check = { clean: false, ownDraftVersion: answer.plan.own_draft_version ?? null, confirmed };
    if (!(await saveChecked({ req, res, frame, held, token, folder, base }))) return;
    renderReleases(req, res, frame, shown({ check: checkView(answer.plan, folder), clean: false }));
    return;
  }
  await held.drop(token);
  renderReleases(req, res, frame, { ...base, written: planView(answer.plan, answer.plan.dry_run ?? false) });
}

export const studioReleases: PageModule = {
  id: "studio-releases",
  path: "/studio/releases",
  methods: ["GET", "POST"],
  upload: true,
  // Both trees (slice GS3): one handler, so one set of reads, writes and refusals; each tree draws `studio/releases` itself.
  trees: ["govuk"],
  place: { area: "studio", id: "releases" },
  handler: async (req, res) => {
    if (req.method === "POST") await releasesPost(req, res);
    else await releasesGet(req, res);
  },
};
