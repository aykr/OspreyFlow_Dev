/**
 * The case's Dossiers, a page of the GOV.UK tree (FS2; the owner's rulings R96 and R97 of 5 December 2026; the final prototype's screen
 * `dossier`, 6 December 2026):
 *
 *   GET  /cases/dossiers?case=<id>                          what the case is for and its questions, the dossiers, the saved results
 *   GET  /cases/dossiers?case=<id>&start=1                  start a dossier
 *   GET  /cases/dossiers?case=<id>&answer=<q>               name the dossiers that answer a question (rule 5: the Author's own act)
 *   GET  /cases/dossiers?case=<id>&dossier=<d>[&version=n]  one dossier, now or at a version
 *   GET  …&dossier=<d>&versions=1[&compare=n]               its versions, and one compared with now
 *   GET  …&dossier=<d>&add=item | add=dossier | question=1  choose an item, a dossier to cite, or the question it addresses
 *   POST /cases/dossiers                                    one form (`action`): one call, then a `303` back to a `GET`
 *
 * It reads and writes as the person (`conduit.ts`), with their bearer and nothing of the browser's. The Conduit decides what each reader
 * is sent (rules 3 and 4): a dossier they may not read is not in the list and every route naming it answers as for one that does not
 * exist, so the page draws the 404 page of a path nothing serves for both. **The forms are an offer, never the control**: the dossier's
 * forms are drawn for an Editor or Author holding `record_assessment`, the question's for an Author holding `work_cases` (the list's
 * level and `GET /v1/me/rights`); every write asks the route, which decides. A closed dossier draws no form. **Rule 5**: a question is
 * marked answered only by the Author's own form, naming the dossiers that answer it; the page suggests none.
 *
 * What it answers: an address that is none of the page's: the 404 page, and nothing is asked; a 404 from a read (no level, no such case,
 * a dossier not there or not this reader's): the 404 page; a 403 naming a right: which right (REQ-044), a 403; a write's 403 with no
 * right named (below the level): that only an editor can change dossiers, a 403; text missing or too long: said before anything is sent,
 * a 422; the route's own refusal: its sentence on the page the form was on, with its status; a 401: sign in again; a read or a write the
 * Conduit does not answer: could not be read, or nothing has changed (a 502).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import {
  DOSSIERS_PATH,
  DOSSIERS_WORDS,
  SIDE_WORDS,
  STATUS_TAG,
  STATUS_WORDS,
  bandsOf,
  compareOf,
  dayOf,
  dossierHref,
  dossierOf,
  dossiersHref,
  itemsOf,
  purposeOf,
  resultsOf,
  rightRequired,
  rightsOf,
  routeSentence,
  summariesOf,
  versionsOf,
} from "./views/dossiersWords.js";
import type { Done, Dossier, Purpose, Summary } from "./views/dossiersWords.js";

declare module "express-session" {
  interface SessionData {
    /** The Dossiers page's last write done, for the case it was done in (FS2): said once, then forgotten. */
    dossiersDone?: { caseId: string; done: Done };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const W = DOSSIERS_WORDS;
const MAX_TEXT = 2000;
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const whole = (value: unknown): value is string => typeof value === "string" && /^[1-9][0-9]{0,5}$/.test(value);
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

/** A problem with what was sent: the status, the field's id the summary links to, the sentence, and what was typed. */
interface Problem {
  status: number;
  field: string;
  text: string;
  typed?: Record<string, string>;
}

type Mode =
  | { kind: "list" }
  | { kind: "start" }
  | { kind: "answer"; question: string }
  | { kind: "dossier"; dossier: string; version?: number }
  | { kind: "versions"; dossier: string; compare?: number }
  | { kind: "add"; dossier: string; what: "item" | "dossier" | "result" }
  | { kind: "question"; dossier: string };

class Answered extends Error {}

/** One read as the person. `undefined` when the Conduit gave no answer. */
type Verb = "GET" | "POST" | "PUT" | "DELETE";

