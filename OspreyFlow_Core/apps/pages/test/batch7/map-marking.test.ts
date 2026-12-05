/**
 * The case map's marking strip (0.7.5 group 4, point f, found beside it: the preview's map of the PID case, like its graph, said the
 * floor PUBLIC above OFFICIAL items). ADR-115 decision 2: inside a case the strip is the higher of the floor and the highest marking on
 * screen. The map draws the items of what it opened (a saved view, or the graph's working set as the person may see it, R68), so their
 * nodes' and links' classifications go to the strip, as the graph's do (`markingsDrawn`).
 *
 * Which test fails if it is broken (rule 12):
 *  - a view's map, or the graph's map, saying the floor above higher-marked items                    -> MK1
 *  - a marking taken from anything but what the person was sent (rule 3)                              -> MK2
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
});
