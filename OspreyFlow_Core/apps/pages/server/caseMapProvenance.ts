/**
 * A place's Provenance on the case map (FC4; the conductor's rulings C-2135 and C-2237b):
 *
 *   GET  /cases/map/provenance?case=<case>&view=<view>&place=<i>[&from=…&to=…]     or `graph=now` in place of `view` (the graph's map, R68)
 *
 * The map's data block carries no node id (`caseMap.ts`): a place is its index among the map's places as the server numbers them
 * (`placedOf`, before a boundary keeps only the places inside), with `item`, a check of the place's node that is not its id (an HMAC of
 * the case, the view or "graph", and the node id, under a key derived from the session secret: `placeCheck`). A place's panel links
 * here, with the map's own fields; this GET reads
 * the view (or the case and its working set) again as the reader, then the ontology and the geometries, exactly as the map does, finds
 * the node at that index, checks that it is the node the link was drawn for, and answers with a 303 to the item's Provenance page, which
 * reads the item as the reader again (rule 3). The dates the map keeps are accepted and change nothing of which item a place is.
 *
 * What it answers:
 *  - an address other than one plain case, one plain view or `graph=now`, one place written as a plain whole number, and the dates both
 *    or neither: the map's own 404 (the page of a path nothing serves), and nothing is asked;
 *  - a refusal of the view, the case or its working set, a view past the cap, a place past the map's last, or a place the reader cannot
 *    place: the same 404, byte for byte, so a hidden place and a missing one are alike;
 *  - a place that now holds another item than the one its link was drawn for (an item added, taken off or hidden before it since the
 *    map was drawn: the review of C-2237b, M1): "The map has changed. Open it again.", a 409, never a 303 to another item;
 *  - a 403 naming a right (`right_required`) on the view or the working set: the right, a 403 (REQ-044); on the case's own read (the
 *    graph's map) a refusal is the 404 first, as the map reads it (the review's S1);
 *  - a 401: to sign in again; anything else: could not be read just now, a 502.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { graphMapHref } from "./views/batch7GraphMapWords.js";
import { caseMapHref, placedOf, readGeometries, readOntology, referencesOf } from "./views/caseMapWords.js";
import { ITEM_PROVENANCE_WORDS, provenanceHref } from "./views/itemProvenanceWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { rightRequired } from "./views/rightNeededWords.js";
import { readMembers, readOpened } from "./views/savedViewWords.js";
import type { ItemRead } from "./views/savedViewWords.js";
import { refusalWords } from "./views/studioWords.js";
import { windowOf } from "./views/timelineWords.js";

export const MAP_PROVENANCE_PATH = "/cases/map/provenance";

/** A place's Provenance address: the map's own address (`/cases/map?…`, its view or `graph=now`, and its dates) at this path, with the
 * place's index among the map's places as the server numbers them, and its item's check. */
export const placeProvenanceHref = (mapHref: string, place: number, item: string): string =>
  `${mapHref.replace(/^\/cases\/map\?/, `${MAP_PROVENANCE_PATH}?`)}&place=${place}&item=${item}`;

/** The check of a place's item (the review of C-2237b, M1): HMAC-SHA256 of the case, the view (or "graph") and the node id, under the
 * page's derived key (`app.locals["placeCheckKey"]`), base64url. It is not the id and names nothing (rule 7; DR2). */
export function placeCheck(key: Buffer, caseId: string, scope: string, nodeId: string): string {
  return createHmac("sha256", key).update(`place:${caseId}\n${scope}\n${nodeId}`).digest("base64url");
}
const CHECK = /^[A-Za-z0-9_-]{43}$/;
const sameCheck = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** The words of a place whose item has changed since the map was drawn. */
export const MAP_CHANGED_WORDS = {
  title: "The map has changed",
  said: "The map has changed. Open it again.",
  back: "Back to the map",
} as const;

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const FIELDS = new Set(["case", "view", "graph", "place", "item", "from", "to"]);
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
/** A place's index as the map writes it: a plain whole number, no sign, no leading zero, no point. */
const PLACE = /^(0|[1-9][0-9]{0,5})$/;

class Ended extends Error {}
class Unreadable extends Error {}
class Refused extends Error {}
class Changed extends Error {}
class RightNeeded extends Error {
  constructor(readonly right: string) {
    super(right);
  }
}

