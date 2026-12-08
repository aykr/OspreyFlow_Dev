/**
 * Trends, a page of the GOV.UK tree (slice GR4d1; ADR-113 decision 1; ADR-126 decision 6; ADR-152 decisions 5, 6, 7, 10 and 12; FUNCTIONS
 * row `reports-trends`; scenario TB; the reports and alerts briefs of 28 November 2026, every question answered (a)):
 *
 *   GET  /reports/trends?case={case id}[&done=deleted]           the case's saved trends, each a link
 *   GET  /reports/trends?case={case id}&trend={trend id}         one trend's figures: a plain SVG chart and the table of the same figures
 *   GET  /reports/trends?case={case id}&trend={trend id}&delete=1  Delete's confirmation (Q1 (a))
 *   POST /reports/trends?case={case id}                          action=delete (`DELETE …/trends/{id}`) or action=cite (FC7, R98: `POST …/results`, then
 *                                                                `POST …/dossiers/{d}/results`)
 *
 * Its own row, `reports-trends` (one id is one page), whose route stays empty until GR4d2 (building a trend) makes the function whole.
 * Every read is as the person (`conduit.ts`) and the page adds no access rule (decision 5): the list and the figures ask `run_analysis` and
 * a Viewer's level, and any refusal of them is the unknown path's page, with none of the Conduit's words. Delete and Cite in a dossier are drawn
 * by `/v1/me/rights` (`run_analysis`, `record_assessment`: Q2 (a)), not a gate: each route asks its own right and an Editor's level, and its
 * 403 for the level is the page's own sentence. A trend past the analytics' bounds (409 `limit_exceeded`) is said in words with the limit,
 * with no chart and no table (rule 2). The Reports places' navigation (GR3c) is drawn above.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import type { Place } from "./views/alertMonitoringWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { RIGHT_HELP, placesFor, rightsOf } from "./views/reportsNav.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";
import { BUILD_WORDS, TRENDS_WORDS, readDossiers, readFigures, readLimit, readOptions, readSaved } from "./views/trendsWords.js";
import type { TrendOptionsView } from "./views/trendsWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const PATH = "/reports/trends";
const listHref = (caseId: string, tail = ""): string => `${PATH}?case=${encodeURIComponent(caseId)}${tail}`;
const trendHref = (caseId: string, trendId: string, tail = ""): string => listHref(caseId, `&trend=${encodeURIComponent(trendId)}${tail}`);

function draw(res: Response, status: number, view: Record<string, unknown>): void {
  res.status(status).render("trends", { title: TRENDS_WORDS.title, page: "trends", words: TRENDS_WORDS, build: BUILD_WORDS, view });
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

/**
 * A refusal for want of a right, said with the right named and to ask an administrator (0.7.5 batch 4, REQ-044): every trend route asks
 * `run_analysis`, and adding to a pack `record_assessment`, in its decorator before the case (`services/api/app.py`), so the refusal is true
 * of the person whatever the case and says nothing of a case or a trend (rule 3).
 */
function refusedForTheRight(res: Response, reply: Reply): boolean {
  const right = rightRequired(reply.status, reply.json);
  if (right === undefined) return false;
  res.status(403).render("trends", { title: RIGHT_NEEDED_WORDS.title, page: "trends", words: TRENDS_WORDS, build: BUILD_WORDS, view: { kind: "right", title: RIGHT_NEEDED_WORDS.title, needed: rightNeeded(right, right === "run_analysis" ? TRENDS_WORDS.rightDoing : TRENDS_WORDS.addDoing, RIGHT_HELP) } });
  return true;
}
const unreadable = (res: Response, status = 502): void => draw(res, status, { kind: "unreadable" });

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const servedPaths = (req: Request): ReadonlySet<string> => (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set();

async function open(req: Request, res: Response): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return void unreadable(res, 503);
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: trends: the person's access could not be prepared (502)");
    return void unreadable(res);
  }
}

/** A read the page cannot do without: its body when 200, else the page's own answer is sent and `undefined` returned. */
async function needed(conduit: Conduit, res: Response, path: string): Promise<Reply | undefined> {
  const reply = await ask(conduit, { path });
  if (reply === undefined || reply.status >= 500) return void unreadable(res);
  if (reply.status === 401) return void draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (refusedForTheRight(res, reply)) return undefined;
  if (reply.status >= 400 && reply.status !== 409) return void notFound(res);
  return reply;
}

