// FC4 on the map (the conductor's rulings C-2135 and C-2237b): a place's Provenance. The map's data block carries no node id (DR2, RK3), so
// a place's panel links to `/cases/map/provenance?case=…&view=…&place=<i>`, the map's own fields and the place's index among the map's
// places as the server numbers them; that GET reads the view again as the reader, finds the node at that index exactly as the map does
// (`placedOf`), and answers with a 303 to the item's Provenance page.
//
// Which test fails if it is broken (rule 12):
//  - the address not resolved to the place's own item, or by any read other than the map's own (view, ontology, geometries)    -> MPV1
//  - the dates the map keeps refused, or changing which item a place is                                                          -> MPV2
//  - a view or place the reader can't see, or that is not there, said differently from the map's own 404 (rule 3: hidden and
//    missing byte for byte alike)                                                                                                -> MPV3
//  - a malformed or out-of-range address asking anything, or answered other than the one 404                                     -> MPV4
//  - the right the view's read refuses for said as "not found" (REQ-044)                                                         -> MPV5
//  - a place's panel, the server's or the module's, without its Provenance address; that address by the place's shown position
//    rather than its own (a boundary showing only the places inside renumbers them); a node id put in the data block              -> MPV6
//  - the graph's map (`graph=now`, R68) not resolved by its own reads and in its own order, or its right not said                 -> MPV7
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage } from "../kit/page.js";
import type { Answer, Recording } from "../kit/page.js";
import { MAP, mapWorld } from "../batch7/support/mapWorld.js";
import { GRAPH_MAP, graphMapWorld, graphMapWorldNoInvestigate } from "../batch7/support/graphMapWorld.js";

afterEach(closeAll);

const VIEW = "GET /v1/investigations/k-depots/views/k-twelve";
const READS = [VIEW, "GET /v1/ontology", "POST /v1/analytics/geometries"];
const AT = (place: string, more = ""): string => `/cases/map/provenance?case=k-depots&view=k-twelve&place=${place}${more}`;
/** A page byte for byte but for its script nonce and its session's anti-forgery token (each page here is opened by a session of its own). */
const withoutNonce = (html: string): string =>
  html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=")[^"]*"/g, '$1T"').replace(/(name="_csrf" value=")[^"]*"/g, '$1T"');
