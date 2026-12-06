/**
 * A drawn item's picture on a board, the GOV.UK tree's boards page (slice GG4f2; ADR-143 C17 and decision 7; ADR-152 decisions 5, 6 and 12;
 * FUNCTIONS row `drawing-boards`; scenario BD71 onward). The owner's standing (a) on GG4f2's draft, and his ruling on its question 3b
 * (SE9g first: `choose_picture` refuses, and `picture_file` answers as none, a Document whose file is not of a picture type; merged, and not
 * repeated here):
 *
 *   GET  /cases/boards?case=<id>&board=<id>                    the board, with its pictures (`GET .../boards/{id}/pictures`) read once and
 *                                                              shown as images whose address is each node's own picture route through
 *                                                              the page service's `/v1` forwarder: the page's server never reads a file
 *   GET  /cases/boards?case=<id>&board=<id>&picture=<item id>  one of the reader's own items' picture page: an upload and a choice
 *   POST (multipart) action=upload-picture                     the file, a marking and a source note, read by `upload.ts` (the
 *                                                              anti-forgery token the form's first part, the fields before the file),
 *                                                              then one `PUT .../nodes/{node_id}/picture` of the file's bytes raw
 *   POST action=choose-picture                                 one `POST .../nodes/{node_id}/picture` of `document_id` and `marking`
 *
 * A reader not cleared for a picture sees no picture and no sign of one (rule 3): only the nodes the route names have an image. The file's
 * own type is the route's to check (its name's extension at upload, SE9g's stored type at a choice): the page sends the name the person
 * chose, unchanged, and says the route's refusal in its own words. A choice is offered from the board's own image Documents, as the React
 * editor offers one; a picture of another board or the case's files waits for GG3e.
 */
import { keepUndo } from "./boardsArrange.js";
import type { Request, Response } from "express";

import { v1 } from "./conduit.js";
import type { Call } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { DrawContext } from "./boardsDraw.js";
import { UploadRefusal, drainBody, readUploadForm } from "./upload.js";
import { BOARDS_WORDS, boardHref, boardsHref, cannotView } from "./views/boardsWords.js";
import type { BoardView, OwnItem } from "./views/boardsWords.js";

