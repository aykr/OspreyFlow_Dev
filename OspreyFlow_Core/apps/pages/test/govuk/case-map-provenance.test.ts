// FC4 on the map (the conductor's rulings C-2135, C-2237b and C-0057): a place's Provenance. The map's data block carries no node id
// (DR2, RK3), so a place's panel links to `/cases/map/provenance?case=…&view=…&item=<check>`: the map's own fields and a check of the
// place's item that is not its id (an HMAC under a key the pages server derives from its session secret; the review of C-2237b, M1),
// and no index (C-0057: an index would let a reader count the items hidden before a place, M1-R). That GET reads the view again as the
// reader, places its nodes exactly as the map does (`placedOf`), finds the one whose check matches, and answers with a 303 to its
// Provenance page; none matching is the map's 404.
//
// A link is drawn and followed by the same app here, as a reader's browser does: the check is the app's own. A second reader is the
// same app and session with the Conduit answering as that reader (the recorded Conduit reads its answers at each request).
//
// Which test fails if it is broken (rule 12):
//  - the address not resolved to the place's own item, or by any read other than the map's own (view, ontology, geometries)    -> MPV1
//  - the dates the map keeps refused, or changing which item a place is                                                          -> MPV2
//  - a view or item the reader can't see, or that is not there, said differently from the map's own 404 (rule 3: hidden and
//    missing byte for byte alike)                                                                                                -> MPV3
//  - a malformed or incomplete address (the check missing or malformed, an index given) asking anything, or answered other than
//    the one 404                                                                                                                 -> MPV4
//  - the right the view's read refuses for said as "not found" (REQ-044)                                                         -> MPV5
//  - a place's panel, the server's or the module's, without its Provenance address, or that address opening another place's
//    item (a boundary showing only the places inside renumbers them); a node id put in the data block                           -> MPV6
//  - the graph's map (`graph=now`, R68) not resolved by its own reads, or its right not said; its case read naming a right where
//    the map gives its 404 (the review's S1)                                                                                     -> MPV7
//  - a place's link opening another item once the view or the working set changed, rather than its own (or the 404, once gone)  -> MPV8
//  - the address telling a reader how many items they cannot see come before a place (an index in it, or a resolution by
//    position: C-0057, M1-R)                                                                                                     -> MPV9
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import request from "supertest";
import type { Response } from "supertest";

import { closeAll, openPage } from "../kit/page.js";
import type { Answer, OpenedPage, Recording } from "../kit/page.js";
import { nodeOf } from "./savedViewConduit.js";
import { recordOf } from "./caseMapConduit.js";
import { MAP, mapWorld } from "../batch7/support/mapWorld.js";
import { GRAPH_MAP, MEMBERS, graphMapWorld, graphMapWorldNoInvestigate } from "../batch7/support/graphMapWorld.js";

afterEach(closeAll);

// C-0154, Q3 (a): a place's Provenance reads the case's own map's source, the case and its working set's members, never a view's. `VIEW`
// keeps its name for the plants below: each changes what the map read, now the members answer.
const VIEW = "GET /v1/investigations/k-depots/working-set/members";
const GEOMETRIES = "POST /v1/analytics/geometries";
const READS = ["GET /v1/investigations/k-depots", VIEW, "GET /v1/ontology", GEOMETRIES];
/** A check of the right shape that no app drew: a check for nothing. */
const SHAPED = "A".repeat(43);
const BASE = "/cases/map/provenance?case=k-depots&graph=now";
const AT = (more = ""): string => `${BASE}${more}`;
/** A page byte for byte but for its script nonce and its session's anti-forgery token (each page here is opened by a session of its own). */
const withoutNonce = (html: string): string =>
  html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=")[^"]*"/g, '$1T"').replace(/(name="_csrf" value=")[^"]*"/g, '$1T"');
