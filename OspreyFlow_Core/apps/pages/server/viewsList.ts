/**
 * A case's saved views as a page of their own (batch 2, 0.7.5): `GET /cases/views?case=<id>`, the saved view page's path with the case
 * alone. The F1 look of 2 December 2026 found it registered and a 404 even with a case, because the page needed a view (`&view=`).
 *
 * Four reads, as the person, each once: the case's gate (`GET /v1/investigations/{id}`: refused is the 404 page of a path nothing serves
 * and nothing more is asked), its saved views (`GET .../views`) and `GET /v1/me` (whose views are the reader's own), read with the case
 * page's own strict reader (`viewsPart`, `views/caseViewsWords.ts`). The page draws the views the Conduit sent, in its order, each a link
 * to its own page: it removes, sorts and counts nothing (rules 2 and 3). Saving, sharing and deleting stay on the case's page, where the
 * forms are; an empty list links there (REQ-040) for a holder of the right to investigate, which saving needs, and tells anyone else the
 * right in words (`GET /v1/me/rights`, the fourth read; O1 of the sweep's review, REQ-044).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { caseNameOf } from "./views/liveGraphWords.js";
import { viewsPart } from "./views/caseViewsWords.js";
import { caseGraphHref, caseHref } from "./views/casesWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { refusalWords } from "./views/studioWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { VIEWS_LIST_WORDS } from "./views/viewsListWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

async function readAs(conduit: Conduit, path: string): Promise<Reply | "unreachable"> {
  try {
    return await conduit({ path });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return "unreachable";
    throw error;
  }
}

/** Whether the person holds the right to investigate, by `GET /v1/me/rights` as the person: a read that fails is "unread" and offers
 * nothing (the route decides all the same). */
export function saveOffer(rights: Reply | "unreachable" | undefined): "held" | "not held" | "unread" {
  if (rights === undefined || rights === "unreachable" || rights.status !== 200) return "unread";
  const held = (rights.json as { rights?: unknown } | null)?.rights;
  if (!Array.isArray(held)) return "unread";
  return held.includes("investigate") ? "held" : "not held";
}

/** The page, for a `case` already checked plain and nothing else in the address. */
export async function viewsListGet(req: Request, res: Response, caseId: string): Promise<void> {
  // "Back to the case" opens its graph, which every reader of the case may open (the R54 fixes' review, N3).
  const toCase = caseGraphHref(caseId);
  const graph = caseGraphHref(caseId);
  const page = (status: number, title: string, view: Record<string, unknown>): void =>
    void res.status(status).render("saved-views", { title, page: "saved-views", words: VIEWS_LIST_WORDS, view: { toCase, graph, ...view } });
  const unreadable = (status = 502): void => page(status, VIEWS_LIST_WORDS.unreadable, { kind: "unreadable" });
  const ended = (): void => page(401, VIEWS_LIST_WORDS.unreadable, { kind: "ended", ended: refusalWords(401, undefined, "") });
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return unreadable();
  }
  const gate = await readAs(conduit, v1("investigations", caseId));
  if (gate === "unreachable") return unreadable();
  if (gate.status === 401) return ended();
  if (gate.status === 403 || gate.status === 404) return void res.status(404).render("error", { ...NOT_FOUND });
  const name = gate.status === 200 ? caseNameOf(caseId, gate.json) : undefined;
  if (name === undefined) return unreadable();
  const [views, me, rights] = await Promise.all([readAs(conduit, v1("investigations", caseId, "views")), readAs(conduit, v1("me")), readAs(conduit, v1("me", "rights"))]);
  if (views === "unreachable" || me === "unreachable") return unreadable();
  if (views.status === 401 || me.status === 401 || (rights !== "unreachable" && rights.status === 401)) return ended();
  // R103 (REQ-044): the views ask the right to investigate; a reader without it is told the right, with the way Home.
  const right = rightRequired(views.status, views.json);
  if (right !== undefined) {
    return page(403, RIGHT_NEEDED_WORDS.title, { kind: "right", title: RIGHT_NEEDED_WORDS.title, needed: rightNeeded(right, VIEWS_LIST_WORDS.rightDoing, { text: VIEWS_LIST_WORDS.back, href: "/" }) });
  }
  if (views.status === 403 || views.status === 404) return void res.status(404).render("error", { ...NOT_FOUND });
  const part = views.status === 200 && me.status === 200 ? viewsPart(caseId, views.json, me.json) : undefined;
  if (part === undefined) return unreadable();
  const rows = part.rows.map((row) => ({ name: row.name, href: row.href, who: row.who, shows: row.shows.join(" "), saved: row.saved }));
  // O1 (the sweep review): saving a view needs the right to investigate (About this case answers anyone else with the 404 page), so the
  // way to save one is offered only to a holder; anyone else is told the right in words (REQ-044).
  const saving = saveOffer(rights);
  const save = saving === "held" ? { saveHref: `${caseHref(caseId)}#saved-views` } : { saveSays: saving === "not held" ? VIEWS_LIST_WORDS.saveNeedsRight : VIEWS_LIST_WORDS.saveUnread };
  page(200, VIEWS_LIST_WORDS.title(name), { kind: "list", heading: VIEWS_LIST_WORDS.title(name), rows, ...save });
}
