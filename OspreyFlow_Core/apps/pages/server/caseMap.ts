/**
 * A saved view's places on a case map, read-only, with a table of the same places: a page of the GOV.UK tree (slice GG5b2; ADR-152 decisions
 * 1, 3, 5, 6, 8 and 9; FUNCTIONS row `map-and-site-plans`; scenario MP's case-map rows):
 *
 *   GET /cases/map?case=<id>&view=<id>
 *       the view's located places as a table (name, type, where in words), drawn on the server and whole without a script; with scripts
 *       on, the map module (`modules/map/case-map.page.ts`) draws the same places, handed to it in the data block, as MapLibre's circles
 *       over the basemap, above the table.
 *
 * It reads, once per render and as the person, through the same door a script's call takes (`conduit.ts`), in this order:
 *  1. the view, `GET /v1/investigations/{id}/views/{view_id}`, read by GG2b's strict reader (`readOpened`), behind the case's level;
 *  2. the ontology, `GET /v1/ontology`, for which types are placeable and each type's channel;
 *  3. the map's providers, `GET /v1/map/providers`, for the default basemap's local source (the workspace reads the same);
 *  4. when any node carries a reference, one `POST /v1/analytics/geometries` with the view's unique references, behind `investigate`.
 * The Conduit authorises every call (rules 3 and 4): the geometries route reads each reference under the person, and its adapter leaves
 * out a row the person may not see by its own handling. This page checks no level or right of its own, filters nothing after an answer
 * and counts only the places of the person's own answers. The answers are never kept between renders: each render is the person's own
 * four reads. It writes nothing, and answers GET alone. The places go into the data block with no node id and no reference: a name, a
 * type, a position and a colour token.
 *
 * What the page answers:
 *  - a refusal of the view (a 404 or a 403) and a `case` or `view` that is missing, empty, repeated, a dot segment or holds a slash:
 *    a 404 with the page of a path nothing serves, with none of the Conduit's words;
 *  - a view past the working-set cap: GG2b's typed refusal, a 409 page with its three options in words, and no map and no table (rule 2);
 *  - the geometries route's refusal of the right (a 403): a 403 page saying the person cannot look up where places are, and no map and
 *    no table (never an empty one);
 *  - a 401 from any read: the Studio's words, to sign in again;
 *  - the view, the ontology or the geometries failing, not answering, or answering what the page cannot read: could not be read (a 502),
 *    with no map and no table. The providers read failing leaves the module no basemap to draw, and the table whole.
 * The basemap itself is read by the module, by range, through the `/v1` forwarder; a basemap not built is the module's to say, in the
 * page's words (`CASE_MAP_WORDS.basemapNotBuilt`), never the route's detail, which names a server path.
 *
 * It is the GOV.UK tree's alone: a service started for the Default tree answers `/cases/map` as a path nothing serves.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { caseHref } from "./views/casesWords.js";
import { CASE_MAP_WORDS, MODULE_WORDS, basemapOf, placesOf, readGeometries, readOntology, referencesOf } from "./views/caseMapWords.js";
import type { Place } from "./views/caseMapWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { SAVED_VIEW_WORDS, limitView, readOpened, savedViewHref } from "./views/savedViewWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const refused = (reply: Reply): boolean => reply.status === 403 || reply.status === 404;
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

/** A read that is not an answer: the person's session ended (401), or anything the page cannot draw from. */
class Ended extends Error {}
class Unreadable extends Error {}

/** The data block's JSON (decision 1): the places, the basemap's local source, the worker and the words; no `<` can end the element. */
function pageData(places: readonly Place[], basemap: string | null, worker: string): string {
  return JSON.stringify({ page: "case-map", basemap, worker, places, words: MODULE_WORDS }).replace(/</g, "\\u003c");
}

function context(title: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title, page: "case-map", words: CASE_MAP_WORDS, viewWords: SAVED_VIEW_WORDS, view, ...extra };
}

async function caseMapGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const viewId = req.query["view"];
  if (!plain(caseId) || !plain(viewId)) return notFound(res);
  const toCase = caseHref(caseId);
  const unreadable = (status = 502): void => void res.status(status).render("case-map", context(CASE_MAP_WORDS.unreadable, { kind: "unreadable", toCase }));
  const ended = (): void => void res.status(401).render("case-map", context(CASE_MAP_WORDS.unreadable, { kind: "ended", toCase }, { ended: refusalWords(401, undefined, "") }));
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: case map: the person's access could not be prepared (502)");
    return unreadable();
  }
  const call = async (what: Call): Promise<Reply> => {
    try {
      return await conduit(what);
    } catch (error) {
      if (error instanceof ConduitUnreachable) throw new Unreadable();
      throw error;
    }
  };
  try {
    // 1. The view.
    const reply = await call({ path: v1("investigations", caseId, "views", viewId) });
    if (reply.status === 401) throw new Ended();
    if (reply.status === 409 && typeof reply.json === "object" && reply.json !== null && (reply.json as Record<string, unknown>)["error"] === "limit_exceeded") {
      const limit = limitView(reply.json);
      if (limit === undefined) throw new Unreadable();
      res.status(409).render("case-map", context(SAVED_VIEW_WORDS.tooLargeTitle, { ...limit, toCase }));
      return;
    }
    if (refused(reply)) return notFound(res);
    const opened = reply.status === 200 ? readOpened(caseId, viewId, reply.json) : undefined;
    if (opened === undefined) throw new Unreadable();
    // 2. The ontology.
    const typesReply = await call({ path: v1("ontology") });
    if (typesReply.status === 401) throw new Ended();
    const ontology = typesReply.status === 200 ? readOntology(typesReply.json) : undefined;
    if (ontology === undefined) throw new Unreadable();
    // 3. The providers: a failure leaves no basemap, never no table.
    const providersReply = await call({ path: v1("map", "providers") });
    if (providersReply.status === 401) throw new Ended();
    const basemap = providersReply.status === 200 ? basemapOf(providersReply.json) : null;
    // 4. The geometries, once, for the unique references; none when no node carries one.
    const { byNode, unique } = referencesOf(opened.nodes, ontology);
    let places: Place[] = [];
    if (unique.length > 0) {
      const geometries = await call({ method: "POST", path: v1("analytics", "geometries"), json: { geometry_refs: unique } });
      if (geometries.status === 401) throw new Ended();
      if (geometries.status === 403) {
        res.status(403).render("case-map", context(CASE_MAP_WORDS.cannotPlaceTitle, { kind: "cannot-place", toCase, toView: savedViewHref(caseId, viewId) }));
        return;
      }
      const records = geometries.status === 200 ? readGeometries(geometries.json, new Set(unique)) : undefined;
      if (records === undefined) throw new Unreadable();
      places = placesOf(opened.nodes, byNode, records, ontology);
    }
    const worker = (res.locals["assetIfBuilt"] as (name: string) => string)("modules/map/worker.js");
    const view = { kind: "map", name: opened.name, places, caption: CASE_MAP_WORDS.caption(places.length), toCase, toView: savedViewHref(caseId, viewId) };
    res.render("case-map", context(CASE_MAP_WORDS.title(opened.name), view, { pageData: pageData(places, basemap, worker), draws: true }));
  } catch (error) {
    if (error instanceof Ended) return ended();
    if (error instanceof Unreadable) return unreadable();
    throw error;
  }
}

export const caseMapPage: PageModule = {
  id: "map-and-site-plans",
  path: "/cases/map",
  methods: ["GET"],
  trees: ["govuk"],
  handler: caseMapGet,
};
