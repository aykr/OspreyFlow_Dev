/**
 * The trail's world (0.7.5 batch 7, piece 5): batch 6's depots (`mapWorld`) with a `Vehicle` type, two vehicles and a person added to the
 * view, two cameras placed as the case's own places, and each subject's sightings. Synthetic throughout (rule 9): invented plates in the
 * UK shape with the area code "ZZ" (R36), an invented person, invented cameras inside the test archive's box; no real person, place or
 * plate.
 *
 * `trailConduit` stands in for the Conduit for these tests. It answers from the recording as the kit's recorded Conduit does, and keeps
 * each request's body, so a test can show what a read asked. It also MODELS the two analytics routes the trail reads, in the real
 * routes' order and with their REFUSALS (rule 15: a fixture that only grants proves the page agrees with our hopes):
 *  - `POST /v1/analytics/sightings` (`sightings_route`, `services/api/app.py`): the reader's `investigate` first (403 `right_required`),
 *    then the body as `SightingRequest` reads it (a `filter` with a string `investigation_scope`, else 422), then the case's Viewer gate
 *    (a case not this world's: 404 `investigation_not_found`), then the subject's own sightings, inside the window with both ends
 *    included (`occurred_at >= valid_from AND occurred_at <= valid_to`, the adapters' own predicate), earliest first, at most
 *    `SIGHTINGS_CAP` (the adapters' `_MAX_SIGHTINGS`: cut short, as they are). A sighting the reader may not see (`Model.withheld`) is
 *    left out of every answer and nothing else changes: the adapters read the reader's access in their own `WHERE`
 *    (`packages/adapters/analytics_duckdb/adapter.py:583-590`, `self._predicate(req.filter, principal)`; ClickHouse's alike), and the route
 *    returns what they found (`services/api/app.py:13439-13465`), so a subject whose every sighting is withheld is answered `200 []`,
 *    exactly as one with none;
 *  - `POST /v1/analytics/seen-together` (the "near" lane's route, `2026-12-03_0929_near-shape.md` §2): `investigate` first (403), then
 *    **501 `{"error": "not_available_yet"}` whatever is sent** (R47, the note's Revision 2), unless the test records what it answers
 *    once A1 lands.
 * A recorded answer for either request replaces the model (a refusal, a failure, an answer that is not one).
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Item } from "../../govuk/savedViewConduit.js";
import { openPage } from "../../kit/page.js";
import type { Answer, OpenedPage, Recording } from "../../kit/page.js";
import { SIGHTINGS_CAP } from "../../../server/views/batch7TrailWords.js";
import { mapWorld } from "./mapWorld.js";
import type { WorldChange } from "./mapWorld.js";

export const CASE = "k-depots";
export const VIEW = "k-twelve";
// C-0154, Q3 (a): the case's own map (`graph=now`); the world's view's items are its working set's members (`mapWorld`).
export const MAP = `/cases/map?case=${CASE}&graph=now`;
export const SIGHTINGS = "POST /v1/analytics/sightings";
export const TOGETHER = "POST /v1/analytics/seen-together";

/** The ontology's `Vehicle` type (core ontology version 18 gives it a plate; here its shape and channel are enough). */
export const VEHICLE_TYPE = { name: "Vehicle", pole_class: "object", channel: "jade", shape: "triangle", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null };

export const VAN: Item = { id: "b7-v-van", type: "Vehicle", properties: { name: "ZZ26 VXA" }, marking: "OFFICIAL" };
// Its id sorts after the van's, so the members route (sorted by id: C-0154, Q3) lists the van, then the hatchback, as the view did.
export const HATCH: Item = { id: "b7-v-zhatch", type: "Vehicle", properties: { name: "ZZ19 KPT" }, marking: "OFFICIAL" };
export const KEEPER: Item = { id: "b7-p-keeper", type: "Person", properties: { name: "Rowan Tull" }, marking: "OFFICIAL" };

/** The cameras, as the case's own places (R34: a camera is a Location). */
export const NORTH = { lat: 51.4291, lon: -1.1502 };
export const DOCK = { lat: 51.4313, lon: -1.1461 };
/** A read at a position no place of the case stands at: named "a camera" (R37). */
export const NOWHERE = { lat: 51.4277, lon: -1.1533 };
export const CAMERAS: Item[] = [
  { id: "b7-cam-north", type: "Location", properties: { name: "North Parade camera", geometry_ref: "b7-g-north" }, marking: "OFFICIAL" },
  { id: "b7-cam-dock", type: "Location", properties: { name: "Dock Approach camera", geometry_ref: "b7-g-dock" }, marking: "OFFICIAL" },
];

/** The subjects as the page lists them: the vehicles and people on the case's graph, in the order its members route sends them, by id
 * (C-0154, Q3: `b7-p-keeper`, `b7-v-van`, `b7-v-zhatch`, then the depots' own `k-person-1`, "Night driver"). */
export const SUBJECT_NAMES = ["Rowan Tull", "ZZ26 VXA", "ZZ19 KPT", "Night driver"];
export const I_VAN = 1;
export const I_HATCH = 2;

