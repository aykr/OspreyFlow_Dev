/**
 * From the graph or the map to a board, the GOV.UK tree's boards page (FC9; the owner's R94 (2), "right-click an existing item or
 * relationship on the graph or the map: Attach evidence, Add to the board"; the conductor's C-0525, as revised; spec 02 §2.0b, "From the
 * graph or the map"; FUNCTIONS row `drawing-boards`):
 *
 *   GET  /cases/boards?case=<id>&place=<item>             which board to add the item to: the person's own boards, the one they opened
 *                                                          last first, and a new one named inline (`GET /v1/me`, the case's boards, the
 *                                                          person's rights, and the item's own read, `GET …/nodes/{item}/documents`)
 *   GET  /cases/boards?case=<id>&place-link=<link>        the same for a link, which places its two items (`GET …/links/{link}/ends`)
 *   GET  /cases/boards?case=<id>&evidence=<item>          the same, then the chosen board's evidence form
 *   POST /cases/boards?case=<id>&place…=<…>  action=choose-board   a new board first if one is named (`POST …/boards`), then
 *                                                          `POST …/boards/{board}/references`, or `303` to the evidence form
 *   GET  /cases/boards?case=<id>&board=<id>&evidence=<item>          the evidence form: the file, what it shows, the marking and the grade
 *   POST /cases/boards?case=<id>&board=<id>&evidence=<item>          multipart, `action=attach-evidence`: one `POST …/evidence` of the
 *                                                          file's bytes, raw, with the route's own query
 *
 * Choosing among the person's own boards, the last opened first, is a difference from the single-board prototype (C-0525). The evidence
 * is graded and marked as every drawn element is (ADR-143 decision 11), another difference from the prototype's file-and-note dialog.
 *
 * What it offers is words only (rules 3 and 4): the routes decide every write and this page filters nothing after an answer. An item or a
 * link the reader may not see, one not there, and one of another case are the page of a path nothing serves, from its own read, before
 * anything is offered (rule 3). Each write's body is built here from the form's named fields, so the anti-forgery token never reaches the
 * Conduit. A write taken is `303` to the board, whose next view says what was done once, from the session, never the address.
 */
import type { Request, Response } from "express";