async function ask(conduit: Conduit, path: string, method: Verb = "GET", json?: unknown): Promise<Reply | undefined> {
  try {
    return await conduit({ path, method, ...(json === undefined ? {} : { json }) });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function conduitAs(req: Request, unable: (status: number) => void): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    unable(503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: dossiers: the person's access could not be prepared (502)");
    unable(502);
    return undefined;
  }
}

/** The page, drawn for `mode`, with what every mode shares. */
function draw(res: Response, caseId: string, status: number, view: Record<string, unknown>, extra: Record<string, unknown> = {}): void {
  res.status(status).render("dossiers", {
    title: W.title,
    page: "dossiers",
    // The trail's last crumb on every Dossiers page (the prototype: "… › ‹case› › Dossiers").
    whereHere: W.title,
    words: W,
    caseId,
    listHref: dossiersHref(caseId),
    caseHref: `/cases/graph?case=${encodeURIComponent(caseId)}`,
    view,
    ...extra,
  });
}

const unreadable = (res: Response, caseId: string, status = 502): void => draw(res, caseId, status, { kind: "unreadable" }, { title: W.unreadableTitle });
const ended = (res: Response, caseId: string): void => draw(res, caseId, 401, { kind: "ended" });

/** A read the page cannot do without: answered by the page (and `Answered` thrown) when refused or unread. */
async function must(res: Response, conduit: Conduit, caseId: string, path: string): Promise<unknown> {
  const reply = await ask(conduit, path);
  if (reply === undefined) {
    unreadable(res, caseId);
    throw new Answered();
  }
  if (reply.status === 401) {
    ended(res, caseId);
    throw new Answered();
  }
  if (reply.status === 403) {
    const right = rightRequired(reply.json);
    if (right !== undefined) draw(res, caseId, 403, { kind: "right", said: W.rightNeeded(right) }, { title: W.rightTitle });
    else notFound(res);
    throw new Answered();
  }
  if (reply.status === 404) {
    notFound(res);
    throw new Answered();
  }
  if (reply.status !== 200) {
    unreadable(res, caseId);
    throw new Answered();
  }
  return reply.json;
}

/** The person's level on the case (the case list) and their rights: what the forms are offered by. Unread is no offer. */
export async function offers(conduit: Conduit, caseId: string): Promise<{ change: boolean; answer: boolean; investigate: boolean }> {
  const list = await ask(conduit, v1("investigations"));
  const rights = await ask(conduit, v1("me", "rights"));
  const row = Array.isArray(list?.json) ? (list.json as unknown[]).find((r) => typeof r === "object" && r !== null && (r as Record<string, unknown>)["id"] === caseId) : undefined;
  const level = typeof row === "object" && row !== null ? (row as Record<string, unknown>)["level"] : undefined;
  const held = rights?.status === 200 ? (rightsOf(rights.json) ?? []) : [];
  return {
    change: (level === "editor" || level === "author") && held.includes("record_assessment"),
    answer: level === "author" && held.includes("work_cases"),
    // Whether the person may read a case's drafts at all (R155, Published 2 (a): Edit the draft is offered only with it).
    investigate: held.includes("investigate"),
  };
}

function caseNameOf(body: unknown): string | undefined {
  const name = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["name"] : undefined;
  return typeof name === "string" ? name : undefined;
}

function said(req: Request, caseId: string, problem: Problem | undefined): string | undefined {
  const done = req.session.dossiersDone;
  if (done === undefined || done.caseId !== caseId || problem !== undefined) return undefined;
  delete req.session.dossiersDone;
  return W.done[done.done];
}

const questionRows = (caseId: string, purpose: Purpose, list: Summary[], mayAnswer: boolean) =>
  purpose.questions.map((q, i) => {
    const addressing = list.filter((d) => d.question_id === q.id).map((d) => ({ id: d.id, title: d.hypothesis, status: d.status }));
    for (const d of q.dossiers) if (!addressing.some((a) => a.id === d.id)) addressing.push({ id: d.id, title: d.title, status: list.find((s) => s.id === d.id)?.status ?? "working" });
    return {
      id: q.id,
      number: i + 1,
      text: q.text,
      answered: q.status === "answered",
      dossiers: addressing.map((a) => ({ ...a, href: dossierHref(caseId, a.id), statusWords: STATUS_WORDS[a.status] ?? a.status, tag: STATUS_TAG[a.status] ?? "info" })),
      answerHref: mayAnswer ? dossiersHref(caseId, `&answer=${encodeURIComponent(q.id)}`) : undefined,
      mayAnswer,
    };
  });

/** The page for `mode`, read afresh. */
async function drawMode(req: Request, res: Response, conduit: Conduit, caseId: string, mode: Mode, problem?: Problem): Promise<void> {
  try {
    const name = caseNameOf(await must(res, conduit, caseId, v1("investigations", caseId)));
    if (name === undefined) return unreadable(res, caseId);
    const base = { name, caption: W.caseRecord(name) };
    const extra = (title: string): Record<string, unknown> => ({
      said: said(req, caseId, problem),
      problem,
      title: problem !== undefined ? `${W.errorPrefix} ${title}` : title,
    });
    const status = problem?.status ?? 200;

    if (mode.kind === "list" || mode.kind === "answer") {
      const purpose = purposeOf(await must(res, conduit, caseId, v1("investigations", caseId, "purpose")));
      const list = summariesOf(await must(res, conduit, caseId, v1("investigations", caseId, "dossiers")));
      if (purpose === undefined || list === undefined) return unreadable(res, caseId);
      const results = mode.kind === "list" ? resultsOf(await must(res, conduit, caseId, v1("investigations", caseId, "results"))) : [];
      if (results === undefined) return unreadable(res, caseId);
      const may = await offers(conduit, caseId);
      if (mode.kind === "answer") {
        const question = purpose.questions.find((q) => q.id === mode.question);
        if (question === undefined) return notFound(res);
        const chosen = new Set((problem?.typed?.["dossiers"] ?? "").split(",").filter((d) => d) );
        return draw(res, caseId, status, {
          kind: "answer", ...base, question, mayAnswer: may.answer,
          choices: list.map((d) => ({ value: d.id, text: d.hypothesis, checked: chosen.has(d.id) || question.dossiers.some((q) => q.id === d.id) })),
        }, extra(W.answerTitle));
      }
      return draw(res, caseId, status, {
        kind: "list", ...base, purpose: purpose.purpose, questions: questionRows(caseId, purpose, list, may.answer), mayChange: may.change, mayAnswer: may.answer,
        settingsHref: `/cases?case=${encodeURIComponent(caseId)}&settings=1`,
        results,
        startHref: dossiersHref(caseId, "&start=1"),
        dossiers: list.map((d) => ({
          ...d, href: dossierHref(caseId, d.id), statusWords: STATUS_WORDS[d.status] ?? d.status, tag: STATUS_TAG[d.status] ?? "info", lastDay: dayOf(d.last_at),
        })),
      }, extra(W.title));
    }
    if (mode.kind === "start") {
      const may = await offers(conduit, caseId);
      return draw(res, caseId, status, { kind: "start", ...base, mayChange: may.change, typed: problem?.typed?.["hypothesis"] ?? "" }, extra(W.startTitle));
    }

    const dossierPath = v1("investigations", caseId, "dossiers", mode.dossier);
    const version = mode.kind === "dossier" ? mode.version : undefined;
    const dossier = dossierOf(await must(res, conduit, caseId, version === undefined ? dossierPath : `${dossierPath}?version=${version}`));
    if (dossier === undefined) return unreadable(res, caseId);
    const head = dossierHead(caseId, dossier);

    if (mode.kind === "versions") {
      const versions = versionsOf(await must(res, conduit, caseId, `${dossierPath}/versions`));
      if (versions === undefined) return unreadable(res, caseId);
      let compared: ReturnType<typeof compareOf>;
      if (mode.compare !== undefined) {
        compared = compareOf(await must(res, conduit, caseId, `${dossierPath}/compare?version=${mode.compare}`));
        if (compared === undefined) return unreadable(res, caseId);
      }
      const may = await offers(conduit, caseId);
      const open = may.change && dossier.status === "working";
      return draw(res, caseId, status, {
        kind: "versions", ...base, ...head, compareVersion: mode.compare, compared, mayRestore: open,
        versions: versions.map((v) => ({ ...v, current: v.version === dossier.latest_version, compareHref: dossierHref(caseId, dossier.id, `&versions=1&compare=${v.version}`) })),
      }, extra(dossier.hypothesis));
    }
    if (mode.kind === "add") {
      const may = await offers(conduit, caseId);
      if (mode.what === "item") {
        const items = itemsOf(await must(res, conduit, caseId, v1("investigations", caseId, "working-set", "members")));
        if (items === undefined) return unreadable(res, caseId);
        const cited = new Set(dossier.entries.map((e) => e.ref));
        return draw(res, caseId, status, {
          kind: "add-item", ...base, ...head, mayChange: may.change && dossier.status === "working",
          items: items.filter((i) => !cited.has(i.id)).map((i) => ({ value: i.id, text: i.name, hint: i.type, checked: problem?.typed?.["node"] === i.id })),
          typedSide: problem?.typed?.["side"], typedComment: problem?.typed?.["comment"] ?? "",
        }, extra(W.addTitle));
      }
      if (mode.what === "result") {
        const results = resultsOf(await must(res, conduit, caseId, v1("investigations", caseId, "results")));
        if (results === undefined) return unreadable(res, caseId);
        const citedResults = new Set(dossier.entries.map((e) => e.ref));
        return draw(res, caseId, status, {
          kind: "add-result", ...base, ...head, mayChange: may.change && dossier.status === "working",
          results: results.filter((r) => !citedResults.has(r.id)).map((r) => ({ value: r.id, text: r.title, hint: `${r.summary} · ${r.marking}`, checked: problem?.typed?.["result"] === r.id })),
          typedSide: problem?.typed?.["side"], typedComment: problem?.typed?.["comment"] ?? "",
        }, extra(W.citeResultTitle));
      }
      const list = summariesOf(await must(res, conduit, caseId, v1("investigations", caseId, "dossiers")));
      if (list === undefined) return unreadable(res, caseId);
      const cited = new Set(dossier.entries.map((e) => e.ref));
      return draw(res, caseId, status, {
        kind: "add-dossier", ...base, ...head, mayChange: may.change && dossier.status === "working",
        others: list.filter((d) => d.id !== dossier.id && !cited.has(d.id)).map((d) => ({ value: d.id, text: d.hypothesis, hint: `${STATUS_WORDS[d.status] ?? d.status} · version ${d.versions}`, checked: problem?.typed?.["cited"] === d.id })),
        typedSide: problem?.typed?.["side"], typedComment: problem?.typed?.["comment"] ?? "",
      }, extra(W.citeTitle));
    }
    // The dossier itself, or the question it addresses.
    const purpose = purposeOf(await must(res, conduit, caseId, v1("investigations", caseId, "purpose")));
    if (purpose === undefined) return unreadable(res, caseId);
    const may = await offers(conduit, caseId);
    const open = may.change && dossier.status === "working" && dossier.version === dossier.latest_version;
    // A closed dossier's current version: published, or offered for publishing; and reopening (FS4, R98).
    const closedNow = may.change && dossier.status !== "working" && dossier.version === dossier.latest_version;
    const question = purpose.questions.find((q) => q.id === dossier.question_id);
    if (mode.kind === "question") {
      return draw(res, caseId, status, {
        kind: "question", ...base, ...head, mayChange: open,
        choices: [{ value: "", text: W.questionNone, checked: dossier.question_id === null }, ...purpose.questions.map((q) => ({ value: q.id, text: q.text, checked: q.id === dossier.question_id }))],
      }, extra(W.questionTitle));
    }
    let bands: { value: string; text: string; selected?: boolean }[] = [];
    if (open) {
      const read = await ask(conduit, v1("yardstick"));
      bands = (read?.status === 200 ? bandsOf(read.json) : undefined) ?? [];
    }
    const typedConfidence = problem?.typed?.["confidence"] ?? dossier.conclusion?.confidence ?? "";
    return draw(res, caseId, status, {
      kind: "dossier", ...base, ...head, mayChange: open, mayPublish: closedNow, mayReopen: closedNow,
      publishedNow: dossier.published.includes(dossier.version),
      question: question?.text,
      questionHref: dossierHref(caseId, dossier.id, "&question=1"),
      sides: (["for", "against"] as const).map((side) => ({
        side,
        caption: W.evidence(side, dossier.entries.filter((e) => e.side === side && e.kind !== "result").length),
        entries: dossier.entries.filter((e) => e.side === side && e.kind !== "result").map((e) => ({
          ...e,
          href: e.kind === "dossier" ? dossierHref(caseId, e.ref) : `/cases/graph?case=${encodeURIComponent(caseId)}&node=${encodeURIComponent(e.ref)}`,
          detailLine: e.kind === "dossier" ? W.dossierDetail(e.version ?? 1, e.detail, e.marking) : `${e.detail} · ${e.marking}`,
          newer: e.kind === "dossier" && e.latest_version !== null && e.version !== null && e.latest_version > e.version ? e.latest_version : undefined,
        })),
      })),
      analysis: dossier.entries.filter((e) => e.kind === "result").map((e) => ({ ...e, sideWords: SIDE_WORDS[e.side] ?? e.side })),
      citeResultHref: dossierHref(caseId, dossier.id, "&add=result"),
      addItemHref: dossierHref(caseId, dossier.id, "&add=item"),
      citeHref: dossierHref(caseId, dossier.id, "&add=dossier"),
      gaps: dossier.gaps,
      conclusion: dossier.conclusion,
      conclusionWords: dossier.conclusion?.confidence ? `${dossier.conclusion.confidence[0]!.toUpperCase()}${dossier.conclusion.confidence.slice(1)}` : undefined,
      bands: [{ value: "", text: W.choose }, ...bands.map((b) => ({ ...b, selected: b.value === typedConfidence }))],
      typedJudgement: problem?.typed?.["judgement"] ?? dossier.conclusion?.text ?? "",
      typedGap: problem?.typed?.["gap"] ?? "",
    }, extra(dossier.hypothesis));
  } catch (error) {
    if (error instanceof Answered) return;
    throw error;
  }
}

function dossierHead(caseId: string, d: Dossier): Record<string, unknown> {
  return {
    dossier: d,
    versionLine: W.versionLine(d.version, d.made_by_name, dayOf(d.made_at)),
    oldVersion: d.version !== d.latest_version ? W.oldVersion(d.version, d.latest_version) : undefined,
    statusWords: STATUS_WORDS[d.status] ?? d.status,
    tag: STATUS_TAG[d.status] ?? "info",
    dossierHref: dossierHref(caseId, d.id),
    versionsHref: dossierHref(caseId, d.id, "&versions=1"),
    closed: d.status !== "working",
  };
}

/** The address's mode, or `undefined` for one that is none of the page's. */
function modeOf(query: Record<string, unknown>): Mode | undefined {
  const keys = Object.keys(query).filter((k) => k !== "case").sort().join(",");
  const q = query;
  if (keys === "") return { kind: "list" };
  if (keys === "start") return q["start"] === "1" ? { kind: "start" } : undefined;
  if (keys === "answer") return plain(q["answer"]) ? { kind: "answer", question: q["answer"] } : undefined;
  if (!plain(q["dossier"])) return undefined;
  const dossier = q["dossier"];
  if (keys === "dossier") return { kind: "dossier", dossier };
  if (keys === "dossier,version") return whole(q["version"]) ? { kind: "dossier", dossier, version: Number(q["version"]) } : undefined;
  if (keys === "dossier,versions") return q["versions"] === "1" ? { kind: "versions", dossier } : undefined;
  if (keys === "compare,dossier,versions") return q["versions"] === "1" && whole(q["compare"]) ? { kind: "versions", dossier, compare: Number(q["compare"]) } : undefined;
  if (keys === "add,dossier") return q["add"] === "item" || q["add"] === "dossier" || q["add"] === "result" ? { kind: "add", dossier, what: q["add"] } : undefined;
  if (keys === "dossier,question") return q["question"] === "1" ? { kind: "question", dossier } : undefined;
  return undefined;
}

async function dossiersGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  if (!plain(caseId)) return notFound(res);
  const mode = modeOf(req.query as Record<string, unknown>);
  if (mode === undefined) return notFound(res);
  const conduit = await conduitAs(req, (status) => unreadable(res, caseId, status));
  if (conduit === undefined) return;
  await drawMode(req, res, conduit, caseId, mode);
}

