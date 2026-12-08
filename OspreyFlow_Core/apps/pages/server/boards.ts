/**
 * A case's drawing boards, one board's drawn items and links as tables, and making, sharing and deleting a board, a page of the GOV.UK
 * tree (slices GG4a and GG4c; ADR-143 decisions 3 to 5; ADR-152 decisions 1, 4, 5, 6, 7 and 12; FUNCTIONS row `drawing-boards`;
 * scenario BD):
 *
 *   GET  /cases/boards?case=<id>                              the case's boards the reader may see
 *                                                             (`GET /v1/investigations/{id}/boards`) as a table, then the person's
 *                                                             rights (`GET /v1/me/rights`): "New drawing board" when they hold
 *                                                             `submit_data` and `investigate` (R94, R127 Q3; FC8)
 *   GET  /cases/boards?case=<id>&board=<id>                   one board (`GET /v1/investigations/{id}/boards/{board_id}`) as a
 *                                                             picture (`views/boardPicture.ts`, slice GG4e1) above three tables;
 *                                                             share and delete when it says `may_draw`
 *   GET  /cases/boards?case=<id>&board=<id>&delete=confirm    the page that asks before a delete (the same one read; `may_draw` alone)
 *   POST /cases/boards?case=<id>             action=make      a blank board (`POST .../boards` with its name and `start: "blank"`)
 *   POST /cases/boards?case=<id>&board=<id>  action=share     `POST .../boards/{board_id}/share`
 *   POST /cases/boards?case=<id>&board=<id>  action=delete    `DELETE .../boards/{board_id}`
 *
 * Drawing on a board, its pages and its four writes (adding an item, drawing a link, changing and withdrawing an item), is `boardsDraw.ts`'s
 * (slice GG4d): the same page and the same address, with one value more (`&add=`, `&change=`, `&withdraw=`) or an `action` of its own.
 * The board's drawn watches and its matches, decided by form, are `boardsMatches.ts`'s (slice GG4f1): a board itself then reads its
 * matches, the case's drawn watches and `/v1/me` once each, after the board, and a part that cannot be read says so. A drawn item's picture
 * is `boardsPictures.ts`'s (slice GG4f2): a board reads its pictures once more and shows each through the forwarder; the page takes an
 * upload (`upload: true`), a multipart post read by `upload.ts` with the anti-forgery token as its first part. *Promotions from this
 * board* (slice GG4f3): a board reads its promotions once more, those in flight still decided (R127 Q2). The *Promote…* sheet went
 * with `promote_to_dataset` (FC8; R127 Q3): each item drawn is submitted data, and `&promote=1` is a path nothing serves.
 * *Arrange* is `boardsArrange.ts`'s (FE3, R94): `action=arrange`, the board read once and every item's place sent in one layout write.
 *
 * One page with the case and the board in its query, under the cases page and in the query form it uses, not
 * `/cases/{case_id}/boards/{board_id}`: a page's path is a plain path and one page is one row in a tree (`pages.ts`, decision 6).
 *
 * It reads and writes through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the
 * browser's. The Conduit authorises every call (rules 3 and 4): this page checks no level of its own, filters nothing after an answer
 * and counts nothing (decision 5). What it offers is words only: the route refuses all the same, and a refusal is said. One render of a
 * read reads each of its routes exactly once.
 *
 * **A write is post, then `303` to a `GET`** (the owner's question 6 (a); the first GOV.UK page to write this way), so a reload sends
 * nothing again. A write is a plain form with no script. The anti-forgery check (`csrf.ts`) runs before this handler, and the form is
 * never passed on: each write's call is built here, so the anti-forgery token never reaches the Conduit (`BoardInput` refuses a field
 * it does not have). One write is one call, which the route audits once: nothing is read back on the post. A delete's banner is held in
 * the session for the case's list to say once, never in the address, so no link can make the page say a board was deleted.
 *
 * What the page answers (the owner's rulings of 25 November 2026 on GG4a's draft and of 26 November on GG4c's):
 *  - a refusal of a read (any 4xx but a 401 and the cap's 409: someone else's private board, another case's, none at all, a case the
 *    reader holds no level on, another unit's, none, the right to investigate wanting): a 404 with the page of a path nothing serves,
 *    drawn from the same words and template, with none of the Conduit's words, never a sentence that a board is not shared;
 *  - a `case` or a `board` that is empty, repeated, a dot segment, holds a slash or is not a plain value, a `board` with no `case`, a
 *    `delete` other than `confirm` or with no board, the confirmation for a board the reader may not draw on, and a post that names no
 *    write of this page or the wrong address for one: the same 404, and nothing more is asked;
 *  - a board past the working-set cap (the route's 409 `limit_exceeded`, read strictly): a 409 page saying so, with the refusal's three
 *    options in words, and no part of the board (rule 2);
 *  - a 401: the Studio's words, to sign in again (a 401);
 *  - the Conduit failing, not answering, or answering what the page cannot draw from (the strict reader, `views/boardsWords.ts`): could
 *    not be read (a 502), with no table and no part of one (rule 2); of a write, the same page, which says nothing has changed;
 *  - a name empty or over 200 characters, or the route's 422 naming it: the GOV.UK error summary with the words kept (a 422);
 *  - a write's 403 for the right or the case level: "You cannot make boards in this case" (a 403); a write's 403
 *    `not_the_boards_creator` (the controls are the creator's alone, so a non-creator was never offered it) and its 404: the same 404.
 *
 * It is the GOV.UK tree's alone for now: a service started for the Default tree answers `/cases/boards` as a path nothing serves. GET
 * and POST are the only methods it answers, and it has no script. Its id is the `drawing-boards` row's, whose route stays empty until
 * the function is whole (drawing, the drawn watches and promotion are later slices').
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { arrangePost, undoPost } from "./boardsArrange.js";
import type { BoardUndo } from "./boardsArrange.js";
import { ARRANGE_LAYOUTS } from "./views/boardArrange.js";
import { DRAW_ACTIONS, drawGet, drawPost, drawingAsked } from "./boardsDraw.js";
import { FROM_GRAPH_ACTION, chooserGet, chooserPost, evidenceFormAsked, evidenceGet, evidencePost, fromGraphAsked } from "./boardsFromGraph.js";
import type { FromGraph, ListContext } from "./boardsFromGraph.js";
import { FROM_GRAPH_WORDS } from "./views/boardsFromGraphWords.js";
import type { DrawContext } from "./boardsDraw.js";
import { decideGet, decidePost, decidingAsked } from "./boardsMatches.js";
import { choosePost, pictureAsked, pictureGet, uploadPost } from "./boardsPictures.js";
import { formKind } from "./csrf.js";
import { drainBody } from "./upload.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { BOARDS_WORDS, boardHref, cannotView, boardView, boardsHref, limitView, listView, madeBoardId, matchesView, mayMakeBoards, meIdOf, missingMakeRight, nameFits, newBoardForm, picturesView, promotionsView, refusesTheName, rightRequired, watchesOf, withWatches } from "./views/boardsWords.js";
import type { BoardView, NewBoardForm } from "./views/boardsWords.js";
import { caseGraphHref, caseHref } from "./views/casesWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** The case a board was just deleted from: its list says so once, at its next view (slice GG4c). */
    boardDeleted?: string;
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

