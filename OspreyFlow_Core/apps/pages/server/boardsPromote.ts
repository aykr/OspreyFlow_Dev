/**
 * *Promote…* from a board, scripts off, and *Promotions from this board*, the GOV.UK tree's boards page (slice GG4f3; ADR-143 decisions 8
 * and 10; ADR-145 decision 8; ADR-152 decisions 5, 6 and 12; FUNCTIONS row `drawing-boards`; scenario BD86 onward). The owner's standing
 * (a) on GG4f3's draft, and his ruling on its question 8b: the page never names the deployment's highest marking.
 *
 *   GET  /cases/boards?case=<id>&board=<id>              the board, with its promotions (`GET .../boards/{id}/promotions`) read once, for
 *                                                        every reader of it, as a table (`boards.ts`)
 *   GET  /cases/boards?case=<id>&board=<id>&promote=1    the sheet (`GET .../promotion-sheet`), where the board says `may_promote`
 *   POST /cases/boards?case=<id>&board=<id>  action=promote, item=<id>…   `POST .../promotions` with exactly the ticked ids
 *
 * Reviewing, approving, rejecting and reverting are the Studio's (*Analyst promotions*), not the board's. The ticks are the shared
 * `startingTicks`; the links, pictures and match decisions that follow their items are the route's to decide, so they have no box and are
 * never sent. More than 500 ticked is said before anything is sent (`PromotionInput` takes at most 500). Every refusal of the right, the
 * level, the board's creator or an item is the board's 404 page; the target's and the checks' refusals are the route's own words, written
 * for the person, with the deployment's highest marking never named (`unnamed`).
 */
import { keepUndo } from "./boardsArrange.js";
import { v1 } from "./conduit.js";
import type { DrawContext } from "./boardsDraw.js";
import { BOARDS_WORDS, boardHref, boardsHref, cannotView, promotedSaid, rightRequired, sheetView, unnamed } from "./views/boardsWords.js";
import type { BoardView } from "./views/boardsWords.js";

/** The sheet's page a board's address asks for (`&promote=1`): `null` for none, `undefined` for an address none of this page's. */
export function promoteAsked(query: Record<string, unknown>): true | null | undefined {
  const asked = query["promote"];
  if (asked === undefined) return null;
  return asked === "1" ? true : undefined;
}

/** The sheet, read once, drawn with the person's ticks when it is drawn again; `undefined` once the page has answered. */
async function drawSheet(ctx: DrawContext, ticks: ReadonlySet<string> | undefined, errors: string[], status: number): Promise<void> {
  const reply = await ctx.ask({ path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "promotion-sheet") });
  if (reply === undefined) return ctx.unreadable();
  if (reply.status === 401) return ctx.ended();
  if (reply.status === 403 && rightRequired(reply.json) !== undefined) return ctx.render(BOARDS_WORDS.cannotPromote, cannotView(BOARDS_WORDS.cannotPromote, reply.json, boardsHref(ctx.caseId)), 403);
  if (reply.status >= 400 && reply.status < 500) return ctx.notFound();
  const sheet = reply.status === 200 ? sheetView(ctx.caseId, ctx.boardId, reply.json, ticks, errors) : undefined;
  if (sheet === undefined) return ctx.unreadable();
  ctx.render(errors.length > 0 ? `${BOARDS_WORDS.errorPrefix} ${sheet.title}` : sheet.title, sheet, status);
}

/** *Promote…*'s sheet: offered only where the board says `may_promote`. */
export async function promoteGet(ctx: DrawContext, view: BoardView): Promise<void> {
  if (view.promoteHref === undefined) return ctx.notFound();
  return drawSheet(ctx, undefined, [], 200);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A promotion, from the sheet's form: exactly the ticked ids, one call, then `303` and the banner. */
export async function promotePost(ctx: DrawContext): Promise<void> {
  const body = ctx.req.body as unknown;
  const raw = isObject(body) ? body["item"] : undefined;
  const ticked = raw === undefined ? [] : typeof raw === "string" ? [raw] : Array.isArray(raw) && raw.every((t) => typeof t === "string") ? (raw as string[]) : undefined;
  if (ticked === undefined || ticked.some((t) => t === "")) return ctx.notFound();
  const kept = new Set(ticked);
  if (ticked.length === 0) return drawSheet(ctx, kept, [BOARDS_WORDS.noneTicked], 422);
  if (ticked.length > 500) return drawSheet(ctx, kept, [BOARDS_WORDS.tooManyTicked(ticked.length)], 422);
  // `PromotionInput`, built from the ticked boxes alone: never the form's other fields, never what follows the items.
  const reply = await ctx.ask({ method: "POST", path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "promotions"), json: { item_ids: ticked } });
  if (reply === undefined) return ctx.unreadable();
  if (reply.status === 401) return ctx.ended();
  // The right wanting is said, with whom to ask (REQ-044, 0.7.5). The level, the board's creator, an item not on the sheet: the board's 404
  // page.
  if (reply.status === 403 && rightRequired(reply.json) !== undefined) return ctx.render(BOARDS_WORDS.cannotPromote, cannotView(BOARDS_WORDS.cannotPromote, reply.json, boardsHref(ctx.caseId)), 403);
  if (reply.status === 403 || reply.status === 404) return ctx.notFound();
  if (reply.status === 409 || reply.status === 422) {
    const code = isObject(reply.json) ? reply.json["error"] : undefined;
    const detail = isObject(reply.json) && typeof reply.json["detail"] === "string" ? reply.json["detail"] : undefined;
    const words = code === "above_the_deployments_highest_marking" ? BOARDS_WORDS.writeAboveDeployment : detail !== undefined && typeof code === "string" ? unnamed(detail) : BOARDS_WORDS.refusedOther;
    return drawSheet(ctx, kept, [words], reply.status);
  }
  if (reply.status !== 201) return ctx.unreadable();
  const said = promotedSaid(reply.json, ctx.boardId);
  ctx.req.session.boardSaid = said === undefined ? { board: `${ctx.caseId}\n${ctx.boardId}`, words: BOARDS_WORDS.promotedUnread } : { board: `${ctx.caseId}\n${ctx.boardId}`, words: said.words, more: said.more, list: said.list };
  // The last thing done on the board: Undo's step is forgotten (the Undo review's S1).
  keepUndo(ctx, undefined);
  ctx.res.redirect(303, boardHref(ctx.caseId, ctx.boardId));
}
