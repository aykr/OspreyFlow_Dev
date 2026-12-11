/**
 * The case's own map, read-only, with a table of the same places: a page of the GOV.UK tree (slice GG5b2; ADR-152 decisions 1, 3, 5, 6, 8
 * and 9; FUNCTIONS row `map-and-site-plans`; scenario MP's case-map rows; R68's `graph=now`; FC1, the conductor's ruling C-0154, Q3 (a):
 * the map is the case's own map only, never a saved view's):
 *
 *   GET /cases/map?case=<id>&graph=now
 *       the located places of the items on the case's graph now as a table (name, type, where in words), drawn on the server and whole
 *       without a script, and every item listed, placed or not; with scripts on, the map module (`modules/map/case-map.page.ts`) draws the
 *       same places, handed to it in the data block, as MapLibre's circles over the basemap, above the table; with the links between two
 *       places drawn over the same map by Sigma 4 through `@sigma/layer-maplibre` (slice GG5f), and every link listed in a links table.
 *   GET /cases/map?case=<id>[&play=<item>]   a 303 to the case's own map (with `play`, to its Play on the map); nothing is asked
 *   GET /cases/map?…&view=<id>               a saved view's map (C-0154, Q3): the page of a path nothing serves, and nothing is asked
 *
 * It reads, once per render and as the person, through the same door a script's call takes (`conduit.ts`), in this order:
 *  1. the case (`GET /v1/investigations/{id}`, its gate and name) and its working set as the person may see it
 *     (`GET …/working-set/members`, R68), behind the case's level and `investigate`;
 *  2. the ontology, `GET /v1/ontology`, for which types are placeable and each type's channel;
 *  3. the map's providers, `GET /v1/map/providers`, for the default basemap's local source (the workspace reads the same);
 *  4. when any node carries a reference, one `POST /v1/analytics/geometries` with the graph's unique references, behind `investigate`.
 * The Conduit authorises every call (rules 3 and 4): the geometries route reads each reference under the person, and its adapter leaves
 * out a row the person may not see by its own handling. This page checks no level or right of its own, filters nothing after an answer
 * and counts only the places of the person's own answers. The answers are never kept between renders: each render is the person's own
 * four reads. Its GET writes nothing; its POST is the gazetteers' Add and Remove alone (slice GG5d1, below). The places go into the data block with no node id and no reference: a name, a
 * type, a position and a colour token.
 *
 * What the page answers:
 *  - a refusal of the case or its working set (a 404 or a 403), any `view`, and a `case` or `graph` that is missing, empty, repeated, a
 *    dot segment or holds a slash: a 404 with the page of a path nothing serves, with none of the Conduit's words;
 *  - the working set past the cap: its typed refusal, a 409 page with its two options in words, and no map and no table (rule 2);
 *  - the geometries route's refusal of the right (a 403): the graph's items listed, and in words why no place is drawn (R68);
 *  - a 401 from any read: the Studio's words, to sign in again;
 *  - the working set, the ontology or the geometries failing, not answering, or answering what the page cannot read: could not be read (a 502),
 *    with no map and no table. The providers read failing leaves the module no basemap to draw, and the table whole.
 * The basemap itself is read by the module, by range, through the `/v1` forwarder; a basemap not built is the module's to say, in the
 * page's words (`CASE_MAP_WORDS.basemapNotBuilt`), never the route's detail, which names a server path.
 *
 * THE PLACE SEARCH AND THE GAZETTEERS (slice GG5d1). After the places, the page reads the person's rights, the case's gazetteers and the
 * datasets it reads, and, for a `find`, posts one search. Add and Remove are offered only to a reader whose rights hold `run_pipelines`
 * (the Conduit refuses anyone else all the same), as POST forms with the anti-forgery token; each is one call to the dataset's own route,
 * then a `303` back to the map page, which says what was done once.
 *
 * It is the GOV.UK tree's alone: a service started for the Default tree answers `/cases/map` as a path nothing serves.
 */
import type { Request, Response } from "express";
import { PLACE_ZOOM } from "@ospreyflow/glass-shared";