declare module "express-session" {
  interface SessionData {
    /** The item a picture page was asked for, by name: what the banner after it says (slice GG4f2). */
    picturing?: { board: string; node: string; label: string };
    /** FE3 (R94): the reader's own items on the board last drawn for them, by element id, with their names: what the banner after a file
     * dropped on one of them says, the board's own copy of the upload form having named no item. */
    dropping?: { board: string; labels: Record<string, string> };
  }
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const NOT_THIS_PAGE = "not this page's upload";

interface Problem {
  field: "file" | "marking" | "note" | "document" | "choose-marking";
  text: string;
}
type Kept = { marking?: string; source_note?: string; document?: string; chooseMarking?: string };

/** The picture page of one of the reader's own items, its words kept and its problems said, as the template draws it. */
function pictureView(ctx: DrawContext, view: BoardView, own: OwnItem, kept: Kept, problems: Problem[]) {
  const draw = view.draw;
  const said = (field: Problem["field"]): string | undefined => problems.find((p) => p.field === field)?.text;
  const markings = (prefix: string, chosen: string | undefined) => (draw?.markings ?? []).map((m, i) => ({ id: i === 0 ? prefix : `${prefix}-${i + 1}`, value: m, checked: chosen === m }));
  return {
    kind: "picture",
    title: BOARDS_WORDS.pictureTitle(own.label),
    here: boardHref(ctx.caseId, ctx.boardId),
    node: own.elementId,
    upload: {
      marking: { kind: "radios", id: "picture-marking", name: "marking", legend: BOARDS_WORDS.markingLegend, options: markings("picture-marking", kept.marking), error: said("marking") },
      note: { kind: "textarea", id: "picture-note", name: "source_note", label: BOARDS_WORDS.noteLabel, hint: BOARDS_WORDS.noteHint, value: kept.source_note ?? "", error: said("note") },
      fileError: said("file"),
    },
    choose:
      draw === undefined || draw.images.length === 0
        ? undefined
        : {
            images: { kind: "radios", id: "choose-document", name: "document", legend: BOARDS_WORDS.chooseLegend, options: draw.images.map((d, i) => ({ id: i === 0 ? "choose-document" : `choose-document-${i + 1}`, value: d.id, text: d.label, checked: kept.document === d.id })), error: said("document") },
            marking: { kind: "radios", id: "choose-marking", name: "marking", legend: BOARDS_WORDS.markingLegend, options: markings("choose-marking", kept.chooseMarking), error: said("choose-marking") },
          },
    errors: problems.map((p) => ({ href: `#${{ file: "picture-file", marking: "picture-marking", note: "picture-note", document: "choose-document", "choose-marking": "choose-marking" }[p.field]}`, text: p.text })),
  };
}

/** The picture page a board's address asks for (`&picture=<item id>`): `null` for none, `undefined` for an address none of this page's. */
export function pictureAsked(query: Request["query"]): string | null | undefined {
  const asked = query["picture"];
  if (asked === undefined) return null;
  return plain(asked) ? asked : undefined;
}

/** One of the reader's own items' picture page: offered only where the board says `may_draw`, for an item that is theirs. */
export function pictureGet(ctx: DrawContext, view: BoardView, itemId: string): void {
  const own = view.draw?.mine.find((m) => m.itemId === itemId);
  if (own === undefined) return ctx.notFound();
  ctx.req.session.picturing = { board: `${ctx.caseId}\n${ctx.boardId}`, node: own.elementId, label: own.label };
  const page = pictureView(ctx, view, own, {}, []);
  ctx.render(page.title, page);
}

/** The page drawn again from one read of the board, the words kept and the problem said; nothing was written. */
async function redraw(ctx: DrawContext, node: string, kept: Kept, problems: Problem[], status: number): Promise<void> {
  const view = await ctx.read();
  if (view === undefined) return;
  const own = view.draw?.mine.find((m) => m.elementId === node);
  if (own === undefined) return ctx.notFound();
  const page = pictureView(ctx, view, own, kept, problems);
  ctx.render(`${BOARDS_WORDS.errorPrefix} ${page.title}`, page, status);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A picture write's answer (`DrawnItemMade`, 201): the banner and `303`, or the refusal in the page's own words on the page drawn again. */
async function answered(ctx: DrawContext, call: Call, node: string, kept: Kept, chose: boolean): Promise<void> {
  const reply = await ctx.ask(call);
  if (reply === undefined) return ctx.unreadable();
  if (reply.status === 401) return ctx.ended();
  const code = isObject(reply.json) ? reply.json["error"] : undefined;
  if (reply.status === 403) {
    if (code === "not_the_boards_creator" || code === "not_your_item") return ctx.notFound();
    return ctx.render(BOARDS_WORDS.cannotDraw, cannotView(BOARDS_WORDS.cannotDraw, reply.json, boardsHref(ctx.caseId)), 403);
  }
  if (reply.status === 404) return ctx.notFound();
  const field: Problem["field"] = chose ? "choose-marking" : "marking";
  const problem = ((): Problem | undefined => {
    if (reply.status === 413) return { field: "file", text: BOARDS_WORDS.fileTooLarge };
    if (reply.status === 415 || reply.status === 400) return { field: "file", text: BOARDS_WORDS.notAPicture };
    if (reply.status === 503 && code === "no_media_store") return { field: "file", text: BOARDS_WORDS.noStore };
    if (reply.status !== 409 && reply.status !== 422) return undefined;
    if (code === "not_a_picture") return chose ? { field: "document", text: BOARDS_WORDS.notOnePicture } : { field: "file", text: BOARDS_WORDS.notAPicture };
    if (code === "no_picture_for_this_type") return { field: chose ? "document" : "file", text: "" };
    if (code === "no_source") return { field: "note", text: BOARDS_WORDS.needsNote };
    if (typeof code === "string" && BOARDS_WORDS.refusals[code] !== undefined && /marking|ceiling|clearance/.test(code)) return { field, text: BOARDS_WORDS.refusals[code] as string };
    if (isObject(reply.json) && Array.isArray(reply.json["detail"])) {
      const at = (loc: string): boolean => (reply.json as { detail: unknown[] }).detail.some((d) => isObject(d) && JSON.stringify(d["loc"]) === loc);
      if (at('["query","source_note"]')) return { field: "note", text: BOARDS_WORDS.noteTooLong };
    }
    return { field: chose ? "document" : "file", text: BOARDS_WORDS.refusedOther };
  })();
  if (problem !== undefined) {
    if (code === "no_picture_for_this_type") {
      // The type is the board's own word for the node, read with the page drawn again.
      const view = await ctx.read();
      if (view === undefined) return;
      const type = view.draw?.types[node] ?? "";
      const own = view.draw?.mine.find((m) => m.elementId === node);
      if (own === undefined) return ctx.notFound();
      const page = pictureView(ctx, view, own, kept, [{ field: problem.field, text: BOARDS_WORDS.noPictureForType(type) }]);
      return ctx.render(`${BOARDS_WORDS.errorPrefix} ${page.title}`, page, reply.status);
    }
    return redraw(ctx, node, kept, [problem], reply.status);
  }
  if (reply.status !== 201) return ctx.unreadable();
  const key = `${ctx.caseId}\n${ctx.boardId}`;
  const asked = ctx.req.session.picturing;
  // FE3 (R94): a file dropped on the board is sent by the board's own copy of this form, so no picture page named the item: the board's
  // last view kept its own items' names for it (`dropping`). Nothing is read back on the post.
  const dropped = ctx.req.session.dropping;
  const label = asked !== undefined && asked.board === key && asked.node === node ? asked.label : dropped !== undefined && dropped.board === key ? (dropped.labels[node] ?? "The item") : "The item";
  ctx.req.session.boardSaid = { board: key, words: BOARDS_WORDS.pictureAdded(label) };
  // The last thing done on the board: Undo's step is forgotten (the Undo review's S1).
  keepUndo(ctx, undefined);
  delete ctx.req.session.picturing;
  // Used once, as `picturing` is: the board's next view keeps them again (the FE3 review's S8).
  delete ctx.req.session.dropping;
  ctx.res.redirect(303, boardHref(ctx.caseId, ctx.boardId));
}

function field(body: unknown, name: string): string | undefined {
  if (!isObject(body)) return undefined;
  const value = body[name];
  return typeof value === "string" ? value : undefined;
}

/** A choice of one of the board's own image Documents, from the picture page's second form. */
export async function choosePost(ctx: DrawContext): Promise<void> {
  const node = field(ctx.req.body, "node");
  if (!plain(node)) return ctx.notFound();
  const document = field(ctx.req.body, "document") ?? "";
  const marking = field(ctx.req.body, "marking") ?? "";
  const kept: Kept = { document, chooseMarking: marking };
  const problems: Problem[] = [];
  if (!plain(document)) problems.push({ field: "document", text: BOARDS_WORDS.needsImage });
  if (marking === "") problems.push({ field: "choose-marking", text: BOARDS_WORDS.needsMarking });
  if (problems.length > 0) return redraw(ctx, node, kept, problems, 422);
  // `PictureChoice`, built from the form's two named fields: nothing else of the form goes on.
  return answered(ctx, { method: "POST", path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "nodes", node, "picture"), json: { document_id: document, marking } }, node, kept, true);
}

interface Settings {
  forward: ForwardSettings | undefined;
  bodyStallMs: number;
}

/** An upload, from the picture page's first form (multipart, scripts off). The token is checked as the form's first part, and a post that
 * is not this form is refused, before a byte of the file is read; the file is held in memory to the page service's own upload limit. */
export async function uploadPost(req: Request, res: Response, context: (node: string) => Promise<DrawContext | undefined>, refused: (status: number, words: string) => void): Promise<void> {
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
        if (fields["action"] !== "upload-picture" || !plain(fields["node"])) throw new UploadRefusal(422, NOT_THIS_PAGE);
      },
    });
  } catch (error) {
    if (!(error instanceof UploadRefusal)) throw error;
    drainBody(req);
    if (error.token) {
      res.status(403).render("error", { title: "Request not carried out", message: "This request could not be checked, so it was not carried out. Go back, reload the page and try again." });
      return;
    }
    if (error.words === NOT_THIS_PAGE) return refused(404, "");
    return refused(error.status, error.words);
  }
  const node = form.fields["node"];
  if (form.fields["action"] !== "upload-picture" || !plain(node)) return refused(404, "");
  const ctx = await context(node);
  if (ctx === undefined) return;
  const kept: Kept = { marking: form.fields["marking"] ?? "", source_note: form.fields["source_note"] ?? "" };
  const file = form.files[0];
  const problems: Problem[] = [];
  if (file === undefined || file.data.length === 0 || file.filename === "") problems.push({ field: "file", text: BOARDS_WORDS.needsFile });
  if (!kept.marking) problems.push({ field: "marking", text: BOARDS_WORDS.needsMarking });
  const note = kept.source_note ?? "";
  if (note.trim() === "") problems.push({ field: "note", text: BOARDS_WORDS.needsNote });
  else if ([...note].length > 2000) problems.push({ field: "note", text: BOARDS_WORDS.noteTooLong });
  if (problems.length > 0 || file === undefined) return redraw(ctx, node, kept, problems, 422);
  // One `PUT` of the file's bytes raw, the name the person chose unchanged, and only the route's three query fields.
  const call: Call = {
    method: "PUT",
    path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "nodes", node, "picture"),
    query: { name: file.filename, marking: kept.marking as string, source_note: note },
    raw: { data: file.data, contentType: "application/octet-stream" },
  };
  return answered(ctx, call, node, kept, false);
}
