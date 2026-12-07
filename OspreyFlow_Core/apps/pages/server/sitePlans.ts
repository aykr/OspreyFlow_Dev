/**
 * Site plans on the GOV.UK tree (slice GG5e1; ADR-152 decisions 1, 3, 5, 6, 8 and 9; FUNCTIONS row `site-plans`; scenario MP49 to MP65;
 * the owner's answers of 27 November to Q1 to Q3, each (a)):
 *
 *   GET  /cases/sites?case=<id>              the case's site plans (the amendment's `GET .../sites`, not yet applied: until it is, the
 *                                            page says the list is not available) and, for a reader holding `add_site_plans`, the upload
 *   GET  /cases/sites?case=<id>&site=<id>    one plan: its picture with its grid drawn over it as lines and the table of its four points;
 *                                            with scripts on, the map module (`modules/map/site-plan.page.ts`) draws the picture at its
 *                                            points over the basemap; for a reader holding `add_site_plans`, the points' steps, and with
 *                                            `edit_graph`, the grid (it writes the graph; ADR-112 Amendment 11)
 *   POST /cases/sites                        the upload (multipart), a point's step, or the grid (url-encoded)
 *
 * **The upload is the page's own route** (Q1 (a); the forwarder still refuses a multipart post to `.../sites`). `readUploadForm` checks the
 * anti-forgery token as the form's first part; then, before any byte of the file is read, the person's rights are read
 * (`GET /v1/me/rights`) and a reader without `add_site_plans` is refused; the file is held under the page's own 50 MB cap for a plan (ADR-010
 * Amendment 3); then the server half sends one multipart post to `POST /v1/investigations/{case}/sites`, with `label`, `marking`, `page`
 * and `image`, and answers a `303` to step 4 for a plan placed from its own coordinates, else step 3. The marking (ADR-010 Amendment 2, slice SE9j) is one of the deployment's classifications, read from
 * `GET /v1/handling-scheme` and chosen by the person; the Conduit judges it against their clearance and the case's ceiling.
 *
 * Every call goes as the person (`conduit.ts`), and the Conduit authorises each (rules 3 and 4): a site behind the case's level and
 * `investigate`; a change behind `add_site_plans` (the grid, `edit_graph`) and the Editor level. The forms are offered only when the
 * rights hold those rights; the Conduit refuses anyone else all the same. A site of another unit, of another case, or none, is the page of a path nothing serves, with
 * none of the Conduit's words. The page keeps nothing between renders, and shows a site by its label, never its id.
 *
 * It is the GOV.UK tree's alone.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { formKind } from "./csrf.js";
import type { PageModule } from "./pages.js";
import { UploadRefusal, drainBody, readUploadForm } from "./upload.js";
import type { UploadedForm } from "./upload.js";
import { basemapOf } from "./views/caseMapWords.js";
import { caseGraphHref } from "./views/casesWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { CORNERS, SITE_WORDS, bearingOf, bearingSentence, carriedOf, gridLines, gridSizeOf, pixelOf, readSite, simplePlan, turnOf, whereOf } from "./views/sitePlansWords.js";
import type { PointRecord, SiteRead } from "./views/sitePlansWords.js";
import { refusalWords } from "./views/studioWords.js";
import { SITE_ADD_WORDS, SITE_LIST_WORDS } from "./views/batch6SitesWords.js";
import { rightName } from "./views/helpWords.js";
import { checkHref, chooseMap, pagesHref, cornersPlaced, drawCheck, drawChoose, drawNaming, drawPin, drawSites, namingProblem, pairsOf, picked, pinHref, refusalProblem, sendCorners, siteLinesOf, sitesHref, typedPointsOf } from "./mapsAndSites.js";
import type { Field, Typed } from "./mapsAndSites.js";
import type { MapRefs } from "./mapsAndSites.js";
import { fitOf } from "./siteFit.js";
import { ADD_WORDS, MAPS_WORDS } from "./views/mapsAndSitesWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
  bodyStallMs?: number;
}

declare module "express-session" {
  interface SessionData {
    /** What a site plan's change did, said once on its page (slice GG5e1). */
    siteSaid?: { caseId: string; siteId: string; said: string };
  }
}

const PATH = "/cases/sites";
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const siteHref = (caseId: string, siteId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}&site=${encodeURIComponent(siteId)}`;
const listHref = (caseId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}`;
/** ADR-010 Amendment 3 decision 3: the page's own cap for a site's plan, the Conduit's `MAX_PLAN_BYTES`. */
const PLAN_MAX_BYTES = 50 * 1024 * 1024;

/** The Conduit's refusals of a plan (`geo.site_plan_file.PlanRefused`), each said at step 2's field in its own words. */
const PLAN_REFUSALS = new Set(["plan_too_large", "not_a_plan", "no_such_page", "unreadable_pdf", "tiff_too_large", "image_too_large", "tiff_not_drawable"]);

