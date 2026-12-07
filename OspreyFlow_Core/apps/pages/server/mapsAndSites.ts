/**
 * Maps and sites (0.7.5 group 4, lane B2, task FE8; the final prototype's `mapx`), drawn on the server and complete without a script, on
 * the site plans' page (`sitePlans.ts`, which routes here):
 *
 *   GET  /cases/sites?case=<id>&tab=map          Choose a map: four cards, the person's own choice checked
 *   POST /cases/sites  action=map                the choice, remembered for the person (`basemapChoice.ts`), then a `303` back
 *   GET  /cases/sites?case=<id>                  Sites: the case's sites, Add a site, and what the person's clearance hides
 *   GET  /cases/sites?case=<id>&add=1            Add a site, step 1: the name and the marking
 *   POST /cases/sites  action=named              step 1 checked; step 2, the plan's upload, carrying the name and the marking
 *   (the upload itself is `sitePlans.ts`'s multipart route, unchanged but for where it goes: step 3 of the new site)
 *   GET  /cases/sites?case=<id>&site=<id>&pin=1  step 3: three matching points on the plan and on the map
 *   POST /cases/sites  action=pin|corners|again  step 3's points checked and the fit drawn (step 4); the plan's corners placed; back to step 3
 *   POST /cases/sites  action=save               the fit worked out again from the points sent (never trusted from the page), the four
 *                                                corners sent to the Conduit's own route, then a `303` to Sites, which says so once
 *
 * Every call goes as the person, and the Conduit authorises each (rules 3 and 4): the site reads behind the case's level and
 * `investigate`; the corners behind `edit_graph` and the Editor level. Steps 1 to 4 are offered only to a reader holding both; the
 * Conduit refuses anyone else all the same. The page keeps nothing between steps but the form's own fields.
 */
import type { Request, Response } from "express";

