/**
 * One rule's page and *Changes*, on the Rules and Monitoring page of the GOV.UK tree (slice RM2a2; ADR-146 decisions 3, 5 and 6; ADR-109
 * ruling 1; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row `alert-rules`, whose one page this is a view of; scenario RU from RU14):
 *
 *   GET /rules?case={case id}&rule={rule id}[&from={alert id}]     one rule, read-only
 *   GET /rules?case={case id}&rule={rule id}&export=bpmn|dmn        its standard file, as an attachment
 *   GET /rules?case={case id}&changes=1[&offset={n}]                the case's rule audit, 100 at a time
 *
 * **One rule is picked from the reader's own rules list** (`GET /v1/investigations/{id}/rules`; Q1 (a)): there is no route for one rule,
 * and the list is already as the reader (each rule within their dataset reach, in the store's `WHERE`), so an id not in it is the unknown
 * path's page and nothing more is asked. Its sentence is drawn from the rule the list sent, in React's words (`ruleWords.ts`): the
 * sentence route the brief names reads a drawn pattern back as a sentence, and is not asked. Then, each as the person: their rights
 * (`/v1/me/rights`, only to offer *Changes* to a holder of `read_rule_audit`: presentation, the audit route still decides), the rule's
 * versions, a scheduled rule's runs (never asked for a rule that runs as data loads, which the route refuses in words), and the alert it
 * was opened from (ADR-146 decision 6: its explanation in this case, drawn as the inset only when this rule raised it; an alert the reader
 * cannot see, one that is not there and one another rule raised all draw the page as it is without it).
 *
 * **A download is a link** (Q2 (a)): its file is the route's own, sent as it came, with the route's own file name. The route writes the
 * export ledger and the audit; a reload downloads again and is recorded again, as React's download is. It is offered only for a rule the
 * route keeps files for (written as a sentence, naming one dataset); a hand-made address for any other is the unknown path's page.
 *
 * **Access control is the Conduit's, and this page adds none and takes none away** (rules 3 and 4; decision 5). Every refusal of a read
 * that the page draws from is the unknown path's page, with none of the Conduit's words; a 401 the Studio's words to sign in again; a
 * failure or a body the strict reader cannot read, "could not be read" (502).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { identifier } from "./plainName.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { answerRefusal } from "./rulesRefused.js";
import { RULE_WORDS, readAudit, readRules, readSchedule, readVersions, ruleView } from "./views/ruleWords.js";
import { RULES_PATH, RULES_WORDS, rulesHref } from "./views/rulesWords.js";
import { refusalWords } from "./views/studioWords.js";
import { heldHref } from "./heldRows.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const KINDS = ["bpmn", "dmn"];

export const ruleHref = (caseId: string, ruleId: string, more = ""): string =>
  `${RULES_PATH}?case=${encodeURIComponent(caseId)}&rule=${encodeURIComponent(ruleId)}${more}`;
export const changesHref = (caseId: string, offset = 0): string =>
  `${RULES_PATH}?case=${encodeURIComponent(caseId)}&changes=1${offset > 0 ? `&offset=${offset}` : ""}`;

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

function draw(res: Response, status: number, view: Record<string, unknown>): void {
  const title = typeof view["title"] === "string" ? view["title"] : RULES_WORDS.title;
  res.status(status).render("rule", { title, page: "rules", words: RULE_WORDS, view });
}

function unreadable(res: Response, settings: Settings, what: string, status = 502): void {
  settings.log(`pages: rules: ${what} could not be read (${status})`);
  draw(res, status, { kind: "unreadable", message: what === "the changes" ? RULE_WORDS.auditUnreadable : RULE_WORDS.unreadable });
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
    unreadable(res, settings, "the rule", 503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: rules: the person's access could not be prepared (502)");
    draw(res, 502, { kind: "unreadable", message: RULE_WORDS.unreadable });
    return undefined;
  }
}

const RULES_BACK = "Back to all alert rules";
/** What raises alerts in the case a call is to (every call here is under `/v1/investigations/{case}/`), or Home. */
function rulesOfCall(call: Call): string {
  const parts = call.path.split("/");
  return parts[2] === "investigations" && parts[3] ? RULES_PATH + "?case=" + parts[3] : "/";
}