/** Whether the person holds the Editor level (or Author) on the case, from their own case list (as `sitePlans.ts` asks it). */
async function isEditorOf(conduit: Conduit, caseId: string): Promise<boolean> {
  const listed = await ask(conduit, { path: v1("investigations") });
  if (listed?.status !== 200 || !Array.isArray(listed.json)) return false;
  return (listed.json as Record<string, unknown>[]).some((row) => row["id"] === caseId && (row["level"] === "editor" || row["level"] === "author"));
}

async function rightsAndPlaces(req: Request, conduit: Conduit, caseId: string): Promise<{ rights: ReadonlySet<string> | undefined; places: Place }> {
  const reply = await ask(conduit, { path: v1("me", "rights") });
  const rights = reply?.status === 200 ? rightsOf(reply.json) : undefined;
  return { rights, places: placesFor(servedPaths(req), rights, caseId, "trends") };
}

async function listGet(req: Request, res: Response, conduit: Conduit, caseId: string): Promise<void> {
  const reply = await needed(conduit, res, v1("investigations", caseId, "trends"));
  if (reply === undefined) return;
  const saved = reply.status === 200 ? readSaved(reply.json) : undefined;
  if (saved === undefined) return unreadable(res);
  const { places } = await rightsAndPlaces(req, conduit, caseId);
  draw(res, 200, {
    kind: "list",
    places,
    done: req.query["done"] === "deleted" ? TRENDS_WORDS.deleted : undefined,
    newHref: listHref(caseId, "&new=1"),
    trends: saved.map((t) => ({ href: trendHref(caseId, t.id), title: t.title, outside: t.outside })),
  });
}

/** One trend: the list (its title, and whether it is outside the case's domains), then its figures, then the case's dossiers for Cite in a
 * dossier (FC7, R98: Add to pack is gone). */
async function trendGet(req: Request, res: Response, conduit: Conduit, caseId: string, trendId: string, status = 200, more: Record<string, unknown> = {}): Promise<void> {
  const listed = await needed(conduit, res, v1("investigations", caseId, "trends"));
  if (listed === undefined) return;
  const saved = listed.status === 200 ? readSaved(listed.json) : undefined;
  if (saved === undefined) return unreadable(res);
  const figures = await needed(conduit, res, v1("investigations", caseId, "trends", trendId, "figures"));
  if (figures === undefined) return;
  const named = saved.find((t) => t.id === trendId);
  const { rights, places } = await rightsAndPlaces(req, conduit, caseId);
  const base = { places, toList: listHref(caseId), trendId, action: listHref(caseId), outside: named?.outside === true, ...more };
  if (figures.status === 409) {
    const limit = readLimit(figures.json);
    if (limit === undefined || named === undefined) return unreadable(res);
    return draw(res, 409, { kind: "limit", ...base, title: named.title, limit: TRENDS_WORDS.limit(named.title, limit.kind, limit.wouldBe, limit.cap) });
  }
  const trend = figures.status === 200 ? readFigures(trendId, figures.json) : undefined;
  if (trend === undefined) return unreadable(res);
  if (req.query["delete"] === "1") return draw(res, 200, { kind: "confirm", ...base, title: trend.title, confirm: TRENDS_WORDS.confirmDelete(trend.title) });
  // The F2/C4 review's S3: Delete and Cite are offered as the routes allow them, to an Editor (or Author) of the case who holds
  // the right, never by the right alone (a Viewer may hold `run_analysis` and `record_assessment`).
  const editor = await isEditorOf(conduit, caseId);
  let dossiers: { id: string; title: string }[] | undefined;
  if (editor && rights?.has("record_assessment") === true) {
    const reply = await ask(conduit, { path: v1("investigations", caseId, "dossiers") });
    dossiers = reply?.status === 200 ? readDossiers(reply.json) : undefined;
  }
  draw(res, status, {
    kind: "trend",
    ...base,
    trend,
    canDelete: editor && rights?.has("run_analysis") === true,
    deleteHref: trendHref(caseId, trendId, "&delete=1"),
    dossiers: dossiers?.map((d, n) => ({ ...d, checked: n === 0 })),
    dossiersHref: `/cases/dossiers?case=${encodeURIComponent(caseId)}`,
  });
}

