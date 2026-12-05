/**
 * The case map's marking strip (0.7.5 group 4, point f, found beside it: the preview's map of the PID case, like its graph, said the
 * floor PUBLIC above OFFICIAL items). ADR-115 decision 2: inside a case the strip is the higher of the floor and the highest marking on
 * screen. The map draws the items of what it opened (a saved view, or the graph's working set as the person may see it, R68), so their
 * nodes' and links' classifications go to the strip, as the graph's do (`markingsDrawn`).
 *
 * Which test fails if it is broken (rule 12):
 *  - a view's map, or the graph's map, saying the floor above higher-marked items                    -> MK1
 *  - a marking taken from anything but what the person was sent (rule 3)                              -> MK2
 *  - past the cap, or on a failed read, the floor (the owner, 5 December: never the floor)            -> MK3a, MK3b
 *  - the person read on the 404 page of a case the reader may not open (rule 4)                       -> MK3c
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import type { Answer, Recording } from "../kit/page.js";
import { switchReads } from "../support/analyticsSeam.js";
import { GRAPH_MAP, MEMBERS, graphMapWorld } from "./support/graphMapWorld.js";
import { MAP, mapWorld } from "./support/mapWorld.js";

afterEach(async () => {
  switchReads({});
  await closeAll();
});

const SCHEME: Answer = { request: "GET /v1/handling-scheme", status: 200, body: { name: "synthetic", classification: ["PUBLIC", "OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] } };
const FLOOR = { app: { frame: { phase: "none" as const, serviceName: "OspreyFlow", marking: "PUBLIC" } } };
/** The owner's answer of 5 December (10:37): past the cap, or when the read fails, the strip is never the floor. */
const OVER_CAP = { status: 409, body: { error: "limit_exceeded", cap_kind: "nodes", cap: 2000, would_be: 2400, options: ["save_as_view", "filter", "promote_to_batch"] } };
const VIEW = "GET /v1/investigations/k-depots/views/k-twelve";
const ME = (clearance: string): Answer => ({ request: "GET /v1/me", status: 200, body: { id: "sub-kit-map", clearance, org_unit: "supply-unit", roles: [], receivable_handling_codes: [] } });
const strip = (html: string): string => (new JSDOM(html).window.document.querySelector(".classification-strip")?.textContent ?? "").trim();
const withScheme = (rec: Recording, ...extra: Answer[]): Recording => {
  const replaced = [SCHEME, ...extra].map((a) => a.request);
  return { ...rec, answers: [...rec.answers.filter((a) => !replaced.includes(a.request)), SCHEME, ...extra] };
};

describe("the case map's marking strip", () => {
  it("MK1: a view's map and the graph's map of OFFICIAL items under a PUBLIC floor say OFFICIAL", async () => {
    const viewMap = await openPage(MAP, { recording: withScheme(mapWorld()), ...FLOOR });
    expect(viewMap.status).toBe(200);
    expect(strip(viewMap.html)).toBe("OFFICIAL");
    const graphMap = await openPage(GRAPH_MAP, { recording: withScheme(graphMapWorld()), ...FLOOR });
    expect(graphMap.status).toBe(200);
    expect(strip(graphMap.html)).toBe("OFFICIAL");
  }, 30_000);

  it("MK2: access control: the strip follows the members the person was sent, so one item marked SECRET in the answer says SECRET and none says the floor", async () => {
    const world = graphMapWorld();
    const members = world.answers.find((a) => a.request === MEMBERS) as Answer;
    const body = members.body as { nodes: { handling: { classification: string } }[]; edges: { handling: { classification: string } }[] };
    const raised = JSON.parse(JSON.stringify(body)) as typeof body;
    (raised.nodes[0] as { handling: { classification: string } }).handling.classification = "SECRET";
    const secret = await openPage(GRAPH_MAP, { recording: withScheme(world, { ...members, body: raised }), ...FLOOR });
    expect(strip(secret.html)).toBe("SECRET");
    const none = await openPage(GRAPH_MAP, { recording: withScheme(world, { ...members, body: { nodes: [], edges: [] } }), ...FLOOR });
    expect(strip(none.html)).toBe("PUBLIC");
  }, 30_000);

  it("MK3a: past the cap (the too-large page, 409), the graph's map and a view's map say the person's clearance, never the floor", async () => {
    const graphMap = await openPage(GRAPH_MAP, { recording: withScheme(graphMapWorld(), { ...OVER_CAP, request: MEMBERS }, ME("OFFICIAL-SENSITIVE")), ...FLOOR });
    expect(graphMap.status).toBe(409);
    expect(strip(graphMap.html)).toBe("OFFICIAL-SENSITIVE");
    const viewMap = await openPage(MAP, { recording: withScheme(mapWorld(), { ...OVER_CAP, request: VIEW }, ME("OFFICIAL-SENSITIVE")), ...FLOOR });
    expect(viewMap.status).toBe(409);
    expect(strip(viewMap.html)).toBe("OFFICIAL-SENSITIVE");
  }, 30_000);

  it("MK3b: a failed read (the could-not-be-read page, 502) says the person's clearance; with their record unreadable too, the scheme's highest", async () => {
    const failed = { request: MEMBERS, status: 502, body: { detail: "unavailable" } };
    const page = await openPage(GRAPH_MAP, { recording: withScheme(graphMapWorld(), failed, ME("OFFICIAL-SENSITIVE")), ...FLOOR });
    expect(page.status).toBe(502);
    expect(strip(page.html)).toBe("OFFICIAL-SENSITIVE");
    const noMe = await openPage(GRAPH_MAP, { recording: withScheme(graphMapWorld(), failed, { request: "GET /v1/me", status: 502, body: {} }), ...FLOOR });
    expect(strip(noMe.html)).toBe("SECRET");
    const capNoMe = await openPage(GRAPH_MAP, { recording: withScheme(graphMapWorld(), { ...OVER_CAP, request: MEMBERS }, { request: "GET /v1/me", status: 502, body: {} }), ...FLOOR });
    expect(strip(capNoMe.html)).toBe("SECRET");
  }, 30_000);

  it("MK3c: access control: a case the reader may not open is the 404 page: the floor, with no read of the person", async () => {
    const refused = { request: "GET /v1/investigations/k-depots", status: 404, body: { detail: "investigation_not_found" } };
    const page = await openPage(GRAPH_MAP, { recording: withScheme(graphMapWorld(), refused, ME("SECRET")), ...FLOOR });
    expect(page.status).toBe(404);
    expect(strip(page.html)).toBe("PUBLIC");
    expect(page.calls).not.toContain("GET /v1/me");
  }, 30_000);
});
