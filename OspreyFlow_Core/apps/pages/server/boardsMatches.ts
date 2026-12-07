/**
 * A board's drawn watches and *Looks like a loaded item*, on the GOV.UK tree's boards page (slice GG4f1; ADR-143 decision 6 and Amendment 2
 * decision 8; ADR-152 decisions 5, 6 and 12; FUNCTIONS row `drawing-boards`; scenario BD56 onward). The owner's standing (a) on GG4f1's
 * draft:
 *
 *   GET  /cases/boards?case=<id>&board=<id>                                the board, with its matches (`GET .../boards/{id}/matches`), the
 *                                                                          case's drawn watches (`GET .../drawn-watches`) and the person's own
 *                                                                          id (`GET /v1/me`), each read once (`boards.ts`)
 *   GET  /cases/boards?case=<id>&board=<id>&decide=same|different&drawn=<id>&loaded=<id>
 *                                                                          the page that asks before a decision (the board and its matches)
 *   POST /cases/boards?case=<id>&board=<id>   action=decide-match         `POST .../boards/{board_id}/matches`: `drawn`, `loaded`, `same`
 *
 * Every reader of the board sees the suggestions, each `inferred` and said so (rule 5); a decision is offered only where the board says
 * `may_draw`, and the route decides it all the same. A decision writes one link and changes neither item (rule 6); no route undoes one but
 * withdrawing the drawn item, so the page asks first. The body is built here from three named fields, `same` a JSON boolean, so the
 * anti-forgery token never reaches the Conduit (`MatchDecision` is `extra="forbid"`). A refusal of its marking is the page's own sentence,
 * naming no marking; any other refusal is the board's 404 page.
 */
import { keepUndo } from "./boardsArrange.js";
import { v1 } from "./conduit.js";
import type { Request } from "express";
import type { DrawContext } from "./boardsDraw.js";
import { BOARDS_WORDS, boardHref, boardsHref, cannotView, matchesView } from "./views/boardsWords.js";
import type { BoardView, SuggestionView } from "./views/boardsWords.js";

declare module "express-session" {
  interface SessionData {
    /** The pair a decision was asked for, by name: what the banner after it says (slice GG4f1). */
    deciding?: { board: string; drawn: string; loaded: string; drawnLabel: string; loadedLabel: string };
  }
}

export interface Deciding {
  same: boolean;
  drawn: string;
  loaded: string;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");

/** The decision page a board's address asks for: `null` for none, `undefined` for an address that is none of this page's. */
export function decidingAsked(query: Request["query"]): Deciding | null | undefined {
  const { decide, drawn, loaded } = query;
  if (decide === undefined) return drawn === undefined && loaded === undefined ? null : undefined;
  if ((decide !== "same" && decide !== "different") || !plain(drawn) || !plain(loaded)) return undefined;
  return { same: decide === "same", drawn, loaded };
}

/** The suggestion of the pair asked for, from one read of the board's matches; `undefined` once the page has answered that there is none. */
async function suggestionFor(ctx: DrawContext, view: BoardView, drawn: string, loaded: string): Promise<SuggestionView | undefined> {
  const reply = await ctx.ask({ path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "matches") });
  if (reply === undefined) return void ctx.unreadable();
  if (reply.status === 401) return void ctx.ended();
  const matches = reply.status === 200 ? matchesView(ctx.caseId, ctx.boardId, reply.json, view) : undefined;
  if (matches === undefined) return void ctx.unreadable();
  const found = matches.suggestions.find((m) => m.drawnId === drawn && m.loadedId === loaded);
  if (found === undefined) return void ctx.notFound();
  return found;
}