// ------------------------------------------------------------------------------------------------ a trend built (slice GR4d2)
//
// "New trend" in two steps with no script (Q1 (a)): step 1 is a GET form (the title, what it counts, the event types from the options);
// step 2 the same page with step 1's choices in the address, offering only what every chosen event type declares (or the alert fields).
// Preview and Save trend are POSTs: the preview is drawn on the POST's own answer (Q2 (a): it is audited, so no GET previews), and a save
// is a 303 to the new trend. Every choice is from the options the Conduit sent; a filter's value is a literal compared for equality,
// never parsed (rule 8, Q3 (a)). Event types posted by hand are the route's to refuse (`check_in_case_domains`, its 422).

const FILTER_ROWS = 5;
const FILTER_MOST = 9;

interface Build {
  title: string;
  source: string;
  types: string[];
  measure: string;
  measureField: string;
  interval: string;
  weeks: string;
  groupBy: string;
  filters: { field: string; value: string }[];
}

const listOf = (source: unknown, name: string): string[] => {
  const value = typeof source === "object" && source !== null ? (source as Record<string, unknown>)[name] : undefined;
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : typeof value === "string" ? [value] : [];
};

function buildOf(source: unknown): Build {
  const one = (name: string): string => (listOf(source, name)[0] ?? "").trim();
  const filters: Build["filters"] = [];
  for (let n = 1; n <= FILTER_MOST; n += 1) {
    const field = one(`filter_field_${n}`);
    if (field !== "") filters.push({ field, value: listOf(source, `filter_value_${n}`)[0] ?? "" });
  }
  return {
    title: one("title"),
    source: one("source") || "events",
    types: listOf(source, "types"),
    measure: one("measure") || "count",
    measureField: one("measure_field"),
    interval: one("interval") || "week",
    weeks: one("weeks") || "12",
    groupBy: one("group_by"),
    filters,
  };
}

/** What step 2 may offer: for events, only the fields every chosen type declares; for alerts, the alert fields. */
function offeredOf(build: Build, options: TrendOptionsView): { numbers: string[]; groups: string[]; filterFields: string[] } {
  if (build.source === "alerts") {
    const names = options.alertFields.map((f) => f.name);
    return { numbers: [], groups: names, filterFields: names };
  }
  const chosen = options.eventTypes.filter((t) => build.types.includes(t.name));
  const shared = (kind: string): string[] => {
    if (chosen.length === 0) return [];
    const [first, ...rest] = chosen as [TrendOptionsView["eventTypes"][number], ...TrendOptionsView["eventTypes"]];
    return first.fields.filter((f) => f.kind === kind && rest.every((t) => t.fields.some((g) => g.name === f.name && g.kind === kind))).map((f) => f.name);
  };
  const numbers = shared("number");
  const groups = ["event_type", ...shared("category")];
  // A filter is the route's category check (`trends.py`: `declared(f.field, "category")`): a number offered there is refused every time.
  return { numbers, groups, filterFields: shared("category") };
}

/** A problem of the builder and the field it is about, by that field's id (0.7.5 batch 4, REQ-008: in the summary, linked to the field,
 * and said at the field). */
interface BuildError {
  field: string;
  text: string;
}

function stepOneErrors(build: Build): BuildError[] {
  const E = BUILD_WORDS.errors;
  const errors: BuildError[] = [];
  if (build.title === "") errors.push({ field: "trend-title", text: E.title });
  else if (build.title.length > 120) errors.push({ field: "trend-title", text: E.titleLong });
  if (build.source !== "events" && build.source !== "alerts") errors.push({ field: "source", text: E.source });
  if (build.source === "events" && build.types.length === 0) errors.push({ field: "types", text: E.types });
  if (build.types.length > 12) errors.push({ field: "types", text: E.typesMany });
  return errors;
}