function context(title: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title, page: "boards", words: BOARDS_WORDS, arrangeLayouts: ARRANGE_LAYOUTS, fromGraphWords: FROM_GRAPH_WORDS, view, ...extra };
}

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** A value named once, as a plain value: anything else names nothing. `.` and `..` too: `v1` encodes each segment, but a dot segment is
 * one the address's own parser folds away, so it would ask another route than the board's. And a value holding a slash: `v1` sends it as
 * `%2F`, which the Conduit's server decodes before it routes, so `b-quay/matches` would ask the board's matches, a route the reader never
 * chose (the review of 25 November found it). */
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const refused = (reply: Reply): boolean => reply.status >= 400 && reply.status < 500 && reply.status !== 401;
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

/** The answers a read and a write share, for one case's address. */
function answers(res: Response, title: string, caseId: string, oneBoard: boolean) {
  const back = { toCase: caseHref(caseId), toBoards: boardsHref(caseId) };
  return {
    back,
    unreadable: (status = 502): void => void res.status(status).render("boards", context(title, { kind: oneBoard ? "unreadable-board" : "unreadable-list", ...back })),
    ended: (body?: unknown): void => void res.status(401).render("boards", context(title, { kind: "ended" }, { ended: refusalWords(401, body, "") })),
  };
}

