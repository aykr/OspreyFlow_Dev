/**
 * One saved view of a case, drawn read-only, with the same graph as paged tables: a page of the GOV.UK tree (slice GG2b; ADR-144 decision 2;
 * ADR-152 decisions 1, 3, 5, 6, 7, 9 and 12; FUNCTIONS row `saved-view`; scenario GV):
 *
 *   GET /cases/views?case=<id>   (batch 2, 0.7.5) the case alone: its saved views, `viewsList.ts`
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
import { caseGraphHref } from "./views/casesWords.js";
import { ontologyTypes, smallerForm, viewOverCapPost } from "./viewOverCap.js";
import { OVER_CAP_WORDS } from "./views/viewOverCapWords.js";
import { FIRST_SEEN_WORDS, firstSeenFilter, firstSeenNodesOf, firstSeenRows } from "./views/firstSeenWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { RISK_WORDS, riskLink } from "./views/riskWords.js";
import { DEFAULT_QUERY, ENTITY_SORTS, LINK_SORTS, MATRIX_WORDS, ORDERS, matrixView } from "./views/matrixWords.js";
import type { MatrixQuery } from "./views/matrixWords.js";
import { CASE_MAP_WORDS, caseMapHref } from "./views/caseMapWords.js";
import { MODULE_WORDS, SAVED_VIEW_WORDS, limitView, readOpened } from "./views/savedViewWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";
import { PATH as RESOLVE_PATH, isResolutionPost, mayResolveIn, resolveForms, viewResolutionPost } from "./viewResolution.js";
import { viewsListGet } from "./viewsList.js";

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

/** One of `allowed` named once, or the default when absent; `undefined` for anything else (a name no column has, a value twice). */
function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T | undefined {
  if (value === undefined) return fallback;
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

/** The Matrix's state from the address (slice GG2d), or `undefined` when any part of it names nothing. */
function matrixQuery(query: Request["query"]): MatrixQuery | undefined {
  const entities = pageNumber(query["entities"]);
  const links = pageNumber(query["links"]);
  const sort = oneOf(query["sort"], ENTITY_SORTS, DEFAULT_QUERY.sort);
  const order = oneOf(query["order"], ORDERS, DEFAULT_QUERY.order);
  const linksort = oneOf(query["linksort"], LINK_SORTS, DEFAULT_QUERY.linksort);
  const linkorder = oneOf(query["linkorder"], ORDERS, DEFAULT_QUERY.linkorder);
  if (entities === undefined || links === undefined || sort === undefined || order === undefined || linksort === undefined || linkorder === undefined) return undefined;
  return { entities, links, sort, order, linksort, linkorder };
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
  // Batch 2 (0.7.5): the case alone is the case's saved views as a page of their own (`viewsList.ts`); it was a 404.
  if (plain(caseId) && Object.keys(req.query).length === 1) return viewsListGet(req, res, caseId);
  const query = matrixQuery(req.query);
  if (!plain(caseId) || !plain(viewId) || query === undefined) return notFound(res);
  const toCase = caseGraphHref(caseId);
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
    // GG2f3: Save a smaller view, as a form of the ontology's types (read as the person, never the case's contents), and Try again.
    const capKind = (reply.json as Record<string, unknown>)["cap_kind"] as string;
    const form = smallerForm(caseId, capKind, `view:${viewId}`, await ontologyTypes(conduit));
    res.status(409).render("saved-view", context(SAVED_VIEW_WORDS.tooLargeTitle, { ...limit, toCase, form }, { overCap: OVER_CAP_WORDS }));
    return;
  }
  // R103 (REQ-044): the view asks the right to investigate; a reader without it is told the right, with the way Home (the G4 map fix).
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) {
    const needed = rightNeeded(right, SAVED_VIEW_WORDS.rightDoing, { text: SAVED_VIEW_WORDS.back, href: "/" });
    return void res.status(403).render("saved-view", context(RIGHT_NEEDED_WORDS.title, { kind: "right", title: RIGHT_NEEDED_WORDS.title, needed }));
  }
  if (refused(reply)) return notFound(res);
  const opened = reply.status === 200 ? readOpened(caseId, viewId, reply.json) : undefined;
  if (opened === undefined) return unreadable();
  const matrix = matrixView(caseId, viewId, opened, query);
  if (matrix === undefined) return notFound(res);
  // GG3i: the First seen table, from one read of the view's own items as the person; a read refused or failing is said, the page stands.
  let firstSeen: { rows?: ReturnType<typeof firstSeenRows>; said?: string } | undefined;
  if (opened.nodes.length > 0) {
    let read: Reply | undefined;
    try {
      read = await conduit({ method: "POST", path: v1("analytics", "first-seen"), json: firstSeenFilter(caseId, opened.nodes) });
    } catch (error) {
      if (!(error instanceof ConduitUnreachable)) throw error;
    }
    const seen = read?.status === 200 ? firstSeenNodesOf(read.json) : undefined;
    firstSeen = seen !== undefined ? { rows: firstSeenRows(opened.nodes, seen) } : { said: read?.status === 403 ? FIRST_SEEN_WORDS.refused : FIRST_SEEN_WORDS.failed };
  }
  // GG3d3: each item row's link to its neighbourhood risk, for a holder of `trace_ownership` alone (`GET /v1/me/rights`, as the person;
  // the owner's R1 (a): the route decides, and the page only hides the link from a reader it would refuse). A read that fails offers none.
  let rights: Reply | undefined;
  try {
    rights = await conduit({ path: v1("me", "rights") });
  } catch (error) {
    if (!(error instanceof ConduitUnreachable)) throw error;
  }
  const held = rights?.status === 200 ? (rights.json as { rights?: unknown } | null)?.rights : undefined;
  if (Array.isArray(held) && held.includes("trace_ownership") && matrix.entities) {
    matrix.entities = {
      ...matrix.entities,
      riskHead: RISK_WORDS.title,
      rows: matrix.entities.rows.map((row) => {
        const node = opened.nodes[Number(row.dataId.slice(1))];
        return node ? { ...row, risk: riskLink(caseId, node.id, node.label) } : row;
      }),
    };
  }
  // GG2h3: the two scripts-off forms, linking two of the view's own items as the same or marking them as not the same, offered to a
  // holder of `resolve_entities` at the Editor level (two reads, once each, made only for a view of two items or more); and what the
  // last of them did, said once.
  const resolve = opened.nodes.length >= 2 && (await mayResolveIn(conduit, caseId, { rights })) ? resolveForms(opened.nodes) : undefined;
  const resolutionHeld = req.session.viewResolutionSaid;
  const resolveSaid = resolutionHeld !== undefined && resolutionHeld.caseId === caseId && resolutionHeld.viewId === viewId ? resolutionHeld : undefined;
  if (resolveSaid !== undefined) delete req.session.viewResolutionSaid;
  const view = { kind: "view", name: opened.name, missing: opened.missing > 0 ? SAVED_VIEW_WORDS.missing(opened.missing) : undefined, matrix, toCase, toMap: caseMapHref(caseId, viewId), toMapWords: CASE_MAP_WORDS.fromView, firstSeen, resolve, resolveSaid, resolveAction: RESOLVE_PATH, caseId, viewId };
  res.render("saved-view", context(opened.name, view, { pageData: pageData(caseId, viewId), draws: true, matrixWords: MATRIX_WORDS, firstSeenWords: FIRST_SEEN_WORDS }));
}

export const savedViewPage: PageModule = {
  id: "saved-view",
  path: "/cases/views",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  // GG2f3: the POST is *Save a smaller view*'s, from this page's 409 and the live graph's over-cap state (`viewOverCap.ts`); GG2h3: or,
  // with a `kind` of `link` or `split`, the view's own link and split forms (`viewResolution.ts`).
  handler: (req, res, next) => void (req.method === "POST" ? (isResolutionPost(req) ? viewResolutionPost(req, res) : viewOverCapPost(req, res)) : savedViewGet(req, res)).catch(next),
};
