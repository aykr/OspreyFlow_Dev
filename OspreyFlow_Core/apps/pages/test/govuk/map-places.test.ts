/**
 * The place search and the case's gazetteers on the case map, scripts off whole (slice GG5d1; FUNCTIONS row `map-and-site-plans`; scenario
 * MP35 to MP47 of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). MP48 (the keyboard ids) is `keyboard/case-map.spec.ts`'s.
 *
 * The proof is the real service, the real page list and the fixture Conduit (`caseMapConduit.ts`), which refuses as the routes do: the
 * search's `investigate` and its 2-to-100 query, the change routes' `run_pipelines` first, a dataset not the reader's unit's 404, a
 * composite or a drawing 409, a gazetteer of another unit the same 404 as none.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the search posted twice, or the page's own field sent in place of `query`                          -> MP35
 *  - `more` dropped (a silent cut)                                                                     -> MP36
 *  - a one-letter query sent, the 422 shown raw                                                        -> MP37
 *  - a chosen place drawn by the view's box                                                            -> MP38
 *  - a count of places shown; the forms offered without the right                                      -> MP39, MP40
 *  - the case's id sent as the dataset's; the said words dropped                                       -> MP41, MP42
 *  - the Conduit's detail shown; the four empty states said as one                                     -> MP43, MP44
 *  - a write without the token                                                                         -> MP45
 *  - one reader's search served to another                                                            -> MP46
 *  - an id in the page's text                                                                          -> MP47
 */
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { PLACE_ZOOM } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { EMPTY_WORDS, PLACES_WORDS } from "../../server/views/mapPlacesWords.js";
import { cameraOf } from "../../modules/map/caseMapLogic.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, textOf } from "../support/studioWorld.js";
import { NO_SUCH_GAZETTEER, REMOVED_WORDS, caseMapConduit } from "./caseMapConduit.js";
import type { CaseDataset, CaseMapConduit, CaseMapConduitOptions, MapReader } from "./caseMapConduit.js";
import type { Item, View } from "./savedViewConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const CASE = "c-depots";
const UNIT = "supply-unit";
const ALEX = "acct-alex";
const MODULE_FILE = "case-map.page-ABCD1234.js";

const DEPOTS: Item[] = [
  { id: "n-depot-1", type: "Location", properties: { name: "North depot", geometry_ref: "g-1" }, marking: "OFFICIAL" },
  { id: "n-depot-2", type: "Location", properties: { name: "South depot", geometry_ref: "g-2" }, marking: "OFFICIAL" },
];
const VIEWS: View[] = [{ id: "v-depots", case_id: CASE, name: "Depots", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: true, items: DEPOTS.map((i) => i.id), layout: {} }];
const ONTOLOGY = { version: 1, entity_types: [{ name: "Location", pole_class: "location", channel: "ochre", shape: "pin", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null }], edge_types: [], storage_aliases: {}, overlay_revision: 0 };
const SOURCE: CaseDataset = { id: "ds-deliveries", name: "Deliveries", kind: "source", owning_unit: UNIT };
const PLACES = [
  { id: "pl-ash-1", name: "Ashford", lon: 0.8717, lat: 51.1465, marking: "OFFICIAL" as const },
  { id: "pl-ash-2", name: "Ashby", lon: -1.4677, lat: 52.7456, marking: "OFFICIAL" as const },
  { id: "pl-ash-3", name: "Ash Vale", lon: -0.7213, lat: 51.2741, marking: "OFFICIAL" as const },
  { id: "pl-ash-4", name: "Ashwell yard", lon: -0.1555, lat: 52.0389, marking: "SECRET" as const },
];
const GAZETTEERS = [
  { id: "gazetteer-south", name: "South region", owning_unit: UNIT },
  { id: "gazetteer-north", name: "North region", owning_unit: UNIT },
  { id: "gazetteer-elsewhere", name: "Another unit's region", owning_unit: "other-unit" },
];

let assetsDir = "";
const conduits: CaseMapConduit[] = [];
beforeAll(() => {
  mkdirSync(join(PAGES_DIR, "node_modules", ".cache"), { recursive: true });
  assetsDir = mkdtempSync(join(PAGES_DIR, "node_modules", ".cache", "map-places-assets-"));
  writeFileSync(join(assetsDir, MODULE_FILE), "export {};\n");
  writeFileSync(join(assetsDir, "pages-ABCD1234.css"), "\n");
});
afterAll(() => {
  if (assetsDir) rmSync(assetsDir, { recursive: true, force: true });
});
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: CaseMapConduit;
  readers: MapReader[];
  cookies: string[];
  csrf: string[];
}