/** Why the Conduit could not place a plan (`not_placed_why`), kept for the step 3 it opens and said there once (SITE-STEP2 review S4): in
 * the session, never the address, so no link can make the page say words the Conduit did not. */
declare module "express-session" {
  interface SessionData {
    siteNotPlaced?: { site: string; why: string };
  }
}

/** The Conduit's reason for `siteId`, taken from the session as step 3 is drawn: said once, and only on that site's step 3. */
function notPlacedWhy(req: Request, siteId: string): string {
  const kept = req.session.siteNotPlaced;
  if (kept === undefined || kept.site !== siteId) return ADD_WORDS.notPlaced;
  delete req.session.siteNotPlaced;
  return ADD_WORDS.notPlacedBecause(kept.why);
}

const imageHref = (caseId: string, siteId: string): string => v1("investigations", caseId, "sites", siteId, "image");

class Ended extends Error {}
class Unreadable extends Error {}

function context(title: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title, page: "site-plans", words: SITE_WORDS, corners: CORNERS, view, ...extra };
}

async function conduitOf(req: Request): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return undefined;
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return undefined;
  }
}

async function ask(conduit: Conduit, call: Call): Promise<Reply> {
  try {
    const reply = await conduit(call);
    if (reply.status === 401) throw new Ended();
    return reply;
  } catch (error) {
    if (error instanceof ConduitUnreachable) throw new Unreadable();
    throw error;
  }
}

/** The person's rights, as the Conduit says them; none when they cannot be read. */
async function rightsHeld(conduit: Conduit): Promise<string[]> {
  const reply = await ask(conduit, { path: v1("me", "rights") });
  const rights = reply.status === 200 ? (reply.json as Record<string, unknown> | undefined)?.["rights"] : undefined;
  return Array.isArray(rights) ? rights.filter((r): r is string => typeof r === "string") : [];
}

/** ADR-112 Amendment 11: a site plan is added and pinned with Add site plans; its grid, which writes the graph, with Edit graph. */
async function mayEdit(conduit: Conduit): Promise<boolean> {
  return (await rightsHeld(conduit)).includes("add_site_plans");
}

/** The deployment's classifications, lowest first, for the upload's marking (ADR-010 Amendment 2); `undefined` if they cannot be read. */
/** Whether the person holds the Editor level (or Author) on the case, from their own case list (batch 7, batch 6's review W3). */
async function isEditorOf(conduit: Conduit, caseId: string): Promise<boolean> {
  const listed = await ask(conduit, { path: v1("investigations") });
  if (listed.status !== 200 || !Array.isArray(listed.json)) return false;
  return (listed.json as Record<string, unknown>[]).some((row) => row["id"] === caseId && (row["level"] === "editor" || row["level"] === "author"));
}

async function markingsOf(conduit: Conduit): Promise<string[] | undefined> {
  const reply = await ask(conduit, { path: v1("handling-scheme") });
  const list = reply.status === 200 ? (reply.json as Record<string, unknown> | undefined)?.["classification"] : undefined;
  return Array.isArray(list) && list.length > 0 && list.every((m) => typeof m === "string" && m !== "") ? (list as string[]) : undefined;
}

function failedPage(res: Response, caseId: string, status: number, words: string = SITE_WORDS.changeFailed): void {
  res.status(status).render("site-plans", context(words, { kind: "failed", says: words, toCase: caseGraphHref(caseId) }));
}

