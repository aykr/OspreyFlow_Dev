/**
 * Packs, a page of the GOV.UK tree (slice GR5a1; ADR-152 decisions 5, 6, 7, 10 and 12; FUNCTIONS row `reports-packs`; scenario PK; the
 * reports and alerts briefs of 28 November 2026, every question answered (a)):
 *
 *   GET  /packs?case={case id}                  the case's packs, in the order sent, each a link to its pack; Create pack
 *   POST /packs?case={case id}                  a pack made, with the title alone, then `303` to it
 *   GET  /packs?case={case id}&pack={pack id}   a working pack: its marking, the withheld sentence, and each item by its kind, in order
 *
 * One page with the pack in the query (Q1 (a)), as `/cases` holds a case: one row, one id (`pages.ts`). The page reads and writes
 * through the same door a script's call takes (`conduit.ts`), as the person, and adds no access rule of its own (decision 5): the
 * Conduit decides every read and write (rules 3 and 4).
 *  - The list: `GET /v1/investigations/{id}/packs` (the right to record assessments, a Viewer of the case).
 *  - The make: `POST /v1/investigations/{id}/packs` with `{"title"}` and nothing else (an Editor). A title of no characters, of spaces
 *    alone or over 120 is refused here, with the GOV.UK error summary, before any call; the route's own 422 is said the same way. Its
 *    403 (a Viewer) is "Only an editor of this case can make a pack." (Q3 (a)). "Create pack" is offered to a holder of the right
 *    (`GET /v1/me/rights`: presentation, never a gate).
 *  - A pack: `GET /v1/investigations/{id}/packs/{pack_id}`; `PackDraft.marking` as sent and each item's own (Q2 (a)); no id drawn
 *    (Q4 (a)); the items drawn by `views/packItemWords.ts`, one reader with trends shown together's.
 *  - Any refusal of a read (the right, the case, the pack): the unknown path's page (404), with none of the Conduit's words; a 401 the
 *    Studio's words to sign in again; a failure or a body the strict reader cannot read: "could not be read" (502), no part of a page.
 * The Reports places' navigation (GR3c) is drawn above, from the same rights.
 *
 * It is the GOV.UK tree's alone. Its row's route stays empty until GR5b closes the function.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { itemsOf, readHistory, readPackDraft } from "./views/packItemWords.js";
import { swapped } from "./views/packTrendsWords.js";
import {
  NOTE_TOO_HIGH,
  PACKS_WORDS,
  PACK_ADD_WORDS,
  PACK_ITEMS_WORDS,
  PACK_PUBLISH_WORDS,
  EMPTY_PACK,
  reasonFits,
  madeId,
  noteFits,
  packHref,
  packsHref,
  readAlertChoices,
  readAssessmentChoices,
  readList,
  readMarkings,
  readTrendChoices,
  titleFits,
  trendsHref,
} from "./views/packsWords.js";
import { placesFor, rightsOf } from "./views/reportsNav.js";
import type { Place } from "./views/alertMonitoringWords.js";
import { refusalWords } from "./views/studioWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { publishedHref } from "./views/publishedWords.js";

declare module "express-session" {
  interface SessionData {
    /** The pack (`case pack`) an item was just added to, and what: its page says so once, at its next view (slice GR5a2). */
    packAdded?: { at: string; what: string };
    /** A notice the pack (`case pack`) says once at its next view: an order changed, a refresh, an item gone (slice GR5a3). */
    packNotice?: { at: string; said: string };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const RECORD_ASSESSMENT = "record_assessment";

function draw(res: Response, status: number, view: Record<string, unknown>, title: string = PACKS_WORDS.title): void {
  res.status(status).render("packs", { title, page: "packs", words: PACKS_WORDS, addWords: PACK_ADD_WORDS, itemWords: PACK_ITEMS_WORDS, publishWords: PACK_PUBLISH_WORDS, view });
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const unreadable = (res: Response, status = 502): void => draw(res, status, { kind: "unreadable" });
const ended = (res: Response): void => draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });

/** One call, as the person: the reply, or `undefined` when the Conduit could not be reached. */
async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function conduitAs(req: Request, res: Response): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    unreadable(res, 503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: packs: the person's access could not be prepared (502)");
    unreadable(res);
    return undefined;
  }
}