import { assertedFields } from "./boardsDraw.js";
import type { DrawContext, Field, Kept, Problem } from "./boardsDraw.js";
import { v1 } from "./conduit.js";
import type { Call, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { UploadRefusal, drainBody, readUploadForm } from "./upload.js";
import { BOARDS_WORDS, boardHref, boardRowsOf, boardsHref, cannotView, madeBoardId, meIdOf, missingMakeRight } from "./views/boardsWords.js";
import type { BoardView } from "./views/boardsWords.js";
import { FROM_GRAPH_WORDS } from "./views/boardsFromGraphWords.js";

declare module "express-session" {
  interface SessionData {
    /** The board each case's person opened last (FC9): the chooser offers it first. */
    lastBoard?: Record<string, string>;
    /** The item an evidence form was opened for, by its board and item, with its name: what the board's banner names. */
    evidenceFor?: { board: string; node: string; label: string };
  }
}

export type FromGraph = { kind: "place"; node: string } | { kind: "place-link"; edge: string } | { kind: "evidence"; node: string };

const KEYS = ["place", "place-link", "evidence"] as const;
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");

/** What the list's address asks of FC9: nothing (`null`), one choice of a board, or something no page serves (`undefined`). */
export function fromGraphAsked(query: Request["query"]): FromGraph | null | undefined {
  const named = KEYS.filter((key) => query[key] !== undefined);
  if (named.length === 0) return null;
  if (named.length > 1) return undefined;
  const key = named[0] as (typeof KEYS)[number];
  const value = query[key];
  if (!plain(value)) return undefined;
  return key === "place-link" ? { kind: "place-link", edge: value } : { kind: key, node: value };
}

/** The evidence form's item, on a board's own address: `null` when not asked, `undefined` when asked as no page serves. */
export function evidenceFormAsked(query: Request["query"]): string | null | undefined {
  if (query["evidence"] === undefined) return null;
  if (KEYS.some((key) => key !== "evidence" && query[key] !== undefined)) return undefined;
  return plain(query["evidence"]) ? query["evidence"] : undefined;
}

export const FROM_GRAPH_ACTION = "choose-board";

/** The list page's own context, for the chooser: no board yet. */
export interface ListContext {
  req: Request;
  res: Response;
  caseId: string;
  ask: (call: Call) => Promise<Reply | undefined>;
  render: (title: string, view: unknown, status?: number) => void;
  notFound: () => void;
  unreadable: (status?: number) => void;
  ended: () => void;
}

const hereOf = (caseId: string, asked: FromGraph): string =>
  `${boardsHref(caseId)}&${asked.kind}=${encodeURIComponent(asked.kind === "place-link" ? asked.edge : asked.node)}`;
export const evidenceHref = (caseId: string, boardId: string, node: string): string => `${boardHref(caseId, boardId)}&evidence=${encodeURIComponent(node)}`;

/** The item's name, from its own read as the person (rule 3): `undefined` when the page has answered (a refusal is the 404 page). */
async function itemLabel(ctx: { ask: ListContext["ask"]; notFound: () => void; unreadable: () => void; ended: () => void }, caseId: string, node: string): Promise<string | undefined> {
  const read = await ctx.ask({ path: v1("investigations", caseId, "nodes", node, "documents") });
  if (read === undefined) return void ctx.unreadable();
  if (read.status === 401) return void ctx.ended();
  if (read.status >= 400) return void ctx.notFound();
  const ref = (read.json as { node?: { label?: unknown } } | null)?.node;
  const label = typeof ref?.label === "string" && ref.label.trim() !== "" ? ref.label : undefined;
  if (read.status !== 200 || label === undefined) return void ctx.unreadable();
  return label;
}

interface Chooser {
  kind: "choose-board";
  title: string;
  hint: string;
  action: string;
  boards: { value: string; text: string; checked: boolean }[];
  name: { value: string; error: string | undefined };
  boardError: string | undefined;
  only: boolean;
  button: string;
  errors: { href: string; text: string }[];
  back: string;
}

/** What the chooser shows, from the reads; `undefined` once the page has answered. */
async function chooserOf(ctx: ListContext, asked: FromGraph, kept: { board: string; name: string }, problems: Problem[]): Promise<Chooser | undefined> {
  const { caseId } = ctx;
  // Who the person is, and the case's boards they may see, then their rights: once each.
  const me = await ctx.ask({ path: v1("me") });
  const list = await ctx.ask({ path: v1("investigations", caseId, "boards") });
  const rights = await ctx.ask({ path: v1("me", "rights") });
  if ([me, list, rights].some((r) => r?.status === 401)) return void ctx.ended();
  if (list !== undefined && list.status >= 400) return void ctx.notFound();
  const missing = rights?.status === 200 ? missingMakeRight(rights.json) : undefined;
  if (missing !== undefined) {
    ctx.render(FROM_GRAPH_WORDS.cannotTitle, { kind: "cannot", says: FROM_GRAPH_WORDS.cannotTitle, todo: FROM_GRAPH_WORDS.needsRight(missing), toCase: boardsHref(caseId) }, 403);
    return undefined;
  }
  const id = me?.status === 200 ? meIdOf(me.json) : undefined;
  const rows = list?.status === 200 ? boardRowsOf(caseId, list.json) : undefined;
  if (id === undefined || rows === undefined || rights?.status !== 200) return void ctx.unreadable();
  // The item, or the link, as the person may see it (rule 3), named from its own read.
  let title: string;
  let hint: string;
  let none: string;
  if (asked.kind === "place-link") {
    const ends = await ctx.ask({ path: v1("investigations", caseId, "links", asked.edge, "ends") });
    if (ends === undefined) return void ctx.unreadable();
    if (ends.status === 401) return void ctx.ended();
    if (ends.status !== 200) return void ctx.notFound();
    [title, hint, none] = [FROM_GRAPH_WORDS.placeLinkTitle, FROM_GRAPH_WORDS.placeLinkHint, FROM_GRAPH_WORDS.noBoardsLink];
  } else {
    const label = await itemLabel(ctx, caseId, asked.node);
    if (label === undefined) return undefined;
    [title, hint, none] = asked.kind === "place"
      ? [FROM_GRAPH_WORDS.placeTitle(label), FROM_GRAPH_WORDS.placeHint, FROM_GRAPH_WORDS.noBoards(label)]
      : [FROM_GRAPH_WORDS.evidenceTitle(label), FROM_GRAPH_WORDS.evidenceChooseHint, FROM_GRAPH_WORDS.noBoardsEvidence(label)];
  }
  // The person's own boards (only a board's creator adds to it), the one they opened last first, then in the list's order.
  const last = ctx.req.session.lastBoard?.[caseId];
  const own = rows.filter((b) => b.createdBy === id);
  const ordered = [...own.filter((b) => b.id === last), ...own.filter((b) => b.id !== last)];
  const said = (field: string): string | undefined => problems.find((p) => p.field === field)?.text;
  const only = ordered.length === 0;
  return {
    kind: "choose-board",
    title,
    hint: only ? none : hint,
    action: hereOf(caseId, asked),
    boards: only ? [] : [...ordered.map((b) => ({ value: b.id, text: b.name, checked: kept.board === b.id })), { value: "new", text: FROM_GRAPH_WORDS.newBoard, checked: kept.board === "new" }],
    name: { value: kept.name, error: said("name") },
    boardError: said("board"),
    only,
    button: asked.kind === "evidence" ? FROM_GRAPH_WORDS.continueButton : FROM_GRAPH_WORDS.placeButton,
    errors: problems.map((p) => ({ href: p.field === "board" ? "#choose-board" : "#choose-name", text: p.text })),
    back: boardsHref(caseId),
  };
}

export async function chooserGet(ctx: ListContext, asked: FromGraph): Promise<void> {
  const view = await chooserOf(ctx, asked, { board: "", name: "" }, []);
  if (view !== undefined) ctx.render(view.title, view);
}

const field = (body: unknown, name: string): string | undefined => {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
};

/** The chooser's post: a board chosen, or a new one named; then the item placed, or the evidence form opened. */
export async function chooserPost(ctx: ListContext, asked: FromGraph): Promise<void> {
  const { caseId, req, res } = ctx;
  const board = field(req.body, "board") ?? "";
  const name = field(req.body, "name") ?? "";
  // With no board of one's own the form has only the name: a name typed is a new board.
  const choice = board === "" && name.trim() !== "" ? "new" : board;
  const problems: Problem[] = [];
  if (choice === "") problems.push({ field: "board", text: FROM_GRAPH_WORDS.needsBoard });
  else if (choice === "new" && name.trim() === "") problems.push({ field: "name", text: FROM_GRAPH_WORDS.needsName });
  else if (choice === "new" && [...name].length > 200) problems.push({ field: "name", text: FROM_GRAPH_WORDS.nameTooLong });
  else if (choice !== "new" && !plain(choice)) return ctx.notFound();
  if (problems.length > 0) {
    const view = await chooserOf(ctx, asked, { board: choice, name }, problems);
    if (view !== undefined) ctx.render(`${BOARDS_WORDS.errorPrefix} ${view.title}`, view, 422);
    return;
  }
  // A label for the banner, from the item's own read (rule 3: one the person may no longer see is the 404 page; nothing is written).
  const label = asked.kind === "place-link" ? undefined : await itemLabel(ctx, caseId, asked.node);
  if (asked.kind !== "place-link" && label === undefined) return;
  let boardId = choice;
  if (choice === "new") {
    const made = await ctx.ask({ method: "POST", path: v1("investigations", caseId, "boards"), json: { name: name.trim(), start: "blank" } });
    if (made === undefined) return ctx.unreadable();
    if (made.status === 401) return ctx.ended();
    if (made.status === 403) return ctx.render(BOARDS_WORDS.cannot, cannotView(BOARDS_WORDS.cannot, made.json, boardsHref(caseId)), 403);
    if (made.status === 422) {
      const view = await chooserOf(ctx, asked, { board: "new", name }, [{ field: "name", text: FROM_GRAPH_WORDS.nameTooLong }]);
      if (view !== undefined) ctx.render(`${BOARDS_WORDS.errorPrefix} ${view.title}`, view, 422);
      return;
    }
    const id = made.status === 201 ? madeBoardId(caseId, made.json) : undefined;
    if (!plain(id)) return ctx.unreadable();
    boardId = id;
  }
  if (asked.kind === "evidence") return void res.redirect(303, evidenceHref(caseId, boardId, asked.node));
  const placed = await ctx.ask({
    method: "POST",
    path: v1("investigations", caseId, "boards", boardId, "references"),
    json: asked.kind === "place" ? { node_id: asked.node } : { edge_id: asked.edge },
  });
  if (placed === undefined) return ctx.unreadable();
  if (placed.status === 401) return ctx.ended();
  // A board that is not the person's own, and an item or link no longer seen: what they are told of a path nothing serves.
  if (placed.status === 404 || (placed.status === 403 && (placed.json as Record<string, unknown> | null)?.["error"] === "not_the_boards_creator")) return ctx.notFound();
  if (placed.status === 403) return ctx.render(BOARDS_WORDS.cannot, cannotView(BOARDS_WORDS.cannot, placed.json, boardsHref(caseId)), 403);
  const added = (placed.json as { added?: unknown } | null)?.added;
  if (placed.status !== 200 || !Array.isArray(added)) return ctx.unreadable();
  const words = asked.kind === "place-link"
    ? added.length > 0 ? FROM_GRAPH_WORDS.placedLink : FROM_GRAPH_WORDS.alreadyPlacedLink
    : added.length > 0 ? FROM_GRAPH_WORDS.placed(label as string) : FROM_GRAPH_WORDS.alreadyPlaced(label as string);
  req.session.boardSaid = { board: `${caseId}\n${boardId}`, words };
  res.redirect(303, boardHref(caseId, boardId));
}

// ------------------------------------------------------------------------------------------------ the evidence form, on a board

interface EvidenceForm {
  kind: "evidence";
  title: string;
  hint: string;
  here: string;
  fields: Field[];
  fileError: string | undefined;
  errors: { href: string; text: string }[];
  back: string;
}

function evidenceForm(ctx: DrawContext, view: BoardView, node: string, label: string, kept: Kept, problems: Problem[]): EvidenceForm | undefined {
  const draw = view.draw;
  if (draw === undefined) return undefined;
  // The marking and the grade as every drawn element takes them (ADR-143 decision 11), then what it shows.
  const asserted = assertedFields("evidence", draw, kept, draw.markings, problems, "", "").filter((f) => f.kind === "radios" || f.kind === "grades");
  const said = (name: string): string | undefined => problems.find((p) => p.field === name)?.text;
  const shows: Field = { kind: "textarea", id: "evidence-shows", name: "shows", label: FROM_GRAPH_WORDS.showsLabel, hint: FROM_GRAPH_WORDS.showsHint, value: kept["shows"] ?? "", error: said("shows") };
  return {
    kind: "evidence",
    title: FROM_GRAPH_WORDS.evidenceTitle(label),
    hint: FROM_GRAPH_WORDS.evidenceHint,
    here: evidenceHref(ctx.caseId, ctx.boardId, node),
    fields: [shows, ...asserted],
    fileError: said("file"),
    errors: problems.map((p) => ({ href: `#evidence-${p.field === "grade" ? "grade-source" : p.field}`, text: p.text })),
    back: boardHref(ctx.caseId, ctx.boardId),
  };
}

export async function evidenceGet(ctx: DrawContext, view: BoardView, node: string): Promise<void> {
  // Offered on a board the person may draw on alone; anyone else is told of a path nothing serves.
  if (view.draw === undefined) return ctx.notFound();
  const label = await itemLabel(ctx, ctx.caseId, node);
  if (label === undefined) return;
  ctx.req.session.evidenceFor = { board: `${ctx.caseId}\n${ctx.boardId}`, node, label };
  const form = evidenceForm(ctx, view, node, label, {}, []);
  if (form === undefined) return ctx.notFound();
  ctx.render(form.title, form);
}

async function redrawEvidence(ctx: DrawContext, node: string, kept: Kept, problems: Problem[], status: number): Promise<void> {
  const view = await ctx.read();
  if (view === undefined) return;
  const label = await itemLabel(ctx, ctx.caseId, node);
  if (label === undefined) return;
  const form = evidenceForm(ctx, view, node, label, kept, problems);
  if (form === undefined) return ctx.notFound();
  ctx.render(`${BOARDS_WORDS.errorPrefix} ${form.title}`, form, status);
}

interface Settings {
  forward: ForwardSettings | undefined;
  bodyStallMs: number;
}

const PARTS = ["source", "intelligence", "handling"] as const;

/** The evidence form's post (multipart, scripts off): the token first, the form's own action before a byte of the file is read. */
export async function evidencePost(req: Request, res: Response, node: string, context: () => Promise<DrawContext | undefined>, refused: (status: number, words: string) => void): Promise<void> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return refused(503, BOARDS_WORDS.unreadableBoard);
  let form;
  try {
    form = await readUploadForm(req, {
      auth,
      maxBytes: settings.forward.uploadMaxBytes,
      maxFiles: 1,
      stallMs: settings.bodyStallMs,
      tooLarge: BOARDS_WORDS.fileTooLarge,
      tooMany: BOARDS_WORDS.oneFile,
      beforeFiles: async (fields) => {
        if (fields["action"] !== "attach-evidence") throw new UploadRefusal(422, "");
      },
    });
  } catch (error) {
    if (!(error instanceof UploadRefusal)) throw error;
    drainBody(req);
    if (error.token) {
      res.status(403).render("error", { title: "Request not carried out", message: "This request could not be checked, so it was not carried out. Go back, reload the page and try again." });
      return;
    }
    if (error.words === "") return refused(404, "");
    return refused(error.status, error.words);
  }
  if (form.fields["action"] !== "attach-evidence") return refused(404, "");
  const ctx = await context();
  if (ctx === undefined) return;
  const kept: Kept = { shows: form.fields["shows"] ?? "", marking: form.fields["marking"] ?? "" };
  for (const part of PARTS) kept[`grade.${part}`] = form.fields[`grade.${part}`] ?? "";
  const file = form.files[0];
  const shows = kept["shows"] ?? "";
  const problems: Problem[] = [];
  if (file === undefined || file.data.length === 0 || file.filename === "") problems.push({ field: "file", text: FROM_GRAPH_WORDS.needsFile });
  if (shows.trim() === "") problems.push({ field: "shows", text: FROM_GRAPH_WORDS.needsShows });
  else if ([...shows].length > 2000) problems.push({ field: "shows", text: FROM_GRAPH_WORDS.showsTooLong });
  if (!kept["marking"]) problems.push({ field: "marking", text: BOARDS_WORDS.needsMarking });
  if (PARTS.some((part) => !kept[`grade.${part}`])) problems.push({ field: "grade", text: BOARDS_WORDS.needsGrade });
  if (problems.length > 0 || file === undefined) return redrawEvidence(ctx, node, kept, problems, 422);
  // One `POST` of the file's bytes raw, the name the person chose unchanged, and only the route's own query.
  const reply = await ctx.ask({
    method: "POST",
    path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "evidence"),
    query: {
      node,
      name: file.filename,
      marking: kept["marking"] as string,
      shows,
      grading_source: kept["grade.source"] as string,
      grading_intelligence: kept["grade.intelligence"] as string,
      grading_handling: kept["grade.handling"] as string,
    },
    raw: { data: file.data, contentType: "application/octet-stream" },
  });
  if (reply === undefined) return ctx.unreadable();
  if (reply.status === 401) return ctx.ended();
  const code = (reply.json as Record<string, unknown> | null | undefined)?.["error"];
  if (reply.status === 404 || (reply.status === 403 && code === "not_the_boards_creator")) return ctx.notFound();
  if (reply.status === 403) return ctx.render(BOARDS_WORDS.cannotDraw, cannotView(BOARDS_WORDS.cannotDraw, reply.json, boardsHref(ctx.caseId)), 403);
  const problem = ((): Problem | undefined => {
    if (reply.status === 413) return { field: "file", text: BOARDS_WORDS.fileTooLarge };
    if (reply.status === 415 || reply.status === 400) return { field: "file", text: FROM_GRAPH_WORDS.notAFile };
    if (reply.status === 503 && code === "no_media_store") return { field: "file", text: BOARDS_WORDS.noStore };
    if (reply.status !== 409 && reply.status !== 422) return undefined;
    if (code === "no_shows") return { field: "shows", text: FROM_GRAPH_WORDS.needsShows };
    if (code === "grading_scheme") return { field: "grade", text: BOARDS_WORDS.needsGrade };
    if (typeof code === "string" && BOARDS_WORDS.refusals[code] !== undefined && /marking|ceiling|clearance/.test(code)) return { field: "marking", text: BOARDS_WORDS.refusals[code] as string };
    return { field: "file", text: BOARDS_WORDS.refusedOther };
  })();
  if (problem !== undefined) return redrawEvidence(ctx, node, kept, [problem], reply.status);
  if (reply.status !== 201) return ctx.unreadable();
  const key = `${ctx.caseId}\n${ctx.boardId}`;
  const asked = req.session.evidenceFor;
  const label = asked !== undefined && asked.board === key && asked.node === node ? asked.label : FROM_GRAPH_WORDS.theItem;
  req.session.boardSaid = { board: key, words: FROM_GRAPH_WORDS.attached(label) };
  delete req.session.evidenceFor;
  res.redirect(303, boardHref(ctx.caseId, ctx.boardId));
}
