/**
 * Rules and Monitoring's *What raises alerts*, a page of the GOV.UK tree (slice RM2a1; ADR-146 decision 5; ADR-152 decisions 5, 6, 7 and
 * 12; FUNCTIONS row `alert-rules`; scenario RU; the reports and alerts briefs of 28 November 2026, every question answered (a)):
 *
 *   GET /rules?case={case id}[&name=…&maker=…&source=…&dataset=…&owner=…&state=…]
 *
 * Every rule of the case and every watch of the reader's, in the order sent, with the alerts suppressed today beside each, then the
 * screening lists beneath, read-only. Rules and Monitoring's own address (`spec/02_GLASS_FRONTEND.md`: "Rules and Monitoring has one,
 * `/rules`"; INDEX O5 (a)). Two reads, as the person, through the same door a script's call takes (`conduit.ts`):
 * `GET /v1/investigations/{id}/alert-sources` and `GET /v1/screening-lists`, each asking `read_alert_queue` and the place.
 *
 * **Access control is the Conduit's, and this page adds none and takes none away** (rules 3 and 4; decision 5). Any refusal of either read
 * is the unknown path's page, with none of the Conduit's words; a 401 the Studio's words to sign in again; a failure or a body the strict
 * reader cannot read, "could not be read" (502). The column filters (Q1 (a)) are the page's, applied **to the rows the route sent and to
 * their shown words alone**, as React's are: never sent to the Conduit, which takes none, and deciding nothing about access. The lists'
 * subscribe and refresh stay the Studio's (Q2 (a)). `GET` is the only method it answers. The row's route stays empty until the editor's
 * parts make the function whole (RM2b3, RM2b4).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { answerRefusal } from "./rulesRefused.js";
import { FILTERED, RULES_PATH, RULES_WORDS, filtered, readLists, readSources, rulesHref } from "./views/rulesWords.js";
import type { FilterKey } from "./views/rulesWords.js";
import { refusalWords } from "./views/studioWords.js";
import { heldGet, heldPost } from "./heldRows.js";
import { showRulesAndAlerts } from "./rulesAndAlerts.js";
import { aboutOf } from "./rulesAbout.js";
import type { LeafId } from "./views/rulesAndAlertsNav.js";
import { draftGet, framePost, newRuleGet, newRuleHref } from "./ruleDraft.js";
import { conditionPage, countPage, editorAct, linkPage, patternNewPage } from "./ruleEditor.js";
import { changesGet, ruleGet, ruleHref } from "./rule.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

function draw(res: Response, status: number, view: Record<string, unknown>): void {
  res.status(status).render("rules", { title: RULES_WORDS.title, page: "rules", words: RULES_WORDS, view });
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const unreadable = (res: Response, settings: Settings, status = 502): void => {
  settings.log(`pages: rules: what raises alerts could not be read (${status})`);
  draw(res, status, { kind: "unreadable" });
};

async function ask(conduit: Conduit, path: string): Promise<Reply | undefined> {
  try {
    return await conduit({ path });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const servedPaths = (req: Request): ReadonlySet<string> => (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set();

/** The filters asked for, each as typed (at most 200 characters), and only the six the page draws. */
function filtersOf(req: Request): Partial<Record<FilterKey, string>> {
  const out: Partial<Record<FilterKey, string>> = {};
  for (const { key } of FILTERED) {
    const value = req.query[key];
    if (typeof value === "string" && value.trim() !== "") out[key] = value.slice(0, 200);
  }
  return out;
}

/** The tree's current leaf for the view asked for (`null`: a view that is no leaf of its own). */
function currentLeaf(req: Request): LeafId | null {
  const q = req.query;
  if (q["held"] !== undefined || q["draft"] !== undefined || q["rule"] !== undefined || q["changes"] !== undefined) return null;
  if (q["new"] !== undefined) return "rules-one";
  if (q["part"] === "screening") return "screening";
  return "rules-all";
}

