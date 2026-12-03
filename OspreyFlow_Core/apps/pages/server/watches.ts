/**
 * Watches, a page of the GOV.UK tree (slice RM3a; ADR-146 decision 4; ADR-036; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row
 * `alert-watches`; scenario WH; the reports and alerts briefs of 28 November 2026, every question answered (a)):
 *
 *   GET  /watches?case={case id}[&done=…|&problem=…]   the reader's watched patterns, each with its own schedule; a saved pattern to watch
 *   POST /watches?case={case id}                       action=watch (pattern) or action=schedule (monitor, every, hour, weekday); a 303 back
 *
 * Reads, as the person: `GET …/monitors` (`keep_watches`, the place, a Viewer's level; the reader's own watches alone, in the store's
 * query) and `GET …/patterns` (the reader's own saved patterns alone), which also names each watch; a watch whose pattern the reader can
 * no longer read says so, never its id (Q2 (a)). Any refusal of the watches read is the unknown path's page. A watch is made with exactly
 * its pattern's id (`POST …/monitors`, the pattern proved the caller's by the route), and its schedule set with exactly its blanks
 * (`PUT …/monitors/{id}/schedule`, the owner's alone); each refusal is the page's own sentence, matched on the route's code. No watch is
 * ended here: no route ends one (Q1 (a)). The page adds no access rule.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { answerRefusal } from "./rulesRefused.js";
import { refusalWords } from "./views/studioWords.js";
import { showRulesAndAlerts } from "./rulesAndAlerts.js";
import { EVERY, WATCHES_WORDS, WEEKDAYS, readHotlists, readMonitors, readPatterns } from "./views/watchesWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

export const WATCHES_PATH = "/watches";
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const pageHref = (caseId: string, tail = ""): string => `${WATCHES_PATH}?case=${encodeURIComponent(caseId)}${tail}`;

function draw(res: Response, status: number, view: Record<string, unknown>): void {
  res.status(status).render("watches", { title: WATCHES_WORDS.title, page: "watches", words: WATCHES_WORDS, view });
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

/** The page as the person reads it, with anything `more` adds (an error against a blank). */
async function drawPage(req: Request, res: Response, caseId: string, conduit: Conduit, status: number, more: Record<string, unknown>): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const monitors = await ask(conduit, { path: v1("investigations", caseId, "monitors") });
  if (monitors === undefined || monitors.status >= 500) return draw(res, 502, { kind: "unreadable" });
  if (monitors.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  // Batch 4, REQ-044: a refusal about the person is named; any other is the page of a path nothing serves (rule 3).
  const refused = (reply: Reply): void =>
    answerRefusal(res, reply.status, reply.json, { text: WATCHES_WORDS.back, href: "/rules?case=" + encodeURIComponent(caseId) });
  if (monitors.status >= 400) return refused(monitors);
  const patternsReply = await ask(conduit, { path: v1("investigations", caseId, "patterns") });
  if (patternsReply === undefined || patternsReply.status >= 500) return draw(res, 502, { kind: "unreadable" });
  if (patternsReply.status >= 400) return refused(patternsReply);
  // RM3b: the reader's own hotlists, and whether the deployment lets them choose who a hotlist's alerts reach.
  const hotlistsReply = await ask(conduit, { path: v1("investigations", caseId, "hotlists") });
  if (hotlistsReply === undefined || hotlistsReply.status >= 500) return draw(res, 502, { kind: "unreadable" });
  if (hotlistsReply.status >= 400) return refused(hotlistsReply);
  const patterns = readPatterns(patternsReply.json);
  const watches = patterns === undefined ? undefined : readMonitors(monitors.json, patterns);
  const hotlists = readHotlists(hotlistsReply.json);
  if (patterns === undefined || watches === undefined || hotlists === undefined) {
    settings.log("pages: watches: the watches could not be read (502)");
    return draw(res, 502, { kind: "unreadable" });
  }
  // Batch 9: `part` chooses only the tree's current leaf (Several items, or Hotlists, which is also the page with no part).
  showRulesAndAlerts(req, res, caseId, req.query["part"] === "several" ? "rules-several" : "hotlists");
  const done = typeof req.query["done"] === "string" && Object.hasOwn(WATCHES_WORDS.done, req.query["done"]) ? WATCHES_WORDS.done[req.query["done"]] : undefined;
  // Batch 4, REQ-026: the hotlist just kept, said by its number and pointed out in the list.
  const addedId = req.query["done"] === "hotlist" ? identifier(req.query["added"]) : undefined;
  const added = addedId === undefined ? undefined : hotlists.hotlists.find((h) => h.id === addedId);
  const problem = typeof req.query["problem"] === "string" && Object.hasOwn(WATCHES_WORDS.problems, req.query["problem"]) ? WATCHES_WORDS.problems[req.query["problem"]] : undefined;
  draw(res, status, {
    kind: "page",
    action: pageHref(caseId),
    said: added ? undefined : done,
    added: added ? { text: WATCHES_WORDS.added(added.identifier), href: `#hotlist-${added.id}` } : undefined,
    problem,
    watches: watches.map((w) => ({
      ...w,
      every: EVERY.map((e) => ({ ...e, checked: e.value === w.every })),
      hours: Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, "0")}:00`, selected: h === w.hour })),
      weekdays: WEEKDAYS.map((d, i) => ({ value: String(i + 1), label: d, selected: i + 1 === w.weekday })),
    })),
    patterns: patterns.map((p) => ({ value: p.id, label: p.name })),
    hotlists: hotlists.hotlists.map((h) => ({ ...h, justAdded: h.id === added?.id, choices: WATCHES_WORDS.audienceChoices.map((c) => ({ ...c, checked: c.value === h.audience })) })),
    audienceEditable: hotlists.editable,
    newAudience: WATCHES_WORDS.audienceChoices.map((c) => ({ ...c, checked: c.value === hotlists.byDefault })),
    back: `/rules?case=${encodeURIComponent(caseId)}`,
    ...more,
  });
}

async function watchesGet(req: Request, res: Response, caseId: string): Promise<void> {
  const conduit = await open(req, res, req.app.locals["studio"] as Settings);
  if (conduit === undefined) return;
  await drawPage(req, res, caseId, conduit, 200, {});
}

const field = (body: unknown, name: string): string => {
  const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
  return typeof value === "string" ? value : "";
};

async function watchesPost(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const action = field(req.body, "action");
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const back = (tail: string): void => res.redirect(303, pageHref(caseId, `&${tail}`));
  let call: Call;
  if (action === "watch") {
    const pattern = field(req.body, "pattern");
    if (pattern === "") return drawPage(req, res, caseId, conduit, 400, { errors: { pattern: WATCHES_WORDS.errors["pattern"] }, hrefs: { pattern: "#pattern" } });
    const id = identifier(pattern);
    if (id === undefined) return notFound(res);
    call = { method: "POST", path: v1("investigations", caseId, "monitors"), json: { pattern_id: id } };
  } else if (action === "schedule") {
    const monitor = identifier(field(req.body, "monitor"));
    const every = field(req.body, "every");
    const hour = field(req.body, "hour");
    const weekday = field(req.body, "weekday");
    if (monitor === undefined || !EVERY.some((e) => e.value === every)) return notFound(res);
    if (every !== "never" && !/^(?:[0-9]|1[0-9]|2[0-3])$/.test(hour)) return drawPage(req, res, caseId, conduit, 400, { errors: { hour: WATCHES_WORDS.errors["hour"] }, hrefs: { hour: `#hour-${monitor}` }, errorMonitor: monitor });
    if (every === "weekly" && !/^[1-7]$/.test(weekday)) return drawPage(req, res, caseId, conduit, 400, { errors: { weekday: WATCHES_WORDS.errors["weekday"] }, hrefs: { weekday: `#weekday-${monitor}` }, errorMonitor: monitor });
    const json = every === "never" ? { every } : every === "weekly" ? { every, hour: Number(hour), weekday: Number(weekday) } : { every, hour: Number(hour) };
    call = { method: "PUT", path: v1("investigations", caseId, "monitors", monitor, "schedule"), json };
  } else if (action === "hotlist") {
    // RM3b: a new hotlist: its identifier as typed, its review date from the date input, and (where the deployment lets the owner
    // choose) whom its alerts reach.
    const identifierTyped = field(req.body, "identifier").trim();
    const d = field(req.body, "review-day").trim();
    const m = field(req.body, "review-month").trim();
    const y = field(req.body, "review-year").trim();
    const review = /^\d{1,2}$/.test(d) && /^\d{1,2}$/.test(m) && /^\d{4}$/.test(y) ? `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}` : undefined;
    // A month or day no calendar has (13, 32, 00) is an invalid date, whose `toISOString` throws: not a date, never the service's 500.
    const asDate = review === undefined ? undefined : new Date(`${review}T00:00:00Z`);
    const real = asDate !== undefined && !Number.isNaN(asDate.getTime()) && asDate.toISOString().slice(0, 10) === review;
    const typed = { identifier: identifierTyped.slice(0, 200), day: d.slice(0, 2), month: m.slice(0, 2), year: y.slice(0, 4) };
    if (identifierTyped === "" || identifierTyped.length > 200) return drawPage(req, res, caseId, conduit, 400, { errors: { identifier: WATCHES_WORDS.errors["identifier"] }, hrefs: { identifier: "#identifier" }, typed });
    if (!real) return drawPage(req, res, caseId, conduit, 400, { errors: { date: WATCHES_WORDS.errors["date"] }, hrefs: { date: "#review-day" }, typed });
    if ((review as string) <= new Date().toISOString().slice(0, 10)) return drawPage(req, res, caseId, conduit, 400, { errors: { date: WATCHES_WORDS.errors["future"] }, hrefs: { date: "#review-day" }, typed });
    const audience = field(req.body, "audience");
    if (audience !== "" && audience !== "only_me" && audience !== "team") return notFound(res);
    call = { method: "POST", path: v1("investigations", caseId, "hotlists"), json: { identifier: identifierTyped, review_date: review, ...(audience ? { audience } : {}) } };
  } else if (action === "audience") {
    const hotlist = identifier(field(req.body, "hotlist"));
    const audience = field(req.body, "audience");
    if (hotlist === undefined || (audience !== "only_me" && audience !== "team")) return notFound(res);
    call = { method: "PUT", path: v1("investigations", caseId, "hotlists", hotlist, "audience"), json: { audience } };
  } else {
    return notFound(res);
  }
  const sent = await ask(conduit, call);
  if (sent === undefined || sent.status >= 500) return draw(res, 502, { kind: "unreadable" });
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200 || sent.status === 201) {
    // Batch 4, REQ-026: a new hotlist's id goes back with the page, so its row is pointed out.
    const id = action === "hotlist" && typeof sent.json === "object" && sent.json !== null ? identifier((sent.json as Record<string, unknown>)["id"]) : undefined;
    return back(`done=${action === "watch" ? "watched" : action === "schedule" ? "scheduled" : action}${id ? `&added=${encodeURIComponent(id)}` : ""}`);
  }
  const body = typeof sent.json === "object" && sent.json !== null ? (sent.json as Record<string, unknown>) : {};
  if (sent.status === 404 && body["error"] === "monitor_not_found") return back("problem=notYours");
  if (sent.status === 404 && body["error"] === "pattern_not_found") return back("problem=noPattern");
  if (sent.status === 403 && body["error"] === "hotlist_audience_fixed") return back("problem=audienceFixed");
  if (sent.status === 409 && body["error"] === "drawn_not_judged") return back("problem=drawn");
  if (sent.status === 403 && typeof body["detail"] === "string") return back("problem=level");
  return notFound(res);
}

async function watchesHandler(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  if (caseId === undefined) return notFound(res);
  return req.method === "POST" ? watchesPost(req, res, caseId) : watchesGet(req, res, caseId);
}

export const watchesPage: PageModule = {
  id: "alert-watches",
  path: "/watches",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: watchesHandler,
};