/** The Conduit, asked as the person; `undefined` when the page has already answered that it cannot ask it. */
async function conduitAs(req: Request, unreadable: (status?: number) => void): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    unreadable(503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: boards: the person's access could not be prepared (502)");
    unreadable();
    return undefined;
  }
}

/** A read the route refused (a 4xx but a 401): for want of a right, the right said in words and to ask an administrator (REQ-044: the
 * route checks the right before the case's gate, so this says nothing of a case); anything else, the page of a path nothing serves. */
function refusedRead(res: Response, caseId: string, reply: Reply): void {
  const right = reply.status === 403 ? rightRequired(reply.json) : undefined;
  if (right === undefined) return notFound(res);
  res.status(403).render("boards", context(BOARDS_WORDS.cannotSee, { kind: "cannot", says: BOARDS_WORDS.cannotSee, todo: BOARDS_WORDS.needsRight(right), toCase: caseGraphHref(caseId) }));
}

/** One board read and drawn as a view, or `undefined` once the page has answered that it cannot be (a 404, the cap's 409, a 502, a 401). */
async function readBoard(conduit: Conduit, res: Response, caseId: string, boardId: string, unreadable: (status?: number) => void, ended: (body?: unknown) => void): Promise<BoardView | undefined> {
  const back = { toCase: caseHref(caseId), toBoards: boardsHref(caseId) };
  const opened = await ask(conduit, { path: v1("investigations", caseId, "boards", boardId) });
  if (opened === undefined) return void unreadable();
  if (opened.status === 401) return void ended(opened.json);
  // The cap's typed refusal is a 409 with its own body: said with its two options (R146), never a 404 and never a part of the board.
  if (opened.status === 409 && typeof opened.json === "object" && opened.json !== null && (opened.json as Record<string, unknown>)["error"] === "limit_exceeded") {
    const limit = limitView(opened.json);
    if (limit === undefined) return void unreadable();
    res.status(409).render("boards", context(BOARDS_WORDS.tooLargeTitle, { ...limit, ...back }));
    return undefined;
  }
  if (refused(opened)) return void refusedRead(res, caseId, opened);
  const view = opened.status === 200 ? boardView(caseId, boardId, opened.json) : undefined;
  if (view === undefined) return void unreadable();
  return view;
}

/** What the drawing pages and writes are given (`boardsDraw.ts`, slice GG4d). */
function drawContext(req: Request, res: Response, conduit: Conduit, caseId: string, boardId: string, unreadable: (status?: number) => void, ended: (body?: unknown) => void): DrawContext {
  return {
    req,
    res,
    caseId,
    boardId,
    ask: (call) => ask(conduit, call),
    read: () => readBoard(conduit, res, caseId, boardId, unreadable, ended),
    render: (title, view, status = 200) => void res.status(status).render("boards", context(title, view, { toBoard: boardHref(caseId, boardId) })),
    notFound: () => notFound(res),
    unreadable,
    ended,
  };
}

/** What FC9's chooser is given, on the list's address: no board yet. */
function listContext(req: Request, res: Response, conduit: Conduit, caseId: string, unreadable: (status?: number) => void, ended: (body?: unknown) => void): ListContext {
  return {
    req,
    res,
    caseId,
    ask: (call) => ask(conduit, call),
    render: (title, view, status = 200) => void res.status(status).render("boards", context(title, view)),
    notFound: () => notFound(res),
    unreadable,
    ended,
  };
}