// ------------------------------------------------------------------------------------------------ the forms

interface Call {
  method: Verb;
  path: string;
  json?: unknown;
  done: Done;
  /** Where the 303 goes after it (by the reply's own body for a start). */
  back: (reply: Reply) => string;
  /** The page the form was on, drawn again with a problem. */
  from: Mode;
}

const field = (body: Record<string, unknown>, name: string): string => (typeof body[name] === "string" ? (body[name] as string) : "");
const many = (body: Record<string, unknown>, name: string): string[] => {
  const v = body[name];
  return (Array.isArray(v) ? v : v === undefined ? [] : [v]).filter((x): x is string => typeof x === "string" && x !== "");
};

/** The call one form makes, or a problem said before anything is sent; `undefined` for a post that is none of the page's. */
async function callOf(conduit: Conduit, caseId: string, body: Record<string, unknown>): Promise<Call | Problem | undefined> {
  const action = field(body, "action");
  const dossier = field(body, "dossier");
  const base = v1("investigations", caseId, "dossiers");
  const page = (id: string): string => dossierHref(caseId, id);
  if (action === "dossier-start") {
    const text = field(body, "hypothesis").trim();
    if (text === "") return { status: 422, field: "hypothesis", text: W.writeHypothesis, typed: { hypothesis: field(body, "hypothesis") } };
    if (text.length > MAX_TEXT) return { status: 422, field: "hypothesis", text: W.tooLong("hypothesis"), typed: { hypothesis: field(body, "hypothesis") } };
    return { method: "POST", path: base, json: { hypothesis: text }, done: "started", from: { kind: "start" }, back: (r) => page(String((r.json as Record<string, unknown>)["id"])) };
  }
  if (action === "question-answer" || action === "question-open") {
    const question = field(body, "question");
    if (!plain(question)) return undefined;
    const path = v1("investigations", caseId, "purpose", "questions", question, "status");
    if (action === "question-open") return { method: "PUT", path, json: { status: "open", dossiers: [] }, done: "reopened", from: { kind: "list" }, back: () => dossiersHref(caseId) };
    const dossiers = many(body, "dossiers");
    if (dossiers.length === 0) return { status: 422, field: "dossiers", text: W.chooseDossier };
    return { method: "PUT", path, json: { status: "answered", dossiers }, done: "answered", from: { kind: "answer", question }, back: () => dossiersHref(caseId) };
  }
  if (!plain(dossier)) return undefined;
  const one = `${base}/${encodeURIComponent(dossier)}`;
  const at: Mode = { kind: "dossier", dossier };
  const to = (): string => page(dossier);
  switch (action) {
    case "dossier-item": {
      const node = field(body, "node");
      const side = field(body, "side");
      const typed = { node, side, comment: field(body, "comment") };
      const from: Mode = { kind: "add", dossier, what: "item" };
      if (!plain(node)) return { status: 422, field: "node", text: W.chooseItem, typed };
      if (side !== "for" && side !== "against") return { status: 422, field: "side", text: W.chooseSide, typed };
      if (typed.comment.length > MAX_TEXT) return { status: 422, field: "comment", text: W.tooLong("comment"), typed };
      return { method: "POST", path: `${one}/items`, json: { node_id: node, side, comment: typed.comment.trim() }, done: "item", from, back: to };
    }
    case "dossier-cite": {
      const cited = field(body, "cited");
      const side = field(body, "side");
      const typed = { cited, side, comment: field(body, "comment") };
      if (!plain(cited)) return { status: 422, field: "cited", text: W.chooseOther, typed };
      if (side !== "for" && side !== "against") return { status: 422, field: "side", text: W.chooseSide, typed };
      // Pinned to the version current now, as the person sees it.
      const read = await ask(conduit, `${base}/${encodeURIComponent(cited)}`);
      const pinned = read?.status === 200 ? dossierOf(read.json) : undefined;
      if (pinned === undefined) return { status: read?.status === 404 ? 404 : 502, field: "cited", text: read?.status === 404 ? (routeSentence(read.json)?.detail ?? W.chooseOther) : W.writeFailed, typed };
      return { method: "POST", path: `${one}/citations`, json: { dossier_id: cited, version: pinned.latest_version, side, comment: typed.comment.trim() }, done: "cited", from: { kind: "add", dossier, what: "dossier" }, back: to };
    }
    case "dossier-cite-result": {
      const result = field(body, "result");
      const side = field(body, "side");
      const typed = { result, side, comment: field(body, "comment") };
      const from: Mode = { kind: "add", dossier, what: "result" };
      if (!plain(result)) return { status: 422, field: "result", text: W.chooseResult, typed };
      if (side !== "for" && side !== "against") return { status: 422, field: "side", text: W.chooseSide, typed };
      if (typed.comment.length > MAX_TEXT) return { status: 422, field: "comment", text: W.tooLong("comment"), typed };
      return { method: "POST", path: `${one}/results`, json: { result_id: result, side, comment: typed.comment.trim() }, done: "resultCited", from, back: to };
    }
    case "dossier-take-out": {
      const entry = field(body, "entry");
      return plain(entry) ? { method: "DELETE", path: `${one}/entries/${encodeURIComponent(entry)}`, done: "takenOut", from: at, back: to } : undefined;
    }
    case "dossier-pin": {
      const entry = field(body, "entry");
      const version = field(body, "version");
      return plain(entry) && whole(version) ? { method: "PUT", path: `${one}/entries/${encodeURIComponent(entry)}/version`, json: { version: Number(version) }, done: "pinned", from: at, back: to } : undefined;
    }
    case "dossier-gap": {
      const text = field(body, "text").trim();
      if (text === "") return { status: 422, field: "gap", text: W.writeGap, typed: { gap: field(body, "text") } };
      if (text.length > MAX_TEXT) return { status: 422, field: "gap", text: W.tooLong("gap"), typed: { gap: field(body, "text") } };
      return { method: "POST", path: `${one}/gaps`, json: { text }, done: "gap", from: at, back: to };
    }
    case "dossier-gap-remove": {
      const gap = field(body, "gap");
      return plain(gap) ? { method: "DELETE", path: `${one}/gaps/${encodeURIComponent(gap)}`, done: "gapRemoved", from: at, back: to } : undefined;
    }
    case "dossier-conclusion": {
      const text = field(body, "text");
      const confidence = field(body, "confidence");
      return { method: "PUT", path: `${one}/conclusion`, json: { text: text.trim(), confidence: confidence === "" ? null : confidence }, done: "conclusion", from: at, back: to };
    }
    case "dossier-close": {
      const status = field(body, "status");
      if (status !== "supported" && status !== "not_supported") return undefined;
      return { method: "POST", path: `${one}/close`, json: { status }, done: status === "supported" ? "closedSupported" : "closedNotSupported", from: at, back: to };
    }
    case "dossier-question": {
      const question = field(body, "question");
      return { method: "PUT", path: `${one}/question`, json: { question_id: question === "" ? null : question }, done: "question", from: { kind: "question", dossier }, back: to };
    }
    case "dossier-publish":
      return { method: "POST", path: `${one}/publish`, done: "published", from: at, back: to };
    case "dossier-reopen":
      return { method: "POST", path: `${one}/reopen`, done: "dossierReopened", from: at, back: to };
    case "dossier-restore": {
      const version = field(body, "version");
      return whole(version) ? { method: "POST", path: `${one}/restore`, json: { version: Number(version) }, done: "restored", from: { kind: "versions", dossier }, back: to } : undefined;
    }
    default:
      return undefined;
  }
}

