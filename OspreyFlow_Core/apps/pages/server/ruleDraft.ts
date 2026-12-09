/**
 * A new rule's frame, and its draft saved and reopened, on the Rules and Monitoring page of the GOV.UK tree (slice RM2b1; ADR-146
 * decisions 3 and 8; ADR-133 decision 1; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row `alert-rules`; scenario RU from RU39):
 *
 *   GET  /rules?case={case}&new=1                  the frame on the case's one dataset; with more than one, the dataset chosen
 *                                                  first from the case's own (a GET form) (ADR-146 Amendment 8; the owner's R109)
 *   GET  /rules?case={case}&new=1&dataset={id}     the frame: name, subject, severity, who its alerts reach, how it runs, its scope
 *   POST /rules?case={case}&new=1                  saved as a draft (`POST …/rules/drafts`), then a 303 to the draft
 *   GET  /rules?case={case}&draft={rule id}        the draft reopened, its dataset fixed
 *   POST /rules?case={case}&draft={rule id}        saved again (`PUT …/rules/{id}/draft`), then a 303 back to it
 *
 * Reads, as the person: the datasets a rule may be declared on (`GET …/rules/datasets`, which needs `author_rules`, the place and an
 * Author's level: any refusal of it is the unknown path's page, so a person who may not write a rule is drawn no form), the teams its
 * alerts may go to with each one's member count, said beside each team before anything is saved (ADR-146 decision 3; a count of people,
 * never of data), and for a draft the rules list (its dataset, which is never a choice) and its draft. **The page adds no access rule**: a
 * dataset or team is offered only as the routes offer it, and a save is the route's to refuse. The frame's own checks (a name, an hour for
 * a schedule, a day for a weekly one, a hold only before commit) are said in an error summary before anything is sent; a refusal of the
 * save is the page's own sentence, matched on the route's code. The anti-forgery token is the service's (`csrf.ts`), never sent on.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { identifier } from "./plainName.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import {
  DRAFT_WORDS,
  EMPTY_FRAME,
  EVERY,
  ON_HIT,
  RUNS,
  SCOPES,
  SEVERITIES,
  WEEKDAYS,
  bodyOf,
  frameErrors,
  frameOf,
  framePosted,
  problemOf,
  readOffers,
  readTeams,
} from "./views/ruleDraftWords.js";
import type { Frame, Offer, TeamOffer } from "./views/ruleDraftWords.js";
import { keptOf } from "./views/ruleDraftWords.js";
import { EDITOR_WORDS, readDraftVersion, readHeldRule } from "./views/ruleEditorWords.js";
import type { DraftVersion, HeldRule } from "./views/ruleEditorWords.js";
import { editorParts, patternName, sentenceSaid } from "./ruleEditor.js";
import { RULES_PATH, rulesHref } from "./views/rulesWords.js";
import { refusalWords } from "./views/studioWords.js";
import { answerRefusal } from "./rulesRefused.js";

export interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

export const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const base = (caseId: string): string => `${RULES_PATH}?case=${encodeURIComponent(caseId)}`;
export const newRuleHref = (caseId: string, dataset?: string): string => `${base(caseId)}&new=1${dataset ? `&dataset=${encodeURIComponent(dataset)}` : ""}`;
export const draftHref = (caseId: string, ruleId: string): string => `${base(caseId)}&draft=${encodeURIComponent(ruleId)}`;

export function draw(res: Response, status: number, view: Record<string, unknown>): void {
  res.status(status).render("rule-draft", { title: typeof view["title"] === "string" ? view["title"] : DRAFT_WORDS.newTitle, page: "rules", words: DRAFT_WORDS, editorWords: EDITOR_WORDS, view });
}

export function unreadable(res: Response, settings: Settings, message: string = DRAFT_WORDS.unreadable): void {
  settings.log("pages: rules: a rule's frame could not be read or saved (502)");
  draw(res, 502, { kind: "unreadable", message });
}

export async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

export async function open(req: Request, res: Response, settings: Settings): Promise<Conduit | undefined> {
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    unreadable(res, settings);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    unreadable(res, settings);
    return undefined;
  }
}

/** A read the page draws from, as the person: its JSON, or `undefined` once the page's own answer is sent. */
async function readOrAnswer(conduit: Conduit, caseId: string, path: string, res: Response, settings: Settings): Promise<unknown> {
  const reply = await ask(conduit, { path });
  if (reply === undefined || reply.status >= 500) return void unreadable(res, settings);
  if (reply.status === 401) return void draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  // Batch 4, REQ-044: a refusal about the person names what is missing; any other is the page of a path nothing serves (rule 3).
  if (reply.status >= 400) return void answerRefusal(res, reply.status, reply.json, { text: DRAFT_WORDS.back, href: rulesHref(caseId) });
  if (reply.status !== 200) return void unreadable(res, settings);
  return reply.json ?? null;
}

