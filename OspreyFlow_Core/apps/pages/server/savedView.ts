/**
 * One saved view of a case, drawn read-only, with the same graph as paged tables: a page of the GOV.UK tree (slice GG2b; ADR-144 decision 2;
 * ADR-152 decisions 1, 3, 5, 6, 7, 9 and 12; FUNCTIONS row `saved-view`; scenario GV):
 *
 *   GET /cases/views?case=<id>&view=<id>[&nodes=<n>][&links=<n>]
 *       the view (`GET /v1/investigations/{id}/views/{view_id}`), read once per render, as two tables of `PAGE_SIZE` rows: the items and
 *       the links, each table at its own page (page numbers, never ids). With scripts on, the graph module
 *       (`modules/graph/saved-view.page.ts`) reads the same view through the `/v1` forwarder and draws it at its saved places, above the
 *       tables, which stay below the canvas in a details element.
 *
 * One page with the case and the view in its query, in the query form the cases page uses (GR1a question 1 (a)), never
 * `/cases/{case_id}/views/{view_id}`: a page's path is a plain path (`pages.ts`, decision 6). GR1d's list of a case's views links here
 * (`viewHref` in `views/caseViewsWords.ts`).
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the browser's. The
 * Conduit authorises every call (rules 3 and 4): the route stands behind the case's level and names no right (`app.py`: listing and opening
 * "need only the level"), and this page checks no level of its own, filters nothing after an answer and counts nothing but the rows of the
 * reader's own answer (decision 5). It writes nothing, and answers GET alone.
 *
 * What the page answers:
 *  - a refusal (a 404 or a 403: another person's view not shared, another case's view, none at all, a case the
 *    reader holds no level on, another unit's): a 404 with the page of a path nothing serves, with none of the Conduit's words;
 *  - a `case` or a `view` that is missing, empty, repeated, a dot segment, holds a slash or is not a plain value, and a page number that is
 *    not a whole number from 1 with no leading zero, is repeated, or is past its table's last page: the same 404;
 *  - a view past the working-set cap (the route's 409 `limit_exceeded`, read strictly): a 409 page saying so, with the refusal's three
 *    options in words, and no canvas, no module and no table (rule 2);
 *  - a 401: the Studio's words, to sign in again (a 401);
 *  - the Conduit failing, not answering, or answering what the page cannot draw from (the strict reader, `views/savedViewWords.ts`): could
 *    not be read (a 502), with no table and no part of one (rule 2).
 *
 * It is the GOV.UK tree's alone: a service started for the Default tree answers `/cases/views` as a path nothing serves.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { caseHref } from "./views/casesWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { MODULE_WORDS, SAVED_VIEW_WORDS, limitView, readOpened, tablesView } from "./views/savedViewWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
// The route's own refusals are its 404s (the case's gate, the view), and a 403 should one ever be added: each the page of a path nothing
// serves. Any other 4xx (a 429, a 422) is not a refusal of this reader, and is said as could not be read.
const refused = (reply: Reply): boolean => reply.status === 403 || reply.status === 404;
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

/** A table's page number from the query: 1 when absent, a whole number from 1 written plainly, or `undefined` for anything else. */
function pageNumber(value: unknown): number | undefined {
  if (value === undefined) return 1;
  if (typeof value !== "string" || !/^[1-9][0-9]{0,8}$/.test(value)) return undefined;
  return Number(value);
}

/** The data block's JSON (decision 1): the case's and the view's ids and the module's words, written so no `<` can end the element. */
function pageData(caseId: string, viewId: string): string {
  return JSON.stringify({ page: "saved-view", case: caseId, view: viewId, words: MODULE_WORDS }).replace(/</g, "\\u003c");
}

function context(title: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title, page: "saved-view", words: SAVED_VIEW_WORDS, view, ...extra };
}

async function savedViewGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const viewId = req.query["view"];
  const nodesPage = pageNumber(req.query["nodes"]);
  const linksPage = pageNumber(req.query["links"]);
  if (!plain(caseId) || !plain(viewId) || nodesPage === undefined || linksPage === undefined) return notFound(res);
  const toCase = caseHref(caseId);
  const unreadable = (status = 502): void => void res.status(status).render("saved-view", context(SAVED_VIEW_WORDS.unreadable, { kind: "unreadable", toCase }));
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: saved view: the person's access could not be prepared (502)");
    return unreadable();
  }
  let reply: Reply;
  try {
    reply = await conduit({ path: v1("investigations", caseId, "views", viewId) });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return unreadable();
    throw error;
  }
  if (reply.status === 401) {
    res.status(401).render("saved-view", context(SAVED_VIEW_WORDS.unreadable, { kind: "ended", toCase }, { ended: refusalWords(401, undefined, "") }));
    return;
  }
  // The cap's typed refusal is a 409 with its own body: said with its three options, never a 404 and never a part of the view.
  if (reply.status === 409 && typeof reply.json === "object" && reply.json !== null && (reply.json as Record<string, unknown>)["error"] === "limit_exceeded") {
    const limit = limitView(reply.json);
    if (limit === undefined) return unreadable();
    res.status(409).render("saved-view", context(SAVED_VIEW_WORDS.tooLargeTitle, { ...limit, toCase }));
    return;
  }
  if (refused(reply)) return notFound(res);
  const opened = reply.status === 200 ? readOpened(caseId, viewId, reply.json) : undefined;
  if (opened === undefined) return unreadable();
  const view = tablesView(caseId, viewId, opened, nodesPage, linksPage);
  if (view === undefined) return notFound(res);
  res.render("saved-view", context(view.name, { ...view, toCase }, { pageData: pageData(caseId, viewId), draws: true }));
}

export const savedViewPage: PageModule = {
  id: "saved-view",
  path: "/cases/views",
  methods: ["GET"],
  trees: ["govuk"],
  handler: savedViewGet,
};
