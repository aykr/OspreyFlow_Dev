/**
 * Admin › Maps: prefetch areas as typed boxes, their schedule, *Fetch every area now*, the providers verified, and the local basemap's
 * build said as the server's command, on the GOV.UK tree (slice AD3t; ADR-147 decisions 5 and 6; ADR-152 decisions 5 and 12; scenario
 * MG, rows MG21 to MG32, of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). No key and no drawn map: an area is six numbers. Each
 * write is a plain form on a page of its own, the anti-forgery check first, the view read first as the person (it is also the fresh
 * read the whole-list write is made from), then one call built here. Nothing reaches a tile server (rule 9).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an area's form, the schedule, prefetch or verify drawn for a person the Conduit refuses                          -> MG21
 *  - the old areas dropped when one is added                                                                          -> MG22
 *  - a box the route would refuse sent on                                                                             -> MG23
 *  - the Conduit's refusal said as the 502 page                                                                       -> MG24
 *  - the wrong area removed, or one removed on the first press                                                        -> MG25
 *  - "by hand only" sent as 0                                                                                         -> MG26
 *  - prefetch's counts lost to a redirect, or its refusal not said                                                    -> MG27
 *  - the basemap's build started from the page                                                                        -> MG28
 *  - verify's raw text shown                                                                                          -> MG29
 *  - a write by a person without the right sent on                                                                     -> MG30
 *  - a write without the anti-forgery token carried out                                                                 -> MG31
 *  - a form needing a script                                                                                          -> MG32
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { ADMIN_MAPS_WORDS } from "../../server/views/adminMapsWords.js";
import { FRAME_READS } from "../support/frameRead.js";
import { textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { PREFETCH_RUNNING, mapRefused } from "./adminMapsConduit.js";
import type { MapsConduit } from "./adminMapsConduit.js";
import { NOWHERE, SECTION, calls, formsOf, getAs, inputNamed, mainOf, mapsWorld, notFoundProblems, postAs, strip, writes } from "./adminMapsWorld.js";

const NEW_AREA = `${SECTION}&area=new`;
const REMOVE_DEPOT = `${SECTION}&area=Depot%20north&action=remove`;
const SCHEDULE = `${SECTION}&schedule=1`;
const PREFETCH = `${SECTION}&prefetch=1`;
const VERIFY = `${SECTION}&verify=1`;

const conduits: MapsConduit[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  while (conduits.length > 0) await conduits.pop()?.stop();
});
const world = (options: Parameters<typeof mapsWorld>[1] = {}) => mapsWorld(conduits, options);
const bodyOf = (w: Awaited<ReturnType<typeof world>>, method: string, url: string): unknown => JSON.parse(w.conduit.calls.find((c) => c.method === method && c.url === url)?.body ?? "null");
const depot = { name: "Depot north", provider_id: "hosted-synthetic", west: -1.5, south: 52.4, east: -1.4, north: 52.5, zoom_min: 10, zoom_max: 14 };
const yard = { name: "Supplier yard", provider_id: "hosted-synthetic", west: -0.2, south: 51.4, east: -0.1, north: 51.5, zoom_min: 12, zoom_max: 13 };
const newArea = (over: Record<string, string> = {}): Record<string, string> => ({
  name: "Warehouse east",
  provider_id: "hosted-synthetic",
  west: "0.1",
  south: "51.5",
  east: "0.15",
  north: "51.55",
  zoom_min: "10",
  zoom_max: "12",
  ...over,
});

describe("Admin › Maps, prefetch areas, the schedule, prefetch and verify (the govuk tree)", () => {
  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("MG21: the area form, the schedule, prefetch and verify read the view first, as the person; a refusal is the 404 page", async () => {
    const w = await world();
    for (const path of [NEW_AREA, SCHEDULE, PREFETCH, VERIFY, REMOVE_DEPOT]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, path);
      expect(res.status, path).toBe(200);
      expect(calls(w.conduit), path).toEqual(["GET /v1/admin/maps", "GET /v1/me/rights", ...FRAME_READS]);
    }
    // Only the providers the Conduit fetches and keeps are offered for an area.
    const form = await getAs(w, NEW_AREA);
    const offered = formsOf(form.text).flatMap((f) => f.inputs).filter((i) => i.includes('name="provider_id"'));
    expect(offered.map((i) => /value="([^"]*)"/.exec(i)?.[1])).toEqual(["hosted-synthetic"]);
    const section = mainOf((await getAs(w, SECTION)).text);
    for (const href of ["&amp;area=new", "&amp;schedule=1", "&amp;prefetch=1", "&amp;verify=1", "&amp;area=Depot%20north&amp;action=remove"]) expect(section).toContain(`href="/admin?section=maps${href}"`);
    const refused = await world({ rights: ["administer_system"] });
    for (const path of [NEW_AREA, SCHEDULE, PREFETCH, VERIFY, REMOVE_DEPOT]) {
      refused.conduit.calls.splice(0);
      expect(rightRefusalProblems(await getAs(refused, path), "manage_geospatial"), path).toEqual([]);
      expect(calls(refused.conduit), path).toEqual(["GET /v1/admin/maps"]);
    }
    for (const path of [`${SECTION}&area=Unknown&action=remove`, `${SECTION}&area=new&action=remove`, `${SECTION}&schedule=yes`, `${SECTION}&prefetch=1&verify=1`, `${SECTION}&area=Depot%20north`]) {
      expect(notFoundProblems(await getAs(w, path), await getAs(w, NOWHERE)), path).toEqual([]);
    }
  });

  it("MG22: adding an area is the view read fresh, then one PUT of the whole list, the old areas and the new, then a 303", async () => {
    const w = await world();
    const sent = await postAs(w, NEW_AREA, newArea());
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(SECTION);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/maps", "PUT /v1/admin/maps/areas"]);
    expect(bodyOf(w, "PUT", "/v1/admin/maps/areas")).toEqual({
      areas: [depot, yard, { name: "Warehouse east", provider_id: "hosted-synthetic", west: 0.1, south: 51.5, east: 0.15, north: 51.55, zoom_min: 10, zoom_max: 12 }],
    });
    const section = await getAs(w, SECTION);
    expect(textOf(mainOf(section.text))).toContain(ADMIN_MAPS_WORDS.areaAdded("Warehouse east"));
    expect(textOf(mainOf(section.text))).toContain("Warehouse east");
  });

  it("MG23: a box the route would refuse is refused on the page in words, and nothing is sent", async () => {
    for (const over of [
      { west: "10", east: "5" },
      { south: "52", north: "51" },
      { zoom_min: "14", zoom_max: "10" },
      { zoom_max: "23" },
      { north: "86" },
      { west: "east" },
      { name: " leading space" },
      { name: "" },
      { provider_id: "local-streets" },
    ] as Record<string, string>[]) {
      const w = await world();
      const res = await postAs(w, NEW_AREA, newArea(over));
      expect(res.status, JSON.stringify(over)).toBe(422);
      expect(textOf(mainOf(res.text)), JSON.stringify(over)).toContain(ADMIN_MAPS_WORDS.areaWrong);
      expect(writes(w.conduit), JSON.stringify(over)).toEqual([]);
    }
  });

  it("MG24: the Conduit's refusal of an area (over 5,000 tiles, a name already used) is said in its words, never the 502 page", async () => {
    const w = await world();
    const big = await postAs(w, NEW_AREA, newArea({ west: "-2", east: "0", south: "51", north: "53", zoom_min: "10", zoom_max: "14" }));
    expect(big.status).toBe(422);
    expect(textOf(mainOf(big.text))).toMatch(/The area Warehouse east covers [\d,]+ tiles over its zooms; at most 5,000/);
    expect(textOf(mainOf(big.text))).not.toContain(ADMIN_MAPS_WORDS.unreadable);
    const twice = await postAs(w, NEW_AREA, newArea({ name: "Depot north" }));
    expect(twice.status).toBe(422);
    expect(textOf(mainOf(twice.text))).toContain("Two prefetch areas have the same name.");
  });

  it("MG25: removing an area asks first; the confirmed form is the whole list without it, matched by name", async () => {
    const w = await world();
    const asked = await getAs(w, REMOVE_DEPOT);
    expect(textOf(mainOf(asked.text))).toContain(ADMIN_MAPS_WORDS.removeAreaTitle("Depot north"));
    expect(formsOf(asked.text).find((f) => f.action === `${SECTION}&area=Depot%20north&action=remove`)?.fields).toEqual(["_csrf", "confirm"]);
    expect(writes(w.conduit)).toEqual([]);
    expect(notFoundProblems(await postAs(w, REMOVE_DEPOT, {}), await getAs(w, NOWHERE))).toEqual([]);
    const done = await postAs(w, REMOVE_DEPOT, { confirm: "yes" });
    expect(done.status).toBe(303);
    expect(bodyOf(w, "PUT", "/v1/admin/maps/areas")).toEqual({ areas: [yard] });
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).toContain(ADMIN_MAPS_WORDS.areaRemoved("Depot north"));
  });

  it("MG26: the schedule is one PUT; By hand only is null, never 0", async () => {
    const w = await world();
    const form = await getAs(w, SCHEDULE);
    const radios = formsOf(form.text).flatMap((f) => f.inputs).filter((i) => i.includes('name="every_hours"'));
    expect(radios.map((i) => /value="([^"]*)"/.exec(i)?.[1])).toEqual(["0", "6", "24", "168"]);
    expect(radios.find((i) => /\bchecked\b/.test(i))).toContain('value="24"');
    const sent = await postAs(w, SCHEDULE, { every_hours: "0" });
    expect(sent.status).toBe(303);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/maps/schedule ${JSON.stringify({ schedule: { every_hours: null } })}`]);
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).toContain(`${ADMIN_MAPS_WORDS.scheduleLabel}: By hand only`);
    const s = await world();
    await postAs(s, SCHEDULE, { every_hours: "168" });
    expect(bodyOf(s, "PUT", "/v1/admin/maps/schedule")).toEqual({ schedule: { every_hours: 168 } });
    const bad = await world();
    expect((await postAs(bad, SCHEDULE, { every_hours: "12" })).status).toBe(422);
    expect(writes(bad.conduit)).toEqual([]);
  });

  it("MG27: fetching every area now is one POST answered by its own page with each area's counts; already running is said", async () => {
    const w = await world();
    expect(formsOf((await getAs(w, PREFETCH)).text).find((f) => f.action === PREFETCH)?.fields).toEqual(["_csrf"]);
    w.conduit.calls.splice(0);
    const res = await postAs(w, PREFETCH, {});
    expect(res.status).toBe(200);
    expect(res.headers["location"]).toBeUndefined();
    expect(writes(w.conduit)).toEqual(["POST /v1/admin/maps/prefetch "]);
    const text = textOf(mainOf(res.text));
    expect(text).toContain(ADMIN_MAPS_WORDS.prefetchDone);
    expect(text).toContain("Depot north: 12 fetched, 1,222 already kept");
    const r = await world({ writeAnswer: mapRefused(409, PREFETCH_RUNNING) });
    const running = await postAs(r, PREFETCH, {});
    expect(running.status).toBe(409);
    expect(textOf(mainOf(running.text))).toContain(PREFETCH_RUNNING);
  });

  it("MG28: the basemap's build is the server's command, said as text: no control starts it, and the page never asks for it", async () => {
    const w = await world();
    const section = await getAs(w, SECTION);
    const text = textOf(mainOf(section.text));
    expect(text).toContain(ADMIN_MAPS_WORDS.buildByCommand);
    expect(text).toContain("ospreyflow map build synthetic-county --unit");
    expect(mainOf(section.text)).not.toMatch(/build-basemap/);
    for (const path of [`${SECTION}&build=1`, `${SECTION}&action=build`]) {
      expect(notFoundProblems(await postAs(w, path, { region: "synthetic-county" }), await getAs(w, NOWHERE)), path).toEqual([]);
    }
    expect(w.conduit.calls.some((c) => c.url.includes("build-basemap"))).toBe(false);
  });

  it("MG29: verify is one POST answered by its own page in words; a check's raw text is never shown", async () => {
    const w = await world({ verifyAnswer: { status: 200, body: { passed: false, issues: [{ provider_id: "ogc-synthetic", check: "crs", detail: "raw projection error from https://ogc.example.test/wmts" }, { provider_id: "hosted-synthetic", check: "attribution", detail: "provider declares no attribution" }] } } });
    expect(formsOf((await getAs(w, VERIFY)).text).find((f) => f.action === VERIFY)?.fields).toEqual(["_csrf"]);
    w.conduit.calls.splice(0);
    const res = await postAs(w, VERIFY, {});
    expect(res.status).toBe(200);
    expect(writes(w.conduit)).toEqual(["POST /v1/admin/geospatial/verify "]);
    const text = textOf(mainOf(res.text));
    expect(text).toContain(ADMIN_MAPS_WORDS.verifyFound);
    expect(text).toContain(`ogc-synthetic: ${ADMIN_MAPS_WORDS.checkWords("crs")}`);
    expect(text).toContain("hosted-synthetic: provider declares no attribution");
    expect(res.text).not.toContain("raw projection error");
    expect(res.text).not.toContain("ogc.example.test");
    const p = await world();
    expect(textOf(mainOf((await postAs(p, VERIFY, {})).text))).toContain(ADMIN_MAPS_WORDS.verifyPassed);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("MG30: every write by a person without the right: the 404 page, nothing sent", async () => {
    for (const [path, fields] of [
      [NEW_AREA, newArea()],
      [REMOVE_DEPOT, { confirm: "yes" }],
      [SCHEDULE, { every_hours: "6" }],
      [PREFETCH, {}],
      [VERIFY, {}],
    ] as const) {
      const w = await world({ rights: ["administer_system"] });
      expect(rightRefusalProblems(await postAs(w, path, fields), "manage_geospatial"), path).toEqual([]);
      expect(writes(w.conduit), path).toEqual([]);
      expect(calls(w.conduit), path).toEqual(["GET /v1/admin/maps"]);
    }
  });

  it("MG31: no anti-forgery token: refused before the handler, nothing sent", async () => {
    for (const path of [NEW_AREA, REMOVE_DEPOT, SCHEDULE, PREFETCH, VERIFY]) {
      const w = await world();
      expect((await postAs(w, path, { confirm: "yes", every_hours: "6" }, null)).status, path).toBe(403);
      expect(w.conduit.calls, path).toEqual([]);
    }
  });

  it("MG32: each form is a plain HTML post with a submit button: no script, no handler, no inline style", async () => {
    const w = await world();
    for (const path of [NEW_AREA, REMOVE_DEPOT, SCHEDULE, PREFETCH, VERIFY]) {
      const res = await getAs(w, path);
      expect(strip(res.text), path).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
      for (const form of formsOf(res.text)) expect(form.method, path).toBe("post");
      expect(mainOf(res.text), path).toMatch(/<button type="submit"/);
    }
    expect(inputNamed((await getAs(w, NEW_AREA)).text, "zoom_min")).toContain('value="10"');
  });
});