/** The offers and teams the form is drawn from, or `undefined` once the page's own answer is sent. */
export async function readForm(conduit: Conduit, caseId: string, res: Response, settings: Settings): Promise<{ offers: Offer[]; teams: TeamOffer[] } | undefined> {
  const offersBody = await readOrAnswer(conduit, caseId, v1("investigations", caseId, "rules", "datasets"), res, settings);
  if (offersBody === undefined) return undefined;
  const teamsBody = await readOrAnswer(conduit, caseId, v1("investigations", caseId, "alert-teams"), res, settings);
  if (teamsBody === undefined) return undefined;
  const offers = readOffers(offersBody);
  const teams = readTeams(teamsBody);
  if (offers === undefined || teams === undefined) return void unreadable(res, settings);
  return { offers, teams };
}

/** The radio groups, each with its choices and which is chosen. */
function groupsOf(frame: Frame, offer: Offer, teams: TeamOffer[]): Record<string, unknown> {
  const radios = (list: readonly { value: string; label: string; hint?: string }[], chosen: string) =>
    list.map((o) => ({ ...o, checked: o.value === chosen }));
  return {
    subject: radios(offer.subjects.map((s) => ({ value: s, label: s })), frame.subject),
    severity: radios(SEVERITIES, frame.severity),
    team: radios(
      [{ value: "case", label: DRAFT_WORDS.caseTeam }, ...teams.map((t) => ({ value: `team:${t.id}`, label: t.name, hint: DRAFT_WORDS.teamReach(t.count, t.name) }))],
      frame.team,
    ),
    runs: radios(RUNS, frame.runs),
    onHit: radios(ON_HIT, frame.onHit),
    scope: radios(SCOPES, frame.scope),
    every: radios(EVERY, frame.every),
    hours: Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, "0")}:00`, selected: String(h) === frame.hour })),
    weekdays: WEEKDAYS.map((d, i) => ({ value: String(i + 1), label: d, selected: String(i + 1) === frame.weekday })),
  };
}

function drawFrame(res: Response, status: number, caseId: string, action: string, offer: Offer, teams: TeamOffer[], frame: Frame, more: Record<string, unknown>): void {
  draw(res, status, { kind: "frame", caseId, action, offer, frame, groups: groupsOf(frame, offer, teams), back: rulesHref(caseId), ...more });
}

const problemWords = (req: Request): string | undefined =>
  typeof req.query["problem"] === "string" && Object.hasOwn(DRAFT_WORDS.problems, req.query["problem"]) ? DRAFT_WORDS.problems[req.query["problem"]] : undefined;

/** `GET /rules?case=…&new=1[&dataset=…]`. */
export async function newRuleGet(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const asked = req.query["dataset"];
  const datasetId = asked === undefined || asked === "" ? undefined : identifier(asked);
  if (asked !== undefined && asked !== "" && datasetId === undefined) return notFound(res);
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const form = await readForm(conduit, caseId, res, settings);
  if (form === undefined) return;
  // ADR-146 Amendment 8 (R109): a rule started from a case watches the case's dataset without asking. The route offers only the case's own
  // sources and composites (`GET …/rules/datasets`), so with one there is nothing to ask; with more than one, the choice is those.
  const only = datasetId === undefined && form.offers.length === 1 ? form.offers[0] : undefined;
  if (datasetId === undefined && only === undefined) {
    return draw(res, 200, {
      kind: "choose", caseId, action: RULES_PATH, back: rulesHref(caseId),
      // ADR-146 Amendment 9: making a rule live never waits (its deployer is the second person), so no dataset is said to.
      offers: form.offers.map((o) => ({ value: o.id, label: o.name })),
    });
  }
  const offer = only ?? form.offers.find((o) => o.id === datasetId);
  if (offer === undefined) return notFound(res);
  const frame = { ...EMPTY_FRAME, subject: offer.subjects[0] ?? "" };
  // The prototype's step 2 (the S4 review's S3): the rule as one sentence before any save, from the choices as they stand.
  const said = frame.subject === "" ? undefined : await sentenceSaid(conduit, caseId, bodyOf(frame, offer.id)["sentence"] as Record<string, unknown>);
  drawFrame(res, 200, caseId, newRuleHref(caseId), offer, form.teams, frame, { problem: problemWords(req), isNew: true, sentence: said ?? EDITOR_WORDS.sentenceUnsaid });
}

/** The draft as its route sends it, with its rule's dataset from the list; `undefined` once the page's own answer is sent. */
export async function readDraft(conduit: Conduit, caseId: string, ruleId: string, res: Response, settings: Settings): Promise<{ datasetId: string; frame: Frame; version: DraftVersion; held: HeldRule } | undefined> {
  const rules = await readOrAnswer(conduit, caseId, v1("investigations", caseId, "rules"), res, settings);
  if (rules === undefined) return undefined;
  if (!Array.isArray(rules)) return void unreadable(res, settings);
  const rule = (rules as unknown[]).find((r) => typeof r === "object" && r !== null && (r as Record<string, unknown>)["id"] === ruleId) as Record<string, unknown> | undefined;
  if (rule === undefined || typeof rule["dataset_id"] !== "string") return void notFound(res);
  const version = await readOrAnswer(conduit, caseId, v1("investigations", caseId, "rules", ruleId, "draft"), res, settings);
  if (version === undefined) return undefined;
  const read = readDraftVersion(version);
  // Part 5: a rule over several items has a name and a pattern, and no sentence to frame.
  const held = readHeldRule(rule);
  if (read?.patternId !== undefined) return { datasetId: rule["dataset_id"], frame: { ...EMPTY_FRAME, name: read.name }, version: read, held };
  const frame = frameOf(version);
  if (frame === undefined || read === undefined) return void notFound(res);
  return { datasetId: rule["dataset_id"], frame, version: read, held };
}

/** `GET /rules?case=…&draft=…`. */
export async function draftGet(req: Request, res: Response, caseId: string): Promise<void> {
  const ruleId = identifier(req.query["draft"]);
  if (ruleId === undefined) return notFound(res);
  await drawDraft(req, res, caseId, ruleId, 200, {});
}

/**
 * The draft's page: its frame, and (RULE-ED, R113) its conditions and count in words with their pages, then Preview, Test and Deploy as
 * the reader may (`ruleEditor.ts`). `more` is what an action said (a preview's or a test's answer), drawn with `status`.
 */
export async function drawDraft(req: Request, res: Response, caseId: string, ruleId: string, status: number, more: Record<string, unknown>): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  const draft = await readDraft(conduit, caseId, ruleId, res, settings);
  if (draft === undefined) return;
  const form = await readForm(conduit, caseId, res, settings);
  if (form === undefined) return;
  const offer = form.offers.find((o) => o.id === draft.datasetId);
  if (offer === undefined) return notFound(res);
  const editor = await editorParts(conduit, caseId, ruleId, offer, draft.version, draft.held);
  if (draft.version.patternId !== undefined) {
    const pinned = draft.version.patternVersion;
    const named = await patternName(conduit, caseId, draft.version.patternId, pinned);
    return draw(res, status, {
      kind: "pattern-draft",
      title: DRAFT_WORDS.draftTitle(draft.frame.name),
      name: draft.frame.name,
      matches: named === undefined ? EDITOR_WORDS.matchesUnnamed : pinned === undefined ? EDITOR_WORDS.matches(named.name) : EDITOR_WORDS.matchesAt(named.name, pinned),
      drawn: named?.drawn === undefined ? undefined : EDITOR_WORDS.drawnPattern(named.drawn),
      severity: SEVERITIES.find((s) => s.value === draft.version.severity)?.label ?? "Medium",
      said: req.query["done"] === "saved" ? { text: DRAFT_WORDS.savedAs(draft.frame.name), href: rulesHref(caseId) } : undefined,
      back: rulesHref(caseId),
      editor: { ...editor, ...more },
    });
  }
  drawFrame(res, status, caseId, draftHref(caseId, ruleId), offer, form.teams, draft.frame, {
    title: DRAFT_WORDS.draftTitle(draft.frame.name),
    // Batch 4, REQ-027: what was made, and where to find it.
    said: req.query["done"] === "saved" ? { text: DRAFT_WORDS.savedAs(draft.frame.name), href: rulesHref(caseId) } : undefined,
    problem: problemWords(req),
    editor: { ...editor, ...more },
  });
}

/** `POST /rules?case=…&new=1` and `POST /rules?case=…&draft=…`: the frame's own checks, then the save. */
export async function framePost(req: Request, res: Response, caseId: string): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const ruleId = req.query["draft"] === undefined ? undefined : identifier(req.query["draft"]);
  if (req.query["draft"] !== undefined && ruleId === undefined) return notFound(res);
  const posted = typeof req.body === "object" && req.body !== null ? (req.body as Record<string, unknown>)["dataset"] : undefined;
  const frame = framePosted(req.body);
  const conduit = await open(req, res, settings);
  if (conduit === undefined) return;
  // The dataset: a new rule's as chosen; a draft's always the rule's own, whatever is posted (it is never changed).
  let datasetId: string | undefined;
  let kept: Record<string, unknown> = {};
  let draft: Awaited<ReturnType<typeof readDraft>>;
  if (ruleId === undefined) {
    datasetId = identifier(posted);
    if (datasetId === undefined) return notFound(res);
  } else {
    draft = await readDraft(conduit, caseId, ruleId, res, settings);
    if (draft === undefined) return;
    datasetId = draft.datasetId;
    // RULE-ED (R113): the conditions, link and count the draft holds are saved again as they are.
    kept = keptOf(draft.version.sentence);
  }
  const back = ruleId === undefined ? newRuleHref(caseId, datasetId) : draftHref(caseId, ruleId);
  // The subjects to check the posted one against are the dataset's as the route offers them; a person it offers none is refused there.
  const offersReply = await ask(conduit, { path: v1("investigations", caseId, "rules", "datasets") });
  const offers = offersReply?.status === 200 ? readOffers(offersReply.json) : undefined;
  const offer = offers?.find((o) => o.id === datasetId);
  // Catch-up, 29 November 2026: a dataset the offer read does not hold (typed by hand) is never sent. When the offer itself is refused
  // (a reader below an Author: RU47), the route's refusal is the one said, as the brief asks.
  if (offers !== undefined && offer === undefined) return notFound(res);
  const errors = frameErrors(frame, offer?.subjects ?? [frame.subject]);
  if (errors === undefined) return notFound(res);
  if (Object.keys(errors).length > 0 && offer !== undefined) {
    const teamsReply = await ask(conduit, { path: v1("investigations", caseId, "alert-teams") });
    const teams = (teamsReply?.status === 200 ? readTeams(teamsReply.json) : undefined) ?? [];
    return drawFrame(res, 400, caseId, back, offer, teams, frame, { errors, isNew: ruleId === undefined });
  }
  const body = bodyOf(frame, datasetId, kept);
  const sent = await ask(conduit, ruleId === undefined
    ? { method: "POST", path: v1("investigations", caseId, "rules", "drafts"), json: body }
    : { method: "PUT", path: v1("investigations", caseId, "rules", ruleId, "draft"), json: body });
  if (sent === undefined || sent.status >= 500) return unreadable(res, settings, DRAFT_WORDS.notSaved);
  if (sent.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (sent.status === 200 || sent.status === 201) {
    const id = typeof sent.json === "object" && sent.json !== null ? identifier((sent.json as Record<string, unknown>)["id"]) : undefined;
    if (id === undefined) return unreadable(res, settings, DRAFT_WORDS.notSaved);
    return res.redirect(303, `${draftHref(caseId, id)}&done=saved`);
  }
  if (sent.status === 403) return draw(res, 403, { kind: "refused", message: DRAFT_WORDS.level, back: rulesHref(caseId) });
  const problem = problemOf(sent.status, sent.json);
  // FE13 (b), S1: a draft that would share a private rule is refused at save; the draft's page is drawn again with the frame as typed
  // (only a draft's save meets it: a new rule is no one's private rule yet).
  if (problem === "privateShared" && ruleId !== undefined && offer !== undefined && draft !== undefined) {
    const teamsReply = await ask(conduit, { path: v1("investigations", caseId, "alert-teams") });
    const teams = (teamsReply?.status === 200 ? readTeams(teamsReply.json) : undefined) ?? [];
    const editor = await editorParts(conduit, caseId, ruleId, offer, draft.version, draft.held);
    return drawFrame(res, 409, caseId, back, offer, teams, frame, { title: DRAFT_WORDS.draftTitle(draft.frame.name), problem: DRAFT_WORDS.problems["privateShared"], editor });
  }
  if (problem !== undefined) return res.redirect(303, `${back}&problem=${problem}`);
  if (sent.status >= 400 && sent.status < 500) return notFound(res);
  return unreadable(res, settings, DRAFT_WORDS.notSaved);
}
