/**
 * "Who was near": who was read inside a drawn boundary close in time to one of the case's incidents (0.7.5 batch 7, piece 4 builds piece 6's
 * page; R30, R33, R37, R47; the sketch's Throw-overs step 2). A page of the GOV.UK tree of its own (FUNCTIONS id `who-was-near`), reached
 * from a drawn boundary's result on the case map (`views/case-map.njk`'s boundary block), carrying the boundary:
 *
 *   GET /cases/map/near?case=<id>&graph=now&boundary=<typed corners>[&minutes=<n>][&more=1][&from=<date>&to=<date>]
 *
 * (C-0154, Q3 (a): the case's own map only. It read a saved view until then; a `view` is now the page of a path nothing serves, and
 * nothing is asked.)
 *
 * A GET form, whole with scripts off: the tolerance in whole minutes (15 unless changed, R33; 1 to 1440, said at the field and in a
 * summary), "more than once" (asked of the Conduit as `min_incidents: 2`: the page never filters, the owner's ruling of 27 November), and
 * an optional window of the incidents (both dates or neither, read as the timeline reads its own).
 *
 * It reads, as the person, through the same door as every page (`conduit.ts`):
 *  1. the case (`GET /v1/investigations/{id}`, its gate) and its working set as the person may see it (`GET …/working-set/members`,
 *     R68), as the map reads them: a refusal is the page of a path nothing serves; the right named (REQ-044); past the cap, its typed 409.
 *     Its items name the subjects, by their labels, as the map names them;
 *  2. `POST /v1/analytics/near-incidents` (the "near" lane's route, behind `investigate`), both filters naming the case
 *     (`investigation_scope`), the incidents its `occurred_at` events, the reads its `present_at` events; with a window, the reads' own
 *     window widened by the tolerance either side, as only a read that close can be near an incident of the window;
 *  3. only when a subject has a match to name, the ontology and `POST /v1/analytics/geometries` for the graph's places, as the map does, so
 *     each match's place is named by the case's place at that exact position (R37), else "a camera".
 * Nothing is asked with no boundary, a boundary the typed form's reader refuses, or a tolerance or window that is not one.
 *
 * **R47: until security fix A1 lands, the route answers every reader holding `investigate` `501 {"error": "not_available_yet"}`.** The
 * page says, in words, that the results are not available yet, and draws none: it is neither an error nor an empty answer. A1 turns the
 * route on, and the page then draws the 200 unchanged. The other answers: a `403 right_required` names the right (REQ-044); a 404 is the
 * not-found page; a 409 `limit_exceeded` says how much and the options in words, never a part answer (rule 2); a 422 is said in words,
 * never the Conduit's detail; a 401 is the session ended; anything else could not be read (a 502).
 *
 * What it shows of a 200: the tolerance used (the answer's echo) beside the results (R33), how many incidents were looked at, and the
 * subjects in the answer's order (most incidents first), each named by its label on the case's graph or, off it, "an item not on the case's graph"
 * (no new read: the page reads no item it was not given), with "near N incidents on M days" and the places it was read at; the rest
 * counted (`total` less those shown, rule 2). "Seen near an incident" is said to be inferred wherever it appears. No node id and no
 * reference reaches the page (rule 7). It decides nothing about access: the Conduit does (rules 3 and 4).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { readsOn } from "./views/analyticsGates.js";
import { readBoundary } from "./views/batch6Boundary.js";
import type { Corner } from "./views/batch6Boundary.js";
import { MORE_THAN_ONCE, NEAR_LIMIT, NEAR_WORDS, notAvailableYet, readNear, readNearLimit, toleranceOf } from "./views/batch7NearWords.js";
import type { NearAnswer } from "./views/batch7NearWords.js";
import { placedOf, readGeometries, readOntology, referencesOf } from "./views/caseMapWords.js";
import { GRAPH_MAP_WORDS, graphMapHref } from "./views/batch7GraphMapWords.js";
import { caseNameOf } from "./views/liveGraphWords.js";
import type { Place } from "./views/caseMapWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { SAVED_VIEW_WORDS, limitView, readMembers } from "./views/savedViewWords.js";
import type { ItemRead } from "./views/savedViewWords.js";
import { refusalWords } from "./views/studioWords.js";
import { intervalOf, windowField, windowOf } from "./views/timelineWords.js";
import type { DateWindow } from "./views/timelineWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const optional = (value: unknown): value is string | undefined => value === undefined || typeof value === "string";
/** R37's "exact position": the same point, to well under a centimetre (both numbers come from the same store). */
const SAME_POINT = 1e-7;

class Ended extends Error {}
class Unreadable extends Error {}

/** An ISO instant moved by `minutes`, to the second. */
function shifted(instant: string, minutes: number): string {
  return new Date(Date.parse(instant) + minutes * 60_000).toISOString().replace(/\.000Z$/, "Z");
}

