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
 *
 * **Batch 9 (0.7.5; R52, R53): two leaves of the Alert rules tree.** `part=several` is *Alert rules over several items* (the watched
 * patterns above, saved here as rules; it reads the monitors and the patterns alone); no part, or `part=hotlists`, is *Hotlists* (it
 * reads the hotlists alone). A hotlist takes any value, matched exactly, by its start, by containing it or by a pattern, in any
 * identifier or one kind (`match`, `look_in`; each sent only when it is not the contract's default, so a hotlist added as before is the
 * same body as before). *Check what it matches* (`action=check`) posts the same form: one `POST …/hotlists/check` of exactly the value,
 * the match and the kind, and the page drawn again (200) with the fields as typed and what it would match, saving nothing. A value the
 * service will not take (422 `hotlist_value_refused`) is the error summary and the field's message, in the service's words.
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
import { ANY_KIND, EVERY, MATCHES, WATCHES_WORDS, WEEKDAYS, isMatch, readCheck, readHotlists, readMonitors, readPatterns, valueRefused } from "./views/watchesWords.js";
import type { WatchPart } from "./views/watchesWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

export const WATCHES_PATH = "/watches";
const PATTERNS_PATH = "/cases/patterns";
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
/** The part's own address: Hotlists' is the page's with no part (`/watches` with no part is Hotlists). */
const pageHref = (caseId: string, tail = "", part: WatchPart = "hotlists"): string =>
  `${WATCHES_PATH}?case=${encodeURIComponent(caseId)}${part === "several" ? "&part=several" : ""}${tail}`;

/** Batch 9 (R52): the part the address names; none is Hotlists; anything else is a path nothing serves. */
function partOf(req: Request): WatchPart | undefined {
  const part = req.query["part"];
  if (part === undefined || part === "hotlists") return "hotlists";
  return part === "several" ? "several" : undefined;
}