import { SessionEnded } from "./accessToken.js";
import { heatPart } from "./caseMapHeat.js";
import type { MapPart, MapPartOutput } from "./caseMapParts.js";
import { drawPart } from "./caseMapDraw.js";
import { placeCheck } from "./caseMapProvenance.js";
import { respondPart } from "./caseMapRespond.js";
import { trailPart } from "./caseMapTrail.js";
import type { HeatPart } from "./caseMapHeat.js";
import { ConduitDeadline, ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { inside, readBoundary, ringOf } from "./views/batch6Boundary.js";
import { BOUNDARY_WORDS, MAP_HEAT_WORDS } from "./views/batch6MapWords.js";
import { GRAPH_MAP_WORDS, graphMapHref, playOnGraphMapHref } from "./views/batch7GraphMapWords.js";
import { caseNameOf } from "./views/liveGraphWords.js";
import { caseGraphHref } from "./views/casesWords.js";
import { CASE_MAP_FOLD_WORDS, CASE_MAP_WORDS, MAP_DATES_WORDS, MODULE_WORDS, basemapOf, linksOf, placedOf, readGeometries, readOntology, referencesOf } from "./views/caseMapWords.js";
import type { DrawnLink, Place, PlaceShape } from "./views/caseMapWords.js";
import { MAP_STRIP_WORDS } from "./views/caseMapStripWords.js";
import { dateWords, windowOf } from "./views/timelineWords.js";
import { datesPart, dimmedLinks } from "./caseMapDates.js";
import { stripPart } from "./caseMapStrip.js";
import { EMPTY_WORDS, PLACES_WORDS, atOf, gazetteerState, readGazetteers, readPlaces, searchOf } from "./views/mapPlacesWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { SAVED_VIEW_WORDS, limitView, readMembers } from "./views/savedViewWords.js";
import type { ItemRead, LinkRead } from "./views/savedViewWords.js";
import { refusalWords } from "./views/studioWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { basemapFor } from "./basemapChoice.js";
import { MAPS_WORDS } from "./views/mapsAndSitesWords.js";
import { markingsDrawn } from "./markingStrip.js";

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

/** The data block's JSON (decision 1): the places, the links among them by place index (GG5f), the basemap's local source, the worker,
 * the chosen centre (GG5d1) and the words; no `<` can end the element. Built from this render's own reads, never kept. */
/** Batch 7's later parts (pieces 3 to 5), each a file of its own, by the key it has in the view and the data block. */
const PARTS: readonly (readonly [string, MapPart])[] = [
  ["respond", respondPart],
  ["draw", drawPart],
  ["trail", trailPart],
];

function pageData(places: readonly Place[], links: readonly DrawnLink[], basemap: string | null, worker: string, centre: { lat: number; lng: number; zoom: number } | null, heat?: HeatPart, boundary?: [number, number][], shapes: readonly PlaceShape[] = [], parts: Record<string, unknown> = {}): string {
  // The heat layer's cells (0.7.5 batch 6, slice M3), as positions and counts alone: never a bin's id. A drawn boundary's ring (slice M4).
  const cells = heat?.heat !== undefined && "cells" in heat.heat ? { heat: heat.heat.cells } : {};
  const ring = boundary !== undefined && boundary.length > 0 ? { boundary } : {};
  // The places drawn as their own shapes (batch 7, piece 2), by place index: a ring and a height, never an id.
  return JSON.stringify({ page: "case-map", basemap, worker, centre, places, links, shapes, ...cells, ...ring, ...parts, words: MODULE_WORDS }).replace(/</g, "\\u003c");
}

/**
 * A drawn boundary (0.7.5 batch 6, slice M4): `boundary` the typed corners, `inside=1` to show only the places inside. The count and the
 * actions are worked out from this render's places alone. With `inside`, the table and the map hold only the places inside, and the
 * map's links only those between two of them (re-numbered to the places kept).
 */
function boundaryPart(typed: string | undefined, insideField: string | undefined, places: readonly Place[], drawn: readonly DrawnLink[], mapHref: string, shapes: readonly PlaceShape[] = []): {
  part: Record<string, unknown> | undefined;
  places: readonly Place[];
  drawn: readonly DrawnLink[];
  shapes: readonly PlaceShape[];
  ring?: [number, number][];
} {
  if (typed === undefined) return { part: undefined, places, drawn, shapes };
  const read = readBoundary(typed);
  if ("problem" in read) return { part: { typed, problem: read.problem }, places, drawn, shapes };
  const within = places.map((p) => inside({ lat: p.lat, lng: p.lng }, read.corners));
  const names = places.filter((_, i) => within[i]).map((p) => p.name);
  const withBoundary = `${mapHref}&boundary=${encodeURIComponent(typed)}`;
  const only = insideField === "1";
  const part = {
    typed,
    says: BOUNDARY_WORDS.inside(names.length, places.length),
    names: names.join(", "),
    nothingInside: names.length === 0 ? BOUNDARY_WORDS.noneInside : undefined,
    only,
    showing: only ? BOUNDARY_WORDS.showingInside(names.length, places.length) : undefined,
    showInsideHref: `${withBoundary}&inside=1`,
    showAllHref: withBoundary,
    removeHref: mapHref,
  };
  if (!only) return { part, places, drawn, shapes, ring: ringOf(read.corners) };
  const kept = new Map<number, number>();
  const shown: Place[] = [];
  places.forEach((p, i) => {
    if (within[i]) {
      kept.set(i, shown.length);
      shown.push(p);
    }
  });
  const links = drawn.flatMap((l) => (kept.has(l.from) && kept.has(l.to) ? [{ from: kept.get(l.from) as number, to: kept.get(l.to) as number }] : []));
  const keptShapes = shapes.flatMap((s) => (kept.has(s.place) ? [{ ...s, place: kept.get(s.place) as number }] : []));
  return { part, places: shown, drawn: links, shapes: keptShapes, ring: ringOf(read.corners) };
}

function context(title: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title, page: "case-map", words: CASE_MAP_WORDS, foldWords: CASE_MAP_FOLD_WORDS, datesWords: MAP_DATES_WORDS, stripWords: MAP_STRIP_WORDS, viewWords: SAVED_VIEW_WORDS, placesWords: PLACES_WORDS, emptyWords: EMPTY_WORDS, view, ...extra };
}