/** The route's request (the "near" lane's shape note of 3 December). */
export function nearRequest(caseId: string, corners: readonly Corner[], tolerance: number, more: boolean, window: DateWindow | null): Record<string, unknown> {
  const incidents: Record<string, unknown> = { investigation_scope: caseId, edge_types: ["occurred_at"] };
  const sightings: Record<string, unknown> = { investigation_scope: caseId, edge_types: ["present_at"] };
  if (window !== null) {
    const interval = intervalOf(window);
    incidents["window"] = interval;
    sightings["window"] = { valid_from: shifted(interval.valid_from, -tolerance), valid_to: shifted(interval.valid_to, tolerance) };
  }
  return {
    incidents,
    sightings,
    boundary: corners.map((c) => ({ lat: c.lat, lon: c.lng })),
    tolerance_minutes: tolerance,
    min_incidents: more ? MORE_THAN_ONCE : 1,
    offset: 0,
    limit: NEAR_LIMIT,
  };
}

/** The place a match was read at: the case's place at that exact position, else "a camera" (R37). */
function placeAt(places: readonly Place[], lat: number, lon: number): string {
  return places.find((p) => Math.abs(p.lat - lat) < SAME_POINT && Math.abs(p.lng - lon) < SAME_POINT)?.name ?? NEAR_WORDS.aCamera;
}

/** The results as the page draws them: names and words alone, never an id. */
function resultsOf(answer: NearAnswer, nodes: readonly ItemRead[], places: readonly Place[], least: number): Record<string, unknown> {
  const labelOf = new Map(nodes.map((n) => [n.id, n.label]));
  const rows = answer.subjects.map((s) => {
    const seen = new Map<string, number>();
    for (const m of s.matches) {
      const name = placeAt(places, m.lat, m.lon);
      seen.set(name, (seen.get(name) ?? 0) + 1);
    }
    return {
      who: labelOf.get(s.nodeId) ?? NEAR_WORDS.notOnGraph,
      near: NEAR_WORDS.near(s.incidents, s.days),
      where: [...seen.entries()].map(([name, n]) => NEAR_WORDS.times(name, n)).join(", "),
    };
  });
  const rest = answer.total - answer.subjects.length;
  return {
    tolerance: NEAR_WORDS.tolerance(answer.tolerance),
    caption: NEAR_WORDS.caption(answer.tolerance),
    incidents: answer.incidents === 0 ? NEAR_WORDS.noIncidents : NEAR_WORDS.incidents(answer.incidents),
    rows,
    nobody: rows.length === 0 ? NEAR_WORDS.nobody(answer.tolerance) : undefined,
    others: rest > 0 ? NEAR_WORDS.others(rest, least) : undefined,
  };
}

