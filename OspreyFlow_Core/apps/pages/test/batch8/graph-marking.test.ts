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
 *  - an empty graph not the floor, or read as unread                                                              -> GK3a
 *  - a members read past the cap (409) or that fails drawn as the floor (the owner, 5 December: never the floor),
 *    not the person's clearance, or the page refused for it                                                      -> GK3b
 *  - unread with the person's record unreadable too: not the scheme's highest                                     -> GK3c
 *  - the person's clearance taken below the floor                                                                 -> GK3d
 *  - the person read on the 404 page of a case the reader may not open (rule 4)                                   -> GK3e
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

/** The owner's answer of 5 December (10:37): past the cap, or when the read fails, the strip is never the floor. */
const OVER_CAP: Answer = { request: MEMBERS, status: 409, body: { error: "limit_exceeded", cap_kind: "nodes", cap: 2000, would_be: 2400, options: ["save_as_view", "filter", "promote_to_batch"] } };
const FAILED: Answer = { request: MEMBERS, status: 502, body: { detail: "unavailable" } };
const ME = (clearance: string): Answer => ({ request: "GET /v1/me", status: 200, body: { id: "sub-kit-graph", clearance, org_unit: "unit-1", roles: [], receivable_handling_codes: [] } });
const withMe = (rec: Recording, me: Answer): Recording => ({ ...rec, answers: [...rec.answers.filter((a) => a.request !== me.request), me] });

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

  it("GK3a: an empty graph is read, not unread: the floor, and no read of the person", async () => {
    const empty = { request: MEMBERS, status: 200, body: { nodes: [], edges: [] } };
    const page = await openPage(`/cases/graph?case=${CASE}`, { recording: withMe(world(empty), ME("OFFICIAL-SENSITIVE")), ...FLOOR });
    expect(page.status).toBe(200);
    expect(strip(page.html)).toBe("PUBLIC");
    expect(page.calls).not.toContain("GET /v1/me");
  }, 30_000);

  it("GK3b: past the cap (409) and on a failed read the graph's items are unread: never the floor, the person's clearance", async () => {
    for (const members of [OVER_CAP, FAILED]) {
      const page = await openPage(`/cases/graph?case=${CASE}`, { recording: withMe(world(members), ME("OFFICIAL-SENSITIVE")), ...FLOOR });
      expect(page.status).toBe(200);
      expect(strip(page.html)).toBe("OFFICIAL-SENSITIVE");
      expect(page.calls.filter((c) => c === "GET /v1/me")).toHaveLength(1);
    }
  }, 30_000);

  it("GK3c: unread, with the person's own record unreadable too: the scheme's highest", async () => {
    for (const members of [OVER_CAP, FAILED]) {
      const page = await openPage(`/cases/graph?case=${CASE}`, { recording: withMe(world(members), { request: "GET /v1/me", status: 502, body: { detail: "unavailable" } }), ...FLOOR });
      expect(strip(page.html)).toBe("SECRET");
    }
  }, 30_000);

  it("GK3d: unread, with a clearance below the floor: never below the floor", async () => {
    const lowFloor = { app: { frame: { ...FLOOR.app.frame, marking: "OFFICIAL" } } };
    const page = await openPage(`/cases/graph?case=${CASE}`, { recording: withMe(world(FAILED), ME("PUBLIC")), ...lowFloor });
    expect(strip(page.html)).toBe("OFFICIAL");
  }, 30_000);

  it("GK3e: access control: a case the reader may not open is the 404 page: the floor, with no read of the person", async () => {
    const base = world(FAILED);
    const refused = { ...base, answers: [...base.answers.filter((a) => a.request !== `GET /v1/investigations/${CASE}`), { request: `GET /v1/investigations/${CASE}`, status: 404, body: { detail: "investigation_not_found" } }] };
    const page = await openPage(`/cases/graph?case=${CASE}`, { recording: withMe(refused, ME("SECRET")), ...FLOOR });
    expect(page.status).toBe(404);
    expect(strip(page.html)).toBe("PUBLIC");
    expect(page.calls).not.toContain("GET /v1/me");
  }, 30_000);
});