/** The person's rights, once a render: `undefined` (no place but Figures, and no make offered) when they cannot be read. */
async function rightsFor(conduit: Conduit): Promise<ReadonlySet<string> | undefined> {
  const reply = await ask(conduit, { path: v1("me", "rights") });
  return reply?.status === 200 ? rightsOf(reply.json) : undefined;
}

const servedPaths = (req: Request): ReadonlySet<string> => (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set();
const placesOf = (req: Request, rights: ReadonlySet<string> | undefined, caseId: string): Place[] => placesFor(servedPaths(req), rights, caseId, "packs");

/**
 * A refusal for want of a right, said with the right named and to ask an administrator (0.7.5 batch 4, REQ-044): every pack route asks
 * `record_assessment` in its decorator, before the case (`services/api/app.py`), so the refusal is true of the person whatever the case and
 * says nothing of a case or a pack (rule 3).
 */
function rightPage(res: Response, right: string, caseId: string): void {
  draw(res, 403, { kind: "right", title: RIGHT_NEEDED_WORDS.title, needed: rightNeeded(right, PACKS_WORDS.rightDoing, { text: PACKS_WORDS.toCase, href: `/cases?case=${encodeURIComponent(caseId)}` }) }, RIGHT_NEEDED_WORDS.title);
}

/** A read's refusal or failure, said as the page says it; `true` when the page has answered. */
function refused(res: Response, reply: Reply | undefined, caseId: string): boolean {
  if (reply === undefined || reply.status >= 500) return (unreadable(res), true);
  if (reply.status === 401) return (ended(res), true);
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return (rightPage(res, right, caseId), true);
  if (reply.status >= 400) return (notFound(res), true);
  if (reply.status !== 200) return (unreadable(res), true);
  return false;
}

/** The list, with the make offered to a holder of the right: on its own, or again under the error summary with the title kept. */
async function drawList(req: Request, res: Response, conduit: Conduit, caseId: string, status = 200, error?: { kept: string }): Promise<void> {
  const reply = await ask(conduit, { path: v1("investigations", caseId, "packs") });
  if (refused(res, reply, caseId)) return;
  const view = readList(caseId, (reply as Reply).json);
  if (view === undefined) return unreadable(res);
  const rights = await rightsFor(conduit);
  const make = rights?.has(RECORD_ASSESSMENT) === true ? { action: packsHref(caseId), kept: error?.kept ?? "", wrong: error !== undefined } : undefined;
  // REQ-040: no pack's next step is the make, on this page, for a holder of the right; for anyone else, the case's published packs.
  const emptyNext = make !== undefined ? { text: PACKS_WORDS.noPacksMake, href: "#pack-title" } : { text: PACKS_WORDS.noPacksPublished, href: publishedHref(caseId) };
  draw(res, status, { ...view, make, emptyNext, places: placesOf(req, rights, caseId) }, error ? `${PACKS_WORDS.errorPrefix} ${PACKS_WORDS.title}` : PACKS_WORDS.title);
}

type AddKind = "trend" | "assessment" | "note" | "alert";
const ADD_KINDS: readonly AddKind[] = ["trend", "assessment", "note", "alert"];
const addKind = (value: unknown): AddKind | undefined => (ADD_KINDS as readonly unknown[]).includes(value) ? (value as AddKind) : undefined;

/** What a second step's form is drawn with when it comes back with an error: the error's field and the words the person typed. */
interface AddError {
  field: string;
  kept: { text?: string; classification?: string };
}

/** The second step of "Add an item" (GR5a2): one read as the person, the kind's own list, drawn as a choice. `undefined` once the
 * page has answered (a failure, or an ended session). */
async function addStep(res: Response, conduit: Conduit, caseId: string, packId: string, kind: AddKind, error?: AddError): Promise<Record<string, unknown> | undefined> {
  const path = kind === "trend" ? v1("investigations", caseId, "trends") : kind === "assessment" ? v1("investigations", caseId, "judgements") : kind === "alert" ? v1("investigations", caseId, "alert-queue") : v1("handling-scheme");
  const reply = await ask(conduit, { path });
  const base = { kind, action: packHref(caseId, packId), back: packHref(caseId, packId), error: error?.field, errorWords: error ? PACK_ADD_WORDS.errors[error.field] : undefined };
  if (reply === undefined || reply.status >= 500) return void unreadable(res), undefined;
  if (reply.status === 401) return void ended(res), undefined;
  if (reply.status !== 200) return { ...base, cannot: true, choices: [] };
  if (kind === "note") {
    const markings = readMarkings(reply.json);
    if (markings === undefined) return void unreadable(res), undefined;
    return { ...base, note: true, markings: markings.map((m) => ({ value: m, checked: m === error?.kept.classification })), kept: error?.kept.text ?? "" };
  }
  const choices = kind === "trend" ? readTrendChoices(reply.json) : kind === "assessment" ? readAssessmentChoices(reply.json) : readAlertChoices(reply.json);
  if (choices === undefined) return void unreadable(res), undefined;
  return { ...base, field: FIELD_OF[kind], choices, empty: PACK_ADD_WORDS.empty[kind], emptyNext: emptyNextOf(kind, caseId) };
}

const FIELD_OF: Record<Exclude<AddKind, "note">, string> = { trend: "trend_id", assessment: "judgement_id", alert: "alert_id" };

/** REQ-040: where a kind with nothing to choose is made (0.7.5 batch 4): a trend built, an assessment recorded, the alerts worked. */
function emptyNextOf(kind: Exclude<AddKind, "note">, caseId: string): { text: string; href: string } {
  const c = encodeURIComponent(caseId);
  if (kind === "trend") return { text: PACK_ADD_WORDS.emptyNext.trend, href: `/reports/trends?case=${c}&new=1` };
  if (kind === "assessment") return { text: PACK_ADD_WORDS.emptyNext.assessment, href: `/cases/assessment?case=${c}` };
  return { text: PACK_ADD_WORDS.emptyNext.alert, href: `/alert-queue?case=${c}` };
}

/** A working pack, with "Add an item" at its first step, or at `kind`'s second; `error` draws the second step again with its summary. */
/** How the pack page is drawn beyond the pack itself (slice GR5b): with its history, or with a withdrawal's form come back in error. */
interface PackExtras {
  history?: boolean;
  withdrawError?: { version: number; kept: string };
}

async function drawPack(req: Request, res: Response, conduit: Conduit, caseId: string, packId: string, kind: AddKind | undefined, status = 200, error?: AddError, extras: PackExtras = {}): Promise<void> {
  // The pack first, then the rights: the pack's refusal is answered before anything else is asked.
  const reply = await ask(conduit, { path: v1("investigations", caseId, "packs", packId) });
  if (refused(res, reply, caseId)) return;
  const pack = readPackDraft((reply as Reply).json);
  if (pack === undefined) return unreadable(res);
  const rights = await rightsFor(conduit);
  let add: Record<string, unknown> | undefined = { kind: "choose", case: caseId, pack: packId };
  if (kind !== undefined) {
    add = await addStep(res, conduit, caseId, packId, kind, error);
    if (add === undefined) return;
  }
  const key = `${caseId} ${packId}`;
  let added = req.method === "GET" && req.session.packAdded?.at === key ? req.session.packAdded.what : undefined;
  if (added !== undefined) delete req.session.packAdded;
  const notice = req.method === "GET" && req.session.packNotice?.at === key ? req.session.packNotice.said : undefined;
  if (notice !== undefined) delete req.session.packNotice;
  added ??= notice;
  // GR5a3: each item's actions, drawn beside it: its moves (the first with no move up, the last with no move down), a refresh on a
  // trend or an alert, and a link to remove it. Every item the reader was sent is movable; the order seen travels in the form.
  const here = packHref(caseId, packId);
  const seen = pack.ids.join(" ");
  const items = pack.items.map((item, i) => ({
    ...item,
    actions: {
      here,
      seen,
      up: i > 0,
      down: i < pack.items.length - 1,
      refresh: item.kind === "trend" || item.kind === "alert",
      remove: `${here}&remove=${encodeURIComponent(item.id)}`,
    },
  }));
  // GR5b: "Show history" is the page again with the history read, as the person, after the pack (`history=1`).
  let history: Record<string, unknown> | undefined;
  if (extras.history) {
    const asked = await ask(conduit, { path: v1("investigations", caseId, "packs", packId, "history") });
    if (refused(res, asked, caseId)) return;
    const read = readHistory((asked as Reply).json);
    if (read === undefined) return unreadable(res);
    history = read;
  }
  const publish = { href: `${here}&publish=1`, historyHref: `${here}&history=1` };
  const versions = pack.versions.map((v) => ({ ...v, withdrawWrong: extras.withdrawError?.version === v.number, kept: extras.withdrawError?.version === v.number ? extras.withdrawError.kept : "" }));
  const wrong = error !== undefined || extras.withdrawError !== undefined;
  draw(res, status, { kind: "pack", ...pack, items, versions, here, publish, history, withdrawError: extras.withdrawError?.version, add, added, trends: pack.items.some((item) => item.kind === "trend") ? trendsHref(caseId, packId) : undefined, toPacks: packsHref(caseId), places: placesOf(req, rights, caseId) }, wrong ? `${PACKS_WORDS.errorPrefix} ${pack.title}` : pack.title);
}

/** "Remove 'item'" asks first (GR5a3, Q1 (a): a draft item cannot be put back); an item no longer there says so, with the way back. */
async function drawRemove(res: Response, conduit: Conduit, caseId: string, packId: string, itemId: string): Promise<void> {
  const reply = await ask(conduit, { path: v1("investigations", caseId, "packs", packId) });
  if (refused(res, reply, caseId)) return;
  const pack = readPackDraft((reply as Reply).json);
  if (pack === undefined) return unreadable(res);
  const back = packHref(caseId, packId);
  const item = pack.items.find((i) => i.id === itemId);
  if (item === undefined) return said(res, 404, PACK_ITEMS_WORDS.gone, back);
  draw(res, 200, { kind: "remove", question: PACK_ITEMS_WORDS.removeQuestion(item.name), action: back, item: item.id, back }, PACK_ITEMS_WORDS.removeTitle);
}

async function packsGet(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  const packId = req.query["pack"] === undefined ? undefined : identifier(req.query["pack"]);
  if (caseId === undefined || (req.query["pack"] !== undefined && packId === undefined)) return notFound(res);
  const kind = req.query["add"] === undefined ? undefined : addKind(req.query["add"]);
  if (req.query["add"] !== undefined && (kind === undefined || packId === undefined)) return notFound(res);
  const removing = req.query["remove"] === undefined ? undefined : identifier(req.query["remove"]);
  if (req.query["remove"] !== undefined && (removing === undefined || packId === undefined)) return notFound(res);
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  if (packId === undefined) return drawList(req, res, conduit, caseId);
  if (removing !== undefined) return drawRemove(res, conduit, caseId, packId, removing);
  if (req.query["publish"] === "1") return drawPublish(res, conduit, caseId, packId);
  await drawPack(req, res, conduit, caseId, packId, kind, 200, undefined, { history: req.query["history"] === "1" });
}

/** "Publish" asks first, naming the version it will be (slice GR5b): the versions the pack has, plus one. */
async function drawPublish(res: Response, conduit: Conduit, caseId: string, packId: string): Promise<void> {
  const reply = await ask(conduit, { path: v1("investigations", caseId, "packs", packId) });
  if (refused(res, reply, caseId)) return;
  const pack = readPackDraft((reply as Reply).json);
  if (pack === undefined) return unreadable(res);
  const next = Math.max(0, ...pack.versions.map((v) => v.number)) + 1;
  const back = packHref(caseId, packId);
  draw(res, 200, { kind: "publish", question: PACK_PUBLISH_WORDS.question(pack.title, next), action: back, back }, PACK_PUBLISH_WORDS.publishTitle);
}

/** Publish and Withdraw (slice GR5b): each a write as the person; every refusal in words, nothing written on any refusal. */
async function versionPost(req: Request, res: Response, caseId: string, packId: string, action: "publish" | "withdraw"): Promise<void> {
  const back = packHref(caseId, packId);
  let call: Call;
  let reason = "";
  let version = 0;
  if (action === "withdraw") {
    version = Number(field(req.body, "version"));
    reason = field(req.body, "reason") ?? "";
    if (!Number.isInteger(version) || version < 1) return notFound(res);
    call = { method: "POST", path: v1("investigations", caseId, "packs", packId, "versions", String(version), "withdraw"), json: { reason } };
  } else {
    call = { method: "POST", path: v1("investigations", caseId, "packs", packId, "publish") };
  }
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  if (action === "withdraw" && !reasonFits(reason)) return drawPack(req, res, conduit, caseId, packId, undefined, 422, undefined, { withdrawError: { version, kept: reason } });
  const reply = await ask(conduit, call);
  if (reply?.status === 401) return ended(res);
  if (reply?.status === 403) return said(res, 403, PACK_PUBLISH_WORDS.editorOnly, back);
  if (action === "publish") {
    if (reply?.status === 201) {
      const published = (reply.json as Record<string, unknown> | null | undefined)?.["version"];
      return noticeAndBack(req, res, caseId, packId, typeof published === "number" ? PACK_PUBLISH_WORDS.published(published) : undefined);
    }
    // Q1 (a): a yes or no, never how many; the empty pack in the route's own sentence, matched, never passed through.
    if (reply?.status === 409) return said(res, 409, PACK_PUBLISH_WORDS.withheld, back);
    const detail = (reply?.json as Record<string, unknown> | null | undefined)?.["detail"];
    if (reply?.status === 422 && detail === EMPTY_PACK) return said(res, 422, PACK_PUBLISH_WORDS.empty, back);
    if (reply?.status === 404) return notFound(res);
    return said(res, 502, PACK_PUBLISH_WORDS.failed, back);
  }
  if (reply?.status === 200) return noticeAndBack(req, res, caseId, packId, undefined);
  if (reply?.status === 404) return noticeAndBack(req, res, caseId, packId, PACK_PUBLISH_WORDS.already);
  if (reply?.status === 422) return drawPack(req, res, conduit, caseId, packId, undefined, 422, undefined, { withdrawError: { version, kept: reason } });
  said(res, 502, PACK_PUBLISH_WORDS.failed, back);
}

/** A notice said once at the pack's next view, then `303` there (the moved item's heading as the fragment, when it is a move). */
function noticeAndBack(req: Request, res: Response, caseId: string, packId: string, said: string | undefined, fragment = ""): void {
  if (said !== undefined) req.session.packNotice = { at: `${caseId} ${packId}`, said };
  res.redirect(303, `${packHref(caseId, packId)}${fragment}`);
}

/** Move up, Move down, Refresh and Remove (GR5a3): each a write as the person; nothing sent on a refusal of the read before a move. */
async function itemPost(req: Request, res: Response, caseId: string, packId: string, action: "move" | "refresh" | "remove"): Promise<void> {
  const itemId = identifier(field(req.body, "item"));
  if (itemId === undefined) return notFound(res);
  const back = packHref(caseId, packId);
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  let reply: Reply | undefined;
  let fragment = "";
  if (action === "move") {
    const move = field(req.body, "move");
    const seen = field(req.body, "seen");
    if ((move !== "up" && move !== "down") || seen === undefined) return notFound(res);
    // The pack again, as the person: a move is made from what the pack holds now (GR4b's rule, reused).
    const read = await ask(conduit, { path: v1("investigations", caseId, "packs", packId) });
    if (refused(res, read, caseId)) return;
    const pack = readPackDraft((read as Reply).json);
    if (pack === undefined) return unreadable(res);
    if (pack.ids.join(" ") !== seen) return noticeAndBack(req, res, caseId, packId, PACK_ITEMS_WORDS.changed);
    const moved = swapped(pack.ids, pack.ids, itemId, move);
    if (moved === undefined) return notFound(res);
    reply = await ask(conduit, { method: "PUT", path: v1("investigations", caseId, "packs", packId, "order"), json: { item_ids: moved.items } });
    fragment = `#pack-item-${moved.landsAt + 1}`;
    if (reply?.status === 200) return noticeAndBack(req, res, caseId, packId, undefined, fragment);
    if (reply?.status === 422) return noticeAndBack(req, res, caseId, packId, PACK_ITEMS_WORDS.changed);
  } else if (action === "refresh") {
    reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "packs", packId, "items", itemId, "refresh") });
    if (reply?.status === 201) return noticeAndBack(req, res, caseId, packId, PACK_ITEMS_WORDS.refreshed);
  } else {
    reply = await ask(conduit, { method: "DELETE", path: v1("investigations", caseId, "packs", packId, "items", itemId) });
    if (reply?.status === 204) return noticeAndBack(req, res, caseId, packId, undefined);
  }
  if (reply?.status === 401) return ended(res);
  if (reply?.status === 403) return said(res, 403, PACK_ITEMS_WORDS.editorOnly, back);
  // Q2 (a): an item no longer there, refreshed or removed, says so with the pack as it is now.
  if (reply?.status === 404) return noticeAndBack(req, res, caseId, packId, PACK_ITEMS_WORDS.gone);
  said(res, 502, PACK_ITEMS_WORDS.failed, back);
}

