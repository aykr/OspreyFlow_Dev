/**
 * "Who was near"'s world (0.7.5 batch 7, piece 4 builds piece 6's page): batch 6's depots (`mapWorld`) with two vehicles and a camera added
 * to the view, and the route's recorded answers in the shapes the "near" lane published (the shape note of 3 December, Revision 2: the
 * 200, and every refusal of its table, R47's 501 among them). Synthetic throughout (rule 9): invented vans and an invented camera.
 *
 * `openNear` opens a page with the kit against a recorded Conduit of its own that also keeps each request's BODY, so a test asserts what
 * the page asked (the kit's own recorded Conduit keeps only "METHOD /path"). It refuses a request without a bearer (401), answers the
 * sign-in's own report, and answers a request it holds no recording for with 501, naming it in `unrecorded`, as the kit's does.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Item } from "../../govuk/savedViewConduit.js";
import { openPage } from "../../kit/page.js";
import type { Answer, OpenedPage, Recording } from "../../kit/page.js";
import { nearHref } from "../../../server/views/batch7NearWords.js";
import { mapWorld } from "./mapWorld.js";
import type { WorldChange } from "./mapWorld.js";

export const CASE = "k-depots";
export const VIEW = "k-twelve";
export const NEAR = "POST /v1/analytics/near-incidents";
/** A box over the ring's east side (batch 6's MB2): Depot A, Depot B and Depot L inside. */
export const BOUNDARY = "51.42, -1.142\n51.44, -1.142\n51.44, -1.13\n51.42, -1.13";
// C-0154, Q3 (a): Who was near, and the map it is reached from, are the case's own (`graph=now`); the world's view's items are its
// working set's members (`mapWorld`).
export const NEAR_PATH = nearHref(CASE, BOUNDARY);
export const MAP_PATH = `/cases/map?case=${CASE}&graph=now`;

/** The camera, a place of the view inside the boundary; Depot A's position (from the depots' recording). */
export const CAMERA = { lat: 51.4305, lon: -1.1355 } as const;
export const DEPOT_A = { lat: 51.43025, lon: -1.13705 } as const;

export const VEHICLES: Item[] = [
  { id: "b7-v-grey", type: "Vehicle", properties: { name: "Grey van" }, marking: "OFFICIAL" },
  { id: "b7-v-white", type: "Vehicle", properties: { name: "White pickup" }, marking: "OFFICIAL" },
];
const CAMERA_ITEM: Item = { id: "b7-camera", type: "Location", properties: { name: "Perimeter camera", geometry_ref: "b7-g-camera" }, marking: "OFFICIAL" };
const VEHICLE_TYPE = { name: "Vehicle", pole_class: "object", channel: "rose", shape: "square", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null };

/** Every id the answer and the world hold, none of which may reach the page (rule 7). */
export const IDS = ["b7-v-grey", "b7-v-white", "b7-v-unseen", "b7-camera", "b7-g-camera", "b7-inc-", "b7-ev-", "k-depot-", "k-g-"];

const match = (n: number, at: { lat: number; lon: number }): Record<string, unknown> => ({
  incident_event_id: `b7-ev-${n}`,
  incident_node_id: `b7-inc-${n}`,
  incident_at: `2026-03-0${(n % 9) + 1}T07:48:00Z`,
  read_at: `2026-03-0${(n % 9) + 1}T07:44:00Z`,
  ...at,
});

/** The route's 200, in the published shape: three subjects of 434, most incidents first; one not in the view. */
export function answer200(over: Record<string, unknown> = {}): Answer {
  return {
    request: NEAR,
    status: 200,
    body: {
      state: "inferred",
      tolerance_minutes: 15,
      incidents: 262,
      total: 434,
      subjects: [
        { node_id: "b7-v-grey", incidents: 14, days: 9, matches: [match(1, CAMERA), match(2, DEPOT_A), match(3, CAMERA), match(4, { lat: 51.425, lon: -1.14 })] },
        { node_id: "b7-v-white", incidents: 6, days: 5, matches: [match(5, DEPOT_A)] },
        { node_id: "b7-v-unseen", incidents: 2, days: 2, matches: [match(6, CAMERA)] },
      ],
      ...over,
    },
  };
}

export const REFUSALS = {
  notYet: { request: NEAR, status: 501, body: { error: "not_available_yet" } },
  right: { request: NEAR, status: 403, body: { detail: { error: "right_required", right: "investigate" } } },
  notFound: { request: NEAR, status: 404, body: { detail: { error: "investigation_not_found" } } },
  limit: { request: NEAR, status: 409, body: { error: "limit_exceeded", cap_kind: "sightings", cap: 200000, would_be: 312480, options: ["narrow_the_window", "draw_a_smaller_boundary", "choose_fewer_incidents"] } },
  malformed: { request: NEAR, status: 422, body: { detail: [{ type: "value_error", loc: ["body", "boundary"], msg: "Value error, fewer than 3 different corners" }] } },
  ended: { request: NEAR, status: 401, body: { detail: "Not authenticated" } },
} satisfies Record<string, Answer>;

/** The depots, the two vehicles and the camera, with `answers` added. */
export function nearWorld(answers: Answer[], change: WorldChange = {}): Recording {
  return mapWorld({
    ...change,
    items: [...VEHICLES, CAMERA_ITEM, ...(change.items ?? [])],
    geometries: [{ geometry_ref: "b7-g-camera", lat: CAMERA.lat, lon: CAMERA.lon }, ...(change.geometries ?? [])],
    types: [VEHICLE_TYPE, ...(change.types ?? [])],
    answers: [...answers, ...(change.answers ?? [])],
  });
}

export interface Sent {
  request: string;
  body: unknown;
}

export interface NearPage {
  page: OpenedPage;
  /** Every request the page sent, with its body, in order. */
  sent: Sent[];
  unrecorded: string[];
}

const servers: { close(): Promise<void> }[] = [];

/** Closes every Conduit `openNear` opened; a test file calls it in `afterEach`. */
export async function closeNear(): Promise<void> {
  while (servers.length > 0) await servers.pop()?.close();
}

/** Opens `path` signed in, against `rec`, keeping each request's body. */
export async function openNear(path: string, rec: Recording): Promise<NearPage> {
  const sent: Sent[] = [];
  const unrecorded: string[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://recorded");
      const bare = `${req.method} ${url.pathname}`;
      const send = (status: number, body: unknown): void => {
        if (body === undefined) {
          res.writeHead(status);
          res.end();
          return;
        }
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      if (!(req.headers.authorization ?? "").startsWith("Bearer ")) return send(401, { detail: "Not authenticated" });
      if (bare === "POST /v1/session-events") return send(202, undefined);
      const text = Buffer.concat(chunks).toString("utf8");
      sent.push({ request: bare, body: text === "" ? undefined : (JSON.parse(text) as unknown) });
      const found = rec.answers.find((a) => a.request === `${bare}${url.search}`) ?? rec.answers.find((a) => a.request === bare);
      if (!found) {
        unrecorded.push(bare);
        return send(501, { detail: `no recording: ${bare}` });
      }
      send(found.status, found.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push({
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  });
  const conduitUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const page = await openPage(path, {
    recording: { answers: [] },
    app: { forward: { conduitUrl, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 } },
  });
  return { page, sent, unrecorded };
}