/** The row (1 to five) of the first filter that `bad` finds, as its field's id. */
const filterRow = (build: Build, prefix: string, bad: (f: Build["filters"][number]) => boolean): string => `${prefix}-${Math.max(0, build.filters.findIndex(bad)) + 1}`;

function stepTwoErrors(build: Build, offered: ReturnType<typeof offeredOf>): BuildError[] {
  const E = BUILD_WORDS.errors;
  const errors = stepOneErrors(build);
  if (!/^[0-9]{1,3}$/.test(build.weeks) || Number(build.weeks) < 1 || Number(build.weeks) > 104) errors.push({ field: "trend-weeks", text: E.weeks });
  if (build.measure !== "count" && !(build.measure === "sum" && build.source === "events")) errors.push({ field: "measure", text: E.measure });
  if (build.measure === "sum" && !offered.numbers.includes(build.measureField)) errors.push({ field: "measure-field", text: E.measureField });
  if (build.groupBy !== "" && !offered.groups.includes(build.groupBy)) errors.push({ field: "group-by", text: E.groupBy });
  if (build.interval !== "week" && build.interval !== "month") errors.push({ field: "interval", text: E.measure });
  if (build.filters.length > FILTER_ROWS) errors.push({ field: "filter-field-1", text: E.filtersMany });
  if (build.filters.some((f) => !offered.filterFields.includes(f.field))) errors.push({ field: filterRow(build, "filter-field", (f) => !offered.filterFields.includes(f.field)), text: E.filterField });
  if (build.filters.some((f) => f.value.trim() === "")) errors.push({ field: filterRow(build, "filter-value", (f) => f.value.trim() === ""), text: E.filterValue });
  if (build.filters.some((f) => f.value.length > 200)) errors.push({ field: filterRow(build, "filter-value", (f) => f.value.length > 200), text: E.filterLong });
  return errors.filter((e, i) => errors.findIndex((o) => o.field === e.field && o.text === e.text) === i);
}

/** The view's summary (each problem linked to its field) and each field's own message (the first said of it). */
function errorsView(errors: BuildError[]): { errors: { text: string; href?: string }[]; errorAt: Record<string, string> } {
  const errorAt: Record<string, string> = {};
  for (const e of errors) if (e.field !== "") errorAt[e.field] ??= e.text;
  return { errors: errors.map((e) => (e.field === "" ? { text: e.text } : { text: e.text, href: `#${e.field}` })), errorAt };
}

/** The `TrendDefinitionInput` the form describes, every field in the schema's own names. */
function definitionOf(build: Build): Record<string, unknown> {
  return {
    title: build.title,
    source: build.source,
    event_types: build.source === "alerts" ? [] : build.types,
    measure: build.measure,
    measure_field: build.measure === "sum" ? build.measureField : null,
    interval: build.interval,
    weeks: Number(build.weeks),
    group_by: build.groupBy === "" ? null : build.groupBy,
    filters: build.filters.map((f) => ({ field: f.field, value: f.value })),
  };
}

function drawBuild(res: Response, status: number, caseId: string, step: 1 | 2, build: Build, options: TrendOptionsView, more: Record<string, unknown> = {}): void {
  const offered = offeredOf(build, options);
  const radios = (values: { value: string; label: string }[], chosen: string): { value: string; label: string; checked: boolean }[] =>
    values.map((v) => ({ ...v, checked: v.value === chosen }));
  const fieldLabel = (name: string): string => (name === "event_type" ? BUILD_WORDS.eventType : name.replace(/_/g, " "));
  draw(res, status, {
    kind: "build",
    step,
    caseId,
    path: PATH,
    action: listHref(caseId),
    toList: listHref(caseId),
    title: build.title,
    sources: radios([...BUILD_WORDS.sources], build.source),
    types: options.eventTypes.map((t) => ({ value: t.name, label: t.label, checked: build.types.includes(t.name) })),
    carried: [["title", build.title], ["source", build.source], ...build.types.map((t) => ["types", t])],
    alerts: build.source === "alerts",
    measures: radios(build.source === "alerts" ? [{ value: "count", label: BUILD_WORDS.measures["count"] as string }] : (["count", "sum"] as const).map((m) => ({ value: m, label: BUILD_WORDS.measures[m] as string })), build.measure),
    numbers: radios(offered.numbers.map((n) => ({ value: n, label: fieldLabel(n) })), build.measureField),
    intervals: radios([...BUILD_WORDS.intervals], build.interval),
    weeks: build.weeks,
    groups: radios([{ value: "", label: BUILD_WORDS.nothing }, ...offered.groups.map((g) => ({ value: g, label: fieldLabel(g) }))], build.groupBy),
    filters: Array.from({ length: FILTER_ROWS }, (_, i) => ({
      n: i + 1,
      options: [{ value: "", label: BUILD_WORDS.noField, selected: (build.filters[i]?.field ?? "") === "" }, ...offered.filterFields.map((f) => ({ value: f, label: fieldLabel(f), selected: build.filters[i]?.field === f }))],
      value: build.filters[i]?.value ?? "",
    })),
    errors: [],
    ...more,
  });
}