function endedPage(res: Response): void {
  res.status(401).render("site-plans", context(SITE_WORDS.changeFailed, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
}

// ------------------------------------------------------------------------------------------------ the list

/**
 * The list (0.7.5 batch 6, slice S1), read from the A11 route's answer, `[{ id, label, marking, calibrated, grid_drawn }]`, strictly: a
 * row of any other shape is not a plan, and the list could not be read. Until the route exists the Conduit answers 405 and the page
 * says so, with what the person can do. A refusal for want of a right names the right (REQ-044); one for the case (403 for its level,
 * 404) stays the page of a path nothing serves.
 */
async function drawList(req: Request, res: Response, conduit: Conduit, caseId: string): Promise<void> {
  const edit = await mayEdit(conduit);
  const reply = await ask(conduit, { path: v1("investigations", caseId, "sites") });
  const right = rightRequiredOf(reply);
  if (right !== undefined) return drawSites(req, res, caseId, { mayAdd: false, refused: { happened: SITE_LIST_WORDS.rightNeeded(rightName(right)), todo: SITE_LIST_WORDS.askAdmin } }, 403);
  if (reply.status === 404 || reply.status === 403) return notFound(res);
  if (reply.status === 405) return drawSites(req, res, caseId, { mayAdd: edit, says: SITE_LIST_WORDS.unavailable });
  // B2 FE8: the Sites tab. The sites' markings, which the list draws, raise the marking strip (`markingStrip.ts`: `view.markings`): it
  // never says less than a site on the page (FRAME_SKETCH_v3, check 6).
  const sites = reply.status === 200 ? siteLinesOf(reply.json, caseId, siteHref) : undefined;
  return drawSites(req, res, caseId, { mayAdd: edit, sites, says: sites === undefined ? SITE_LIST_WORDS.failed : sites.length === 0 ? MAPS_WORDS.noSites : undefined });
}

/** The right a Conduit answer refuses for, when it is a `403` whose detail is `right_required` naming one. */
function rightRequiredOf(reply: Reply): string | undefined {
  const body = reply.json as Record<string, unknown> | undefined;
  const detail = reply.status === 403 && typeof body === "object" && body !== null ? body["detail"] : undefined;
  if (typeof detail !== "object" || detail === null) return undefined;
  const { error, right } = detail as Record<string, unknown>;
  return error === "right_required" && typeof right === "string" && /^[a-z][a-z_]*$/.test(right) ? right : undefined;
}

// ------------------------------------------------------------------------------------------------ adding a plan

/**
 * Adding a site plan, the upload-and-calibrate page (0.7.5 batch 6, slice S2; `?case=…&add=1`): the three steps, then the upload form.
 * Two reads as the person: the rights (`edit_graph`, the upload route's own right) and the deployment's markings. A reader without the
 * right is told which (REQ-044), with no form; the Conduit refuses the upload all the same. A problem with what was sent comes back
 * here, at its field and in the summary.
 */
async function drawAdd(res: Response, conduit: Conduit, caseId: string, over: { status?: number; step?: 1 | 2; typed?: Typed; field?: Field; problem?: string } = {}): Promise<void> {
  const step = over.step ?? 1;
  if (!(await mayEdit(conduit))) return drawNaming(res, caseId, step, { refused: { happened: SITE_ADD_WORDS.needsEdit, todo: SITE_LIST_WORDS.askAdmin } }, 403);
  // The upload route also needs the case's Editor level (batch 6's review W3): read from the person's own case list, as
  // `viewResolution.ts` does, so a Viewer is told before the form, not after the upload. The Conduit refuses the upload all the same.
  if (!(await isEditorOf(conduit, caseId))) return drawNaming(res, caseId, step, { refused: { happened: SITE_ADD_WORDS.needsEditor, todo: SITE_ADD_WORDS.needsEditorTodo } }, 403);
  const markings = await markingsOf(conduit);
  if (markings === undefined) return drawNaming(res, caseId, step, { markingsFailed: true }, over.status ?? 200);
  // B2 FE8: steps 1 and 2 of Add a site. A name or marking that is not right goes back to step 1, whichever step sent it.
  const typed = over.typed;
  const problem = typed === undefined ? undefined : namingProblem(typed, markings);
  if (step === 2 && problem !== undefined) return drawNaming(res, caseId, 1, { markings, typed, ...problem }, 422);
  drawNaming(res, caseId, step, { markings, typed, field: over.field, problem: over.problem }, over.status ?? 200);
}

// ------------------------------------------------------------------------------------------------ one site

interface StepState {
  step: number;
  carried: PointRecord[];
  problem?: string;
}

async function readOne(conduit: Conduit, caseId: string, siteId: string): Promise<SiteRead | "refused" | { right: string }> {
  const reply = await ask(conduit, { path: v1("investigations", caseId, "sites", siteId) });
  // The route needs the right to investigate: a reader without it is told which, never sent to the 404 page (REQ-044; the sweep, B8S1).
  const right = rightRequiredOf(reply);
  if (right !== undefined) return { right };
  if (reply.status === 403 || reply.status === 404) return "refused";
  const site = reply.status === 200 ? readSite(reply.json, caseId) : undefined;
  if (site === undefined || site.id !== siteId) throw new Unreadable();
  return site;
}

/** Steps 3 and 4's map (B2 FE8): the basemap the site page reads (none when the providers cannot be read) and the map's worker. */
async function mapRefsOf(res: Response, conduit: Conduit): Promise<MapRefs> {
  const providers = await ask(conduit, { path: v1("map", "providers") });
  const basemap = providers.status === 200 ? basemapOf(providers.json) : null;
  return { basemap, worker: (res.locals["assetIfBuilt"] as (name: string) => string)("modules/map/worker.js") };
}

async function drawSite(req: Request, res: Response, conduit: Conduit, caseId: string, site: SiteRead, over: { status?: number; steps?: StepState; gridProblem?: string } = {}): Promise<void> {
  const held = await rightsHeld(conduit);
  const edit = held.includes("add_site_plans");
  const grid = held.includes("edit_graph");
  const providers = await ask(conduit, { path: v1("map", "providers") });
  const basemap = providers.status === 200 ? basemapOf(providers.json) : null;
  const flash = req.session.siteSaid;
  let said: string | undefined;
  if (flash !== undefined && flash.caseId === caseId && flash.siteId === site.id && over.status === undefined) {
    said = flash.said;
    delete req.session.siteSaid;
  }
  const steps = over.steps ?? { step: 1, carried: [] };
  const corner = CORNERS[steps.step - 1] ?? "top-left";
  const view = {
    kind: "site",
    caseId,
    siteId: site.id,
    label: site.label,
    image: imageHref(caseId, site.id),
    width: site.width,
    height: site.height,
    points: site.points?.map((p, i) => ({ corner: SITE_WORDS.cornerName[CORNERS[i] as (typeof CORNERS)[number]], ...p, where: `${p.lat}, ${p.lon}` })),
    lines: site.points && site.rows && site.cols ? gridLines(site.width, site.height, site.rows, site.cols) : [],
    mayEdit: edit,
    offerPoints: edit && site.points === null,
    // B2 FE8: a site is pinned by three matching points on its own page, step 3 of Add a site.
    pinHref: edit ? pinHref(caseId, site.id) : undefined,
    pinText: site.points === null ? MAPS_WORDS.pinIt : MAPS_WORDS.pinAgain,
    offerGrid: grid && site.points !== null,
    // The upload-and-calibrate steps (0.7.5 batch 6, slice S2): which comes next, for a reader who may take it.
    nextStep: !edit ? undefined : site.points === null ? MAPS_WORDS.notPinned : undefined,
    step: steps.step,
    stepTitle: SITE_WORDS.pointStep(steps.step, corner),
    carried: steps.carried.map((p, i) => ({ name: `p${i + 1}`, value: `${p.px};${p.py};${p.lat};${p.lon}` })),
    stepProblem: steps.problem,
    gridProblem: over.gridProblem,
    said,
    toList: listHref(caseId),
    toCase: caseGraphHref(caseId),
  };
  // GG5e2: the plan's own bearing (or mirrored), and the turn the address asks for (0 to 359, 0 to 60; anything else said and ignored).
  const plan = site.points ? bearingOf(site.points) : undefined;
  const asked = req.method === "GET" ? turnOf(req.query["bearing"], req.query["pitch"]) : { bearing: 0, pitch: 0 };
  const turn = asked ?? { bearing: 0, pitch: 0 };
  Object.assign(view, {
    bearingSays: plan === undefined || plan === "mirrored" ? undefined : bearingSentence(plan.bearing),
    mirrored: plan === "mirrored",
    badTurn: asked === undefined,
  });
  const worker = (res.locals["assetIfBuilt"] as (name: string) => string)("modules/map/worker.js");
  const data = site.points
    ? JSON.stringify({
        page: "site-plan",
        basemap,
        worker,
        image: view.image,
        points: site.points,
        rows: site.rows,
        cols: site.cols,
        plan: plan === undefined || plan === "mirrored" ? null : plan.bearing,
        turn,
        words: { mapLabel: SITE_WORDS.mapLabel, mapFailed: SITE_WORDS.mapFailed },
      }).replace(/</g, "\\u003c")
    : undefined;
  res.status(over.status ?? 200).render("site-plans", context(SITE_WORDS.title(site.label), view, data ? { pageData: data, draws: true } : {}));
}

// ------------------------------------------------------------------------------------------------ the routes

async function sitesGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const siteId = req.query["site"];
  const add = req.query["add"];
  const tab = req.query["tab"];
  const pin = req.query["pin"];
  if (!plain(caseId) || (siteId !== undefined && !plain(siteId))) return notFound(res);
  if (add !== undefined && (add !== "1" || siteId !== undefined)) return notFound(res);
  // B2 FE8: Choose a map (`tab=map`), and step 3 of Add a site for a site already uploaded (`pin=1`).
  if (tab !== undefined && (tab !== "map" || siteId !== undefined || add !== undefined)) return notFound(res);
  if (pin !== undefined && (pin !== "1" || siteId === undefined)) return notFound(res);
  // SITE-STEP2: step 4 of a site placed from its own file's coordinates (`check=1`); step 3 of one that could not be (`unplaced=1`).
  const check = req.query["check"];
  const unplaced = req.query["unplaced"];
  if (check !== undefined && (check !== "1" || siteId === undefined || pin !== undefined)) return notFound(res);
  if (unplaced !== undefined && (unplaced !== "1" || pin !== "1")) return notFound(res);
  // C-0137b: step 2's list of a site's held PDF (`choose=1`), a site's own.
  const choose = req.query["choose"];
  if (choose !== undefined && (choose !== "1" || siteId === undefined || pin !== undefined || check !== undefined)) return notFound(res);
  for (const field of ["bearing", "pitch"]) if (req.query[field] !== undefined && typeof req.query[field] !== "string") return notFound(res);
  const conduit = await conduitOf(req);
  if (conduit === undefined) return failedPage(res, caseId, 503, SITE_WORDS.listFailed);
  try {
    if (tab === "map") {
      // The case is read first, as the person: a case they cannot open is the page of a path nothing serves, here as on every tab.
      const opened = await ask(conduit, { path: v1("investigations", caseId) });
      if (opened.status === 403 || opened.status === 404) return notFound(res);
      if (opened.status !== 200) throw new Unreadable();
      return drawChoose(req, res, caseId);
    }
    if (add === "1") return await drawAdd(res, conduit, caseId);
    if (siteId === undefined) return await drawList(req, res, conduit, caseId);
    const site = await readOne(conduit, caseId, siteId);
    if (site === "refused") return notFound(res);
    if ("right" in site) return failedPage(res, caseId, 403, SITE_WORDS.siteNeedsRight(rightName(site.right)));
    // C-0137b: a site waiting for its plan's page has no picture: its own address, and every step's, shows step 2's list.
    if (site.pages !== null) return await drawPagesFor(res, conduit, caseId, site);
    if (pin === "1") return await drawPinFor(res, conduit, caseId, site, unplaced === "1" ? notPlacedWhy(req, site.id) : undefined);
    if (check === "1") return await drawCheckFor(res, conduit, caseId, site);
    return await drawSite(req, res, conduit, caseId, site);
  } catch (error) {
    if (error instanceof Ended) return endedPage(res);
    if (error instanceof Unreadable) return failedPage(res, caseId, 502, SITE_WORDS.listFailed);
    throw error;
  }
}

/** The upload (Q1 (a)): the token first (the reader), the right before any byte of the file, the cap, then one multipart post. */
async function uploadPost(req: Request, res: Response): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    drainBody(req);
    return failedPage(res, "", 503, SITE_WORDS.uploadFailed);
  }
  let conduit: Conduit | undefined;
  let caseId: string | undefined;
  let form: UploadedForm;
  try {
    form = await readUploadForm(req, {
      auth,
      // ADR-010 Amendment 3 decision 3: the page's own cap for this upload, 50 MB, in place of its general upload cap (documents keep
      // that), checked as the file arrives and before the Conduit's.
      maxBytes: PLAN_MAX_BYTES,
      maxFiles: 1,
      stallMs: settings.bodyStallMs ?? 30_000,
      tooLarge: ADD_WORDS.tooLarge,
      tooMany: SITE_WORDS.tooMany,
      // Before a byte of the picture is read: a reader without the right is refused, the file unread.
      beforeFiles: async (fields) => {
        caseId = fields["case"];
        if (!plain(caseId)) throw new UploadRefusal(422, SITE_WORDS.uploadFailed);
        conduit = await conduitOf(req);
        if (conduit === undefined) throw new UploadRefusal(422, SITE_WORDS.uploadFailed);
        if (!(await mayEdit(conduit))) throw new UploadRefusal(403, SITE_WORDS.noRight);
      },
    });
  } catch (error) {
    if (error instanceof Ended) return endedPage(res);
    if (!(error instanceof UploadRefusal)) throw error;
    drainBody(req);
    if (error.token) {
      res.status(403).render("error", { title: "Request not carried out", message: "This request could not be checked, so it was not carried out. Go back, reload the page and try again." });
      return;
    }
    res.status(error.status).render("site-plans", context(error.words, { kind: "failed", says: error.words, toCase: plain(caseId) ? caseGraphHref(caseId) : "/" }));
    return;
  }
  const at = form.fields["case"];
  const label = (form.fields["label"] ?? "").trim();
  const marking = form.fields["marking"] ?? "";
  const file = form.files[0];
  if (!plain(at) || conduit === undefined) return failedPage(res, "", 422, SITE_WORDS.uploadFailed);
  try {
    // A problem with what was sent is said on the add page (0.7.5 batch 6, slice S2), at its field and in the summary (REQ-008).
    const typed = { label, marking };
    if (label === "") return await drawAdd(res, conduit, at, { status: 422, typed, field: "label", problem: ADD_WORDS.noName });
    if (marking === "") return await drawAdd(res, conduit, at, { status: 422, typed, field: "marking", problem: ADD_WORDS.noMarking });
    if (file === undefined || file.data.length === 0) return await drawAdd(res, conduit, at, { status: 422, step: 2, typed, field: "image", problem: ADD_WORDS.noPlan });
    // C-0137b: no page is sent with the file; a PDF of more than one page comes back with its list (ADR-010 Amendment 3 decision 7).
    const reply = await ask(conduit, { method: "POST", path: v1("investigations", at, "sites"), multipart: { fields: { label, marking }, file: { name: "image", filename: "site-plan", data: file.data } } });
    const answer = reply.json as Record<string, unknown> | undefined;
    if (reply.status === 201) {
      const made = answer?.["id"];
      if (!plain(made)) return failedPage(res, at, 502, SITE_WORDS.uploadFailed);
      // C-0137b: the PDF's page is still to choose: step 2's list of its pages.
      if (Array.isArray(answer?.["plan_pages"])) return res.redirect(303, pagesHref(at, made));
      return goOn(req, res, at, made, answer);
    }
    const refused = answer?.["error"];
    // ADR-010 Amendment 3 decision 3: the plan refused, said at step 2's field in the Conduit's own words.
    const detail = answer?.["detail"];
    if ((reply.status === 422 || reply.status === 413) && typeof refused === "string" && PLAN_REFUSALS.has(refused) && typeof detail === "string" && detail !== "") {
      return await drawAdd(res, conduit, at, { status: reply.status, step: 2, typed, field: "image", problem: detail });
    }
    if (reply.status === 422 && refused === "not_a_marking") return await drawAdd(res, conduit, at, { status: 422, typed, field: "marking", problem: ADD_WORDS.noMarking });
    if (reply.status === 409 && typeof refused === "string" && refused.startsWith("above_")) return failedPage(res, at, 409, SITE_WORDS.markingTooHigh);
    if (reply.status === 422 && refused === "above_the_deployments_highest_marking") return failedPage(res, at, 422, SITE_WORDS.markingAboveDeployment);
    if (reply.status === 422) return failedPage(res, at, 422, SITE_WORDS.onlyPicture);
    if (reply.status === 403) return failedPage(res, at, 403, SITE_WORDS.notEditor);
    if (reply.status === 404) return notFound(res);
    return failedPage(res, at, 502, SITE_WORDS.uploadFailed);
  } catch (error) {
    if (error instanceof Ended) return endedPage(res);
    if (error instanceof Unreadable) return failedPage(res, at, 502, SITE_WORDS.uploadFailed);
    throw error;
  }
}

