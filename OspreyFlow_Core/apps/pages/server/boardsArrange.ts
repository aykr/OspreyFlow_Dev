/**
 * *Arrange* and *Undo*, the GOV.UK tree's boards page (FE3; the owner's R94, "Board to be made easier to draw on"; the final prototype's
 * board screen; the owner's ruling (a) of 6 December 2026): the board's creator chooses an arrangement, and the board is laid out by it;
 * the last Arrange, or the last Add, is undone in one step.
 *
 *   POST /cases/boards?case=<id>&board=<id>   action=arrange, layout=<one of ARRANGE_LAYOUTS>, top=<the top item's place in the picture>
 *   POST /cases/boards?case=<id>&board=<id>   action=undo
 *
 * Plain forms, so they are the same by keyboard, with a script and without. The board is read once (what the picture shows, in its order,
 * with each item's type: the module's own data, `view.module`, which the route gives only to one who may draw on it and only for a
 * picture), each place worked out here (`views/boardArrange.ts`), and every item sent in one `PUT …/layout`, the board's own layout route,
 * which keeps only the items on the board the reader may see. Then `303` to the board, which says it once, from the session.
 *
 * **Undo** is one step, kept in the session by case and board (`boardUndo`), never on the page: an Arrange keeps the places the picture
 * had before it; an Add (`boardsDraw.ts`) keeps the item it made. Every other write on the board (a link, a change, a withdrawal, a picture, a promotion, a match decided)
 * forgets it, and a move by the module takes the form off the page, so Undo is always the
 * last thing done. Undo reads the board first, as Arrange does: on a board the reader may not draw on it is the page of a path nothing
 * serves; it puts back only the places of items the picture still shows the reader, through the same layout route (whose own `seen`
 * filter holds as well), and withdraws an added item only while it is still the reader's own, through the item's own withdrawal. No
 * Conduit route is added. Nothing kept to undo, or nothing left of it, is said as such, with nothing sent.
 *
 * What it refuses: an arrangement the form does not offer, a top item that is not a place in the picture, a board the reader may not draw
 * on or that is not drawn as a picture, and any address but the board's own: the page of a path nothing serves, with nothing sent. The
 * route refusing (a 403 or a 404) is the same page; it failing or not answering is could not be read (a 502), never said as done.
 */
import { v1 } from "./conduit.js";
import type { Call } from "./conduit.js";
import type { DrawContext } from "./boardsDraw.js";
import { ARRANGE_LAYOUTS, arrangeBoard } from "./views/boardArrange.js";
import { BOARDS_WORDS, boardHref } from "./views/boardsWords.js";
import type { Position } from "./views/boardsWords.js";

/** The one step Undo takes back on a board: the places before an Arrange (and its name), or the item an Add made (and its name). */
export type BoardUndo = { kind: "arrange"; said: string; positions: Record<string, Position> } | { kind: "add"; item: string; label: string };

declare module "express-session" {
  interface SessionData {
    /** The arrangement last used on each board, by case and board: what Arrange's form keeps chosen (the FE3 review's S6). */
    boardArranged?: Record<string, string>;
    /** What Undo takes back on each board, by case and board: one step, the last Arrange or Add (the owner's ruling (a)). */
    boardUndo?: Record<string, BoardUndo>;
  }
}

function field(body: unknown, name: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}

const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;
const onBoard = (n: number): number => Math.min(1, Math.max(0, round6(n)));

/** Keeps `step` as the one thing Undo takes back on the board; `undefined` forgets it (another write was the last). */
export function keepUndo(ctx: DrawContext, step: BoardUndo | undefined): void {
  const key = `${ctx.caseId}\n${ctx.boardId}`;
  const kept = { ...ctx.req.session.boardUndo };
  if (step === undefined) delete kept[key];
  else kept[key] = step;
  ctx.req.session.boardUndo = kept;
}