export interface Sighting {
  occurred_at: string;
  lat: number;
  lon: number;
}
const at = (iso: string, p: { lat: number; lon: number }): Sighting => ({ occurred_at: iso, lat: p.lat, lon: p.lon });

/** Each subject's sightings, by item id: two on Sunday 8 March 2026 for the van and the hatchback, and one the next day for the van. */
export const SEEN: Record<string, Sighting[]> = {
  [VAN.id as string]: [
    at("2026-03-08T07:31:00Z", NORTH),
    at("2026-03-08T07:36:00Z", DOCK),
    at("2026-03-08T07:40:00Z", NOWHERE),
    at("2026-03-08T07:44:00Z", NORTH),
    at("2026-03-09T08:00:00Z", DOCK),
  ],
  [HATCH.id as string]: [at("2026-03-08T07:33:00Z", DOCK), at("2026-03-08T07:47:00Z", NORTH)],
};

/** The depots, with the trail's vehicles, person and cameras added to the view and the Vehicle type to the ontology. */
export function trailWorld(change: WorldChange = {}): Recording {
  const world = mapWorld({
    ...change,
    items: [VAN, HATCH, KEEPER, ...CAMERAS, ...(change.items ?? [])],
    geometries: [
      { geometry_ref: "b7-g-north", lat: NORTH.lat, lon: NORTH.lon },
      { geometry_ref: "b7-g-dock", lat: DOCK.lat, lon: DOCK.lon },
      ...(change.geometries ?? []),
    ],
    types: [VEHICLE_TYPE, ...(change.types ?? [])],
  });
  // The depots' recording answers the sightings read with `[]` (its night driver has none); here the route is modelled instead
  // (`trailConduit`), unless the test recorded an answer itself.
  if ((change.answers ?? []).some((a) => a.request === SIGHTINGS)) return world;
  return { ...world, answers: world.answers.filter((a) => a.request !== SIGHTINGS) };
}

/** The recording with one more answer (or one replaced). */
export function answering(rec: Recording, ...extra: Answer[]): Recording {
  const answers = rec.answers.filter((a) => !extra.some((e) => e.request === a.request));
  return { ...rec, answers: [...answers, ...extra] };
}

export const RIGHT_REFUSED = { detail: { error: "right_required", right: "investigate" } };
export const CASE_NOT_FOUND = { detail: { error: "investigation_not_found" } };
export const NOT_YET = { error: "not_available_yet" };

export interface Seen {
  request: string;
  body: unknown;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The modelled sightings route (see the header). */
function sightingsOf(body: unknown, seen: Record<string, Sighting[]>): { status: number; body: unknown } {
  if (!isObject(body) || !isObject(body["filter"]) || typeof body["filter"]["investigation_scope"] !== "string") return { status: 422, body: { detail: [{ type: "missing", loc: ["body", "filter"] }] } };
  const filter = body["filter"];
  if (filter["investigation_scope"] !== CASE) return { status: 404, body: CASE_NOT_FOUND };
  const ids = Array.isArray(filter["node_ids"]) ? (filter["node_ids"] as string[]) : [];
  const window = isObject(filter["window"]) ? filter["window"] : undefined;
  const from = window && typeof window["valid_from"] === "string" ? Date.parse(window["valid_from"]) : -Infinity;
  const to = window && typeof window["valid_to"] === "string" ? Date.parse(window["valid_to"]) : Infinity;
  const rows = ids
    .flatMap((id) => seen[id] ?? [])
    .filter((s) => Date.parse(s.occurred_at) >= from && Date.parse(s.occurred_at) <= to)
    .sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at));
  return { status: 200, body: rows.slice(0, SIGHTINGS_CAP) };
}

export interface TrailConduit {
  url: string;
  seen: Seen[];
  unrecorded: string[];
  /** The most sightings reads that were in flight at once. */
  mostAtOnce: () => number;
  close(): Promise<void>;
}

/** How the modelled sightings route behaves beyond its recording. */
export interface Model {
  /** Sightings the reader may not see: left out of every answer, as the adapters leave them out (see the header). */
  withheld?: readonly Sighting[];
  /** Each sightings read waits this long before it is answered, so reads overlap. */
  delayMs?: number;
  /** Subjects (item ids) whose read is never answered: the Conduit gone quiet. */
  hang?: readonly string[];
  /** Subjects (item ids) whose read fails with a 500. */
  fail?: readonly string[];
}