/** One optional field of the address: absent, or one string (a field given twice is not what the page's links and forms send). */
const optional = (value: unknown): value is string | undefined => value === undefined || typeof value === "string";

/** What the page says once, after a gazetteer's change (GG5d1): the route's `said`, the page's own words, or a refusal's sentence. */
declare module "express-session" {
  interface SessionData {
    /** Keyed by the map's own address (the graph's: R68), so it is said on that map alone. */
    caseMapSaid?: { mapHref: string; said: string; refused: boolean };
  }
}

/**
 * The place search and the gazetteers (slice GG5d1), read after the places: the person's rights (`GET /v1/me/rights`: Add and Remove are
 * offered only to a reader holding `run_pipelines`; the Conduit refuses anyone else all the same), the case's gazetteers and the datasets
 * it reads, and, when `find` was typed and passes `searchOf`, one `POST .../map/places`. Each part's failure is said in its own place;
 * none of them takes the map or the table away.
 */
async function placesPart(call: (what: Call) => Promise<Reply>, caseId: string, mapHref: string, find: string | undefined): Promise<Record<string, unknown>> {
  const part: Record<string, unknown> = { find: find ?? "" };
  if (find !== undefined) {
    const asked = searchOf(find);
    if ("problem" in asked) part["searchProblem"] = asked.problem;
    else {
      const reply = await call({ method: "POST", path: v1("investigations", caseId, "map", "places"), json: { query: asked.query } });
      if (reply.status === 401) throw new Ended();
      const read = reply.status === 200 ? readPlaces(reply.json, (lat, lng, name) => atHref(mapHref, lat, lng, name)) : undefined;
      if (read === undefined) part["searchProblem"] = reply.status === 403 ? PLACES_WORDS.searchRefused : PLACES_WORDS.searchFailed;
      else part["found"] = { ...read, says: PLACES_WORDS.found(read.places.length, asked.query) };
    }
  }
  const rights = await call({ path: v1("me", "rights") });
  if (rights.status === 401) throw new Ended();
  const held = rights.status === 200 && Array.isArray((rights.json as Record<string, unknown> | undefined)?.["rights"]) ? ((rights.json as Record<string, unknown>)["rights"] as unknown[]) : [];
  const listed = await call({ path: v1("investigations", caseId, "map", "gazetteers") });
  if (listed.status === 401) throw new Ended();
  if (listed.status === 403 || listed.status === 404) return { ...part, gazetteersProblem: PLACES_WORDS.listRefused };
  const list = listed.status === 200 ? readGazetteers(listed.json) : undefined;
  if (list === undefined) return { ...part, gazetteersProblem: PLACES_WORDS.listFailed };
  const datasets = await call({ path: v1("investigations", caseId, "datasets") });
  if (datasets.status === 401) throw new Ended();
  const state = datasets.status === 200 ? gazetteerState(datasets.json, list.gazetteers) : undefined;
  if (state === undefined) return { ...part, gazetteersProblem: PLACES_WORDS.listFailed };
  if (state.state !== "ready") return { ...part, gazetteersEmpty: EMPTY_WORDS[state.state] };
  return { ...part, gazetteers: list.gazetteers, datasetId: state.datasetId, mayChange: held.includes("run_pipelines") };
}