const requested = (calls: readonly string[]): string[] => calls.map((c) => c.split("?")[0] as string).map((c) => c.replace(/ \{.*$/, ""));

function answering(change: Answer): Recording {
  return mapWorld({ answers: [change] });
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

describe("a place's Provenance on the case map (FC4; C-2135, C-2237b)", () => {
  it("MPV1: a place's address is a 303 to its own item's Provenance page, read as the map reads it", async () => {
    for (const [place, node] of [
      ["0", "k-depot-0"],
      ["1", "k-depot-1"],
      ["11", "k-depot-11"],
    ] as const) {
      const page = await openPage(AT(place), { recording: mapWorld() });
      expect(page.status, place).toBe(303);
      expect(page.res.headers["location"], place).toBe(`/cases/provenance?case=k-depots&node=${node}`);
      expect(requested(page.calls), place).toEqual(READS);
    }
  });

  it("MPV2: the dates the map keeps are kept and change nothing of which item a place is", async () => {
    const page = await openPage(AT("4", "&from=2026-03-01&to=2026-03-31"), { recording: mapWorld() });
    expect(page.status).toBe(303);
    expect(page.res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-4");
  });

  it("MPV3: a view or place the reader can't see, or that is not there, is the map's own 404, byte for byte alike", async () => {
    const own = await mapsOwn404();
    const map = await openPage(MAP, { recording: mapWorld() });
    const count = new JSDOM(map.html).window.document.querySelectorAll("#case-map-places a[data-place]").length;
    expect(count).toBeGreaterThan(0);
    const cases: [string, Recording][] = [
      ["the view not there", answering({ request: VIEW, status: 404, body: { error: "view_not_found" } })],
      ["a case the reader can't open", answering({ request: VIEW, status: 404, body: { error: "investigation_not_found" } })],
      ["a level too low", answering({ request: VIEW, status: 403, body: { detail: "Forbidden" } })],
    ];
    for (const [what, rec] of cases) {
      const page = await openPage(AT("1"), { recording: rec });
      expect(page.status, what).toBe(404);
      expect(withoutNonce(page.html), what).toBe(own);
    }
    // A place past the last the map draws, as a place whose item the reader may not see (the view never sends it, so it is no place).
    const past = await openPage(AT(String(count)), { recording: mapWorld() });
    expect(past.status).toBe(404);
    expect(withoutNonce(past.html)).toBe(own);
    // A place whose geometry the reader may not read: the geometries route leaves its row out, so the map has one place fewer.
    const fewer = await openPage(AT(String(count - 1)), {
      recording: mapWorld({
        answers: [{ request: "POST /v1/analytics/geometries", status: 200, body: (mapWorld().answers.find((a) => a.request === "POST /v1/analytics/geometries")?.body as unknown[]).slice(0, -1) }],
      }),
    });
    expect(fewer.status).toBe(404);
    expect(withoutNonce(fewer.html)).toBe(own);
  });

  it("MPV4: a malformed or incomplete address is the same 404, and nothing is asked", async () => {
    const own = await mapsOwn404();
    for (const path of [
      AT("x"),
      AT("-1"),
      AT("1.0"),
      AT("01"),
      AT("1e1"),
      AT(""),
      AT("1", "&place=2"),
      AT("1", "&node=k-depot-1"),
      AT("1", "&graph=now"),
      "/cases/map/provenance?case=k-depots&view=k-twelve",
      "/cases/map/provenance?view=k-twelve&place=1",
      "/cases/map/provenance?case=k-depots&place=1",
      "/cases/map/provenance?case=..&view=k-twelve&place=1",
    ]) {
      const page = await openPage(path, { recording: { answers: [] } });
      expect(page.status, path).toBe(404);
      expect(page.calls, path).toEqual([]);
      expect(withoutNonce(page.html), path).toBe(own);
    }
  });

  it("MPV5: the right the view's read refuses for is said, a 403, never Page not found", async () => {
    const page = await openPage(AT("1"), { recording: answering({ request: VIEW, status: 403, body: { detail: { error: "right_required", right: "investigate" } } }) });
    expect(page.status).toBe(403);
    expect(page.text).toContain("investigate cases");
    expect(page.text).not.toContain("Page not found");
  });

  it("MPV6: each place's panel, the server's and the module's, offers Provenance at the place's own index; no node id in the data block", async () => {
    const chosen = await openPage(`${MAP}&place=4`, { recording: mapWorld() });
    const link = Array.from(new JSDOM(chosen.html).window.document.querySelectorAll("#case-map-detail a")).find((a) => a.textContent?.trim() === "Provenance");
    expect(link?.getAttribute("href")).toBe(AT("4"));
    const respond = dataOf(chosen.html)["respond"] as { places: { provenance?: string }[] };
    expect(respond.places.map((p) => p.provenance).slice(0, 3)).toEqual([AT("0"), AT("1"), AT("2")]);
    expect(chosen.html).not.toMatch(/k-depot-\d/);
    // With only the places inside a boundary shown, the places are renumbered on the page; each Provenance keeps the place's own index.
    // Around depots B and C alone (the ring's 30 and 60 degree places; depot A and the night driver, at depot A, are outside).
    const boundary = "51.432,-1.145;51.437,-1.145;51.437,-1.135;51.432,-1.135";
    const inside = await openPage(`${MAP}&boundary=${encodeURIComponent(boundary)}&inside=1&place=0`, { recording: mapWorld() });
    const shown = dataOf(inside.html)["respond"] as { places: { provenance?: string }[] };
    expect(shown.places.map((p) => p.provenance)).toEqual([AT("1"), AT("2")]);
    const names = Array.from(new JSDOM(inside.html).window.document.querySelectorAll("#case-map-places a[data-place]")).map((a) => a.textContent?.trim());
    expect(names).toEqual(["Depot B", "Depot C"]);
  });

  it("MPV7: on the graph's map, a place is resolved by the case's working set, in the map's own order; its right said", async () => {
    const at = (place: string): string => `/cases/map/provenance?case=k-depots&graph=now&place=${place}`;
    const map = await openPage(GRAPH_MAP, { recording: graphMapWorld() });
    const names = Array.from(new JSDOM(map.html).window.document.querySelectorAll("#case-map-places a[data-place]")).map((a) => a.textContent?.trim());
    // The members come in id order, so the third place is depot K (`k-depot-10`), not depot C.
    expect(names[2]).toBe("Depot K");
    expect((dataOf(map.html)["respond"] as { places: { provenance?: string }[] }).places[2]?.provenance).toBe(at("2"));
    const page = await openPage(at("2"), { recording: graphMapWorld() });
    expect(page.status).toBe(303);
    expect(page.res.headers["location"]).toBe("/cases/provenance?case=k-depots&node=k-depot-10");
    expect(requested(page.calls)).toEqual(["GET /v1/investigations/k-depots", "GET /v1/investigations/k-depots/working-set/members", "GET /v1/ontology", "POST /v1/analytics/geometries"]);
    const right = await openPage(at("2"), { recording: graphMapWorldNoInvestigate() });
    expect(right.status).toBe(403);
    expect(right.text).toContain("investigate cases");
  });
});