function decideView(ctx: DrawContext, s: SuggestionView, same: boolean, errors: string[]) {
  return {
    kind: "decide",
    title: same ? BOARDS_WORDS.sameTitle(s.drawnLabel, s.loadedLabel) : BOARDS_WORDS.differentTitle(s.drawnLabel, s.loadedLabel),
    says: same ? BOARDS_WORDS.sameSays(s.drawnLabel, s.loadedLabel) : BOARDS_WORDS.differentSays(s.drawnLabel, s.loadedLabel),
    button: same ? BOARDS_WORDS.sameButton : BOARDS_WORDS.differentButton,
    drawn: s.drawnId,
    loaded: s.loadedId,
    same: same ? "true" : "false",
    here: boardHref(ctx.caseId, ctx.boardId),
    errors: errors.map((text) => ({ href: "#decide-it", text })),
  };
}

/** The page that asks before a decision: offered only where the board says `may_draw`, and only for a pair the route suggests. */
export async function decideGet(ctx: DrawContext, view: BoardView, deciding: Deciding): Promise<void> {
  if (view.draw === undefined) return ctx.notFound();
  const s = await suggestionFor(ctx, view, deciding.drawn, deciding.loaded);
  if (s === undefined) return;
  ctx.req.session.deciding = { board: `${ctx.caseId}\n${ctx.boardId}`, drawn: s.drawnId, loaded: s.loadedId, drawnLabel: s.drawnLabel, loadedLabel: s.loadedLabel };
  const page = decideView(ctx, s, deciding.same, []);
  ctx.render(page.title, page);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
function field(body: unknown, name: string): string | undefined {
  if (!isObject(body)) return undefined;
  const value = body[name];
  return typeof value === "string" ? value : undefined;
}

/** A decision, from the form its page posts to the board's own address. */
export async function decidePost(ctx: DrawContext): Promise<void> {
  const drawn = field(ctx.req.body, "drawn");
  const loaded = field(ctx.req.body, "loaded");
  const sameField = field(ctx.req.body, "same");
  if (!plain(drawn) || !plain(loaded) || (sameField !== "true" && sameField !== "false")) return ctx.notFound();
  const same = sameField === "true";
  const reply = await ctx.ask({ method: "POST", path: v1("investigations", ctx.caseId, "boards", ctx.boardId, "matches"), json: { drawn, loaded, same } });
  if (reply === undefined) return ctx.unreadable();
  if (reply.status === 401) return ctx.ended();
  const code = isObject(reply.json) ? reply.json["error"] : undefined;
  if (reply.status === 403) {
    if (code === "not_the_boards_creator") return ctx.notFound();
    return ctx.render(BOARDS_WORDS.cannotDraw, cannotView(BOARDS_WORDS.cannotDraw, reply.json, boardsHref(ctx.caseId)), 403);
  }
  if (reply.status === 404) return ctx.notFound();
  if (reply.status === 409 || reply.status === 422) {
    // Said on the decision page drawn again, from one read of the board and of its matches; nothing was written.
    const sentence = (typeof code === "string" ? BOARDS_WORDS.decisionRefusals[code] : undefined) ?? BOARDS_WORDS.refusedOther;
    const view = await ctx.read();
    if (view === undefined) return;
    if (view.draw === undefined) return ctx.notFound();
    const s = await suggestionFor(ctx, view, drawn, loaded);
    if (s === undefined) return;
    const page = decideView(ctx, s, same, [sentence]);
    return ctx.render(`${BOARDS_WORDS.errorPrefix} ${page.title}`, page, reply.status);
  }
  if (reply.status !== 201) return ctx.unreadable();
  const key = `${ctx.caseId}\n${ctx.boardId}`;
  const asked = ctx.req.session.deciding;
  const names = asked !== undefined && asked.board === key && asked.drawn === drawn && asked.loaded === loaded ? asked : { drawnLabel: "The drawn item", loadedLabel: "the loaded item" };
  ctx.req.session.boardSaid = { board: key, words: same ? BOARDS_WORDS.keptSame(names.drawnLabel, names.loadedLabel) : BOARDS_WORDS.keptApart(names.drawnLabel, names.loadedLabel) };
  // The last thing done on the board: Undo's step is forgotten (the Undo review's S1).
  keepUndo(ctx, undefined);
  delete ctx.req.session.deciding;
  ctx.res.redirect(303, boardHref(ctx.caseId, ctx.boardId));
}