async function readOptionsOf(conduit: Conduit, res: Response, caseId: string): Promise<TrendOptionsView | undefined> {
  const reply = await needed(conduit, res, v1("investigations", caseId, "trends", "options"));
  if (reply === undefined) return undefined;
  const options = reply.status === 200 ? readOptions(reply.json) : undefined;
  if (options === undefined) return void unreadable(res);
  return options;
}

async function builderGet(req: Request, res: Response, conduit: Conduit, caseId: string): Promise<void> {
  const options = await readOptionsOf(conduit, res, caseId);
  if (options === undefined) return;
  const build = buildOf(req.query);
  if (req.query["next"] !== "1") return drawBuild(res, 200, caseId, 1, build, options);
  const errors = stepOneErrors(build);
  if (errors.length > 0) return drawBuild(res, 400, caseId, 1, build, options, errorsView(errors));
  drawBuild(res, 200, caseId, 2, build, options);
}

/** The route's own sentence only where it names a choice of the form; otherwise the page's (never an internal word). */
function refusedWords(detail: unknown, build: Build, options: TrendOptionsView): string {
  if (typeof detail !== "string") return BUILD_WORDS.refused;
  const names = [...options.eventTypes.filter((t) => build.types.includes(t.name)).map((t) => t.label), ...offeredOf(build, options).filterFields];
  return names.some((n) => detail.includes(n)) ? detail : BUILD_WORDS.refused;
}

async function builderPost(req: Request, res: Response, caseId: string, action: "preview" | "save"): Promise<void> {
  const conduit = await open(req, res);
  if (conduit === undefined) return;
  const options = await readOptionsOf(conduit, res, caseId);
  if (options === undefined) return;
  const build = buildOf(req.body);
  const errors = stepTwoErrors(build, offeredOf(build, options));
  if (errors.length > 0) return drawBuild(res, 400, caseId, 2, build, options, errorsView(errors));
  const sent = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "trends", ...(action === "preview" ? ["preview"] : [])), json: definitionOf(build) });
  if (sent === undefined || sent.status >= 500) return unreadable(res);
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  const body = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>) : {};
  if (action === "save" && sent.status === 201) {
    const made = identifier(body["id"]);
    return made === undefined ? unreadable(res) : void res.redirect(303, trendHref(caseId, made));
  }
  if (action === "preview" && sent.status === 200) {
    const trend = readFigures("preview", sent.json);
    if (trend === undefined) return unreadable(res);
    return drawBuild(res, 200, caseId, 2, build, options, { trend });
  }
  if (sent.status === 409) {
    const limit = readLimit(sent.json);
    if (limit === undefined) return unreadable(res);
    return drawBuild(res, 409, caseId, 2, build, options, { limit: TRENDS_WORDS.limit(build.title, limit.kind, limit.wouldBe, limit.cap), limitWay: BUILD_WORDS.limitWay });
  }
  // The route's refusal of what is counted is about the trend as a whole (the event types chosen at the first step, which this step
  // carries hidden): in the summary, linked to no field, as no field here could say it.
  if (sent.status === 422 && body["error"] === "trend_refused") {
    return drawBuild(res, 422, caseId, 2, build, options, errorsView([{ field: "", text: refusedWords(body["detail"], build, options) }]));
  }
  if (refusedForTheRight(res, sent)) return;
  const detail = body["detail"];
  const rightRefused = typeof detail === "object" && detail !== null && (detail as Record<string, unknown>)["error"] === "right_required";
  if (action === "save" && sent.status === 403 && !rightRefused) return draw(res, 403, { kind: "level", toList: listHref(caseId), level: BUILD_WORDS.level });
  return notFound(res);
}

