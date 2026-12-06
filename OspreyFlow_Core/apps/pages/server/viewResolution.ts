/**
 * Two items of a saved view linked as the same, or marked as not the same, with scripts off (slice GG2h3; ADR-080; scenario GV42 to GV47):
 * two forms drawn on the saved view's own page (`savedView.ts`, `tree-govuk/saved-view.njk`), where both items are listed by name already
 * (the brief's question 2 (a)), and posted to that page's own path: one page, one row of FUNCTIONS.yaml (`saved-view`). The page's POST is
 * this when its `kind` is `link` or `split`, and *Save a smaller view*'s otherwise (`viewOverCap.ts`, whose kinds are the cap's).
 *
 *   POST /cases/views   _csrf, case, view, kind (`link` or `split`), node_a, node_b, reason
 *       the view read again as the person (`GET /v1/investigations/{id}/views/{view_id}`), both items checked to be the view's own, then
 *       one `POST /v1/investigations/{id}/resolution/link` or `…/split` with `{node_a, node_b, reason}`, as the person, and a `303` back
 *       to the view, whose page says once what was done or why nothing was (held in the person's session for that view alone).
 *
 * The Conduit authorises every call (rules 3 and 4): the forms are offered only to a holder of `resolve_entities` at the Editor level,
 * and the routes refuse anyone else all the same, which the page says. An item the reader may not see is the route's one 404, said as
 * "It could not be done." with nothing more. What the page answers:
 *  - a post that is not the form (another field, a kind it does not offer, a `case` or `view` not plain), a view refused, and an item that
 *    is not among the view's own: the 404 page of a path nothing serves, and nothing is sent;
 *  - the same item twice, no reason, or one over 1,000 characters: the reason said on the view's page, and nothing is sent;
 *  - a 401: the Studio's words, to sign in again; the Conduit failing or not answering: "It could not be done.", nothing written.
 * The GOV.UK tree's alone, as the saved view page is.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { SAVED_VIEW_WORDS, readOpened } from "./views/savedViewWords.js";
import { refusalWords } from "./views/studioWords.js";
import { RESOLVE_WORDS, reasonProblem, refusalSaid } from "./views/resolutionWords.js";
import type { ResolveKind } from "./views/resolutionWords.js";

declare module "express-session" {
  interface SessionData {
    /** What a saved view's page says once after its link or split form was sent (slice GG2h3): to the person who sent it alone. */
    viewResolutionSaid?: { caseId: string; viewId: string; says: string; problem: boolean };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

export const PATH = "/cases/views";
/** The words the forms and their answers say, beside the live page's (`liveResolution.ts`). */
export const VIEW_RESOLVE_WORDS = {
  linkTitle: "Link two items as the same",
  splitTitle: "Mark two items as not the same",
  first: "First item",
  second: "Second item",
  reason: "Why? (required, kept with the change, up to 1,000 characters)",
  hint: "Nothing is merged: the case's graph shows the two as one, or never as one, from now on, for everyone who reads it.",
  sameItem: "Choose two different items. Nothing was sent.",
  link: RESOLVE_WORDS.link,
  split: RESOLVE_WORDS.split,
} as const;

const FIELDS = new Set(["_csrf", "case", "view", "kind", "node_a", "node_b", "reason"]);
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
export const viewHref = (caseId: string, viewId: string): string => `/cases/views?case=${encodeURIComponent(caseId)}&view=${encodeURIComponent(viewId)}`;

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** Whether the reader may resolve in this case: `resolve_entities`, and the Editor level or above from their case list. */
export async function mayResolveIn(conduit: Conduit, caseId: string, read?: { rights: Reply | undefined }): Promise<boolean> {
  // The rights as the page already read them (the saved view page reads them once for GG3d3's risk links too), or read here.
  const rights = read !== undefined ? read.rights : await ask(conduit, { path: v1("me", "rights") });
  const held = rights?.status === 200 && typeof rights.json === "object" && rights.json !== null ? (rights.json as Record<string, unknown>)["rights"] : undefined;
  if (!Array.isArray(held) || !held.includes("resolve_entities")) return false;
  const listed = await ask(conduit, { path: v1("investigations") });
  if (listed?.status !== 200 || !Array.isArray(listed.json)) return false;
  return (listed.json as Record<string, unknown>[]).some((row) => row["id"] === caseId && (row["level"] === "editor" || row["level"] === "author"));
}