export async function trailConduit(rec: Recording, seen: Record<string, Sighting[]>, rights: string[] = ["investigate", "run_pipelines"], model: Model = {}): Promise<TrailConduit> {
  const log: Seen[] = [];
  const unrecorded: string[] = [];
  const visible: Record<string, Sighting[]> = Object.fromEntries(Object.entries(seen).map(([id, rows]) => [id, rows.filter((r) => !(model.withheld ?? []).includes(r))]));
  let inFlight = 0;
  let most = 0;
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://recorded");
      const bare = `${req.method} ${url.pathname}`;
      const withQuery = `${bare}${url.search}`;
      const send = (status: number, body: unknown): void => {
        if (body === undefined) {
          res.writeHead(status);
          res.end();
          return;
        }
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      const auth = req.headers.authorization;
      if (typeof auth !== "string" || !auth.startsWith("Bearer ")) return send(401, { detail: "Not authenticated" });
      if (bare === "POST /v1/session-events") return send(202, undefined);
      const text = Buffer.concat(chunks).toString("utf8");
      let body: unknown;
      try {
        body = text === "" ? undefined : (JSON.parse(text) as unknown);
      } catch {
        body = text;
      }
      log.push({ request: bare, body });
      const answer = rec.answers.find((a) => a.request === withQuery) ?? rec.answers.find((a) => a.request === bare);
      if (answer) return send(answer.status, answer.body);
      if (bare === SIGHTINGS || bare === TOGETHER) {
        if (!rights.includes("investigate")) return send(403, RIGHT_REFUSED);
        if (bare === TOGETHER) return send(501, NOT_YET);
        const filter = isObject(body) && isObject(body["filter"]) ? body["filter"] : {};
        const ids = Array.isArray(filter["node_ids"]) ? (filter["node_ids"] as string[]) : [];
        if (ids.some((id) => (model.hang ?? []).includes(id))) return;
        if (ids.some((id) => (model.fail ?? []).includes(id))) return send(500, { detail: "Internal Server Error" });
        const out = sightingsOf(body, visible);
        inFlight += 1;
        most = Math.max(most, inFlight);
        setTimeout(() => {
          inFlight -= 1;
          send(out.status, out.body);
        }, model.delayMs ?? 0);
        return;
      }
      unrecorded.push(withQuery);
      send(501, { detail: `no recording: ${withQuery}` });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    seen: log,
    unrecorded,
    mostAtOnce: () => most,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

export interface TrailPage extends OpenedPage {
  /** Every request the page made of the Conduit, with its body. */
  asked: Seen[];
  /** The analytics reads among them (the geometries' left out). */
  reads: Seen[];
  /** The most sightings reads in flight at once while the page was made. */
  mostAtOnce: number;
}

const opened: TrailConduit[] = [];

/** Closes the trail Conduits this file opened; call it in `afterEach` beside the kit's `closeAll`. */
export async function closeTrail(): Promise<void> {
  while (opened.length > 0) await opened.pop()?.close();
}

/** Opens `path` signed in, against the trail's Conduit over `rec`; fails naming any request nobody recorded. */
export async function openTrail(path: string, rec: Recording = trailWorld(), seen: Record<string, Sighting[]> = SEEN, rights?: string[], model?: Model): Promise<TrailPage> {
  const conduit = await trailConduit(rec, seen, rights, model);
  opened.push(conduit);
  const forward = { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 };
  const page = await openPage(path, { recording: rec, app: { forward } });
  if (conduit.unrecorded.length > 0) throw new Error(`${path} made request(s) with no recording: ${conduit.unrecorded.join(", ")}`);
  return withReads(page, conduit);
}

/** The page after a scripts-off step (`submit`, `follow`), with the requests that step made. */
export function withReads(page: OpenedPage, conduit?: TrailConduit): TrailPage {
  const c = conduit ?? opened[opened.length - 1];
  const asked = c ? c.seen.splice(0) : [];
  return { ...page, asked, reads: asked.filter((s) => s.request === SIGHTINGS || s.request === TOGETHER), mostAtOnce: c ? c.mostAtOnce() : 0 };
}

/** The vehicles and people on the world's graph, by item id: each read once, with no window, for the trail's list (R231). */
export const COUNTED = [KEEPER.id, VAN.id, HATCH.id, "k-person-1"] as string[];

/**
 * The reads a page made after the list's counts (R231). The counts come first, one read a subject with no window, each subject once and
 * in no set order (they run side by side); this fails if they did not, and gives back what the page read after them.
 */
export function afterCounts(page: { reads: Seen[] }, counted: readonly string[] = COUNTED): Seen[] {
  const first = page.reads.slice(0, counted.length);
  const ids = first.map((r) => {
    const filter = isObject(r.body) && isObject(r.body["filter"]) ? r.body["filter"] : {};
    const nodes = filter["node_ids"];
    if (r.request !== SIGHTINGS || filter["investigation_scope"] !== CASE || "window" in filter || !Array.isArray(nodes) || nodes.length !== 1) {
      throw new Error(`not a count read: ${JSON.stringify(r)}`);
    }
    return String(nodes[0]);
  });
  if (JSON.stringify([...ids].sort()) !== JSON.stringify([...counted].sort())) throw new Error(`the counts read ${ids.join(", ")}, not ${counted.join(", ")}`);
  return page.reads.slice(counted.length);
}

/** A path with the trail's fields added. */
export function trailPath(fields: Record<string, string | string[]>, base = MAP): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) for (const one of Array.isArray(v) ? v : [v]) q.append(k, one);
  return `${base}&${q.toString()}`;
}