/** The item at the map's place `place`, read as the reader, exactly as the map reads it; one of the errors above otherwise. */
async function itemAt(
  call: (what: Call) => Promise<Reply>,
  caseId: string,
  viewId: string | undefined,
  place: number,
  drawnFor: (nodeId: string) => boolean,
): Promise<string> {
  const read = async (what: Call): Promise<Reply> => {
    const reply = await call(what);
    if (reply.status === 401) throw new Ended();
    const right = rightRequired(reply.status, reply.json);
    if (right !== undefined) throw new RightNeeded(right);
    if (reply.status === 403 || reply.status === 404 || reply.status === 409) throw new Refused();
    return reply;
  };
  let nodes: ItemRead[];
  if (viewId === undefined) {
    // The case's own read refuses before it names a right, as the map reads it (`caseMap.ts`; the review's S1).
    const found = await call({ path: v1("investigations", caseId) });
    if (found.status === 401) throw new Ended();
    if (found.status === 403 || found.status === 404) throw new Refused();
    if (found.status !== 200) throw new Unreadable();
    const members = await read({ path: v1("investigations", caseId, "working-set", "members") });
    const got = members.status === 200 ? readMembers(members.json) : undefined;
    if (got === undefined) throw new Unreadable();
    nodes = got.nodes;
  } else {
    const opened = await read({ path: v1("investigations", caseId, "views", viewId) });
    const got = opened.status === 200 ? readOpened(caseId, viewId, opened.json) : undefined;
    if (got === undefined) throw new Unreadable();
    nodes = got.nodes;
  }
  const types = await read({ path: v1("ontology") });
  const ontology = types.status === 200 ? readOntology(types.json) : undefined;
  if (ontology === undefined) throw new Unreadable();
  const { byNode, unique } = referencesOf(nodes, ontology);
  if (unique.length === 0) throw new Refused();
  const geometries = await read({ method: "POST", path: v1("analytics", "geometries"), json: { geometry_refs: unique } });
  const records = geometries.status === 200 ? readGeometries(geometries.json, new Set(unique)) : undefined;
  if (records === undefined) throw new Unreadable();
  const { indexOf } = placedOf(nodes, byNode, records, ontology);
  for (const [nodeId, at] of indexOf) {
    if (at !== place) continue;
    // The place holds another item than the one its link was drawn for: never a 303 to that other item (M1).
    if (!drawnFor(nodeId)) throw new Changed();
    return nodeId;
  }
  throw new Refused();
}

async function placeProvenanceGet(req: Request, res: Response): Promise<void> {
  const notFound = (): void => void res.status(404).render("error", { ...NOT_FOUND });
  const query = req.query;
  const caseId = query["case"];
  const viewId = query["view"];
  const graph = query["graph"];
  const placeField = query["place"];
  if (Object.keys(query).some((k) => !FIELDS.has(k)) || !plain(caseId)) return notFound();
  const graphMode = graph === "now" && viewId === undefined;
  if (!graphMode && (graph !== undefined || !plain(viewId))) return notFound();
  if (typeof placeField !== "string" || !PLACE.test(placeField)) return notFound();
  const itemField = query["item"];
  if (typeof itemField !== "string" || !CHECK.test(itemField)) return notFound();
  const key = req.app.locals["placeCheckKey"] as Buffer | undefined;
  const dates = query["from"] === undefined && query["to"] === undefined ? null : windowOf(query["from"], query["to"]);
  if (dates !== null && "refused" in dates) return notFound();
  const place = Number(placeField);

  const W = ITEM_PROVENANCE_WORDS;
  const mapHref = graphMode ? graphMapHref(caseId) : caseMapHref(caseId, viewId as string);
  const words = { ...W, toGraph: "Back to the map" };
  const draw = (status: number, title: string, view: unknown): void =>
    void res.status(status).render("item-provenance", { title, page: "item-provenance", words, view, graphHref: mapHref });
  const unreadable = (status = 502): void => draw(status, W.unreadableTitle, { kind: "unreadable" });

  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward || key === undefined) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: a place's provenance: the person's access could not be prepared (502)");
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
    const scope = graphMode ? "graph" : (viewId as string);
    const nodeId = await itemAt(call, caseId, graphMode ? undefined : scope, place, (id) => sameCheck(placeCheck(key, caseId, scope, id), itemField));
    res.redirect(303, provenanceHref(caseId, nodeId));
  } catch (error) {
    if (error instanceof Refused) return notFound();
    if (error instanceof Changed) return draw(409, MAP_CHANGED_WORDS.title, { kind: "changed", said: MAP_CHANGED_WORDS.said });
    if (error instanceof RightNeeded) return draw(403, W.rightTitle, { kind: "right", said: W.rightNeeded(error.right) });
    if (error instanceof Ended) return draw(401, W.about, { kind: "ended", said: refusalWords(401, undefined, "") });
    if (error instanceof Unreadable) return unreadable();
    throw error;
  }
}

export const placeProvenancePage: PageModule = {
  id: "place-provenance",
  path: MAP_PROVENANCE_PATH,
  methods: ["GET"],
  trees: ["govuk"],
  handler: (req, res, next) => {
    placeProvenanceGet(req, res).catch(next);
  },
};