function atHref(mapHref: string, lat: number, lng: number, name: string): string {
  return `${mapHref}&at=${lat},${lng}&name=${encodeURIComponent(name)}`;
}

async function caseMapGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  // C-0154, Q3 (a): the map is the case's own map only. A saved view's map is a page that is not there, and nothing is asked.
  if (req.query["view"] !== undefined) return notFound(res);
  // R68: `graph=now`, the case's graph now on the map; given once, as `now`.
  const graphField = req.query["graph"];
  // The case alone (the choice of a saved view, before Q3), and with `play` ("Play on the map", R32, R62): a 303 to the case's own map.
  const fields = Object.keys(req.query);
  if (graphField === undefined && plain(caseId) && fields.length === 1) return void res.redirect(303, graphMapHref(caseId));
  if (graphField === undefined && plain(caseId) && fields.length === 2 && plain(req.query["play"])) return void res.redirect(303, playOnGraphMapHref(caseId, req.query["play"] as string));
  if (graphField !== "now") return notFound(res);
  const find = req.query["find"];
  const atField = req.query["at"];
  const nameField = req.query["name"];
  const cellField = req.query["cell"];
  const boundaryField = req.query["boundary"];
  const insideField = req.query["inside"];
  if (!plain(caseId) || !optional(find) || !optional(atField) || !optional(nameField) || !optional(cellField) || !optional(boundaryField) || !optional(insideField)) return notFound(res);
  const at = atField === undefined ? undefined : atOf(atField, nameField);
  // 0.7.5 group 4 (e, D): the dates, the graph timeline's own `from` and `to`, read as the graph reads them (both or neither, plain days,
  // not reversed). A refused pair is said and dims nothing; the trail's own clock is its own.
  const datesAsked = windowOf(req.query["from"], req.query["to"]);
  const datesWindow = datesAsked !== null && !("refused" in datesAsked) ? datesAsked : null;
  const datesRefused = datesAsked !== null && "refused" in datesAsked ? datesAsked.refused : undefined;
  const toCase = caseGraphHref(caseId);
  // A failed read: what the map draws is unread, and its strip is never the floor (the owner, 5 December 2026; `markingInFrame`).
  const unreadable = (status = 502): void => void res.status(status).render("case-map", context(CASE_MAP_WORDS.unreadable, { kind: "unreadable", toCase, markingsUnread: true }));
  const ended = (): void => void res.status(401).render("case-map", context(CASE_MAP_WORDS.unreadable, { kind: "ended", toCase }, { ended: refusalWords(401, undefined, "") }));
  // R103 (REQ-044): the working set's members ask the right to investigate; a reader without it is told the right, with the way Home,
  // never Page not found.
  const rightPage = (right: string): void =>
    void res.status(403).render("case-map", context(RIGHT_NEEDED_WORDS.title, { kind: "right", title: RIGHT_NEEDED_WORDS.title, needed: rightNeeded(right, CASE_MAP_WORDS.rightDoing, { text: CASE_MAP_WORDS.back, href: "/" }) }));
  const settings = req.app.locals["studio"] as Settings;
  const placeKey = req.app.locals["placeCheckKey"] as Buffer | undefined;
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
      // A call's own deadline (the trail's counts, R231) is the part's to say in words; any other is the page's failure.
      if (error instanceof ConduitUnreachable && !(error instanceof ConduitDeadline)) throw new Unreadable();
      throw error;
    }
  };
  // The map's own address and the fields its forms keep: the graph's (R68).
  // The dates chosen go with every link and form of the page, so a place's detail or a hotspot keeps them.
  const datesKept = datesWindow ? `&from=${datesWindow.from}&to=${datesWindow.to}` : "";
  const mapHref = `${graphMapHref(caseId)}${datesKept}`;
  const keep = [
    { name: "graph", value: "now" },
    ...(datesWindow ? [{ name: "from", value: datesWindow.from }, { name: "to", value: datesWindow.to }] : []),
  ];
  try {
    // 1. The case and its working set as the person may see it (R68).
    let opened: { name: string; heading: string; nodes: ItemRead[]; edges: LinkRead[] };
    // 0.7.5 group 4 (f): the classifications of what was opened, for the strip (ADR-115 decision 2): only what the person was sent.
    let markings: string[] = [];
    {
      const found = await call({ path: v1("investigations", caseId) });
      if (found.status === 401) throw new Ended();
      if (refused(found)) return notFound(res);
      const name = found.status === 200 ? caseNameOf(caseId, found.json) : undefined;
      if (name === undefined) throw new Unreadable();
      const members = await call({ path: v1("investigations", caseId, "working-set", "members") });
      if (members.status === 401) throw new Ended();
      // The reader's own view past the cap (ADR-124 decision 2; the review's M1): the cap's own words and its two options, as a view's
      // map says them (rule 2), and nothing more is asked.
      if (members.status === 409) {
        const limit = limitView(members.json);
        if (limit === undefined) throw new Unreadable();
        res.status(409).render("case-map", context(GRAPH_MAP_WORDS.tooLargeTitle, { ...limit, heading: GRAPH_MAP_WORDS.tooLargeTitle, toCase, markingsUnread: true }));
        return;
      }
      const membersRight = rightRequired(members.status, members.json);
      if (membersRight !== undefined) return rightPage(membersRight);
      if (refused(members)) return notFound(res);
      const read = members.status === 200 ? readMembers(members.json) : undefined;
      if (read === undefined) throw new Unreadable();
      opened = { name, heading: GRAPH_MAP_WORDS.title(name), ...read };
      markings = markingsDrawn(members.json);
    }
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
    let shapes: PlaceShape[] = [];
    let indexOf: ReadonlyMap<string, number> = new Map();
    // R68: a reader the geometries read refuses (the right to investigate) is shown the graph's items, and told why no place is drawn.
    let noPlaces: string | undefined;
    if (unique.length > 0) {
      const geometries = await call({ method: "POST", path: v1("analytics", "geometries"), json: { geometry_refs: unique } });
      if (geometries.status === 401) throw new Ended();
      if (geometries.status === 403) noPlaces = GRAPH_MAP_WORDS.noPlaces;
      else {
        const records = geometries.status === 200 ? readGeometries(geometries.json, new Set(unique)) : undefined;
        if (records === undefined) throw new Unreadable();
        ({ places, indexOf, shapes } = placedOf(opened.nodes, byNode, records, ontology));
      }
    }
    // The links (GG5f): every one listed, only those between two places drawn, from this render's own read of the working set.
    const links = linksOf(opened.nodes, opened.edges, indexOf);
    const worker = (res.locals["assetIfBuilt"] as (name: string) => string)("modules/map/worker.js");
    // 5. The heat layer and the hotspot cells (0.7.5 batch 6, slice M3): asked only once the analytics fix A1 is in.
    const heat = await heatPart(call, caseId, opened.nodes.map((n) => n.id), places, indexOf, cellField, (cell) => (cell === undefined ? mapHref : mapHref + "&cell=" + String(cell)), () => {
      throw new Ended();
    });
    // 6. The place search and the gazetteers (GG5d1).
    const search = await placesPart(call, caseId, mapHref, find);
    const centre = heat.chosen !== undefined ? { ...heat.chosen.centre, zoom: PLACE_ZOOM } : at === undefined ? null : { lat: at.lat, lng: at.lng, zoom: PLACE_ZOOM };
    const flash = req.session.caseMapSaid;
    let said: { said: string; refused: boolean } | undefined;
    if (flash !== undefined && flash.mapHref === mapHref) {
      said = { said: flash.said, refused: flash.refused };
      delete req.session.caseMapSaid;
    }
    // 7. A drawn boundary (0.7.5 batch 6, slice M4), from this render's places alone.
    const drawnBoundary = boundaryPart(boundaryField, insideField, places, links.drawn, mapHref, shapes);
    // 8. Batch 7's later parts (pieces 3 to 5), each with this render's places as the page shows them, in order.
    const partViews: Record<string, unknown> = {};
    const partData: Record<string, unknown> = {};
    for (const [name, part] of PARTS) {
      const out: MapPartOutput = await part({
        call,
        caseId,
        keep,
        query: req.query,
        places: drawnBoundary.places,
        shapes: drawnBoundary.shapes,
        indexOf,
        ...(heat.counts !== undefined ? { events: heat.counts } : {}),
        nodes: opened.nodes,
        edges: opened.edges,
        mapHref,
        ended: () => {
          throw new Ended();
        },
        // FC4 (the review of C-2237b, M1): a place's Provenance address carries a check of its item, never the id.
        ...(placeKey === undefined ? {} : { itemCheck: (nodeId: string) => placeCheck(placeKey, caseId, "graph", nodeId) }),
      });
      if (out.notFound === true) return notFound(res);
      if (out.view !== undefined) partViews[name] = out.view;
      if (out.data !== undefined) partData[name] = out.data;
    }
    // 9. The dates (0.7.5 group 4, e, D): which of the places the page shows have events in them, by place index into those places.
    const shownIndexOf = new Map(
      [...indexOf].flatMap(([id, i]) => {
        const shown = places[i] === undefined ? -1 : drawnBoundary.places.indexOf(places[i] as Place);
        return shown >= 0 ? [[id, shown] as const] : [];
      }),
    );
    const dates = await datesPart(call, caseId, opened.nodes.map((n) => n.id), drawnBoundary.places, shownIndexOf, datesWindow, () => {
      throw new Ended();
    });
    if (dates !== undefined) partData["dates"] = { from: dates.from, to: dates.to, lit: dates.lit, dimmedLinks: dimmedLinks(drawnBoundary.drawn, dates.lit) };
    // F04c (0.7.5 item 8): the date strip under the map, the case's events by day; its read never takes the map away.
    const strip = {
      ...(await stripPart(call, caseId, datesWindow, () => {
        throw new Ended();
      })),
      from: datesWindow?.from ?? "",
      to: datesWindow?.to ?? "",
      shown: datesWindow ? MAP_STRIP_WORDS.range(dateWords(datesWindow.from), dateWords(datesWindow.to)) : MAP_STRIP_WORDS.allDates,
      clearHref: graphMapHref(caseId),
    };
    // R68: on the graph's map, every item on the graph now, placed or not, by its name (never its id).
    const items = { caption: GRAPH_MAP_WORDS.itemsCaption(opened.nodes.length), rows: opened.nodes.map((n) => ({ name: n.label, type: n.type, onMap: indexOf.has(n.id) ? GRAPH_MAP_WORDS.onMap : GRAPH_MAP_WORDS.notOnMap })) };
    const view = {
      kind: "map",
      markings,
      name: opened.name,
      heading: opened.heading,
      lede: GRAPH_MAP_WORDS.lede,
      // B2 FE8: the map the person chose (Maps and sites), drawn from the map region's own tokens, and the link there.
      basemapChoice: basemapFor(req),
      maps: { text: MAPS_WORDS.link, href: `/cases/sites?case=${encodeURIComponent(caseId)}&tab=map` },
      dates: dates === undefined ? undefined : { ...dates, rows: drawnBoundary.places.map((_, i) => dates.lit.includes(i)) },
      datesRefused,
      strip,
      graphWords: GRAPH_MAP_WORDS,
      items,
      noPlaces,
      keep,
      places: drawnBoundary.places,
      caption: dates === undefined ? CASE_MAP_WORDS.caption(drawnBoundary.places.length) : dates.says,
      boundary: drawnBoundary.part,
      boundaryWords: BOUNDARY_WORDS,
      toCase,
      links: links.rows,
      caseId,
      search,
      said,
      centredOn: at === undefined ? undefined : PLACES_WORDS.centredOn(at.name),
      badAt: atField !== undefined && at === undefined ? PLACES_WORDS.badAt : undefined,
      heat,
      parts: partViews,
    };
    res.render("case-map", context(opened.heading, view, { heatWords: MAP_HEAT_WORDS, pageData: pageData(drawnBoundary.places, drawnBoundary.drawn, basemap, worker, centre, heat, drawnBoundary.ring, drawnBoundary.shapes, partData), draws: true, caseHeading: true }));
  } catch (error) {
    if (error instanceof Ended) return ended();
    if (error instanceof Unreadable) return unreadable();
    throw error;
  }
}