/** A read the page draws from: its body, or `undefined` once the page's own answer is sent (a refusal, an ending, a failure). */
async function readOrAnswer(conduit: Conduit, call: Call, res: Response, settings: Settings, what: string): Promise<Reply | undefined> {
  const reply = await ask(conduit, call);
  if (reply === undefined || reply.status >= 500) return void unreadable(res, settings, what);
  if (reply.status === 401) return void draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  // Batch 4, REQ-044: a refusal about the person is named; any other is the page of a path nothing serves (rule 3).
  if (reply.status >= 400) return void answerRefusal(res, reply.status, reply.json, { text: RULES_BACK, href: rulesOfCall(call) });
  if (reply.status !== 200) return void unreadable(res, settings, what);
  return reply;
}

/** `GET /rules?case=…&rule=…`: one rule, or (with `export`) its file. */
export async function ruleGet(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const ruleId = identifier(req.query["rule"]);
  if (ruleId === undefined) return notFound(res);
  const exporting = req.query["export"];
  if (exporting !== undefined && !(typeof exporting === "string" && KINDS.includes(exporting))) return notFound(res);
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const listed = await readOrAnswer(conduit, { path: v1("investigations", caseId, "rules") }, res, settings, "the rule");
  if (listed === undefined) return;
  const rules = readRules(listed.json);
  if (rules === undefined) return unreadable(res, settings, "the rule");
  const rule = rules.find((r) => r["id"] === ruleId);
  if (rule === undefined) return notFound(res);
  const view = ruleView(rule);

  if (typeof exporting === "string") {
    if (!view.hasFiles) return notFound(res);
    const file = await readOrAnswer(conduit, { path: v1("investigations", caseId, "rules", ruleId, `export.${exporting}`) }, res, settings, "the rule");
    if (file === undefined) return;
    if (file.json !== undefined || !file.text.startsWith("<?xml")) return unreadable(res, settings, "the rule");
    res.status(200);
    res.set("Content-Type", "application/xml; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="${view.fileName(exporting)}"`);
    res.send(file.text);
    return;
  }

  // Only to offer Changes, as React's place does (`RulesPlace.tsx`: an Author of the case, or the administrator): the person's rights and
  // their level on the case, from the case list every case surface reads. Not a gate: the audit route decides. Anything but each route's
  // answer offers nothing.
  const rights = await ask(conduit, { path: v1("me", "rights") });
  const held = rights?.status === 200 && typeof rights.json === "object" && rights.json !== null ? (rights.json as { rights?: unknown }).rights : undefined;
  const cases = await ask(conduit, { path: v1("investigations") });
  const mine = cases?.status === 200 && Array.isArray(cases.json) ? (cases.json as unknown[]).find((c) => typeof c === "object" && c !== null && (c as Record<string, unknown>)["id"] === caseId) : undefined;
  const level = typeof mine === "object" && mine !== null ? (mine as Record<string, unknown>)["level"] : undefined;
  const mayAudit = Array.isArray(held) && held.includes("read_rule_audit") && (level === "author" || held.includes("administer_system"));
  // RM6: the way to Held rows, where React's place offers its tab (an Editor or an Author; the route needs `read_held_rows` too).
  const mayHeld = Array.isArray(held) && held.includes("read_held_rows") && (level === "editor" || level === "author");

  const versionsReply = await readOrAnswer(conduit, { path: v1("investigations", caseId, "rules", ruleId, "versions") }, res, settings, "the rule");
  if (versionsReply === undefined) return;
  const versions = readVersions(versionsReply.json);
  if (versions === undefined) return unreadable(res, settings, "the rule");

  let schedule: ReturnType<typeof readSchedule>;
  if (view.scheduled) {
    const runs = await ask(conduit, { path: v1("investigations", caseId, "rules", ruleId, "runs") });
    // The route's "not a scheduled rule" (422) removes the section alone; any other refusal is the page's.
    if (runs?.status !== 422) {
      if (runs === undefined || runs.status >= 500) return unreadable(res, settings, "the rule");
      if (runs.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
      if (runs.status >= 400) return notFound(res);
      schedule = readSchedule(runs.json);
      if (schedule === undefined) return unreadable(res, settings, "the rule");
    }
  }

  // ADR-146 decision 6: the inset only for an alert of this case this rule raised; every other answer draws the page without it.
  let from: { title: string; href: string } | undefined;
  const fromId = identifier(req.query["from"]);
  if (fromId !== undefined) {
    const raised = await ask(conduit, { path: v1("investigations", caseId, "alert-queue", fromId) });
    const body = raised?.status === 200 && typeof raised.json === "object" && raised.json !== null ? (raised.json as Record<string, unknown>) : undefined;
    const alert = body !== undefined && typeof body["alert"] === "object" && body["alert"] !== null ? (body["alert"] as Record<string, unknown>) : undefined;
    if (alert?.["rule_id"] === `typology:${ruleId}` && typeof body?.["summary"] === "string") {
      from = { title: body["summary"], href: `/alerts?alert=${encodeURIComponent(fromId)}` };
    }
  }

  draw(res, 200, {
    kind: "rule",
    title: view.name,
    rule: view,
    versions,
    schedule,
    from,
    files: view.hasFiles ? KINDS.map((kind) => ({ text: RULE_WORDS.download(kind), href: ruleHref(caseId, ruleId, `&export=${kind}`) })) : undefined,
    alertsHref: `/alert-queue?case=${encodeURIComponent(caseId)}`,
    changesHref: mayAudit ? changesHref(caseId) : undefined,
    heldHref: mayHeld ? heldHref(caseId) : undefined,
    rulesHref: rulesHref(caseId),
    // RULE-ED (R113): a rule with a draft waiting leads to it, where it is previewed, tested and deployed by whoever may.
    draftHref: hasDraft(versionsReply.json) ? `${rulesHref(caseId)}&draft=${encodeURIComponent(ruleId)}` : undefined,
  });
}

/** Whether the rule's versions (`GET …/rules/{id}/versions`, read and checked above) hold a draft. */
const hasDraft = (versions: unknown): boolean =>
  Array.isArray(versions) && versions.some((v) => typeof v === "object" && v !== null && (v as Record<string, unknown>)["status"] === "draft");

/** `GET /rules?case=…&changes=1[&offset=…]`: the case's rule audit, a page at a time, with its total and the way on. */
export async function changesGet(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const asked = req.query["offset"];
  if (asked !== undefined && !(typeof asked === "string" && /^\d{1,6}$/.test(asked))) return notFound(res);
  const offset = asked === undefined ? 0 : Number(asked);
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const call: Call = { path: v1("investigations", caseId, "rules", "audit"), ...(offset > 0 ? { query: { offset } } : {}) };
  const reply = await readOrAnswer(conduit, call, res, settings, "the changes");
  if (reply === undefined) return;
  const audit = readAudit(reply.json);
  if (audit === undefined) return unreadable(res, settings, "the changes");
  const last = offset + audit.rows.length;
  draw(res, 200, {
    kind: "changes",
    title: RULE_WORDS.changesTitle,
    showing: RULE_WORDS.showing(offset + 1, last, audit.total),
    rows: audit.rows,
    more: last < audit.total && audit.rows.length > 0 ? changesHref(caseId, last) : undefined,
    rulesHref: rulesHref(caseId),
  });
}