async function boardsGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const boardId = req.query["board"];
  const asked = req.query["delete"];
  const oneBoard = boardId !== undefined;
  if (!plain(caseId) || (oneBoard && !plain(boardId))) return notFound(res);
  if (asked !== undefined && (!oneBoard || asked !== "confirm")) return notFound(res);
  // A drawing page (slice GG4d) is a board's, and one at a time.
  const drawing = oneBoard ? drawingAsked(req.query) : ["add", "type", "change", "withdraw"].some((key) => req.query[key] !== undefined) ? undefined : null;
  if (drawing === undefined) return notFound(res);
  // A decision's page (slice GG4f1), one page value at a time.
  const deciding = oneBoard ? decidingAsked(req.query) : ["decide", "drawn", "loaded"].some((key) => req.query[key] !== undefined) ? undefined : null;
  if (deciding === undefined || (deciding !== null && (drawing !== null || asked !== undefined))) return notFound(res);
  // A picture page (slice GG4f2), one page value at a time.
  const picture = oneBoard ? pictureAsked(req.query) : req.query["picture"] !== undefined ? undefined : null;
  if (picture === undefined || (picture !== null && (drawing !== null || deciding !== null || asked !== undefined))) return notFound(res);
  // The promotion sheet's old address (slice GG4f3), gone with `promote_to_dataset` (FC8): a path nothing serves, never the board.
  if (req.query["promote"] !== undefined) return notFound(res);
  // FC9 (R94 (2)): which board to add to, on the list's address; the evidence form, on a board's, one page value at a time.
  const fromGraph = oneBoard ? (["place", "place-link"].some((key) => req.query[key] !== undefined) ? undefined : null) : fromGraphAsked(req.query);
  const evidence = oneBoard ? evidenceFormAsked(req.query) : null;
  if (fromGraph === undefined || evidence === undefined) return notFound(res);
  if (evidence !== null && (drawing !== null || deciding !== null || picture !== null || asked !== undefined)) return notFound(res);
  if (fromGraph !== null && (drawing !== null || asked !== undefined)) return notFound(res);
  const { back, unreadable, ended } = answers(res, oneBoard ? BOARDS_WORDS.about : BOARDS_WORDS.listTitle, caseId, oneBoard);
  const conduit = await conduitAs(req, unreadable);
  if (conduit === undefined) return;

  if (fromGraph !== null) return chooserGet(listContext(req, res, conduit, caseId, unreadable, ended), fromGraph);
  if (!oneBoard) {
    const list = await ask(conduit, { path: v1("investigations", caseId, "boards") });
    if (list === undefined) return unreadable();
    if (list.status === 401) return ended(list.json);
    if (refused(list)) return refusedRead(res, caseId, list);
    const view = list.status === 200 ? listView(caseId, list.json) : undefined;
    if (view === undefined) return unreadable();
    // Asked once the list is the reader's to see. Rights that cannot be read offer nothing, and the page says so.
    const rights = await ask(conduit, { path: v1("me", "rights") });
    if (rights?.status === 401) return ended(rights.json);
    const mayMake = rights?.status === 200 ? mayMakeBoards(rights.json) : undefined;
    // FC1 (the owner's R96; the conductor's ruling C-0154, Q1 (a)): a new board starts blank, and no saved view is read for it (REQ-071's
    // choice of a view went with the views).
    const make: NewBoardForm | undefined = mayMake === true ? newBoardForm(caseId, { name: "" }) : undefined;
    // The delete's banner: said once, by the list of the case it was deleted from, and only when that list is drawn.
    const deleted = req.method === "GET" && req.session.boardDeleted === caseId;
    if (deleted) delete req.session.boardDeleted;
    // A person without a right a new board needs is told which, and whom to ask (REQ-044), in place of the form.
    const missing = mayMake === false && rights?.status === 200 ? missingMakeRight(rights.json) : undefined;
    const noMake = missing === undefined ? undefined : BOARDS_WORDS.needsRightToMake(missing);
    res.render("boards", context(BOARDS_WORDS.listTitle, view, { make, rightsUnread: mayMake === undefined, noMake, deleted, caseHeading: true }));
    return;
  }

  const view = await readBoard(conduit, res, caseId, boardId as string, unreadable, ended);
  if (view === undefined) return;
  if (drawing !== null) return drawGet(drawContext(req, res, conduit, caseId, boardId as string, unreadable, ended), view, drawing);
  if (deciding !== null) return decideGet(drawContext(req, res, conduit, caseId, boardId as string, unreadable, ended), view, deciding);
  if (picture !== null) return pictureGet(drawContext(req, res, conduit, caseId, boardId as string, unreadable, ended), view, picture);
  if (evidence !== null) return evidenceGet(drawContext(req, res, conduit, caseId, boardId as string, unreadable, ended), view, evidence);
  if (asked === "confirm") {
    // A delete is offered to whoever may draw on the board, and its page to no one else.
    if (view.own === undefined) return notFound(res);
    res.render("boards", context(BOARDS_WORDS.confirmTitle, { kind: "confirm-delete", name: view.name, here: view.own.here }));
    return;
  }
  // What a drawing write did (slice GG4d): said once, by the board it was done on, and only when the board itself is drawn.
  const said = req.session.boardSaid;
  const saying = said !== undefined && said.board === `${caseId}\n${boardId as string}` ? said.words : undefined;
  if (saying !== undefined) delete req.session.boardSaid;
  // Its matches, the case's drawn watches and the person's own id (slice GG4f1), once each, in that order. A part that cannot be read says
  // so and the rest of the board is drawn (rule 2: never a part drawn as empty); an ended session ends the page.
  const matchesRead = await ask(conduit, { path: v1("investigations", caseId, "boards", boardId as string, "matches") });
  const watchesRead = await ask(conduit, { path: v1("investigations", caseId, "drawn-watches") });
  const meRead = await ask(conduit, { path: v1("me") });
  // Its pictures (slice GG4f2), once, after the rest: the page's server half never reads a picture's file.
  const picturesRead = await ask(conduit, { path: v1("investigations", caseId, "boards", boardId as string, "pictures") });
  // Its promotions (slice GG4f3), once, for every reader of the board.
  const promotionsRead = await ask(conduit, { path: v1("investigations", caseId, "boards", boardId as string, "promotions") });
  if ([matchesRead, watchesRead, meRead, picturesRead, promotionsRead].some((r) => r?.status === 401)) return ended();
  const promotions = promotionsRead?.status === 200 ? promotionsView(promotionsRead.json, boardId as string) : undefined;
  const pictures = picturesRead?.status === 200 ? picturesView(caseId, boardId as string, picturesRead.json, view) : undefined;
  const matches = matchesRead?.status === 200 ? matchesView(caseId, boardId as string, matchesRead.json, view) : undefined;
  const watches = watchesRead?.status === 200 ? watchesOf(watchesRead.json) : undefined;
  const me = meRead?.status === 200 ? meIdOf(meRead.json) : undefined;
  // GG4e2: the board module, with its data, for the board's creator alone and only for a picture (`view.module`).
  const moduled = view.module ? { pageData: JSON.stringify(view.module).replace(/</g, "\\u003c"), moves: true } : {};
  // FE3 (R94): the names of the reader's own items, for the banner after a file dropped on one (`boardsPictures.ts`).
  if (view.module && view.draw && view.draw.mine.length > 0) {
    req.session.dropping = { board: `${caseId}\n${boardId as string}`, labels: Object.fromEntries(view.draw.mine.map((m) => [m.elementId, m.label])) };
  }
  req.session.lastBoard = { ...(req.session.lastBoard ?? {}), [caseId]: boardId as string };
  res.render("boards", context(view.name, { ...withWatches(view, watches, me), ...back }, { said: saying, matches, matchesUnread: matches === undefined, pictures, picturesUnread: pictures === undefined, promotions, promotionsUnread: promotions === undefined, ...moduled, saidMore: said?.board === `${caseId}\n${boardId as string}` ? said.more : undefined, saidList: said?.board === `${caseId}\n${boardId as string}` ? said.list : undefined, arranged: req.session.boardArranged?.[`${caseId}\n${boardId as string}`], undo: undoSaid(view, req.session.boardUndo?.[`${caseId}\n${boardId as string}`]), caseHeading: true }));
}