async function nearGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const graphField = req.query["graph"];
  const boundaryField = req.query["boundary"];
  const minutesField = req.query["minutes"];
  const moreField = req.query["more"];
  // A date left empty in the served form is no date: the form sends both fields always.
  const dateField = (value: unknown): unknown => (typeof value === "string" && value.trim() === "" ? undefined : value);
  const fromField = dateField(req.query["from"]);
  const toField = dateField(req.query["to"]);
  const notFound = (): void => void res.status(404).render("error", { ...NOT_FOUND });
  // C-0154, Q3 (a): the case's own map only; a `view` is a page that is not there, and nothing is asked.
  if (req.query["view"] !== undefined || graphField !== "now") return notFound();
  if (!plain(caseId) || !optional(boundaryField) || !optional(minutesField) || !optional(moreField) || !optional(fromField) || !optional(toField)) return notFound();
  if (moreField !== undefined && moreField !== "1") return notFound();
  const mapHref = graphMapHref(caseId);
  const render = (status: number, title: string, view: Record<string, unknown>): void =>
    void res.status(status).render("case-map-near", { title, page: "case-map", words: NEAR_WORDS, view: { mapHref, ...view }, caseHeading: true });
  const unreadable = (status = 502): void => render(status, NEAR_WORDS.unreadableTitle, { kind: "unreadable" });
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
  const call = async (what: Call): Promise<Reply> => {
    let reply: Reply;
    try {
      reply = await conduit(what);
    } catch (error) {
      if (error instanceof ConduitUnreachable) throw new Unreadable();
      throw error;
    }
    if (reply.status === 401) throw new Ended();
    return reply;
  };
  try {
    // 1. The case (its gate) and its working set as the person may see it (R68): the names of its items.
    const found = await call({ path: v1("investigations", caseId) });
    if (found.status === 403 || found.status === 404) return notFound();
    if (found.status !== 200 || caseNameOf(caseId, found.json) === undefined) throw new Unreadable();
    const members = await call({ path: v1("investigations", caseId, "working-set", "members") });
    if (members.status === 409) {
      const limit = limitView(members.json);
      if (limit === undefined) throw new Unreadable();
      return render(409, GRAPH_MAP_WORDS.tooLargeTitle, { ...limit, viewWords: SAVED_VIEW_WORDS });
    }
    const membersRight = rightRequired(members.status, members.json);
    if (membersRight !== undefined) return render(403, RIGHT_NEEDED_WORDS.title, { kind: "right", needed: rightNeeded(membersRight, NEAR_WORDS.rightDoing, { text: NEAR_WORDS.toMap, href: mapHref }) });
    if (members.status === 403 || members.status === 404) return notFound();
    const opened = members.status === 200 ? readMembers(members.json) : undefined;
    if (opened === undefined) throw new Unreadable();

    // The form, as asked: nothing is sent unless the boundary, the tolerance and the window are each one.
    const read = boundaryField === undefined ? undefined : readBoundary(boundaryField);
    const tolerance = toleranceOf(minutesField);
    const window = windowOf(fromField, toField);
    const windowProblem = window !== null && "refused" in window ? { text: window.refused, field: windowField(fromField, toField, window.refused) } : undefined;
    const form = {
      caseId,
      boundary: boundaryField ?? "",
      minutes: minutesField ?? String(tolerance ?? ""),
      more: moreField === "1",
      from: fromField ?? "",
      to: toField ?? "",
      minutesProblem: tolerance === undefined ? NEAR_WORDS.minutesProblem : undefined,
      fromProblem: windowProblem?.field === "from" ? windowProblem.text : undefined,
      toProblem: windowProblem?.field === "to" ? windowProblem.text : undefined,
    };
    const base = { kind: "near", form, changeHref: `${mapHref}#case-map-boundary` };
    if (read === undefined || "problem" in read) return render(200, NEAR_WORDS.title, { ...base, noBoundary: true });
    const corners = new Set(read.corners.map((c) => `${c.lat},${c.lng}`)).size;
    const shown = { ...base, boundarySays: NEAR_WORDS.boundary(corners) };
    if (tolerance === undefined || windowProblem !== undefined) return render(200, NEAR_WORDS.title, shown);
    const chosen = window !== null && !("refused" in window) ? window : null;
    const more = moreField === "1";

    // 2. Who was near: asked while its read is on (`analyticsGates.ts`, `near`, on since A1); off, said as not available yet, as R47's 501 was.
    if (!readsOn("near")) return render(200, NEAR_WORDS.title, { ...shown, notYet: NEAR_WORDS.notYet });
    const near = await call({ method: "POST", path: v1("analytics", "near-incidents"), json: nearRequest(caseId, read.corners, tolerance, more, chosen) });
    if (notAvailableYet(near.status, near.json)) return render(200, NEAR_WORDS.title, { ...shown, notYet: NEAR_WORDS.notYet });
    const right = rightRequired(near.status, near.json);
    if (right !== undefined) return render(403, RIGHT_NEEDED_WORDS.title, { kind: "right", needed: rightNeeded(right, NEAR_WORDS.rightDoing, { text: NEAR_WORDS.toMap, href: mapHref }) });
    if (near.status === 403 || near.status === 404) return notFound();
    if (near.status === 409) {
      const limit = readNearLimit(near.json);
      if (limit === undefined) throw new Unreadable();
      const kind = NEAR_WORDS.capKinds[limit.capKind] ?? NEAR_WORDS.capKinds["incidents"] ?? "";
      const options = [...new Set(limit.options.map((o) => NEAR_WORDS.options[o] ?? NEAR_WORDS.otherOption))];
      return render(409, NEAR_WORDS.limitTitle, { ...shown, limit: { says: NEAR_WORDS.limit(kind, limit.wouldBe, limit.cap), options } });
    }
    if (near.status === 422) return render(422, NEAR_WORDS.title, { ...shown, refused: NEAR_WORDS.refused });
    const answer = near.status === 200 ? readNear(near.json) : undefined;
    if (answer === undefined) throw new Unreadable();

    // 3. The graph's places, only when a match is to be named by one (R37).
    let places: Place[] = [];
    if (answer.subjects.some((s) => s.matches.length > 0)) {
      const typesReply = await call({ path: v1("ontology") });
      const ontology = typesReply.status === 200 ? readOntology(typesReply.json) : undefined;
      if (ontology === undefined) throw new Unreadable();
      const { byNode, unique } = referencesOf(opened.nodes, ontology);
      if (unique.length > 0) {
        const geometries = await call({ method: "POST", path: v1("analytics", "geometries"), json: { geometry_refs: unique } });
        const records = geometries.status === 200 ? readGeometries(geometries.json, new Set(unique)) : undefined;
        if (records === undefined) throw new Unreadable();
        places = placedOf(opened.nodes, byNode, records, ontology).places;
      }
    }
    const asked = { more: more ? NEAR_WORDS.moreThanOnce : undefined, window: chosen ? NEAR_WORDS.window(chosen.from, chosen.to) : undefined };
    return render(200, NEAR_WORDS.title, { ...shown, asked, results: resultsOf(answer, opened.nodes, places, more ? MORE_THAN_ONCE : 1) });
  } catch (error) {
    if (error instanceof Ended) return render(401, NEAR_WORDS.unreadableTitle, { kind: "ended", ended: refusalWords(401, undefined, "") });
    if (error instanceof Unreadable) return unreadable();
    throw error;
  }
}

export const nearPage: PageModule = {
  id: "who-was-near",
  path: "/cases/map/near",
  methods: ["GET"],
  trees: ["govuk"],
  handler: nearGet,
};