/**
 * After a plan is drawn, at upload or once its page is chosen (C-0137b): ADR-010 Amendment 3 decision 4, a plan placed from its own
 * coordinates opens at step 4 (Check); any other at step 3 (B2 FE8), which says why when the Conduit said they could not be read.
 */
function goOn(req: Request, res: Response, caseId: string, siteId: string, answer: Record<string, unknown> | undefined): void {
  if (answer?.["placed_from_file"] === true) return res.redirect(303, checkHref(caseId, siteId));
  const why = answer?.["not_placed_why"];
  if (typeof why === "string" && why.trim() !== "") {
    req.session.siteNotPlaced = { site: siteId, why: why.trim() };
    return res.redirect(303, `${pinHref(caseId, siteId)}&unplaced=1`);
  }
  res.redirect(303, pinHref(caseId, siteId));
}

/** C-0137b: step 2's list of a held PDF's pages, offered to a reader who may add plans to the case (the Conduit refuses anyone else). */
async function drawPagesFor(res: Response, conduit: Conduit, caseId: string, site: SiteRead, over: { status?: number; problem?: string; chosen?: string } = {}): Promise<void> {
  if (!(await mayEdit(conduit))) return drawNaming(res, caseId, 2, { refused: { happened: SITE_ADD_WORDS.needsEdit, todo: SITE_LIST_WORDS.askAdmin } }, 403);
  if (!(await isEditorOf(conduit, caseId))) return drawNaming(res, caseId, 2, { refused: { happened: SITE_ADD_WORDS.needsEditor, todo: SITE_ADD_WORDS.needsEditorTodo } }, 403);
  drawNaming(res, caseId, 2, { pages: { siteId: site.id, items: site.pages ?? [], chosen: over.chosen }, field: over.problem === undefined ? undefined : "plan-page", problem: over.problem }, over.status ?? 200);
}