import { v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import { basemapFor, rememberBasemap } from "./basemapChoice.js";
import { fitOf } from "./siteFit.js";
import type { Pair } from "./siteFit.js";
import { caseGraphHref } from "./views/casesWords.js";
// C-0154, Q3 (a): the case's own map, straight (its address with the case alone is a 303 there).
import { graphMapHref } from "./views/batch7GraphMapWords.js";
import { ADD_WORDS, BASEMAPS, MAPS_WORDS, isBasemap } from "./views/mapsAndSitesWords.js";
import type { Basemap } from "./views/mapsAndSitesWords.js";
import { SITE_LIST_WORDS } from "./views/batch6SitesWords.js";
import { SITE_WORDS, whereOf } from "./views/sitePlansWords.js";
import type { SiteRead } from "./views/sitePlansWords.js";

declare module "express-session" {
  interface SessionData {
    /** What Maps and sites did, said once on its next page (B2 FE8). */
    caseMapsSaid?: { caseId: string; said: string };
  }
}

export const MAPS_PATH = "/cases/sites";
const q = encodeURIComponent;
export const sitesHref = (caseId: string): string => `${MAPS_PATH}?case=${q(caseId)}`;
export const chooseHref = (caseId: string): string => `${MAPS_PATH}?case=${q(caseId)}&tab=map`;
export const addHref = (caseId: string): string => `${MAPS_PATH}?case=${q(caseId)}&add=1`;
export const pinHref = (caseId: string, siteId: string): string => `${MAPS_PATH}?case=${q(caseId)}&site=${q(siteId)}&pin=1`;
/** SITE-STEP2: step 4 of a site placed from its own file's coordinates. */
export const checkHref = (caseId: string, siteId: string): string => `${MAPS_PATH}?case=${q(caseId)}&site=${q(siteId)}&check=1`;
/** C-0137b: step 2's list of a held PDF's pages, for a site waiting for its plan's page. */
export const pagesHref = (caseId: string, siteId: string): string => `${MAPS_PATH}?case=${q(caseId)}&site=${q(siteId)}&choose=1`;

type Ask = (conduit: Conduit, call: Call) => Promise<Reply>;

/** The two tabs, each its own address; the current one marked, not linked. */
function tabsOf(caseId: string, on: "map" | "sites"): { text: string; href: string; current: boolean }[] {
  return [
    { text: MAPS_WORDS.tabs.map, href: chooseHref(caseId), current: on === "map" },
    { text: MAPS_WORDS.tabs.sites, href: sitesHref(caseId), current: on === "sites" },
  ];
}

function render(res: Response, status: number, caseId: string, tab: "map" | "sites", view: Record<string, unknown>, title: string = MAPS_WORDS.title, data?: string): void {
  res.status(status).render("maps-sites", { title, page: "site-plans", mw: MAPS_WORDS, aw: ADD_WORDS, view: { caseId, tabs: tabsOf(caseId, tab), toCase: caseGraphHref(caseId), toMap: graphMapHref(caseId), ...view }, ...(data ? { pageData: data, draws: true } : {}) });
}

/** Where a step's map reads its basemap and its worker (the site page's own, `sitePlans.ts`); none, and no map is drawn. */
export interface MapRefs {
  basemap: string | null;
  worker: string;
}

/** A step's map's page data, for `modules/map/site-plan.page.ts`, with `<` escaped so the block cannot end early. */
function mapData(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** What was said for this case, once. */
function saidOnce(req: Request, caseId: string): string | undefined {
  const flash = req.session.caseMapsSaid;
  if (flash === undefined || flash.caseId !== caseId) return undefined;
  delete req.session.caseMapsSaid;
  return flash.said;
}

// ------------------------------------------------------------------------------------------------ Choose a map

export function drawChoose(req: Request, res: Response, caseId: string, over: { status?: number; problem?: string } = {}): void {
  const chosen = basemapFor(req);
  const cards = BASEMAPS.map((id) => ({ id, ...MAPS_WORDS.cards[id], checked: id === chosen }));
  render(res, over.status ?? 200, caseId, "map", { kind: "choose", cards, said: saidOnce(req, caseId), problem: over.problem }, `${MAPS_WORDS.chooseHeading}: ${MAPS_WORDS.title}`);
}

export function chooseMap(req: Request, res: Response, caseId: string, choice: string | undefined): void {
  if (!isBasemap(choice)) return drawChoose(req, res, caseId, { status: 422, problem: MAPS_WORDS.noChoice });
  rememberBasemap(req, res, choice as Basemap);
  req.session.caseMapsSaid = { caseId, said: MAPS_WORDS.chosen(MAPS_WORDS.cards[choice].name) };
  res.redirect(303, chooseHref(caseId));
}

// ------------------------------------------------------------------------------------------------ Sites

export interface SiteLine {
  label: string;
  href: string;
  marking: string;
  plan: string;
}

/** The sites list's answer, `[{ id, label, marking, calibrated, grid_drawn }]`, read strictly: `undefined` for any other shape. */
export function siteLinesOf(body: unknown, caseId: string, siteHref: (caseId: string, siteId: string) => string): SiteLine[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const lines: SiteLine[] = [];
  for (const row of body as unknown[]) {
    if (typeof row !== "object" || row === null || Array.isArray(row)) return undefined;
    const r = row as Record<string, unknown>;
    const id = r["id"];
    if (typeof id !== "string" || id === "" || id.includes("/") || typeof r["label"] !== "string" || r["label"] === "" || typeof r["marking"] !== "string" || r["marking"] === "" || typeof r["calibrated"] !== "boolean" || typeof r["grid_drawn"] !== "boolean") return undefined;
    lines.push({ label: r["label"], href: siteHref(caseId, id), marking: r["marking"], plan: !r["calibrated"] ? MAPS_WORDS.notPinned : r["grid_drawn"] ? MAPS_WORDS.pinnedGrid : MAPS_WORDS.pinnedNoGrid });
  }
  return lines;
}

export interface SitesRead {
  sites?: SiteLine[];
  says?: string;
  refused?: { happened: string; todo: string };
  mayAdd: boolean;
}

export function drawSites(req: Request, res: Response, caseId: string, read: SitesRead, status = 200): void {
  render(res, status, caseId, "sites", {
    kind: "sites",
    ...read,
    said: saidOnce(req, caseId),
    addHref: read.mayAdd ? addHref(caseId) : undefined,
    needsEdit: read.mayAdd ? undefined : SITE_LIST_WORDS.needsEdit,
    // The sites' markings raise the marking strip: it never says less than a site on the page.
    markings: (read.sites ?? []).map((s) => s.marking),
  }, `${MAPS_WORDS.sitesHeading}: ${MAPS_WORDS.title}`);
}

// ------------------------------------------------------------------------------------------------ Add a site, steps 1 and 2

export interface Typed {
  label: string;
  marking: string;
}

export type Field = "label" | "marking" | "image" | "plan-page";

/** Steps 1 and 2. A problem with what was sent is said in the summary and at its field (REQ-008). */
export function drawNaming(
  res: Response,
  caseId: string,
  step: 1 | 2,
  view: {
    markings?: string[];
    typed?: Typed;
    field?: Field;
    problem?: string;
    refused?: { happened: string; todo: string };
    markingsFailed?: boolean;
    /** C-0137b: a held PDF's pages, step 2's list, for the site waiting for its page. */
    pages?: { siteId: string; items: { page: number; title: string | null }[]; chosen?: string };
  },
  status = 200,
): void {
  const anchor = view.field === "marking" ? "#site-marking" : view.field === "image" ? "#site-image" : view.field === "plan-page" ? "#site-plan-page" : "#site-label";
  render(res, status, caseId, "sites", {
    kind: "add",
    step,
    steps: stepsOf(step),
    toSites: sitesHref(caseId),
    markings: view.markings,
    typed: view.typed ?? { label: "", marking: view.markings?.[0] ?? "" },
    errors: view.problem === undefined ? [] : [{ text: view.problem, href: anchor }],
    fieldErrors: view.field === undefined ? {} : { [view.field]: view.problem },
    refused: view.refused,
    markingsFailed: view.markingsFailed,
    pages:
      view.pages === undefined
        ? undefined
        : {
            siteId: view.pages.siteId,
            // Radios for fewer than seven pages, a select for more (REQ-006), each its number behind its words.
            asRadios: view.pages.items.length < 7,
            items: view.pages.items.map((p) => ({ value: String(p.page), text: ADD_WORDS.pageItem(p.page, p.title), checked: view.pages?.chosen === String(p.page), selected: view.pages?.chosen === String(p.page) })),
          },
  }, `${ADD_WORDS.title}: ${ADD_WORDS.steps[step - 1]}`);
}

function stepsOf(step: number): { text: string; state: "done" | "current" | "to-do" }[] {
  return ADD_WORDS.steps.map((text, i) => ({ text: `${i + 1}. ${text}`, state: i + 1 < step ? "done" : i + 1 === step ? "current" : "to-do" }));
}

/** Step 1's own check: a name, and one of the deployment's markings. */
export function namingProblem(typed: Typed, markings: readonly string[]): { field: Field; problem: string } | undefined {
  if (typed.label === "") return { field: "label", problem: ADD_WORDS.noName };
  if (!markings.includes(typed.marking)) return { field: "marking", problem: ADD_WORDS.noMarking };
  return undefined;
}

// ------------------------------------------------------------------------------------------------ steps 3 and 4

export interface TypedPoint {
  px: string;
  py: string;
  where: string;
}

const blank = (): TypedPoint => ({ px: "", py: "", where: "" });

/** The three points as typed: `p1x`, `p1y`, `p1where` and so on. Anything missing is blank. */
export function typedPointsOf(fields: Readonly<Record<string, string>>): [TypedPoint, TypedPoint, TypedPoint] {
  const one = (n: number): TypedPoint => ({ px: (fields[`p${n}x`] ?? "").trim(), py: (fields[`p${n}y`] ?? "").trim(), where: (fields[`p${n}where`] ?? "").trim() });
  return [one(1), one(2), one(3)];
}

const whole = (value: string, most: number): number | undefined => (/^\d{1,5}$/.test(value) && Number(value) <= most ? Number(value) : undefined);

/** The three pairs, or the first problem with them, said for its own point and field. */
export function pairsOf(points: readonly TypedPoint[], site: SiteRead): { pairs: [Pair, Pair, Pair] } | { problem: string; href: string } {
  const pairs: Pair[] = [];
  for (const [i, p] of points.entries()) {
    const n = i + 1;
    const px = whole(p.px, site.width);
    const py = whole(p.py, site.height);
    if (px === undefined || py === undefined) return { problem: ADD_WORDS.badPixel(n, site.width, site.height), href: `#p${n}x` };
    const where = whereOf(p.where);
    if (where === undefined) return { problem: ADD_WORDS.badWhere(n), href: `#p${n}where` };
    pairs.push({ px, py, lat: where.lat, lon: where.lon });
  }
  return { pairs: pairs as [Pair, Pair, Pair] };
}

/** The picture's three corners as points 1 to 3 (the keyboard's way), each point's place on the map kept as typed. */
export function cornersPlaced(points: readonly TypedPoint[], site: SiteRead): [TypedPoint, TypedPoint, TypedPoint] {
  const at = [[0, 0], [site.width, 0], [site.width, site.height]] as const;
  return at.map(([x, y], i) => ({ px: String(x), py: String(y), where: points[i]?.where ?? "" })) as [TypedPoint, TypedPoint, TypedPoint];
}

/** The scripts-off mouse's way: a press on the plan's picture (`pick.x`, `pick.y`) fills the first point with no place on the plan yet. */
export function picked(points: readonly TypedPoint[], fields: Readonly<Record<string, string>>, site: SiteRead): [TypedPoint, TypedPoint, TypedPoint] | undefined {
  const x = whole((fields["pick.x"] ?? "").trim(), site.width);
  const y = whole((fields["pick.y"] ?? "").trim(), site.height);
  // 0, 0 is what a keyboard sends, or Enter in a field (the form's first button is the picture): typed fields win (MP54).
  if (x === undefined || y === undefined || (x === 0 && y === 0)) return undefined;
  const next = points.findIndex((p) => p.px === "" || p.py === "");
  if (next === -1) return undefined;
  return points.map((p, i) => (i === next ? { ...p, px: String(x), py: String(y) } : p)) as [TypedPoint, TypedPoint, TypedPoint];
}

export interface PinView {
  site: SiteRead;
  image: string;
  points?: readonly TypedPoint[];
  problem?: { problem: string; href: string };
  said?: string;
  /** With scripts on, the map to click the points on (B2 FE8); none, and the step is drawn without it. */
  map?: MapRefs;
}

export function drawPin(res: Response, caseId: string, pin: PinView, status = 200): void {
  const points = pin.points ?? [blank(), blank(), blank()];
  const placed = points.filter((p) => p.px !== "" && p.py !== "").length;
  const onMap = points.filter((p) => p.where !== "").length;
  render(res, status, caseId, "sites", {
    kind: "add",
    step: 3,
    steps: stepsOf(3),
    toSites: sitesHref(caseId),
    siteId: pin.site.id,
    label: pin.site.label,
    image: pin.image,
    width: pin.site.width,
    height: pin.site.height,
    counts: `${placed} of 3 on the plan, ${onMap} of 3 on the map.`,
    points: points.map((p, i) => ({ n: i + 1, ...p, error: pin.problem?.href.startsWith(`#p${i + 1}`) ? pin.problem.problem : undefined, field: pin.problem?.href.slice(1) })),
    errors: pin.problem === undefined ? [] : [{ text: pin.problem.problem, href: pin.problem.href }],
    said: pin.said,
  }, `${ADD_WORDS.title}: ${ADD_WORDS.steps[2]}`, pin.map && mapData({
    page: "site-pin",
    basemap: pin.map.basemap,
    worker: pin.map.worker,
    // Each point's place on the map as typed, where it reads as one, so the map can show it and centre on them.
    placed: points.flatMap((p, i) => {
      const at = whereOf(p.where);
      return at === undefined ? [] : [{ n: i + 1, lat: at.lat, lon: at.lon }];
    }),
    words: { mapLabel: ADD_WORDS.pinMapLabel, mapFailed: ADD_WORDS.mapFailed, placed: ADD_WORDS.pinPlaced, allPlaced: ADD_WORDS.pinAllPlaced },
  }));
}

export function drawCheck(res: Response, caseId: string, site: SiteRead, image: string, points: readonly TypedPoint[], fit: { furthest: number; grade: "good" | "fair" | "poor"; corners: unknown }, extra: Record<string, unknown> = {}, map?: MapRefs): void {
  render(res, 200, caseId, "sites", {
    kind: "add",
    step: 4,
    steps: stepsOf(4),
    toSites: sitesHref(caseId),
    siteId: site.id,
    label: site.label,
    image,
    carried: points.flatMap((p, i) => [
      { name: `p${i + 1}x`, value: p.px },
      { name: `p${i + 1}y`, value: p.py },
      { name: `p${i + 1}where`, value: p.where },
    ]),
    furthest: ADD_WORDS.furthest(fit.furthest),
    grade: ADD_WORDS.grades[fit.grade],
    gradeSays: ADD_WORDS.gradeSays[fit.grade],
    gradeId: fit.grade,
    ...extra,
  }, `${ADD_WORDS.title}: ${ADD_WORDS.steps[3]}`, map && mapData({
    // The site page's own drawing, at the four corners the fit worked out: not yet saved, so no grid and no turn.
    page: "site-check",
    basemap: map.basemap,
    worker: map.worker,
    image,
    points: fit.corners,
    rows: null,
    cols: null,
    plan: null,
    turn: { bearing: 0, pitch: 0 },
    words: { mapLabel: ADD_WORDS.checkMapLabel, mapFailed: ADD_WORDS.checkMapFailed },
  }));
}

/** The refusal of three points that place no plan, in the page's words, at point 1's field. */
export function refusalProblem(refused: "samePlace" | "inALine" | "mirrored"): { problem: string; href: string } {
  return { problem: ADD_WORDS[refused], href: "#p1x" };
}

/** Sends the four corners; the reply's status, for the caller to say. */
export async function sendCorners(ask: Ask, conduit: Conduit, caseId: string, siteId: string, corners: unknown): Promise<number> {
  const reply = await ask(conduit, { method: "PATCH", path: v1("investigations", caseId, "sites", siteId, "control-points"), json: { control_points: corners } });
  return reply.status;
}

export { fitOf, SITE_WORDS };