/** Said on a page of its own, with the way back to the pack: a refusal or a failure of a write. */
const said = (res: Response, status: number, sentence: string, back: string): void => draw(res, status, { kind: "said", sentence, back });

/** A field of the posted form, when it was sent once. */
function field(body: unknown, name: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}

/** What an added item is called in the banner: its title, its statement, its name or its words, never an id. */
function addedWhat(body: unknown): string {
  const read = itemsOf({ items: [body] });
  const item = read?.items[0];
  if (item === undefined) return PACK_ADD_WORDS.addedSomething;
  const said = item.kind === "trend" || item.kind === "entity" ? item.heading : (item.lines[0] ?? item.heading);
  return PACK_ADD_WORDS.added(said.length > 80 ? `${said.slice(0, 80)}…` : said);
}

/** "Add item" (GR5a2): the kind's fields, checked for presence and bounds here, then `POST …/items` with exactly the fields that kind
 * needs. Every refusal in words, and nothing written on any refusal. */
async function addPost(req: Request, res: Response, caseId: string, packId: string): Promise<void> {
  const kind = addKind(field(req.body, "kind"));
  if (kind === undefined) return notFound(res);
  const back = packHref(caseId, packId);
  let body: Record<string, string>;
  let error: AddError | undefined;
  if (kind === "note") {
    const text = field(req.body, "text") ?? "";
    const classification = field(req.body, "classification") ?? "";
    if (!noteFits(text)) error = { field: "text", kept: { text, classification } };
    else if (identifier(classification) === undefined) error = { field: "classification", kept: { text, classification } };
    body = { kind, text, classification };
  } else {
    const name = FIELD_OF[kind];
    const chosen = field(req.body, name);
    if (chosen === undefined || chosen === "") error = { field: kind, kept: {} };
    else if (identifier(chosen) === undefined) return said(res, 404, PACK_ADD_WORDS.cannotAdd, back);
    body = { kind, [name]: chosen ?? "" };
  }
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  if (error !== undefined) return drawPack(req, res, conduit, caseId, packId, kind, 422, error);
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "packs", packId, "items"), json: body });
  if (reply === undefined || reply.status >= 500) return said(res, 502, PACK_ADD_WORDS.addFailed, back);
  if (reply.status === 401) return ended(res);
  if (reply.status === 403) return said(res, 403, PACK_ADD_WORDS.editorOnly, back);
  if (reply.status === 422) {
    const detail = (reply.json as Record<string, unknown> | null | undefined)?.["detail"];
    return said(res, 422, detail === NOTE_TOO_HIGH ? PACK_ADD_WORDS.tooHigh : PACK_ADD_WORDS.cannotAdd, back);
  }
  if (reply.status !== 201) return said(res, 404, PACK_ADD_WORDS.cannotAdd, back);
  req.session.packAdded = { at: `${caseId} ${packId}`, what: addedWhat(reply.json) };
  res.redirect(303, back);
}