/** C-0137b: the page chosen from the list, sent as its number; the plan then goes on as an upload does. */
async function planPagePost(req: Request, res: Response, caseId: string, siteId: string, fields: Record<string, string>): Promise<void> {
  const conduit = await conduitOf(req);
  if (conduit === undefined) return failedPage(res, caseId, 503);
  try {
    const site = await readOne(conduit, caseId, siteId);
    if (site === "refused") return notFound(res);
    if ("right" in site) return failedPage(res, caseId, 403, SITE_WORDS.siteNeedsRight(rightName(site.right)));
    // Chosen already (another tab, a second press): the site as it now is.
    if (site.pages === null) return res.redirect(303, siteHref(caseId, site.id));
    const chosen = (fields["page"] ?? "").trim();
    // None chosen: said at the list, and nothing is sent. Any other value is sent as given and judged by the Conduit.
    if (!/^[1-9]\d{0,4}$/.test(chosen)) return await drawPagesFor(res, conduit, caseId, site, { status: 422, problem: ADD_WORDS.noPageChosen });
    const reply = await ask(conduit, { method: "PATCH", path: v1("investigations", caseId, "sites", siteId, "page"), json: { page: Number(chosen) } });
    const answer = reply.json as Record<string, unknown> | undefined;
    if (reply.status === 200) return goOn(req, res, caseId, siteId, answer);
    const refused = answer?.["error"];
    const detail = answer?.["detail"];
    if (reply.status === 422 && typeof refused === "string" && PLAN_REFUSALS.has(refused) && typeof detail === "string" && detail !== "") {
      return await drawPagesFor(res, conduit, caseId, site, { status: 422, problem: detail, chosen });
    }
    if (reply.status === 409) return res.redirect(303, siteHref(caseId, site.id));
    if (reply.status === 403) return failedPage(res, caseId, 403, SITE_WORDS.notEditor);
    if (reply.status === 404) return notFound(res);
    return failedPage(res, caseId, 502, SITE_WORDS.uploadFailed);
  } catch (error) {
    if (error instanceof Ended) return endedPage(res);
    if (error instanceof Unreadable) return failedPage(res, caseId, 502, SITE_WORDS.uploadFailed);
    throw error;
  }
}