/** The two forms' part of the view's page: its own items by name, in the view's order, or nothing for a reader who may not. */
export function resolveForms(items: readonly { id: string; label: string }[]): { items: { id: string; label: string }[]; words: typeof VIEW_RESOLVE_WORDS } | undefined {
  return items.length < 2 ? undefined : { items: items.map(({ id, label }) => ({ id, label })), words: VIEW_RESOLVE_WORDS };
}

/** Whether a post to the saved view page is this form's: its `kind` is `split`, or `link`, which it refuses (FC8 part 2). */
export function isResolutionPost(req: Request): boolean {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null) return false;
  const kind = (body as Record<string, unknown>)["kind"];
  return kind === "link" || kind === "split";
}

export async function viewResolutionPost(req: Request, res: Response): Promise<void> {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) return notFound(res);
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((key) => !FIELDS.has(key)) || Object.values(fields).some((v) => typeof v !== "string")) return notFound(res);
  const { case: caseId, view: viewId, kind, node_a: nodeA, node_b: nodeB } = fields as Record<string, string>;
  // *Link as the same* moved to the board (FC8 part 2; R94): a `link` posted here is a kind the page no longer offers.
  if (!plain(caseId) || !plain(viewId) || kind !== "split" || typeof nodeA !== "string" || typeof nodeB !== "string") return notFound(res);
  const back = viewHref(caseId, viewId);
  const said = (says: string, problem: boolean): void => {
    req.session.viewResolutionSaid = { caseId, viewId, says, problem };
    res.redirect(303, back);
  };
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return said(RESOLVE_WORDS.failed, true);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: a view's link or split: the person's access could not be prepared (502)");
    return said(RESOLVE_WORDS.failed, true);
  }
  const ended = (): void => void res.status(401).render("saved-view", { title: SAVED_VIEW_WORDS.unreadable, page: "saved-view", words: SAVED_VIEW_WORDS, view: { kind: "ended", toCase: back }, ended: refusalWords(401, undefined, "") });
  // The view as the person reads it now: both items must be its own (a post made by hand names nothing else, and sends nothing).
  const read = await ask(conduit, { path: v1("investigations", caseId, "views", viewId) });
  if (read?.status === 401) return ended();
  if (read === undefined) return said(RESOLVE_WORDS.failed, true);
  const opened = read.status === 200 ? readOpened(caseId, viewId, read.json) : undefined;
  if (opened === undefined) return notFound(res);
  const own = new Set(opened.nodes.map((n) => n.id));
  if (!own.has(nodeA) || !own.has(nodeB)) return notFound(res);
  if (nodeA === nodeB) return said(VIEW_RESOLVE_WORDS.sameItem, true);
  const reason = typeof fields["reason"] === "string" ? fields["reason"] : "";
  const wrong = reasonProblem(kind as ResolveKind, reason);
  if (wrong !== null) return said(`${wrong} Nothing was sent.`, true);
  const sent = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "resolution", kind), json: { node_a: nodeA, node_b: nodeB, reason: reason.trim() } });
  if (sent?.status === 401) return ended();
  if (sent?.status !== 200) return said(refusalSaid(sent?.status ?? 502), true);
  const name = (id: string): string => opened.nodes.find((n) => n.id === id)?.label ?? "";
  return said(RESOLVE_WORDS.done[kind as ResolveKind](name(nodeA), name(nodeB)).replace(" The graph is brought up to date from the case.", ""), false);
}