async function rulesGet(req: Request, res: Response): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const caseId = identifier(req.query["case"]);
  if (caseId === undefined) return notFound(res);
  // Batch 9: Rules and alerts' tree on every view of the page. The new-rule editor is One kind of item and the inventory All alert rules;
  // held rows, a draft, a rule and the changes are no leaf of their own. Presentation only: each view asks its own reads.
  showRulesAndAlerts(req, res, caseId, currentLeaf(req));
  // RM6: held rows, the one view that writes.
  if (req.query["held"] !== undefined) {
    if (req.query["held"] !== "1") return notFound(res);
    return req.method === "POST" ? heldPost(req, res, caseId) : heldGet(req, res, caseId);
  }
  // RULE-ED (R113): a draft's condition and count pages, and its actions (remove, Preview, Test, Deploy).
  if (req.query["draft"] !== undefined && (req.query["condition"] !== undefined || req.query["count"] !== undefined || req.query["link"] !== undefined)) {
    if (req.query["link"] !== undefined) return linkPage(req, res, caseId);
    return req.query["condition"] !== undefined ? conditionPage(req, res, caseId) : countPage(req, res, caseId);
  }
  if (req.query["draft"] !== undefined && req.method === "POST" && typeof (req.body as Record<string, unknown> | undefined)?.["act"] === "string") {
    return editorAct(req, res, caseId);
  }
  // RULE-ED part 5: a rule over several items, from one of the writer's own saved patterns.
  if (req.query["new"] === "pattern") return patternNewPage(req, res, caseId);
  // RM2b1: a new rule's frame, and its draft, each of which saves.
  if (req.query["new"] !== undefined || req.query["draft"] !== undefined) {
    if (req.query["new"] !== undefined && req.query["new"] !== "1") return notFound(res);
    if (req.method === "POST") return framePost(req, res, caseId);
    return req.query["draft"] !== undefined ? draftGet(req, res, caseId) : newRuleGet(req, res, caseId);
  }
  if (req.method !== "GET") return notFound(res);
  // RM2a2: one rule, its file, or the case's Changes, on the same page.
  if (req.query["rule"] !== undefined) return ruleGet(req, res, caseId);
  if (req.query["changes"] !== undefined) return req.query["changes"] === "1" ? changesGet(req, res, caseId) : notFound(res);
  // Batch 9: the screening lists, a view of their own (the tree's Screening lists leaf); any other part is a path nothing serves.
  const part = req.query["part"];
  if (part !== undefined && part !== "screening") return notFound(res);
  const screening = part === "screening";
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(res, settings, 503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: rules: the person's access could not be prepared (502)");
    return draw(res, 502, { kind: "unreadable" });
  }
  // One read: the inventory's, or for the screening view the lists' (batch 9: the inventory no longer draws the lists, so reads none).
  const answers: Reply[] = [];
  for (const path of [screening ? v1("screening-lists") : v1("investigations", caseId, "alert-sources")]) {
    const reply = await ask(conduit, path);
    if (reply === undefined || reply.status >= 500) return unreadable(res, settings);
    if (reply.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
    // Batch 4, REQ-044: a refusal about the person is named; any other is the page of a path nothing serves (rule 3).
    if (reply.status >= 400) return answerRefusal(res, reply.status, reply.json, { text: RULES_WORDS.back, href: "/" });
    if (reply.status !== 200) return unreadable(res, settings);
    answers.push(reply);
  }
  if (screening) {
    const lists = readLists(answers[0]?.json);
    if (lists === undefined) return unreadable(res, settings);
    return void res.status(200).render("rules", { title: RULES_WORDS.listsTitle, page: "rules", words: RULES_WORDS, view: { kind: "screening", lists } });
  }
  const rows = readSources(answers[0]?.json);
  if (rows === undefined) return unreadable(res, settings);
  // Batch 9 (R52): what each row is about, from the reads the person may make; a refused one leaves its rows' words saying so.
  const about = await aboutOf(conduit, caseId, rows);
  rows.forEach((row, at) => {
    row.about = about[at];
    row.cells.about = about[at] ?? "";
  });
  const filters = filtersOf(req);
  const watches = servedPaths(req).has("/watches") ? `/watches?case=${encodeURIComponent(caseId)}` : undefined;
  const shown = filtered(rows, filters).map((row) => ({ ...row, href: row.isWatch ? watches : ruleHref(caseId, row.id) }));
  draw(res, 200, {
    kind: "inventory",
    caseId,
    newRuleHref: newRuleHref(caseId),
    action: RULES_PATH,
    filters: FILTERED.map(({ key, label }) => ({ key, label: RULES_WORDS.filterLabel(label), value: filters[key] ?? "" })),
    filtering: Object.keys(filters).length > 0,
    clearHref: rulesHref(caseId),
    all: rows.length,
    shown: RULES_WORDS.shown(shown.length, rows.length),
    rows: shown,
    screeningHref: `${rulesHref(caseId)}&part=screening`,
    changesHref: `${rulesHref(caseId)}&changes=1`,
    heldHref: `${rulesHref(caseId)}&held=1`,
  });
}

export const rulesPage: PageModule = {
  id: "alert-rules",
  path: "/rules",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: rulesGet,
};