/** A url-encoded form's fields, each one string; `undefined` for anything else. */
function fieldsOf(req: Request): Record<string, string> | undefined {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null) return undefined;
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (typeof value !== "string") return undefined;
    if (key !== "_csrf") fields[key] = value;
  }
  return fields;
}

async function changePost(req: Request, res: Response): Promise<void> {
  const fields = fieldsOf(req);
  const caseId = fields?.["case"];
  const siteId = fields?.["site"];
  // A form sent by Enter in one of step 3's fields is sent by its first button, the plan's picture, with no action (B2 FE8): Check the fit.
  const action = fields?.["action"] ?? (fields?.["pick.x"] !== undefined ? "pin" : undefined);
  if (fields === undefined || !plain(caseId)) return notFound(res);
  // B2 FE8: the map's choice, and step 1 of Add a site, name no site.
  if (action === "map") return chooseMap(req, res, caseId, fields["map"]);
  if (action === "named") return await namedPost(res, caseId, fields);
  if (action === "plan-page") return plain(siteId) ? await planPagePost(req, res, caseId, siteId, fields) : notFound(res);
  if (!plain(siteId) || !["grid", "pin", "corners", "again", "save"].includes(action ?? "")) return notFound(res);
  const conduit = await conduitOf(req);
  if (conduit === undefined) return failedPage(res, caseId, 503);
  try {
    const site = await readOne(conduit, caseId, siteId);
    if (site === "refused") return notFound(res);
    if ("right" in site) return failedPage(res, caseId, 403, SITE_WORDS.siteNeedsRight(rightName(site.right)));
    if (action === "grid") {
      const rows = gridSizeOf(fields["rows"]);
      const cols = gridSizeOf(fields["cols"]);
      if (rows === undefined || cols === undefined) return await drawSite(req, res, conduit, caseId, site, { status: 422, gridProblem: SITE_WORDS.gridBounds });
      const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "sites", siteId, "grid"), json: { rows, cols } });
      if (reply.status === 422) return await drawSite(req, res, conduit, caseId, site, { status: 422, gridProblem: SITE_WORDS.needsPoints });
      if (reply.status === 403) return failedPage(res, caseId, 403, SITE_WORDS.notEditor);
      if (reply.status === 404) return notFound(res);
      if (reply.status !== 200) return failedPage(res, caseId, 502);
      req.session.siteSaid = { caseId, siteId, said: SITE_WORDS.gridDrawn };
      res.redirect(303, siteHref(caseId, siteId));
      return;
    }
    // B2 FE8: steps 3 and 4 of Add a site. The three points travel in the form's own fields between the steps; nothing is kept.
    const image = imageHref(caseId, site.id);
    let points = typedPointsOf(fields);
    // The steps' maps (scripts on); Save draws no step, so it reads none.
    const map = action === "save" ? undefined : await mapRefsOf(res, conduit);
    if (action === "again") return drawPin(res, caseId, { site, image, points, map });
    if (action === "corners") return drawPin(res, caseId, { site, image, points: cornersPlaced(points, site), said: ADD_WORDS.cornersPlaced, map });
    // A press on the plan's picture places the next point there (the scripts-off mouse's way), and the step is drawn again.
    const pressed = picked(points, fields, site);
    if (action === "pin" && pressed !== undefined) return drawPin(res, caseId, { site, image, points: pressed, map });
    points = pressed ?? points;
    const read = pairsOf(points, site);
    if ("problem" in read) return drawPin(res, caseId, { site, image, points, problem: read, map }, 422);
    const fit = fitOf(read.pairs, site.width, site.height);
    if ("refused" in fit) return drawPin(res, caseId, { site, image, points, problem: refusalProblem(fit.refused), map }, 422);
    if (action === "pin") return drawCheck(res, caseId, site, image, points, fit, {}, map);
    // Save: the fit worked out again from the points sent, never read from the page; the four corners to the Conduit's own route.
    const status = await sendCorners(ask, conduit, caseId, siteId, fit.corners);
    if (status === 403) return failedPage(res, caseId, 403, SITE_WORDS.notEditor);
    if (status === 404) return notFound(res);
    if (status !== 200) return failedPage(res, caseId, status === 422 ? 422 : 502, status === 422 ? SITE_WORDS.pointsRefused : SITE_WORDS.changeFailed);
    req.session.caseMapsSaid = { caseId, said: MAPS_WORDS.added(site.label) };
    res.redirect(303, sitesHref(caseId));
  } catch (error) {
    if (error instanceof Ended) return endedPage(res);
    if (error instanceof Unreadable) return failedPage(res, caseId, 502);
    throw error;
  }
}