async function packsPost(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  const packId = req.query["pack"] === undefined ? undefined : identifier(req.query["pack"]);
  const action = field(req.body, "action");
  if (caseId !== undefined && packId !== undefined && action === "add") return addPost(req, res, caseId, packId);
  if (caseId !== undefined && packId !== undefined && (action === "move" || action === "refresh" || action === "remove")) return itemPost(req, res, caseId, packId, action);
  if (caseId !== undefined && packId !== undefined && (action === "publish" || action === "withdraw")) return versionPost(req, res, caseId, packId, action);
  if (caseId === undefined || req.query["pack"] !== undefined) return notFound(res);
  const title = field(req.body, "title");
  if (title === undefined) return notFound(res);
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  if (!titleFits(title)) return drawList(req, res, conduit, caseId, 422, { kept: title });
  // Of the form, only the title goes on.
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "packs"), json: { title } });
  if (reply === undefined || reply.status >= 500) return draw(res, 502, { kind: "make-failed", toPacks: packsHref(caseId) });
  if (reply.status === 401) return ended(res);
  if (reply.status === 403) return draw(res, 403, { kind: "editor-only", toPacks: packsHref(caseId) });
  if (reply.status === 422) return drawList(req, res, conduit, caseId, 422, { kept: title });
  if (reply.status !== 201) return notFound(res);
  const made = madeId(reply.json);
  res.redirect(303, made === undefined ? packsHref(caseId) : packHref(caseId, made));
}

export const packsPage: PageModule = {
  id: "reports-packs",
  path: "/packs",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await packsPost(req, res);
    else await packsGet(req, res);
  },
};