export async function arrangePost(ctx: DrawContext): Promise<void> {
  const chosen = ARRANGE_LAYOUTS.find((l) => l.value === field(ctx.req.body, "layout"));
  const top = field(ctx.req.body, "top") ?? "";
  if (chosen === undefined || !/^(?:0|[1-9]\d{0,3})$/.test(top)) return ctx.notFound();
  const view = await ctx.read();
  if (view === undefined) return;
  const module = view.module;
  if (module === undefined || Number(top) >= module.items.length) return ctx.notFound();
  const types = view.draw?.types ?? {};
  const at = arrangeBoard(
    chosen.value,
    module.items.map((item) => ({ type: types[item.id] ?? "" })),
    module.links,
    Number(top),
  );
  const positions = Object.fromEntries(module.items.map((item, i) => [item.id, at[i]]));
  // What Undo puts back: each item where the picture drew it, as a fraction of the board.
  const before = Object.fromEntries(module.items.map((item) => [item.id, { x: onBoard(item.x / module.surface.width), y: onBoard(item.y / module.surface.height) }]));
  const reply = await ctx.ask({ method: "PUT", path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "layout"), json: { positions } });
  if (reply === undefined) return ctx.unreadable();
  if (reply.status === 401) return ctx.ended();
  if (reply.status === 403 || reply.status === 404) return ctx.notFound();
  if (reply.status !== 204) return ctx.unreadable();
  ctx.req.session.boardSaid = { board: `${ctx.caseId}\n${ctx.boardId}`, words: BOARDS_WORDS.arranged(chosen.said) };
  ctx.req.session.boardArranged = { ...ctx.req.session.boardArranged, [`${ctx.caseId}\n${ctx.boardId}`]: chosen.value };
  keepUndo(ctx, { kind: "arrange", said: chosen.said, positions: before });
  ctx.res.redirect(303, boardHref(ctx.caseId, ctx.boardId));
}

export async function undoPost(ctx: DrawContext): Promise<void> {
  const key = `${ctx.caseId}\n${ctx.boardId}`;
  const view = await ctx.read();
  if (view === undefined) return;
  if (view.draw === undefined) return ctx.notFound();
  const step = ctx.req.session.boardUndo?.[key];
  const nothing = (): void => {
    keepUndo(ctx, undefined);
    ctx.req.session.boardSaid = { board: key, words: BOARDS_WORDS.nothingToUndo };
    ctx.res.redirect(303, boardHref(ctx.caseId, ctx.boardId));
  };
  if (step === undefined) return nothing();
  let call: Call;
  let wanted: number;
  let said: string;
  if (step.kind === "arrange") {
    // Only the items the picture shows the reader now: one they can no longer see is never put back (the route's own filter holds too).
    const shown = new Set(view.module?.items.map((item) => item.id) ?? []);
    const positions = Object.fromEntries(Object.entries(step.positions).filter(([id]) => shown.has(id)));
    if (Object.keys(positions).length === 0) return nothing();
    call = { method: "PUT", path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "layout"), json: { positions } };
    wanted = 204;
    said = BOARDS_WORDS.undoneArrange(step.said);
  } else {
    // Only while the item is still the reader's own on this board.
    if (!view.draw.mine.some((m) => m.itemId === step.item)) return nothing();
    call = { method: "POST", path: v1("investigations", ctx.caseId, "board-items", step.item, "withdraw") };
    wanted = 200;
    said = BOARDS_WORDS.undoneAdd(step.label);
  }
  const reply = await ctx.ask(call);
  if (reply === undefined) return ctx.unreadable();
  if (reply.status === 401) return ctx.ended();
  if (reply.status === 403 || reply.status === 404) {
    keepUndo(ctx, undefined);
    return ctx.notFound();
  }
  if (reply.status !== wanted) return ctx.unreadable();
  keepUndo(ctx, undefined);
  ctx.req.session.boardSaid = { board: key, words: said };
  ctx.res.redirect(303, boardHref(ctx.caseId, ctx.boardId));
}