/** Step 1 of Add a site (B2 FE8): the name and the marking checked, then step 2, the plan's upload, carrying both. */
async function namedPost(res: Response, caseId: string, fields: Record<string, string>): Promise<void> {
  const conduit = await conduitOf(res.req);
  if (conduit === undefined) return failedPage(res, caseId, 503);
  try {
    return await drawAdd(res, conduit, caseId, { step: 2, typed: { label: (fields["label"] ?? "").trim(), marking: fields["marking"] ?? "" } });
  } catch (error) {
    if (error instanceof Ended) return endedPage(res);
    if (error instanceof Unreadable) return failedPage(res, caseId, 502);
    throw error;
  }
}

/** Step 3 of Add a site for a site already uploaded, offered to a reader who may change it (the Conduit refuses anyone else all the same). */
async function drawPinFor(res: Response, conduit: Conduit, caseId: string, site: SiteRead, said?: string): Promise<void> {
  if (!(await mayEdit(conduit))) return drawNaming(res, caseId, 1, { refused: { happened: SITE_ADD_WORDS.needsEdit, todo: SITE_LIST_WORDS.askAdmin } }, 403);
  if (!(await isEditorOf(conduit, caseId))) return drawNaming(res, caseId, 1, { refused: { happened: SITE_ADD_WORDS.needsEditor, todo: SITE_ADD_WORDS.needsEditorTodo } }, 403);
  drawPin(res, caseId, { site, image: imageHref(caseId, site.id), said, map: await mapRefsOf(res, conduit) });
}

