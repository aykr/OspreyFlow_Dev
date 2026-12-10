/**
 * The graph map's world answers the trail's counts as the analytics route does, refusals included (rule 15; `graphMapAnswers.ts`, R231).
 * The route: a bearer it does not know is a 401; another case is the case's 404; a subject the reader cannot see is answered as one with
 * no sightings. A world that granted everything would let the page's own handling of those answers go untested.
 *
 * Which test fails if it is broken (rule 12):
 *  - a sightings read of an unknown bearer answered, or of another case answered, or of an unseen subject given a sighting -> GM1, GM2, GM3
 *  - a listed item with no sighting, so the trail's list would hide it                                                        -> GM4
 */
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { CASE } from "./liveGraphServer.js";
import { mapAnswersFor } from "./graphMapAnswers.js";
import type { ItemRow } from "./graphMapAnswers.js";

const ITEMS: ItemRow[] = [
  ["a", "Person", { family_name: "Hale", given_names: "Rowan" }],
  ["d", "Vehicle", { name: "White van" }],
];
const TOKEN = "good-token";
let server: Server | undefined;

async function ask(body: unknown, bearer: string | null = TOKEN): Promise<{ status: number; json: unknown }> {
  const answer = mapAnswersFor(ITEMS, []);
  server = createServer((req, res) => {
    if (!answer(req, res, [TOKEN])) {
      res.writeHead(404);
      res.end("{}");
    }
  });
  await new Promise<void>((done) => server?.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  const reply = await fetch(`http://127.0.0.1:${port}/v1/analytics/sightings`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(bearer === null ? {} : { authorization: `Bearer ${bearer}` }) },
    body: JSON.stringify(body),
  });
  return { status: reply.status, json: await reply.json() };
}

afterEach(async () => {
  await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
  server = undefined;
});

describe("the graph map world's sightings answer (R231)", () => {
  it("GM1: a bearer the route does not know is a 401", async () => {
    expect((await ask({ filter: { investigation_scope: CASE, node_ids: ["a"] } }, "stranger")).status).toBe(401);
    expect((await ask({ filter: { investigation_scope: CASE, node_ids: ["a"] } }, null)).status).toBe(401);
  });

  it("GM2: another case is the case's 404", async () => {
    const reply = await ask({ filter: { investigation_scope: "another-case", node_ids: ["a"] } });
    expect(reply.status).toBe(404);
    expect(reply.json).toEqual({ detail: { error: "investigation_not_found" } });
  });

  it("GM3: a subject the reader cannot see is answered as one with no sightings", async () => {
    expect(await ask({ filter: { investigation_scope: CASE, node_ids: ["hidden"] } })).toEqual({ status: 200, json: [] });
  });

  it("GM4: each of the world's items is seen once, in the route's own words", async () => {
    for (const id of ["a", "d"]) {
      const reply = await ask({ filter: { investigation_scope: CASE, node_ids: [id] } });
      expect(reply.status).toBe(200);
      expect(reply.json).toEqual([{ occurred_at: expect.any(String) as string, lat: expect.any(Number) as number, lon: expect.any(Number) as number }]);
    }
  });
});