function draw(res: Response, status: number, view: Record<string, unknown>, part: WatchPart = "hotlists"): void {
  res.status(status).render("watches", { title: WATCHES_WORDS.titles[part], page: "watches", words: WATCHES_WORDS, view: { part, ...view } });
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

/** What the hotlist form was sent with, drawn back as typed (batch 9: with how to match it and where to look). */
interface Typed {
  identifier: string;
  day: string;
  month: string;
  year: string;
  match: string;
  lookIn: string;
}

/** The page's part as the person reads it, with anything `more` adds (an error against a blank, what a check found). */
async function drawPage(req: Request, res: Response, caseId: string, conduit: Conduit, status: number, more: Record<string, unknown>, part: WatchPart): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const unreadable = (): void => draw(res, 502, { kind: "unreadable" }, part);
  // Batch 4, REQ-044: a refusal about the person is named; any other is the page of a path nothing serves (rule 3).
  const refused = (reply: Reply): void =>
    answerRefusal(res, reply.status, reply.json, { text: WATCHES_WORDS.back, href: "/rules?case=" + encodeURIComponent(caseId) });
  /** One read: its answer, or `undefined` once the page has answered for it. */
  const read = async (path: string): Promise<Reply | undefined> => {
    const reply = await ask(conduit, { path });
    if (reply === undefined || reply.status >= 500) return void unreadable();
    if (reply.status === 401) return void draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") }, part);
    if (reply.status >= 400) return void refused(reply);
    return reply;
  };
  const done = typeof req.query["done"] === "string" && Object.hasOwn(WATCHES_WORDS.done, req.query["done"]) ? WATCHES_WORDS.done[req.query["done"]] : undefined;
  const problem = typeof req.query["problem"] === "string" && Object.hasOwn(WATCHES_WORDS.problems, req.query["problem"]) ? WATCHES_WORDS.problems[req.query["problem"]] : undefined;
  const common = { kind: "page", action: pageHref(caseId, "", part), problem, back: `/rules?case=${encodeURIComponent(caseId)}` };

  if (part === "several") {
    const monitors = await read(v1("investigations", caseId, "monitors"));
    if (monitors === undefined) return;
    const patternsReply = await read(v1("investigations", caseId, "patterns"));
    if (patternsReply === undefined) return;
    const patterns = readPatterns(patternsReply.json);
    const watches = patterns === undefined ? undefined : readMonitors(monitors.json, patterns);
    if (patterns === undefined || watches === undefined) {
      settings.log("pages: watches: the rules over several items could not be read (502)");
      return unreadable();
    }
    showRulesAndAlerts(req, res, caseId, "rules-several");
    const served = (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set<string>();
    return draw(res, status, {
      ...common,
      said: done,
      builder: served.has(PATTERNS_PATH) ? `${PATTERNS_PATH}?case=${encodeURIComponent(caseId)}` : undefined,
      // RULE-ED part 5 (R113): a saved pattern saved as a rule of the case, through the rule editor.
      ruleFromPattern: `/rules?case=${encodeURIComponent(caseId)}&new=pattern`,
      watches: watches.map((w) => ({
        ...w,
        every: EVERY.map((e) => ({ ...e, checked: e.value === w.every })),
        hours: Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, "0")}:00`, selected: h === w.hour })),
        weekdays: WEEKDAYS.map((d, i) => ({ value: String(i + 1), label: d, selected: i + 1 === w.weekday })),
      })),
      patterns: patterns.map((p) => ({ value: p.id, label: p.name })),
      ...more,
    }, part);
  }

  // RM3b: the reader's own hotlists, and whether the deployment lets them choose who a hotlist's alerts reach; batch 9, the kinds.
  const hotlistsReply = await read(v1("investigations", caseId, "hotlists"));
  if (hotlistsReply === undefined) return;
  const hotlists = readHotlists(hotlistsReply.json);
  if (hotlists === undefined) {
    settings.log("pages: watches: the hotlists could not be read (502)");
    return unreadable();
  }
  showRulesAndAlerts(req, res, caseId, "hotlists");
  // Batch 4, REQ-026: the hotlist just kept, said by its value and pointed out in the list.
  const addedId = req.query["done"] === "hotlist" ? identifier(req.query["added"]) : undefined;
  const added = addedId === undefined ? undefined : hotlists.hotlists.find((h) => h.id === addedId);
  const typed = (more["typed"] as Typed | undefined) ?? { identifier: "", day: "", month: "", year: "", match: "exact", lookIn: ANY_KIND };
  // Batch 9 (R53): Look in is any identifier or one kind the service names; with none named it is not drawn (any identifier is sent
  // by leaving it out). Fewer than seven choices are radios, more a select (REQ-006, the pack's rule for choices).
  const lookIn = hotlists.kinds.length === 0 ? undefined : {
    asSelect: hotlists.kinds.length + 1 >= 7,
    items: [{ value: ANY_KIND, label: WATCHES_WORDS.anyKind }, ...hotlists.kinds.map((k) => ({ value: k, label: k }))].map((c) => ({ ...c, checked: c.value === typed.lookIn })),
  };
  draw(res, status, {
    ...common,
    said: added ? undefined : done,
    added: added ? { text: WATCHES_WORDS.added(added.identifier), href: `#hotlist-${added.id}` } : undefined,
    hotlists: hotlists.hotlists.map((h) => ({ ...h, justAdded: h.id === added?.id, choices: WATCHES_WORDS.audienceChoices.map((c) => ({ ...c, checked: c.value === h.audience })) })),
    audienceEditable: hotlists.editable,
    newAudience: WATCHES_WORDS.audienceChoices.map((c) => ({ ...c, checked: c.value === (more["typed"] ? (more["audience"] as string | undefined) ?? hotlists.byDefault : hotlists.byDefault) })),
    matches: MATCHES.map((m) => ({ value: m.value, label: m.label, checked: m.value === typed.match })),
    lookIn,
    ...more,
    typed,
  }, part);
}

async function watchesGet(req: Request, res: Response, caseId: string, part: WatchPart): Promise<void> {
  const conduit = await open(req, res, req.app.locals["studio"] as Settings);
  if (conduit === undefined) return;
  await drawPage(req, res, caseId, conduit, 200, {}, part);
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
  // Batch 9 (R52): the part a form belongs to is its action's: a rule over several items' two forms, or a hotlist's.
  const part: WatchPart = action === "watch" || action === "schedule" ? "several" : "hotlists";
  const back = (tail: string): void => res.redirect(303, pageHref(caseId, `&${tail}`, part));
  const again = (status: number, more: Record<string, unknown>): Promise<void> => drawPage(req, res, caseId, conduit, status, more, part);
  let call: Call;
  if (action === "watch") {
    const pattern = field(req.body, "pattern");
    if (pattern === "") return again(400, { errors: { pattern: WATCHES_WORDS.errors["pattern"] }, hrefs: { pattern: "#pattern" } });
    const id = identifier(pattern);
    if (id === undefined) return notFound(res);
    call = { method: "POST", path: v1("investigations", caseId, "monitors"), json: { pattern_id: id } };
  } else if (action === "schedule") {
    const monitor = identifier(field(req.body, "monitor"));
    const every = field(req.body, "every");
    const hour = field(req.body, "hour");
    const weekday = field(req.body, "weekday");
    if (monitor === undefined || !EVERY.some((e) => e.value === every)) return notFound(res);
    if (every !== "never" && !/^(?:[0-9]|1[0-9]|2[0-3])$/.test(hour)) return again(400, { errors: { hour: WATCHES_WORDS.errors["hour"] }, hrefs: { hour: `#hour-${monitor}` }, errorMonitor: monitor });
    if (every === "weekly" && !/^[1-7]$/.test(weekday)) return again(400, { errors: { weekday: WATCHES_WORDS.errors["weekday"] }, hrefs: { weekday: `#weekday-${monitor}` }, errorMonitor: monitor });
    const json = every === "never" ? { every } : every === "weekly" ? { every, hour: Number(hour), weekday: Number(weekday) } : { every, hour: Number(hour) };
    call = { method: "PUT", path: v1("investigations", caseId, "monitors", monitor, "schedule"), json };
  } else if (action === "hotlist" || action === "check") {
    // RM3b: a new hotlist: its value as typed, its review date from the date input, and (where the deployment lets the owner choose)
    // whom its alerts reach. Batch 9 (R53): how to match it and where to look, each the contract's code; a check sends the value, the
    // match and the kind alone, and needs no date.
    const identifierTyped = field(req.body, "identifier").trim();
    const d = field(req.body, "review-day").trim();
    const m = field(req.body, "review-month").trim();
    const y = field(req.body, "review-year").trim();
    const matchSent = field(req.body, "match");
    const lookInSent = field(req.body, "look_in");
    const match = matchSent === "" ? "exact" : matchSent;
    const lookIn = lookInSent === "" ? ANY_KIND : lookInSent;
    // A choice the form does not offer is a form the page did not draw. A kind is the service's to know: one it does not name is its
    // refusal (422), said in its words.
    if (!isMatch(match) || lookIn.length > 200) return notFound(res);
    const audience = field(req.body, "audience");
    if (audience !== "" && audience !== "only_me" && audience !== "team") return notFound(res);
    const review = /^\d{1,2}$/.test(d) && /^\d{1,2}$/.test(m) && /^\d{4}$/.test(y) ? `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}` : undefined;
    // A month or day no calendar has (13, 32, 00) is an invalid date, whose `toISOString` throws: not a date, never the service's 500.
    const asDate = review === undefined ? undefined : new Date(`${review}T00:00:00Z`);
    const real = asDate !== undefined && !Number.isNaN(asDate.getTime()) && asDate.toISOString().slice(0, 10) === review;
    const typed: Typed = { identifier: identifierTyped.slice(0, 200), day: d.slice(0, 2), month: m.slice(0, 2), year: y.slice(0, 4), match, lookIn };
    const kept = { typed, audience: audience || undefined };
    if (identifierTyped === "" || identifierTyped.length > 200) return again(400, { errors: { identifier: WATCHES_WORDS.errors["identifier"] }, hrefs: { identifier: "#identifier" }, ...kept });
    const chosen = { ...(match !== "exact" ? { match } : {}), ...(lookIn !== ANY_KIND ? { look_in: lookIn } : {}) };
    if (action === "check") return checkPost(req, res, caseId, conduit, { identifier: identifierTyped, match, look_in: lookIn }, kept);
    if (!real) return again(400, { errors: { date: WATCHES_WORDS.errors["date"] }, hrefs: { date: "#review-day" }, ...kept });
    if ((review as string) <= new Date().toISOString().slice(0, 10)) return again(400, { errors: { date: WATCHES_WORDS.errors["future"] }, hrefs: { date: "#review-day" }, ...kept });
    call = { method: "POST", path: v1("investigations", caseId, "hotlists"), json: { identifier: identifierTyped, review_date: review, ...(audience ? { audience } : {}), ...chosen } };
    const sent = await ask(conduit, call);
    // Batch 9 (R53): a value the service will not take, in its words, at the field.
    const said = sent === undefined ? undefined : valueRefused(sent.status, sent.json);
    if (said !== undefined) return again(422, { errors: { identifier: said }, hrefs: { identifier: "#identifier" }, ...kept });
    return answered(res, sent, action, back);
  } else if (action === "audience") {
    const hotlist = identifier(field(req.body, "hotlist"));
    const audience = field(req.body, "audience");
    if (hotlist === undefined || (audience !== "only_me" && audience !== "team")) return notFound(res);
    call = { method: "PUT", path: v1("investigations", caseId, "hotlists", hotlist, "audience"), json: { audience } };
  } else {
    return notFound(res);
  }
  return answered(res, await ask(conduit, call), action, back);
}

/** A write's answer: a 303 back to its part with what was done, or the page's own words for a refusal. */
function answered(res: Response, sent: Reply | undefined, action: string, back: (tail: string) => void): void {
  const part: WatchPart = action === "watch" || action === "schedule" ? "several" : "hotlists";
  if (sent === undefined || sent.status >= 500) return draw(res, 502, { kind: "unreadable" }, part);
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") }, part);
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
  if (sent.status === 403 && typeof body["detail"] === "string") return back(action === "hotlist" ? "problem=hotlistLevel" : "problem=level");
  return notFound(res);
}

/**
 * Batch 9 (R53): *Check what it matches*. One `POST …/hotlists/check` of exactly the value, the match and the kind, then the page drawn
 * again with the fields as typed and what it found, in an inset; nothing is saved, and the answer is no redirect (a check changes
 * nothing to come back to). A Viewer may check. A value refused is the add's own error; any other refusal the add's words.
 */
async function checkPost(req: Request, res: Response, caseId: string, conduit: Conduit, json: { identifier: string; match: string; look_in: string }, kept: Record<string, unknown>): Promise<void> {
  const again = (status: number, more: Record<string, unknown>): Promise<void> => drawPage(req, res, caseId, conduit, status, { ...kept, ...more }, "hotlists");
  const sent = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "hotlists", "check"), json });
  if (sent === undefined || sent.status >= 500) return draw(res, 502, { kind: "unreadable" });
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  const said = valueRefused(sent.status, sent.json);
  if (said !== undefined) return again(422, { errors: { identifier: said }, hrefs: { identifier: "#identifier" } });
  if (sent.status >= 400) {
    // Batch 4, REQ-044: a refusal about the person is named; any other is the page of a path nothing serves (rule 3).
    return answerRefusal(res, sent.status, sent.json, { text: WATCHES_WORDS.back, href: "/rules?case=" + encodeURIComponent(caseId) });
  }
  const checked = sent.status === 200 ? readCheck(sent.json, json.look_in) : undefined;
  if (checked === undefined) {
    (req.app.locals["studio"] as Settings).log("pages: watches: what a hotlist value would match could not be read (502)");
    return draw(res, 502, { kind: "unreadable" });
  }
  return again(200, { checked });
}

async function watchesHandler(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  if (caseId === undefined) return notFound(res);
  if (req.method === "POST") return watchesPost(req, res, caseId);
  const part = partOf(req);
  if (part === undefined) return notFound(res);
  return watchesGet(req, res, caseId, part);
}

export const watchesPage: PageModule = {
  id: "alert-watches",
  path: "/watches",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: watchesHandler,
};