/**
 * Step 4 of Add a site for a plan the Conduit placed from its own file's coordinates (SITE-STEP2, ADR-010 Amendment 3 decision 4):
 * the stored corners' first three as the points, so Save sends the fit worked out from them as step 3's would, and Points again goes
 * back to step 3 with them. A site with no corners is step 3's.
 */
async function drawCheckFor(res: Response, conduit: Conduit, caseId: string, site: SiteRead): Promise<void> {
  if (site.points === null || site.points.length < 3) return drawPinFor(res, conduit, caseId, site);
  if (!(await mayEdit(conduit))) return drawNaming(res, caseId, 1, { refused: { happened: SITE_ADD_WORDS.needsEdit, todo: SITE_LIST_WORDS.askAdmin } }, 403);
  if (!(await isEditorOf(conduit, caseId))) return drawNaming(res, caseId, 1, { refused: { happened: SITE_ADD_WORDS.needsEditor, todo: SITE_ADD_WORDS.needsEditorTodo } }, 403);
  const image = imageHref(caseId, site.id);
  const points = site.points.slice(0, 3).map((p) => ({ px: String(p.px), py: String(p.py), where: `${p.lat}, ${p.lon}` }));
  const map = await mapRefsOf(res, conduit);
  const read = pairsOf(points, site);
  const fit = "problem" in read ? undefined : fitOf(read.pairs, site.width, site.height);
  if (fit === undefined || "refused" in fit) return drawPin(res, caseId, { site, image, points, said: ADD_WORDS.notPlaced, map });
  drawCheck(res, caseId, site, image, points, fit, { said: ADD_WORDS.placedFromFile }, map);
}

async function sitesRoute(req: Request, res: Response): Promise<void> {
  if (req.method !== "POST") return sitesGet(req, res);
  return formKind(req.headers["content-type"]) === "multipart" ? uploadPost(req, res) : changePost(req, res);
}

export const sitePlansPage: PageModule = {
  id: "site-plans",
  path: PATH,
  methods: ["GET", "POST"],
  trees: ["govuk"],
  upload: true,
  handler: sitesRoute,
};
