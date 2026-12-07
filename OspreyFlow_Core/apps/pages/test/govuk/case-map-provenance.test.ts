// FC4 on the map (the conductor's rulings C-2135 and C-2237b): a place's Provenance. The map's data block carries no node id (DR2, RK3), so
// a place's panel links to `/cases/map/provenance?case=…&view=…&place=<i>&item=<check>`: the map's own fields, the place's index among the
// map's places as the server numbers them, and a check of its item that is not its id (an HMAC under a key the pages server derives from
// its session secret; the review of C-2237b, M1). That GET reads the view again as the reader, finds the node at that index exactly as
// the map does (`placedOf`), checks it is the node the link was drawn for, and answers with a 303 to the item's Provenance page.
//
// A link is drawn and followed by the same app and session here, as a reader's browser does: the check is the app's own.
//
// Which test fails if it is broken (rule 12):
//  - the address not resolved to the place's own item, or by any read other than the map's own (view, ontology, geometries)    -> MPV1
//  - the dates the map keeps refused, or changing which item a place is                                                          -> MPV2
//  - a view or place the reader can't see, or that is not there, said differently from the map's own 404 (rule 3: hidden and
//    missing byte for byte alike)                                                                                                -> MPV3
//  - a malformed or incomplete address (the check missing or malformed among them) asking anything, or answered other than the
//    one 404                                                                                                                     -> MPV4
//  - the right the view's read refuses for said as "not found" (REQ-044)                                                         -> MPV5
//  - a place's panel, the server's or the module's, without its Provenance address; that address by the place's shown position
//    rather than its own (a boundary showing only the places inside renumbers them); a node id put in the data block              -> MPV6
//  - the graph's map (`graph=now`, R68) not resolved by its own reads and in its own order, or its right not said; its case read
//    naming a right where the map gives its 404 (the review's S1)                                                                -> MPV7
//  - a place that holds another item since the map was drawn opening that other item's page (the review's M1)                    -> MPV8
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

const VIEW = "GET /v1/investigations/k-depots/views/k-twelve";
const GEOMETRIES = "POST /v1/analytics/geometries";
const READS = [VIEW, "GET /v1/ontology", GEOMETRIES];
/** A check of the right shape that no app drew. */
const SHAPED = "A".repeat(43);
const AT = (place: string, more = ""): string => `/cases/map/provenance?case=k-depots&view=k-twelve&place=${place}${more}`;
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
/** Follows an address drawn by `page`, in the same app and session, as the reader's browser would; the calls it made. */
async function follow(page: OpenedPage, href: string): Promise<{ res: Response; calls: string[] }> {
  page.conduit.calls.splice(0);
  const res = await request(page.app).get(href).set("Cookie", page.cookie);
  return { res, calls: [...page.conduit.calls] };
}
/** A located item, `id`, put on the view (and its geometry answered) before position `at` of the view's nodes. */
function locatedBefore(rec: Recording, at: number, id: string): void {
  const item = { id, type: "Location", properties: { name: "A new depot", geometry_ref: `${id}-g` }, marking: "OFFICIAL" };
  answerNow(rec, VIEW, (body) => {
    const view = body as { nodes: unknown[] };
    view.nodes.splice(at, 0, nodeOf(item as never, "supply-unit"));
    return view;
  });
  answerNow(rec, GEOMETRIES, (body) => [...(body as unknown[]), recordOf({ geometry_ref: `${id}-g`, marking: "OFFICIAL", lat: 51.44, lon: -1.15 } as never, "supply-unit")]);
}

