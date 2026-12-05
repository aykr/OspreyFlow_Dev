/**
 * The case graph's marking strip (0.7.5 group 4, the owner's point f: "fix the PUBLIC marking on the case graph"). On the preview the
 * PID case's graph drew OFFICIAL items under a strip reading PUBLIC, the deployment's floor: the page never handed the strip what it
 * draws. ADR-115 decision 2: "inside a case the strip shows the higher of that and the highest marking on screen". What the graph draws
 * for the person is the working set as they may see it, `GET …/working-set/members` (R68, R69 option (b): the stream's own projection,
 * its access test at the route), so the page reads it as the person and hands its nodes' and links' classifications to the strip.
 *
 * Which test fails if it is broken (rule 12):
 *  - the strip the floor alone above a graph holding a higher-marked item                                         -> GK1
 *  - a link's marking left out (a link is on screen as much as a node)                                            -> GK1
 *  - a marking taken from anything but what the person is sent (rule 3): the members answer is the reader's own   -> GK2
 *  - a members read past the cap (409) or that fails drawn as anything but the floor, or the page refused for it  -> GK3
 *  - an empty graph not the floor                                                                                 -> GK3
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer, Recording } from "../kit/page.js";

afterEach(closeAll);

const CASE = "c-harbour";
const MEMBERS = `GET /v1/investigations/${CASE}/working-set/members`;
const SCHEME: Answer = { request: "GET /v1/handling-scheme", status: 200, body: { name: "synthetic", classification: ["PUBLIC", "OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] } };
const FLOOR = { app: { frame: { phase: "none" as const, serviceName: "OspreyFlow", marking: "PUBLIC" } } };

const handling = (classification: string) => ({ classification, handling_code: "P", originator: "u", owning_unit: "u" });
const node = (id: string, classification: string) => ({ id, type: "Person", properties: { family_name: id }, handling: handling(classification) });
const edge = (id: string, source: string, target: string, classification: string) => ({ id, type: "ASSOCIATE_OF", source, target, handling: handling(classification) });

/** The graph recording, with this scheme and this members answer in place of any recorded. */
function world(members: Answer): Recording {
  const base = recording("graph");
  const replaced = [SCHEME.request, MEMBERS];
  return { ...base, answers: [...base.answers.filter((a) => !replaced.includes(a.request)), SCHEME, members] };
}

const strip = (html: string): string => (new JSDOM(html).window.document.querySelector(".classification-strip")?.textContent ?? "").trim();

describe("the case graph's marking strip", () => {
  it("GK1: OFFICIAL items under a PUBLIC floor say OFFICIAL; a link marked higher than its ends says its own", async () => {
    const nodes = { request: MEMBERS, status: 200, body: { nodes: [node("a", "PUBLIC"), node("b", "OFFICIAL")], edges: [] } };
    const page = await openPage(`/cases/graph?case=${CASE}`, { recording: world(nodes), ...FLOOR });
    expect(page.status).toBe(200);
    expect(page.calls).toContain(MEMBERS);
    expect(strip(page.html)).toBe("OFFICIAL");
    const linked = { request: MEMBERS, status: 200, body: { nodes: [node("a", "PUBLIC"), node("b", "OFFICIAL")], edges: [edge("ab", "a", "b", "OFFICIAL-SENSITIVE")] } };
    expect(strip((await openPage(`/cases/graph?case=${CASE}`, { recording: world(linked), ...FLOOR })).html)).toBe("OFFICIAL-SENSITIVE");
  }, 30_000);

  it("GK2: access control: the strip is the highest of what the person is sent, so a SECRET item the members read leaves out moves nothing", async () => {
    // The members route answers the reader's own projection (its route test: `test_working_set_members_route.py`); what it leaves out
    // the page never sees. The same graph with and without a SECRET item the reader was not sent: the strip follows the answer alone.
    const sent = { request: MEMBERS, status: 200, body: { nodes: [node("b", "OFFICIAL")], edges: [] } };
    const cleared = { request: MEMBERS, status: 200, body: { nodes: [node("b", "OFFICIAL"), node("s", "SECRET")], edges: [] } };
    expect(strip((await openPage(`/cases/graph?case=${CASE}`, { recording: world(sent), ...FLOOR })).html)).toBe("OFFICIAL");
    expect(strip((await openPage(`/cases/graph?case=${CASE}`, { recording: world(cleared), ...FLOOR })).html)).toBe("SECRET");
  }, 30_000);

  it("GK3: an empty graph, a graph past the cap (409) and a failed read are the floor, and the page is still drawn", async () => {
    const empty = { request: MEMBERS, status: 200, body: { nodes: [], edges: [] } };
    const overCap = { request: MEMBERS, status: 409, body: { error: "limit_exceeded", cap_kind: "nodes", cap: 2000, would_be: 2400, options: ["save_as_view", "filter", "promote_to_batch"] } };
    const failed = { request: MEMBERS, status: 502, body: { detail: "unavailable" } };
    for (const members of [empty, overCap, failed]) {
      const page = await openPage(`/cases/graph?case=${CASE}`, { recording: world(members), ...FLOOR });
      expect(page.status).toBe(200);
      expect(strip(page.html)).toBe("PUBLIC");
    }
  }, 30_000);
});
