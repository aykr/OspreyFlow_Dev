/**
 * The map's "the graph now" mode's world (the owner's ruling R68, 4 December 2026, option (b)): batch 6's depots (`mapWorld`), with the
 * case's own read and the working set's members as the route answers them (`GET /v1/investigations/{id}/working-set/members`,
 * `services/api/app.py` "async def working_set_members(": a `Subgraph`, `{nodes, edges}` and nothing else, sorted by id), holding the
 * same items and links as the depots' saved view. Synthetic throughout (rule 9).
 *
 * The route's refusals are the case's level's (`InvestigationViewerDep`): a reader with no level on the case, and a case that does not
 * exist, are the same 404 (`investigation_not_found`); a session that has ended is a 401. It names no right, so a reader without
 * `investigate` is answered; it is the geometries read behind it that refuses them (`map-depots-no-investigate`).
 */
import { recording } from "../../kit/page.js";
import type { Answer, Recording } from "../../kit/page.js";
import { mapWorld } from "./mapWorld.js";
import type { WorldChange } from "./mapWorld.js";

export const CASE = "k-depots";
export const CASE_NAME = "Depots watch";
export const GRAPH_MAP = `/cases/map?case=${CASE}&graph=now`;
export const MEMBERS = `GET /v1/investigations/${CASE}/working-set/members`;
const VIEW = `GET /v1/investigations/${CASE}/views/k-twelve`;

/** The members answer holding what `rec`'s saved view holds, sorted by id as the route sorts. */
export function membersOf(rec: Recording): Answer {
  const view = rec.answers.find((a) => a.request === VIEW)?.body as { nodes: { id: string }[]; edges: { id: string }[] };
  const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return { request: MEMBERS, status: 200, body: { nodes: [...view.nodes].sort(byId), edges: [...view.edges].sort(byId) } };
}

/** `rec` with the case's own read and the members of its saved view added (a world from `mapWorld` has them already: C-0154, Q3). */
export function withGraphNow(rec: Recording): Recording {
  if (rec.answers.some((a) => a.request === MEMBERS)) return rec;
  const caseRead: Answer = { request: `GET /v1/investigations/${CASE}`, status: 200, body: { id: CASE, name: CASE_NAME } };
  return { about: `${rec.about ?? ""} With the working set's members (R68).`, answers: [...rec.answers, caseRead, membersOf(rec)] };
}

/** The depots in "the graph now" mode. */
export function graphMapWorld(change: WorldChange = {}): Recording {
  return withGraphNow(mapWorld(change));
}

/** The same, for a reader without `investigate` (batch 6's recording of that reader). Since R103 the working set's members read asks
 * `investigate` (ADR-112 Amendment 10), as the views read and the analytics reads do: each refuses them, as the Conduit does. */
export function graphMapWorldNoInvestigate(): Recording {
  const base = recording("map-depots-no-investigate");
  const refused = { detail: { error: "right_required", right: "investigate" } };
  const closed: Answer[] = [MEMBERS, "POST /v1/analytics/geobins", "POST /v1/analytics/histogram"].map((request) => ({ request, status: 403, body: refused }));
  const caseRead: Answer = { request: `GET /v1/investigations/${CASE}`, status: 200, body: { id: CASE, name: CASE_NAME } };
  return { about: `${base.about ?? ""} With the case's read, and the working set's members refused (R103).`, answers: [...base.answers, caseRead, ...closed] };
}

/** A recording of case `k-depots` moved to `caseId` (its requests and its case's ids), to meet another page's recording. */
export function forCase(rec: Recording, caseId: string): Recording {
  return JSON.parse(JSON.stringify(rec).replaceAll(CASE, caseId)) as Recording;
}