describe("a place's Provenance on the case map (FC4; C-2135, C-2237b)", () => {
  it("MPV1: a place's address is a 303 to its own item's Provenance page, read as the map reads it", async () => {
    const map = await openPage(MAP, { recording: mapWorld() });
    const drawn = addresses(map);
    for (const [place, node] of [
      [0, "k-depot-0"],
      [1, "k-depot-1"],
      [11, "k-depot-11"],
    ] as const) {
      const href = drawn[place] as string;
      expect(href, String(place)).toMatch(new RegExp(`^/cases/map/provenance\\?case=k-depots&view=k-twelve&place=${place}&item=[A-Za-z0-9_-]{43}$`));
      const { res, calls } = await follow(map, href);
      expect(res.status, String(place)).toBe(303);
      expect(res.headers["location"], String(place)).toBe(`/cases/provenance?case=k-depots&node=${node}`);
      expect(requested(calls), String(place)).toEqual(READS);
    }
  });

  it("MPV2: the dates the map keeps are kept and change nothing of which item a place is", async () => {
    const map = await openPage(`${MAP}&from=2026-03-01&to=2026-03-31`, { recording: mapWorld() });
    const href = addresses(map)[4] as string;
    expect(href).toContain("&from=2026-03-01&to=2026-03-31&place=4&item=");
    const { res } = await follow(map, href);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-4");
  });

  it("MPV3: a view or place the reader can't see, or that is not there, is the map's own 404, byte for byte alike", async () => {
    const own = await mapsOwn404();
    const refusals: [string, Answer][] = [
      ["the view not there", { request: VIEW, status: 404, body: { error: "view_not_found" } }],
      ["a case the reader can't open", { request: VIEW, status: 404, body: { error: "investigation_not_found" } }],
      ["a level too low", { request: VIEW, status: 403, body: { detail: "Forbidden" } }],
    ];
    for (const [what, refusal] of refusals) {
      const rec = mapWorld();
      const map = await openPage(MAP, { recording: rec });
      answerNow(rec, VIEW, () => refusal.body, refusal.status);
      const { res } = await follow(map, addresses(map)[1] as string);
      expect(res.status, what).toBe(404);
      expect(withoutNonce(res.text), what).toBe(own);
    }
    // A place past the last the map draws, as a place whose item the reader may not see (the view never sends it, so it is no place).
    const rec = mapWorld();
    const map = await openPage(MAP, { recording: rec });
    const count = addresses(map).length;
    const past = await follow(map, AT(String(count), `&item=${SHAPED}`));
    expect(past.res.status).toBe(404);
    expect(withoutNonce(past.res.text)).toBe(own);
    // The last place's geometry no longer read by the reader since the map was drawn: the map has one place fewer.
    answerNow(rec, GEOMETRIES, (body) => (body as unknown[]).filter((g) => (g as { geometry_ref: string }).geometry_ref !== "k-g-11"));
    const fewer = await follow(map, addresses(map)[count - 1] as string);
    expect(fewer.res.status).toBe(404);
    expect(withoutNonce(fewer.res.text)).toBe(own);
  });

  it("MPV4: a malformed or incomplete address is the same 404, and nothing is asked", async () => {
    const own = await mapsOwn404();
    const item = `&item=${SHAPED}`;
    for (const path of [
      AT("x", item),
      AT("-1", item),
      AT("1.0", item),
      AT("01", item),
      AT("1e1", item),
      AT("", item),
      AT("1", `${item}&place=2`),
      AT("1", `${item}&node=k-depot-1`),
      AT("1", `${item}&graph=now`),
      AT("1"),
      AT("1", "&item="),
      AT("1", `&item=${"A".repeat(42)}`),
      AT("1", `&item=${"A".repeat(42)}=`),
      AT("1", `${item}${item}`),
      `/cases/map/provenance?case=k-depots&view=k-twelve${item}`,
      `/cases/map/provenance?view=k-twelve&place=1${item}`,
      `/cases/map/provenance?case=k-depots&place=1${item}`,
      `/cases/map/provenance?case=..&view=k-twelve&place=1${item}`,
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

  it("MPV6: each place's panel, the server's and the module's, offers Provenance at the place's own index; no node id in the data block", async () => {
    const chosen = await openPage(`${MAP}&place=4`, { recording: mapWorld() });
    const link = Array.from(new JSDOM(chosen.html).window.document.querySelectorAll("#case-map-detail a")).find((a) => a.textContent?.trim() === "Provenance");
    const drawn = addresses(chosen);
    expect(link?.getAttribute("href")).toBe(drawn[4]);
    expect(drawn.slice(0, 3).map((h) => h?.replace(/&item=.*$/, ""))).toEqual([AT("0"), AT("1"), AT("2")]);
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(chosen.html).not.toMatch(/k-depot-\d/);
    // With only the places inside a boundary shown, the places are renumbered on the page; each Provenance keeps the place's own index.
    // Around depots B and C alone (the ring's 30 and 60 degree places; depot A and the night driver, at depot A, are outside).
    const boundary = "51.432,-1.145;51.437,-1.145;51.437,-1.135;51.432,-1.135";
    const inside = await openPage(`${MAP}&boundary=${encodeURIComponent(boundary)}&inside=1&place=0`, { recording: mapWorld() });
    const shown = addresses(inside);
    expect(shown.map((h) => h?.replace(/&item=.*$/, ""))).toEqual([AT("1"), AT("2")]);
    const names = Array.from(new JSDOM(inside.html).window.document.querySelectorAll("#case-map-places a[data-place]")).map((a) => a.textContent?.trim());
    expect(names).toEqual(["Depot B", "Depot C"]);
    const { res } = await follow(inside, shown[0] as string);
    expect(res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-1");
  });

  it("MPV7: on the graph's map, a place is resolved by the case's working set, in the map's own order; its right said; its case read refused as the map refuses it", async () => {
    const at = (place: string): string => `/cases/map/provenance?case=k-depots&graph=now&place=${place}`;
    const rec = graphMapWorld();
    const map = await openPage(GRAPH_MAP, { recording: rec });
    const names = Array.from(new JSDOM(map.html).window.document.querySelectorAll("#case-map-places a[data-place]")).map((a) => a.textContent?.trim());
    // The members come in id order, so the third place is depot K (`k-depot-10`), not depot C.
    expect(names[2]).toBe("Depot K");
    const href = addresses(map)[2] as string;
    expect(href.replace(/&item=.*$/, "")).toBe(at("2"));
    const { res, calls } = await follow(map, href);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-10");
    expect(requested(calls)).toEqual(["GET /v1/investigations/k-depots", MEMBERS, "GET /v1/ontology", GEOMETRIES]);
    // The members' read refusing the right: said.
    const right = await openPage(at("2") + `&item=${SHAPED}`, { recording: graphMapWorldNoInvestigate() });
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

  it("MPV8: a place that holds another item since the map was drawn is refused in words, never a 303 to that other item (the review's M1)", async () => {
    // A view: one located item put on it before place 4 after the map was drawn, so place 4 is now depot D's old place's neighbour.
    const rec = mapWorld();
    const map = await openPage(MAP, { recording: rec });
    const four = addresses(map)[4] as string;
    locatedBefore(rec, 3, "k-depot-new");
    const { res } = await follow(map, four);
    expect(res.status).toBe(409);
    expect(res.headers["location"]).toBeUndefined();
    expect(textOf(res.text)).toContain("The map has changed. Open it again.");
    expect(res.text).not.toMatch(/k-depot-\d|k-depot-new/);
    // The graph's map: the working set changed in the same way (members in id order, so `k-depot-1z` falls before place 4).
    const graph = graphMapWorld();
    const graphMap = await openPage(GRAPH_MAP, { recording: graph });
    const graphFour = addresses(graphMap)[4] as string;
    const item = { id: "k-depot-1z", type: "Location", properties: { name: "A new depot", geometry_ref: "k-depot-1z-g" }, marking: "OFFICIAL" };
    answerNow(graph, MEMBERS, (body) => {
      const members = body as { nodes: { id: string }[] };
      members.nodes.push(nodeOf(item as never, "supply-unit") as { id: string });
      members.nodes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      return members;
    });
    answerNow(graph, GEOMETRIES, (body) => [...(body as unknown[]), recordOf({ geometry_ref: "k-depot-1z-g", marking: "OFFICIAL", lat: 51.44, lon: -1.15 } as never, "supply-unit")]);
    const moved = await follow(graphMap, graphFour);
    expect(moved.res.status).toBe(409);
    expect(moved.res.headers["location"]).toBeUndefined();
    expect(textOf(moved.res.text)).toContain("The map has changed. Open it again.");
    // A check drawn for one place, sent with another's index, is the same refusal: it is the item's, not the address's.
    const same = await openPage(MAP, { recording: mapWorld() });
    const swapped = (addresses(same)[4] as string).replace("&place=4&", "&place=5&");
    const crossed = await follow(same, swapped);
    expect(crossed.res.status).toBe(409);
    expect(crossed.res.headers["location"]).toBeUndefined();
  });
});