function fromOf(body: Record<string, unknown>, caseId: string): Mode {
  const action = field(body, "action");
  const dossier = field(body, "dossier");
  if (action === "dossier-start") return { kind: "start" };
  if (action === "question-answer") return { kind: "answer", question: field(body, "question") };
  if (action === "dossier-item") return { kind: "add", dossier, what: "item" };
  if (action === "dossier-cite") return { kind: "add", dossier, what: "dossier" };
  if (action === "dossier-cite-result") return { kind: "add", dossier, what: "result" };
  return plain(dossier) ? { kind: "dossier", dossier } : (void caseId, { kind: "list" });
}

async function dossiersPost(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const caseId = field(body, "case");
  if (!plain(caseId)) return notFound(res);
  const conduit = await conduitAs(req, (status) => draw(res, caseId, status, { kind: "write-failed" }, { title: W.writeFailedTitle }));
  if (conduit === undefined) return;
  const call = await callOf(conduit, caseId, body);
  if (call === undefined) return notFound(res);
  if (!("method" in call)) return drawMode(req, res, conduit, caseId, fromOf(body, caseId), call);

  const reply = await ask(conduit, call.path, call.method, call.json);
  if (reply === undefined || reply.status >= 500) return draw(res, caseId, 502, { kind: "write-failed" }, { title: W.writeFailedTitle });
  if (reply.status === 401) return ended(res, caseId);
  if (reply.status >= 200 && reply.status < 300) {
    req.session.dossiersDone = { caseId, done: call.done };
    res.redirect(303, call.back(reply));
    return;
  }
  if (reply.status === 403) {
    const right = rightRequired(reply.json);
    if (right !== undefined) return draw(res, caseId, 403, { kind: "right", said: W.rightNeeded(right) }, { title: W.rightTitle });
    return draw(res, caseId, 403, { kind: "cannot", said: call.done === "answered" || call.done === "reopened" ? W.cannotAnswer : W.cannotChange }, { title: W.title });
  }
  const sentence = routeSentence(reply.json);
  // A case or a dossier not there (or not this person's): the page of a path nothing serves. A saved
  // result not there is said on the page the form was on.
  if (reply.status === 404 && (sentence === undefined || sentence.error === "dossier_not_found" || sentence.error === "investigation_not_found")) return notFound(res);
  const typed: Record<string, string> = {};
  for (const name of ["hypothesis", "node", "cited", "result", "side", "comment", "confidence"]) typed[name] = field(body, name);
  typed["judgement"] = field(body, "text");
  typed["gap"] = field(body, "text");
  typed["dossiers"] = many(body, "dossiers").join(",");
  const problemField = call.from.kind === "dossier" ? (call.done === "gap" ? "gap" : call.done === "conclusion" ? "conclusion-judgement" : "main-content") : "main-content";
  return drawMode(req, res, conduit, caseId, call.from, { status: reply.status, field: problemField, text: sentence?.detail ?? W.refused, typed });
}

export const dossiersPage: PageModule = {
  id: "dossiers",
  path: DOSSIERS_PATH,
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: (req, res, next) => {
    (req.method === "POST" ? dossiersPost(req, res) : dossiersGet(req, res)).catch(next);
  },
};

export { SIDE_WORDS };