/** What the board's Undo says it will take back, offered only to one who may draw on the board and only while there is a step kept. */
function undoSaid(view: BoardView, step: BoardUndo | undefined): string | undefined {
  if (view.draw === undefined || step === undefined) return undefined;
  return step.kind === "arrange" ? BOARDS_WORDS.undoArrange(step.said) : BOARDS_WORDS.undoAdd(step.label);
}

/** A field of the posted form, when it was sent once. */
function field(body: unknown, name: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}

async function boardsPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const boardId = req.query["board"];
  if (!plain(caseId)) return notFound(res);
  // An upload of a picture (slice GG4f2): a multipart post to the board's own address, its body read by the upload reader alone.
  if (formKind(req.headers["content-type"]) === "multipart") {
    const { unreadable, ended } = answers(res, BOARDS_WORDS.about, caseId, true);
    // FC9's evidence form (R94 (2)): its own address, the board's with `evidence`, and no other value.
    const evidence = plain(boardId) ? evidenceFormAsked(req.query) : null;
    if (typeof evidence === "string" && Object.keys(req.query).every((key) => ["case", "board", "evidence"].includes(key))) {
      return evidencePost(
        req,
        res,
        evidence,
        async () => {
          const conduit = await conduitAs(req, unreadable);
          return conduit === undefined ? undefined : drawContext(req, res, conduit, caseId, boardId as string, unreadable, ended);
        },
        (status, words) => {
          if (status === 404) return notFound(res);
          res.status(status).render("boards", context(BOARDS_WORDS.uploadRefusedTitle, { kind: "upload-refused", says: words, back: boardHref(caseId, boardId as string) }));
        },
      );
    }
    if (!plain(boardId) || Object.keys(req.query).some((key) => key !== "case" && key !== "board")) {
      drainBody(req);
      return notFound(res);
    }
    const back = boardHref(caseId, boardId);
    return uploadPost(
      req,
      res,
      async () => {
        const conduit = await conduitAs(req, unreadable);
        return conduit === undefined ? undefined : drawContext(req, res, conduit, caseId, boardId, unreadable, ended);
      },
      (status, words) => {
        if (status === 404) return notFound(res);
        res.status(status).render("boards", context(BOARDS_WORDS.uploadRefusedTitle, { kind: "upload-refused", says: words, back }));
      },
    );
  }
  const action = field(req.body, "action");
  // FC9's chooser (R94 (2)): posted to the list's address with the one value it was drawn for, and no other.
  if (action === FROM_GRAPH_ACTION) {
    const asked: FromGraph | null | undefined = boardId === undefined ? fromGraphAsked(req.query) : undefined;
    if (asked === null || asked === undefined || Object.keys(req.query).length !== 2) return notFound(res);
    const { unreadable, ended } = answers(res, BOARDS_WORDS.listTitle, caseId, false);
    const conduit = await conduitAs(req, unreadable);
    if (conduit === undefined) return;
    return chooserPost(listContext(req, res, conduit, caseId, unreadable, ended), asked);
  }
  // Arrange (FE3, R94): the board's own address and no other.
  if (action === "arrange") {
    if (!plain(boardId) || Object.keys(req.query).some((key) => key !== "case" && key !== "board")) return notFound(res);
    const { unreadable, ended } = answers(res, BOARDS_WORDS.about, caseId, true);
    const conduit = await conduitAs(req, unreadable);
    if (conduit === undefined) return;
    return arrangePost(drawContext(req, res, conduit, caseId, boardId, unreadable, ended));
  }
  // Undo (the owner's ruling (a) of 6 December): the board's own address and no other.
  if (action === "undo") {
    if (!plain(boardId) || Object.keys(req.query).some((key) => key !== "case" && key !== "board")) return notFound(res);
    const { unreadable, ended } = answers(res, BOARDS_WORDS.about, caseId, true);
    const conduit = await conduitAs(req, unreadable);
    if (conduit === undefined) return;
    return undoPost(drawContext(req, res, conduit, caseId, boardId, unreadable, ended));
  }
  // Drawing (slice GG4d): posted to the board's own address and no other.
  if (action !== undefined && DRAW_ACTIONS.includes(action)) {
    if (!plain(boardId) || Object.keys(req.query).some((key) => key !== "case" && key !== "board")) return notFound(res);
    const { unreadable, ended } = answers(res, BOARDS_WORDS.about, caseId, true);
    const conduit = await conduitAs(req, unreadable);
    if (conduit === undefined) return;
    return drawPost(drawContext(req, res, conduit, caseId, boardId, unreadable, ended), action);
  }
  // A choice of one of the board's own pictures (slice GG4f2): the board's own address and no other.
  if (action === "choose-picture") {
    if (!plain(boardId) || Object.keys(req.query).some((key) => key !== "case" && key !== "board")) return notFound(res);
    const { unreadable, ended } = answers(res, BOARDS_WORDS.about, caseId, true);
    const conduit = await conduitAs(req, unreadable);
    if (conduit === undefined) return;
    return choosePost(drawContext(req, res, conduit, caseId, boardId, unreadable, ended));
  }
  // A decision of *Looks like a loaded item* (slice GG4f1): the board's own address and no other.
  if (action === "decide-match") {
    if (!plain(boardId) || Object.keys(req.query).some((key) => key !== "case" && key !== "board")) return notFound(res);
    const { unreadable, ended } = answers(res, BOARDS_WORDS.about, caseId, true);
    const conduit = await conduitAs(req, unreadable);
    if (conduit === undefined) return;
    return decidePost(drawContext(req, res, conduit, caseId, boardId, unreadable, ended));
  }
  // A new board is posted to the list's address; a share or a delete to the board's own. Anything else is no write of this page.
  const making = action === "make" && boardId === undefined;
  const onBoard = (action === "share" || action === "delete") && plain(boardId);
  if (!making && !onBoard) return notFound(res);
  const { back, unreadable, ended } = answers(res, making ? BOARDS_WORDS.listTitle : BOARDS_WORDS.about, caseId, !making);

  const name = field(req.body, "name") ?? "";
  // FC1 (C-0154, Q1 (a)): a board starts blank. A `view` named (no form draws one since REQ-071's choice went) is no form of this page's,
  // and nothing is asked; the empty one the old form sent for a blank board is still a blank board.
  if (making && (field(req.body, "view") ?? "") !== "") return notFound(res);

  const conduit = await conduitAs(req, unreadable);
  if (conduit === undefined) return;
  /** The form drawn again with its problem on its own field (REQ-008): nothing is read and nothing is written. */
  const formWrong = (problems: { name?: string }): void => {
    const view = { kind: "name-error", form: newBoardForm(caseId, { name }, problems), ...back };
    res.status(422).render("boards", context(`${BOARDS_WORDS.errorPrefix} ${BOARDS_WORDS.newTitle}`, view));
  };
  if (making && !nameFits(name)) return formWrong({ name: BOARDS_WORDS.nameError });
  // Each write's call is built here: of the form, only the name goes on, and the board starts blank.
  const call: Call = making
    ? { method: "POST", path: v1("investigations", caseId, "boards"), json: { name, start: "blank" } }
    : action === "share"
      ? { method: "POST", path: v1("investigations", caseId, "boards", boardId as string, "share") }
      : { method: "DELETE", path: v1("investigations", caseId, "boards", boardId as string) };
  const reply = await ask(conduit, call);
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended(reply.json);
  if (reply.status === 403) {
    // A non-creator was never offered the write: told what they are told of a board that is not there.
    if ((reply.json as Record<string, unknown> | null | undefined)?.["error"] === "not_the_boards_creator") return notFound(res);
    res.status(403).render("boards", context(BOARDS_WORDS.cannot, cannotView(BOARDS_WORDS.cannot, reply.json, back.toBoards)));
    return;
  }
  if (reply.status === 404) return notFound(res);
  if (making) {
    if (reply.status === 422 && refusesTheName(reply.json)) return formWrong({ name: BOARDS_WORDS.nameError });
    if (reply.status !== 201) return unreadable();
    // The board is made. One whose answer the page cannot read is found in the case's list, which shows what there is.
    const made = madeBoardId(caseId, reply.json);
    res.redirect(303, plain(made) ? boardHref(caseId, made) : boardsHref(caseId));
    return;
  }
  if (action === "share") {
    if (reply.status !== 200) return unreadable();
    res.redirect(303, boardHref(caseId, boardId as string));
    return;
  }
  if (reply.status !== 204) return unreadable();
  req.session.boardDeleted = caseId;
  res.redirect(303, boardsHref(caseId));
}

export const boardsPage: PageModule = {
  id: "drawing-boards",
  path: "/cases/boards",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  // A drawn item's picture is uploaded with no script (slice GG4f2): `upload.ts` reads a multipart post, its token first.
  upload: true,
  handler: async (req, res) => {
    if (req.method === "POST") await boardsPost(req, res);
    else await boardsGet(req, res);
  },
};
