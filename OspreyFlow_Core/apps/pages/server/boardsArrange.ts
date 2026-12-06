/**
 * *Arrange*, the GOV.UK tree's boards page (FE3; the owner's R94, "Board to be made easier to draw on"; the final prototype's board
 * screen): the board's creator chooses an arrangement, and the board is laid out by it.
 *
 *   POST /cases/boards?case=<id>&board=<id>   action=arrange, layout=<one of ARRANGE_LAYOUTS>, top=<the top item's place in the picture>
 *
 * A plain form, so it is the same by keyboard, with a script and without. The board is read once (what the picture shows, in its order,
 * with each item's type: the module's own data, `view.module`, which the route gives only to one who may draw on it and only for a
 * picture), each place worked out here (`views/boardArrange.ts`), and every item sent in one `PUT …/layout`, the board's own layout route,
 * which keeps only the items on the board the reader may see. Then `303` to the board, which says it once, from the session.
 *
 * What it refuses: an arrangement the form does not offer, a top item that is not a place in the picture, a board the reader may not draw
 * on or that is not drawn as a picture, and any address but the board's own: the page of a path nothing serves, with nothing sent. The
 * route refusing (a 403 or a 404) is the same page; it failing or not answering is could not be read (a 502), never said as done.
 */
import { v1 } from "./conduit.js";
import type { DrawContext } from "./boardsDraw.js";
import { ARRANGE_LAYOUTS, arrangeBoard } from "./views/boardArrange.js";
import { BOARDS_WORDS, boardHref } from "./views/boardsWords.js";

declare module "express-session" {
  interface SessionData {
    /** The arrangement last used on each board, by case and board: what Arrange's form keeps chosen (the FE3 review's S6). */
    boardArranged?: Record<string, string>;
  }
}

function field(body: unknown, name: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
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
  const reply = await ctx.ask({ method: "PUT", path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "layout"), json: { positions } });
  if (reply === undefined) return ctx.unreadable();
  if (reply.status === 401) return ctx.ended();
  if (reply.status === 403 || reply.status === 404) return ctx.notFound();
  if (reply.status !== 204) return ctx.unreadable();
  ctx.req.session.boardSaid = { board: `${ctx.caseId}\n${ctx.boardId}`, words: BOARDS_WORDS.arranged(chosen.said) };
  ctx.req.session.boardArranged = { ...ctx.req.session.boardArranged, [`${ctx.caseId}\n${ctx.boardId}`]: chosen.value };
  ctx.res.redirect(303, boardHref(ctx.caseId, ctx.boardId));
}