async function world(options: Omit<Partial<CaseMapConduitOptions>, "readers"> & { readers?: Array<Partial<MapReader>> } = {}): Promise<World> {
  const readers: MapReader[] = (options.readers ?? [{}]).map((over, i) => ({
    token: bearer(),
    id: i === 0 ? ALEX : `acct-casey-${i}`,
    unit: UNIT,
    cases: [CASE],
    clearance: "SECRET",
    rights: ["investigate", "run_pipelines"],
    ...over,
  }));
  const { readers: _r, ...rest } = options;
  const conduit = await caseMapConduit({
    readers,
    cases: [{ id: CASE, owning_unit: UNIT }],
    views: VIEWS,
    items: DEPOTS,
    links: [],
    ontology: ONTOLOGY,
    geometries: [
      { geometry_ref: "g-1", lat: 51.5, lon: -0.12, marking: "OFFICIAL" },
      { geometry_ref: "g-2", lat: 51.4, lon: -0.1, marking: "OFFICIAL" },
    ],
    providers: [{ id: "synthetic-local", archive: Buffer.alloc(256) }],
    defaultProvider: "synthetic-local",
    caseDatasets: { [CASE]: [SOURCE] },
    gazetteers: GAZETTEERS,
    added: { [SOURCE.id]: ["gazetteer-north"] },
    places: PLACES,
    ...rest,
  });
  conduits.push(conduit);
  let next = 0;
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: {
      async signIn() {
        const reader = readers[next++] as MapReader;
        return { subject: `sub-${reader.id}`, displayName: "Alex Example", accessToken: reader.token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
      },
    } as never,
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    assets: { dir: assetsDir, manifest: { "pages.css": "pages-ABCD1234.css", "modules/map/case-map.page.ts": MODULE_FILE } },
  });
  const cookies: string[] = [];
  const csrf: string[] = [];
  for (const _ of readers) {
    const res = await request(app).get("/session/sign-in");
    const cookie = cookieFrom(res);
    cookies.push(cookie);
    csrf.push(csrfFromPage((await request(app).get("/").set("Cookie", cookie)).text));
  }
  conduit.calls.splice(0);
  return { app, conduit, readers, cookies, csrf };
}