/** A gazetteer form's fields, each one string; `undefined` for anything else (a field sent twice, a field no form of the page sends). */
function changeFields(req: Request): Record<string, string> | undefined {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null) return undefined;
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (typeof value !== "string" || !["_csrf", "case", "graph", "action", "dataset", "gazetteer"].includes(key)) return undefined;
    if (key !== "_csrf") fields[key] = value;
  }
  return fields;
}

/**
 * Add or Remove a gazetteer (slice GG5d1): the anti-forgery check (`csrf.ts`) has run before this handler. One `PUT` or `DELETE` to the
 * dataset's own route (`/v1/datasets/{dataset}/gazetteers/{gazetteer}`), the dataset's id from the form's hidden field (never the case's),
 * then a `303` back to the map page, which says the route's `said` word for word, or the page's sentence for a refusal (403, 404, 409),
 * never the Conduit's detail. The Conduit's `run_pipelines` and the dataset's gate decide; this page decides nothing. A failure (a 5xx,
 * no answer) is the could-not-be-changed page, a 502, and nothing is said to have changed.
 */
async function caseMapPost(req: Request, res: Response): Promise<void> {
  const fields = changeFields(req);
  const caseId = fields?.["case"];
  const action = fields?.["action"];
  const datasetId = fields?.["dataset"];
  const gazetteerId = fields?.["gazetteer"];
  // R68: from the case's own map, `graph=now`, and back to it; a `view` (C-0154, Q3) is no field of this page's forms.
  if (fields?.["graph"] !== "now" || !plain(caseId) || !plain(datasetId) || !plain(gazetteerId) || (action !== "add" && action !== "remove")) return notFound(res);
  const back = graphMapHref(caseId);
  const failed = (status = 502): void => void res.status(status).render("case-map", context(PLACES_WORDS.changeFailed, { kind: "change-failed", toMap: back, toCase: caseGraphHref(caseId) }));
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return failed(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return failed();
  }
  let reply: Reply;
  try {
    reply = await conduit({ method: action === "add" ? "PUT" : "DELETE", path: v1("datasets", datasetId, "gazetteers", gazetteerId) });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return failed();
    throw error;
  }
  if (reply.status === 401) {
    res.status(401).render("case-map", context(CASE_MAP_WORDS.unreadable, { kind: "ended", toCase: caseGraphHref(caseId) }, { ended: refusalWords(401, undefined, "") }));
    return;
  }
  const sentence = (PLACES_WORDS.refused as Record<number, string>)[reply.status];
  if (sentence !== undefined) {
    req.session.caseMapSaid = { mapHref: back, said: sentence, refused: true };
    res.redirect(303, back);
    return;
  }
  const list = reply.status === 200 ? readGazetteers(reply.json) : undefined;
  if (list === undefined) return failed();
  const name = list.gazetteers.find((g) => g.datasetId === gazetteerId)?.name;
  const said = action === "remove" ? list.said : name === undefined ? null : PLACES_WORDS.addedSaid(name);
  if (said !== null) req.session.caseMapSaid = { mapHref: back, said, refused: false };
  res.redirect(303, back);
}

async function caseMapRoute(req: Request, res: Response): Promise<void> {
  return req.method === "POST" ? caseMapPost(req, res) : caseMapGet(req, res);
}

export const caseMapPage: PageModule = {
  id: "map-and-site-plans",
  path: "/cases/map",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: caseMapRoute,
};