const requested = (calls: readonly string[]): string[] => calls.map((c) => c.split("?")[0] as string).map((c) => c.replace(/ \{.*$/, ""));
const textOf = (html: string): string => (new JSDOM(html).window.document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();

function answering(change: Answer): Recording {
  return mapWorld({ answers: [change] });
}
/** Replaces the recording's answer to `req`, in place: the recorded Conduit reads its answers at each request. */
function answerNow(rec: Recording, req: string, change: (body: unknown) => unknown, status?: number): void {
  const at = rec.answers.findIndex((a) => a.request === req);
  const was = rec.answers[at] as Answer;
  rec.answers[at] = { request: req, status: status ?? was.status, body: change(structuredClone(was.body)) };
}
/** The map's own 404: a view that is not there. */
async function mapsOwn404(): Promise<string> {
  const page = await openPage("/cases/map?case=k-depots&view=k-nowhere", { recording: answering({ request: "GET /v1/investigations/k-depots/views/k-nowhere", status: 404, body: { error: "view_not_found" } }) });
  expect(page.status).toBe(404);
  return withoutNonce(page.html);
}
const dataOf = (html: string): Record<string, unknown> => {
  const block = new JSDOM(html).window.document.querySelector("script#page-data");
  return JSON.parse(block?.textContent ?? "{}") as Record<string, unknown>;
};
/** Each place's Provenance address, as the map drew it. */
const addresses = (page: OpenedPage): (string | undefined)[] => (dataOf(page.html)["respond"] as { places: { provenance?: string }[] }).places.map((p) => p.provenance);
const names = (page: OpenedPage): (string | undefined)[] => Array.from(new JSDOM(page.html).window.document.querySelectorAll("#case-map-places a[data-place]")).map((a) => a.textContent?.trim());
/** Follows an address drawn by `page`, in the same app and session, as the reader's browser would; the calls it made. */
async function follow(page: OpenedPage, href: string): Promise<{ res: Response; calls: string[] }> {
  page.conduit.calls.splice(0);
  const res = await request(page.app).get(href).set("Cookie", page.cookie);
  return { res, calls: [...page.conduit.calls] };
}
const located = (id: string): { item: Record<string, unknown>; geometry: unknown } => ({
  item: nodeOf({ id, type: "Location", properties: { name: "A new depot", geometry_ref: `${id}-g` }, marking: "OFFICIAL" } as never, "supply-unit"),
  geometry: recordOf({ geometry_ref: `${id}-g`, marking: "OFFICIAL", lat: 51.44, lon: -1.15 } as never, "supply-unit"),
});
/** A located item, `id`, put on the view (and its geometry answered) before position `at` of the view's nodes. */
function locatedBefore(rec: Recording, at: number, id: string): void {
  const { item, geometry } = located(id);
  answerNow(rec, VIEW, (body) => {
    const view = body as { nodes: unknown[] };
    view.nodes.splice(at, 0, item);
    return view;
  });
  answerNow(rec, GEOMETRIES, (body) => [...(body as unknown[]), geometry]);
}
/** The view without item `id`, as a reader who cannot see it is sent it (the Conduit leaves it out; rule 3), and so the geometries
 * without its place's reference, which the map then never asks for (`geometryRef`). */
function without(rec: Recording, id: string, geometryRef: string): void {
  answerNow(rec, VIEW, (body) => {
    const view = body as { nodes: { id: string }[] };
    view.nodes = view.nodes.filter((n) => n.id !== id);
    return view;
  });
  answerNow(rec, GEOMETRIES, (body) => (body as { geometry_ref: string }[]).filter((g) => g.geometry_ref !== geometryRef));
}

describe("a place's Provenance on the case map (FC4; C-2135, C-2237b, C-0057)", () => {
  it("MPV1: a place's address is a 303 to its own item's Provenance page, read as the map reads it", async () => {
    const map = await openPage(MAP, { recording: mapWorld() });
    const drawn = addresses(map);
    // The places come in the members route's id order (C-0154, Q3): k-depot-0, -1, -10, -11, -2 … -9.
    for (const [place, node] of [
      [0, "k-depot-0"],
      [1, "k-depot-1"],
      [3, "k-depot-11"],
      [11, "k-depot-9"],
    ] as const) {
      const href = drawn[place] as string;
      expect(href, String(place)).toMatch(/^\/cases\/map\/provenance\?case=k-depots&graph=now&item=[A-Za-z0-9_-]{43}$/);
      const { res, calls } = await follow(map, href);
      expect(res.status, String(place)).toBe(303);
      expect(res.headers["location"], String(place)).toBe(`/cases/provenance?case=k-depots&node=${node}`);
      expect(requested(calls), String(place)).toEqual(READS);
    }
  });

  it("MPV2: the dates the map keeps are kept and change nothing of which item a place is", async () => {
    const map = await openPage(`${MAP}&from=2026-03-01&to=2026-03-31`, { recording: mapWorld() });
    const href = addresses(map)[4] as string;
    expect(href).toMatch(/&from=2026-03-01&to=2026-03-31&item=[A-Za-z0-9_-]{43}$/);
    const { res } = await follow(map, href);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-2");
  });

  it("MPV3: a view or item the reader can't see, or that is not there, is the map's own 404, byte for byte alike", async () => {
    const own = await mapsOwn404();
    const refusals: [string, Answer][] = [
      // The members route's own refusals (the review of 6c53ba38c, S1): the case's gate, whatever the reason (no case, another unit's,
      // a level taken away since the map was drawn), is its 404 handler's body; it never says a view is not there.
      ["a case the reader can no longer open", { request: VIEW, status: 404, body: { error: "investigation_not_found" } }],
    ];
    for (const [what, refusal] of refusals) {
      const rec = mapWorld();
      const map = await openPage(MAP, { recording: rec });
      answerNow(rec, VIEW, () => refusal.body, refusal.status);
      const { res } = await follow(map, addresses(map)[1] as string);
      expect(res.status, what).toBe(404);
      expect(withoutNonce(res.text), what).toBe(own);
    }
    // A check for nothing on the map.
    const rec = mapWorld();
    const map = await openPage(MAP, { recording: rec });
    const nothing = await follow(map, AT(`&item=${SHAPED}`));
    expect(nothing.res.status).toBe(404);
    expect(withoutNonce(nothing.res.text)).toBe(own);
    // The last place's geometry no longer read by the reader since the map was drawn: its item is no place now.
    const last = addresses(map)[addresses(map).length - 1] as string;
    answerNow(rec, GEOMETRIES, (body) => (body as unknown[]).filter((g) => (g as { geometry_ref: string }).geometry_ref !== "k-g-9"));
    const fewer = await follow(map, last);
    expect(fewer.res.status).toBe(404);
    expect(withoutNonce(fewer.res.text)).toBe(own);
  });

  it("MPV4: a malformed or incomplete address is the same 404, and nothing is asked", async () => {
    const own = await mapsOwn404();
    const item = `&item=${SHAPED}`;
    for (const path of [
      AT(),
      AT("&item="),
      AT(`&item=${"A".repeat(42)}`),
      AT(`&item=${"A".repeat(42)}=`),
      AT(`&item=${"A".repeat(44)}`),
      AT(`${item}${item}`),
      AT(`${item}&place=1`),
      AT(`${item}&node=k-depot-1`),
      AT(`${item}&graph=now`),
      `/cases/map/provenance?graph=now${item}`,
      `/cases/map/provenance?case=k-depots${item}`,
      `/cases/map/provenance?case=..&graph=now${item}`,
    ]) {
      const page = await openPage(path, { recording: { answers: [] } });
      expect(page.status, path).toBe(404);
      expect(page.calls, path).toEqual([]);
      expect(withoutNonce(page.html), path).toBe(own);
    }
  });

  it("MPV5: the right the view's read refuses for is said, a 403, never Page not found", async () => {
    const rec = mapWorld();
    const map = await openPage(MAP, { recording: rec });
    answerNow(rec, VIEW, () => ({ detail: { error: "right_required", right: "investigate" } }), 403);
    const { res } = await follow(map, addresses(map)[1] as string);
    expect(res.status).toBe(403);
    expect(textOf(res.text)).toContain("investigate cases");
    expect(textOf(res.text)).not.toContain("Page not found");
  });

  it("MPV6: each place's panel, the server's and the module's, offers Provenance for its own item; no node id in the data block", async () => {
    const chosen = await openPage(`${MAP}&place=4`, { recording: mapWorld() });
    const link = Array.from(new JSDOM(chosen.html).window.document.querySelectorAll("#case-map-detail a")).find((a) => a.textContent?.trim() === "Provenance");
    const drawn = addresses(chosen);
    expect(link?.getAttribute("href")).toBe(drawn[4]);
    expect(drawn.every((h) => h?.startsWith(`${BASE}&item=`))).toBe(true);
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(chosen.html).not.toMatch(/k-depot-\d/);
    // With only the places inside a boundary shown, the places are renumbered on the page; each Provenance still opens its own item.
    // Around depots B and C alone (the ring's 30 and 60 degree places; depot A and the night driver, at depot A, are outside).
    const boundary = "51.432,-1.145;51.437,-1.145;51.437,-1.135;51.432,-1.135";
    const inside = await openPage(`${MAP}&boundary=${encodeURIComponent(boundary)}&inside=1&place=0`, { recording: mapWorld() });
    expect(names(inside)).toEqual(["Depot B", "Depot C"]);
    const shown = addresses(inside);
    expect((await follow(inside, shown[0] as string)).res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-1");
    expect((await follow(inside, shown[1] as string)).res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-2");
  });

  it("MPV7: on the graph's map, a place is resolved by the case's working set; its right said; its case read refused as the map refuses it", async () => {
    const rec = graphMapWorld();
    const map = await openPage(GRAPH_MAP, { recording: rec });
    // The members come in id order, so the third place is depot K (`k-depot-10`), not depot C.
    expect(names(map)[2]).toBe("Depot K");
    const href = addresses(map)[2] as string;
    expect(href).toMatch(/^\/cases\/map\/provenance\?case=k-depots&graph=now&item=[A-Za-z0-9_-]{43}$/);
    const { res, calls } = await follow(map, href);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-10");
    expect(requested(calls)).toEqual(["GET /v1/investigations/k-depots", MEMBERS, "GET /v1/ontology", GEOMETRIES]);
    // The members' read refusing the right: said.
    const right = await openPage(`/cases/map/provenance?case=k-depots&graph=now&item=${SHAPED}`, { recording: graphMapWorldNoInvestigate() });
    expect(right.status).toBe(403);
    expect(right.text).toContain("investigate cases");
    // The case's own read naming a right: the map gives its 404 (it refuses before it looks for a right), and so does the address (S1).
    const own = await mapsOwn404();
    const refusedCase: Answer = { request: "GET /v1/investigations/k-depots", status: 403, body: { detail: { error: "right_required", right: "investigate" } } };
    const mapsAnswer = await openPage(GRAPH_MAP, { recording: graphMapWorld({ answers: [refusedCase] }) });
    expect(mapsAnswer.status).toBe(404);
    answerNow(rec, "GET /v1/investigations/k-depots", () => refusedCase.body, 403);
    const refused = await follow(map, href);
    expect(refused.res.status).toBe(404);
    expect(withoutNonce(refused.res.text)).toBe(own);
  });

  it("MPV8: once the view or the working set has changed, a place's link still opens its own item, or the map's 404 once it has gone (M1, C-0057)", async () => {
    const own = await mapsOwn404();
    // The case's map (C-0154, Q3: its working set): one located item put on it before place 4 after the map was drawn. Place 4's link
    // still opens its own item, depot C (`k-depot-2`: the places come in id order).
    const rec = mapWorld();
    const map = await openPage(MAP, { recording: rec });
    const four = addresses(map)[4] as string;
    locatedBefore(rec, 3, "k-depot-new");
    const moved = await follow(map, four);
    expect(moved.res.status).toBe(303);
    expect(moved.res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-2");
    // Depot C taken off the graph: its link is the map's 404, never another item.
    without(rec, "k-depot-2", "k-g-2");
    const gone = await follow(map, four);
    expect(gone.res.status).toBe(404);
    expect(withoutNonce(gone.res.text)).toBe(own);
    // The graph's map: the working set changed in the same way (members in id order, so `k-depot-1z` falls before place 4).
    const graph = graphMapWorld();
    const graphMap = await openPage(GRAPH_MAP, { recording: graph });
    expect(names(graphMap)[4]).toBe("Depot C");
    const graphFour = addresses(graphMap)[4] as string;
    const { item, geometry } = located("k-depot-1z");
    answerNow(graph, MEMBERS, (body) => {
      const members = body as { nodes: { id: string }[] };
      members.nodes.push(item as { id: string });
      members.nodes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      return members;
    });
    answerNow(graph, GEOMETRIES, (body) => [...(body as unknown[]), geometry]);
    const graphMoved = await follow(graphMap, graphFour);
    expect(graphMoved.res.status).toBe(303);
    expect(graphMoved.res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-2");
  });

  it("MPV9: an address tells a second reader nothing of the items they cannot see before a place (C-0057, M1-R)", async () => {
    const own = await mapsOwn404();
    // The first reader's view holds a located item before depot B that the second reader cannot see.
    const rec = mapWorld();
    locatedBefore(rec, 1, "k-depot-secret");
    const first = await openPage(MAP, { recording: rec });
    expect(names(first).slice(0, 3)).toEqual(["Depot A", "A new depot", "Depot B"]);
    const b = addresses(first)[2] as string;
    const secret = addresses(first)[1] as string;
    // The address holds no index: it is the map's fields and the item's check alone.
    expect(b).toMatch(/^\/cases\/map\/provenance\?case=k-depots&graph=now&item=[A-Za-z0-9_-]{43}$/);
    expect(b).not.toContain("place=");
    // The second reader: the same link, the Conduit answering as one who is not sent the hidden item.
    without(rec, "k-depot-secret", "k-depot-secret-g");
    const second = await follow(first, b);
    expect(second.res.status).toBe(303);
    expect(second.res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-1");
    // A check for the item the second reader cannot see is the map's 404, byte for byte as a check for nothing.
    const hidden = await follow(first, secret);
    const nothing = await follow(first, AT(`&item=${SHAPED}`));
    expect(hidden.res.status).toBe(404);
    expect(nothing.res.status).toBe(404);
    expect(withoutNonce(hidden.res.text)).toBe(withoutNonce(nothing.res.text));
    expect(withoutNonce(hidden.res.text)).toBe(own);
  });
});