// C-0154, Q3 (a): the case's own map; its graph is the fixture's first view's items (`v-depots`).
const BASE = `/cases/map?case=${CASE}&graph=now`;
const getAs = (w: World, path: string, who = 0) => request(w.app).get(path).set("Cookie", w.cookies[who] as string);
function postAs(w: World, pairs: [string, string][], token = true, who = 0) {
  const all: [string, string][] = token ? [["_csrf", w.csrf[who] as string], ...pairs] : pairs;
  return request(w.app).post("/cases/map").set("Cookie", w.cookies[who] as string).type("form").send(new URLSearchParams(all).toString());
}
const calls = (c: CaseMapConduit, prefix = ""): string[] => c.calls.map((call) => `${call.method} ${call.url}`).filter((line) => line.includes(prefix));
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
function rowsOf(html: string, id: string): string[][] {
  const table = new RegExp(`id="${id}"[^>]*>\\s*<table\\b[^>]*>([\\s\\S]*?)</table>`).exec(strip(html))?.[1];
  if (table === undefined) return [];
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((row) => [...(row[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => unescape(textOf(cell[1] as string)).trim()));
}
const dataOf = (html: string): Record<string, unknown> => JSON.parse(/<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "{}") as Record<string, unknown>;

describe("the case map's place search and gazetteers (scenario MP, GG5d1)", () => {
  it("MP35: \"Ash\" searched is one POST with {query: \"Ash\"} and three rows, each name and its position in words", async () => {
    const w = await world({ readers: [{ clearance: "OFFICIAL" }] });
    const res = await getAs(w, `${BASE}&find=Ash`);
    expect(res.status).toBe(200);
    const searches = w.conduit.calls.filter((c) => c.url.endsWith("/map/places"));
    expect(searches).toHaveLength(1);
    expect(JSON.parse(searches[0]?.body ?? "{}")).toEqual({ query: "Ash" });
    const rows = rowsOf(res.text, "case-map-found");
    expect(rows.map((r) => r.slice(0, 2))).toEqual([
      ["Ashford", "51.1465 N, 0.8717 E"],
      ["Ashby", "52.7456 N, 1.4677 W"],
      ["Ash Vale", "51.2741 N, 0.7213 W"],
    ]);
    expect(mainText(res.text)).toContain(PLACES_WORDS.found(3, "Ash"));
    // The form keeps what was typed, and its fields carry the case and the graph's mode as the address does.
    expect(res.text).toMatch(/<input[^>]*name="find"[^>]*value="Ash"/);
  });

  it("MP36: when the route says more, the page says so (rule 2: never a silent cut)", async () => {
    const w = await world({ answers: { [`POST /v1/investigations/${CASE}/map/places`]: { status: 200, body: { places: [{ id: "pl-1", name: "Ashford", lon: 0.87, lat: 51.14 }], more: true } } } });
    const res = await getAs(w, `${BASE}&find=Ash`);
    expect(mainText(res.text)).toContain(PLACES_WORDS.more);
    expect(PLACES_WORDS.more).toBe("More places match: say more of the name.");
  });

  it("MP37: a query of one character, of only spaces, or over 100 is said in the page's words and nothing is sent", async () => {
    const w = await world();
    for (const [find, words] of [["A", PLACES_WORDS.tooShort], ["%20%20", PLACES_WORDS.tooShort], ["x".repeat(101), PLACES_WORDS.tooLong]] as const) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, `${BASE}&find=${find}`);
      expect(res.status, find).toBe(200);
      expect(mainText(res.text), find).toContain(words);
      expect(calls(w.conduit, "/map/places"), find).toEqual([]);
      expect(res.text).not.toContain("string_too_short");
    }
    // A refusal the page's checks did not foresee is its own words, never the 422's detail.
    const odd = await world({ answers: { [`POST /v1/investigations/${CASE}/map/places`]: { status: 422, body: { detail: [{ msg: "String should have at least 2 characters" }] } } } });
    const res = await getAs(odd, `${BASE}&find=Ash`);
    expect(mainText(res.text)).toContain(PLACES_WORDS.searchFailed);
    expect(res.text).not.toContain("String should have");
  });

  it("MP38: choosing a place opens the map centred on it at PLACE_ZOOM, never fitted to the view's places", async () => {
    expect(PLACE_ZOOM).toBe(13);
    const w = await world();
    const found = await getAs(w, `${BASE}&find=Ash`);
    const link = /<a href="([^"]*at=[^"]*)"/.exec(found.text)?.[1];
    expect(link).toBeDefined();
    const res = await getAs(w, unescape(link as string));
    expect(res.status).toBe(200);
    expect(dataOf(res.text)["centre"]).toEqual({ lat: 51.1465, lng: 0.8717, zoom: PLACE_ZOOM });
    expect(mainText(res.text)).toContain(PLACES_WORDS.centredOn("Ashford"));
    // The module's camera: a chosen centre wins over the places' box.
    const places = [{ lat: 51.5, lng: -0.12 }, { lat: 51.4, lng: -0.1 }];
    expect(cameraOf(places, { lat: 51.1465, lng: 0.8717, zoom: 13 })).toEqual({ centre: { lat: 51.1465, lng: 0.8717, zoom: 13 } });
    expect(cameraOf(places, undefined)).toEqual({ bounds: [[-0.12, 51.4], [-0.1, 51.5]] });
    // An `at` that is not a position in range is said and ignored.
    for (const at of ["91,0", "0,181", "a,b", "1", "1,2,3"]) {
      const bad = await getAs(w, `${BASE}&at=${at}&name=X`);
      expect(bad.status, at).toBe(200);
      expect(dataOf(bad.text)["centre"], at).toBeNull();
      expect(mainText(bad.text), at).toContain(PLACES_WORDS.badAt);
    }
  });

  it("MP39: a reader holding run_pipelines sees each gazetteer, added or not, with Add or Remove, and never a count of places", async () => {
    const w = await world();
    const res = await getAs(w, BASE);
    expect(rowsOf(res.text, "case-map-gazetteers").map((r) => r.slice(0, 2))).toEqual([
      ["North region", PLACES_WORDS.added],
      ["South region", PLACES_WORDS.notAdded],
    ]);
    const forms = [...res.text.matchAll(/<form method="post" action="\/cases\/map">([\s\S]*?)<\/form>/g)].map((m) => m[1] as string);
    expect(forms).toHaveLength(2);
    expect(forms[0]).toMatch(/name="action" value="remove"/);
    expect(forms[1]).toMatch(/name="action" value="add"/);
    const section = /<section class="case-map__gazetteers"[\s\S]*?<\/section>/.exec(res.text)?.[0] ?? "";
    expect(section).toContain("North region");
    expect(unescape(textOf(section))).not.toMatch(/\d/);
    expect(calls(w.conduit)).toEqual([
      `GET /v1/investigations/${CASE}`,
      `GET /v1/investigations/${CASE}/working-set/members`,
      "GET /v1/ontology",
      "GET /v1/map/providers",
      "POST /v1/analytics/geometries",
      // 0.7.5 batch 6: the heat layer's bins and the hotspot cells' histogram, read with the places since A1 (S3; lane a1).
      "POST /v1/analytics/geobins",
      "POST /v1/analytics/histogram",
      "GET /v1/me/rights",
      `GET /v1/investigations/${CASE}/map/gazetteers`,
      `GET /v1/investigations/${CASE}/datasets`,
      // F04c: the date strip's read of the case's events by day, after the page's other reads.
      "POST /v1/analytics/histogram",
      ...CASE_FRAME_READS,
    ]);
  });

  it("MP40: a reader without run_pipelines sees the names alone, and no form", async () => {
    const w = await world({ readers: [{ rights: ["investigate"] }] });
    const res = await getAs(w, BASE);
    expect(rowsOf(res.text, "case-map-gazetteers").map((r) => r[0])).toEqual(["North region", "South region"]);
    expect(res.text).not.toContain('method="post" action="/cases/map"');
  });

  it("MP41: Add is one PUT to the dataset's route, then a 303 to the map page, which shows the list as returned", async () => {
    const w = await world();
    const res = await postAs(w, [["case", CASE], ["graph", "now"], ["action", "add"], ["dataset", SOURCE.id], ["gazetteer", "gazetteer-south"]]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(BASE);
    expect(calls(w.conduit)).toEqual([`PUT /v1/datasets/${SOURCE.id}/gazetteers/gazetteer-south`]);
    const after = await getAs(w, BASE);
    expect(rowsOf(after.text, "case-map-gazetteers").map((r) => r.slice(0, 2))).toEqual([
      ["North region", PLACES_WORDS.added],
      ["South region", PLACES_WORDS.added],
    ]);
    expect(mainText(after.text)).toContain(PLACES_WORDS.addedSaid("South region"));
    // A form naming no case, dataset or gazetteer, an action that is neither, or a view (C-0154, Q3): the 404 page, nothing sent.
    for (const pairs of [[["case", CASE], ["graph", "now"], ["action", "drop"], ["dataset", SOURCE.id], ["gazetteer", "g"]], [["case", CASE], ["graph", "now"], ["action", "add"], ["gazetteer", "g"]], [["case", CASE], ["view", "v-depots"], ["action", "add"], ["dataset", SOURCE.id], ["gazetteer", "g"]]] as [string, string][][]) {
      w.conduit.calls.splice(0);
      const bad = await postAs(w, pairs);
      expect(bad.status).toBe(404);
      expect(w.conduit.calls).toEqual([]);
    }
  });

  it("MP42: Remove is one DELETE, and the route's said is shown word for word, once", async () => {
    const w = await world();
    const res = await postAs(w, [["case", CASE], ["graph", "now"], ["action", "remove"], ["dataset", SOURCE.id], ["gazetteer", "gazetteer-north"]]);
    expect(res.status).toBe(303);
    expect(calls(w.conduit)).toEqual([`DELETE /v1/datasets/${SOURCE.id}/gazetteers/gazetteer-north`]);
    const after = await getAs(w, BASE);
    expect(mainText(after.text)).toContain(REMOVED_WORDS);
    const again = await getAs(w, BASE);
    expect(mainText(again.text)).not.toContain(REMOVED_WORDS);
  });

  it("MP43: a 403, a 404 and a 409 from the change routes, and no answer, are each in their sentence, never the Conduit's detail", async () => {
    const cases: Array<[Omit<Partial<CaseMapConduitOptions>, "readers"> & { readers?: Array<Partial<MapReader>> }, string, string]> = [
      [{ readers: [{ rights: ["investigate"] }] }, "gazetteer-south", PLACES_WORDS.refused[403]],
      [{}, "gazetteer-elsewhere", PLACES_WORDS.refused[404]],
      [{ caseDatasets: { [CASE]: [{ ...SOURCE, kind: "composite" }] } }, "gazetteer-south", PLACES_WORDS.refused[409]],
    ];
    for (const [over, gazetteer, words] of cases) {
      const w = await world(over);
      const res = await postAs(w, [["case", CASE], ["graph", "now"], ["action", "add"], ["dataset", SOURCE.id], ["gazetteer", gazetteer]]);
      expect(res.status, words).toBe(303);
      const after = await getAs(w, BASE);
      expect(mainText(after.text), words).toContain(words);
      for (const detail of [NO_SUCH_GAZETTEER, "right_required", "not_found", "a composite or a drawing takes no gazetteer"]) expect(after.text).not.toContain(detail);
    }
    const silent = await world({ answers: { [`PUT /v1/datasets/${SOURCE.id}/gazetteers/gazetteer-south`]: { status: 500, body: { detail: "boom" } } } });
    const res = await postAs(silent, [["case", CASE], ["graph", "now"], ["action", "add"], ["dataset", SOURCE.id], ["gazetteer", "gazetteer-south"]]);
    expect(res.status).toBe(502);
    expect(mainText(res.text)).toContain(PLACES_WORDS.changeFailed);
  });

  it("MP44: the four empty states are each in the workspace's words, told apart by the datasets the case reads", async () => {
    expect(Object.keys(EMPTY_WORDS)).toHaveLength(4);
    const states: Array<[CaseDataset[], string, CaseMapConduitOptions["gazetteers"]]> = [
      [[], EMPTY_WORDS.reads_nothing, GAZETTEERS],
      [[{ ...SOURCE, kind: "drawn" }], EMPTY_WORDS.drawn, GAZETTEERS],
      [[SOURCE, { ...SOURCE, id: "ds-other" }], EMPTY_WORDS.not_one_source, GAZETTEERS],
      [[SOURCE], EMPTY_WORDS.none_built, []],
    ];
    for (const [read, words, gazetteers] of states) {
      const w = await world({ caseDatasets: { [CASE]: read }, gazetteers });
      const res = await getAs(w, BASE);
      expect(mainText(res.text), words).toContain(words);
      for (const other of Object.values(EMPTY_WORDS).filter((o) => o !== words)) expect(mainText(res.text)).not.toContain(other);
    }
  });

  it("MP45: Add or Remove with no anti-forgery token is refused, and nothing is sent", async () => {
    const w = await world();
    for (const action of ["add", "remove"]) {
      const res = await postAs(w, [["case", CASE], ["graph", "now"], ["action", action], ["dataset", SOURCE.id], ["gazetteer", "gazetteer-north"]], false);
      expect(res.status, action).toBe(403);
    }
    expect(w.conduit.calls).toEqual([]);
  });

  it("MP46: two readers of different clearance: each search lists what that reader may read, with their own bearer", async () => {
    const w = await world({ readers: [{ clearance: "SECRET" }, { clearance: "OFFICIAL" }] });
    for (let round = 0; round < 2; round += 1) {
      const secret = await getAs(w, `${BASE}&find=Ash`, 0);
      const official = await getAs(w, `${BASE}&find=Ash`, 1);
      expect(rowsOf(secret.text, "case-map-found").map((r) => r[0])).toContain("Ashwell yard");
      expect(rowsOf(official.text, "case-map-found").map((r) => r[0])).not.toContain("Ashwell yard");
    }
    const searches = w.conduit.calls.filter((c) => c.url.endsWith("/map/places")).map((c) => c.headers["authorization"]);
    expect(searches).toEqual(["0", "1", "0", "1"].map((i) => `Bearer ${(w.readers[Number(i)] as MapReader).token}`));
  });

  it("MP47: no place id and no dataset id in the page's text; ids only in forms' hidden fields", async () => {
    const w = await world();
    const res = await getAs(w, `${BASE}&find=Ash`);
    const text = mainText(res.text);
    for (const id of [...PLACES.map((p) => p.id), SOURCE.id, ...GAZETTEERS.map((g) => g.id)]) expect(text, id).not.toContain(id);
    for (const p of PLACES) expect(res.text, p.id).not.toContain(p.id);
    const hidden = [...res.text.matchAll(/<input type="hidden" name="(dataset|gazetteer)" value="([^"]*)">/g)].map((m) => m[2]);
    expect(hidden).toContain(SOURCE.id);
  });
});