async function trendsGet(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  if (caseId !== undefined && req.query["new"] === "1") {
    const conduit = await open(req, res);
    if (conduit === undefined) return;
    return builderGet(req, res, conduit, caseId);
  }
  const trendId = req.query["trend"] === undefined ? undefined : identifier(req.query["trend"]);
  if (caseId === undefined || (req.query["trend"] !== undefined && trendId === undefined)) return notFound(res);
  const conduit = await open(req, res);
  if (conduit === undefined) return;
  return trendId === undefined ? listGet(req, res, conduit, caseId) : trendGet(req, res, conduit, caseId, trendId);
}

const fieldOf = (body: unknown, name: string): string | undefined => {
  const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
  return typeof value === "string" ? value : undefined;
};

async function trendsPost(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  const action = fieldOf(req.body, "action");
  if (caseId !== undefined && (action === "preview" || action === "save")) return builderPost(req, res, caseId, action);
  const trendId = identifier(fieldOf(req.body, "trend"));
  // FC7 (R98): Cite in a dossier, in place of Add to pack. The trend is saved as a result, its figures counted by the Conduit as the
  // person (`POST …/results`), and that result cited in the chosen dossier (`POST …/dossiers/{d}/results`). Two calls, in that order: a
  // save that is not cited stays a saved result of the case, which the Dossiers page lists; nothing is lost.
  const dossierId = action === "cite" ? identifier(fieldOf(req.body, "dossier")) : undefined;
  const side = fieldOf(req.body, "side");
  if (caseId === undefined || trendId === undefined || (action !== "delete" && action !== "cite")) return notFound(res);
  if (action === "cite" && (dossierId === undefined || (side !== "for" && side !== "against"))) return notFound(res);
  const conduit = await open(req, res);
  if (conduit === undefined) return;
  let sent =
    action === "delete"
      ? await ask(conduit, { method: "DELETE", path: v1("investigations", caseId, "trends", trendId) })
      : await ask(conduit, { method: "POST", path: v1("investigations", caseId, "results"), json: { kind: "trend", trend_id: trendId } });
  if (action === "cite" && sent !== undefined && sent.status === 201) {
    const resultId = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>)["id"] : undefined;
    if (typeof resultId !== "string") return unreadable(res);
    sent = await ask(conduit, {
      method: "POST",
      path: v1("investigations", caseId, "dossiers", dossierId as string, "results"),
      json: { result_id: resultId, side, comment: "" },
    });
    if (sent !== undefined && sent.status === 201) {
      req.session.dossiersDone = { caseId, done: "resultCited" };
      return res.redirect(303, `/cases/dossiers?case=${encodeURIComponent(caseId)}&dossier=${encodeURIComponent(dossierId as string)}`);
    }
  }
  if (sent === undefined || sent.status >= 500) return unreadable(res);
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (action === "delete" && sent.status === 204) return res.redirect(303, listHref(caseId, "&done=deleted"));
  // A right not held is said with the right named (0.7.5 batch 4, REQ-044); the level not enough (the case's own 403, which names no
  // right) the page's sentence.
  if (refusedForTheRight(res, sent)) return;
  const detail = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>)["detail"] : undefined;
  const rightRefused = typeof detail === "object" && detail !== null && (detail as Record<string, unknown>)["error"] === "right_required";
  if (sent.status === 403 && !rightRefused) return draw(res, 403, { kind: "level", toList: listHref(caseId), level: action === "delete" ? TRENDS_WORDS.levelDelete : TRENDS_WORDS.levelAdd });
  return notFound(res);
}

async function trendsHandler(req: Request, res: Response): Promise<void> {
  return req.method === "POST" ? trendsPost(req, res) : trendsGet(req, res);
}

export const trendsPage: PageModule = {
  id: "reports-trends",
  path: PATH,
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: trendsHandler,
};
