/**
 * Admin › Maps: a provider added, edited, removed and made the default, and its key set, rotated and removed, on the GOV.UK tree (slice
 * AD3s; ADR-147; ADR-152 decisions 5 and 12; scenario MG, rows MG9 to MG20, of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first; the
 * owner's key rules and his O-A7 (a); O-A8 recorded only). A map key takes AD3p1's path exactly: one password field, never filled, the
 * form body read by the service's 16 KB reader with the anti-forgery check first, the view read first as the person, the key sent once as
 * the Conduit's own JSON body and kept nowhere. The proof is the real service over the Maps fixture, which refuses what the real routes
 * refuse and records every body (`adminMapsConduit.ts`, `adminMapsWorld.ts`). Every provider and key is synthetic (rule 9).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a form or a provider's page drawn for a person the Conduit refuses                                                -> MG9
 *  - an added provider sent with anything but `{"provider": …}`                                                          -> MG10
 *  - an edit sending a key, or a changed address not said to remove the key                                            -> MG11
 *  - a refusal's raw detail shown, or a provider removed on the first press                                            -> MG12
 *  - the default offered on the default, or sent as anything but `{"default": id}`                                      -> MG13
 *  - the key sent other than once as `{"key": …}`, or found anywhere afterwards                                       -> MG14
 *  - a refused key drawn back, or a key sent to a provider that takes none                                              -> MG15
 *  - the key removed on the first press                                                                               -> MG16
 *  - a field's refusal said as a failure                                                                              -> MG17
 *  - a write by a person without the right sent on                                                                     -> MG18
 *  - a write without the anti-forgery token carried out                                                                 -> MG19
 *  - a form needing a script                                                                                          -> MG20
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { ADMIN_MAPS_WORDS } from "../../server/views/adminMapsWords.js";
import { FRAME_READS } from "../support/frameRead.js";
import { textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { AREA_USES, BROWSER_FETCHED_KEY, DEFAULT_REMOVED, mapRefused } from "./adminMapsConduit.js";
import type { Call, MapsConduit } from "./adminMapsConduit.js";
import { KEY, NOWHERE, SECTION, calls, formsOf, getAs, inputNamed, keyFoundIn, mainOf, mapsWorld, notFoundProblems, postAs, strip, writes } from "./adminMapsWorld.js";

const HOSTED = `${SECTION}&provider=hosted-synthetic`;
const LOCAL = `${SECTION}&provider=local-streets`;
const OGC = `${SECTION}&provider=ogc-synthetic`;
const EDIT_HOSTED = `${HOSTED}&edit=1`;
const ADD = `${SECTION}&add=1`;
const KEY_HOSTED = `${HOSTED}&action=key`;
const REMOVE_KEY_HOSTED = `${HOSTED}&action=remove-key`;
const REMOVE_OGC = `${OGC}&action=remove`;
const DEFAULT_OGC = `${OGC}&action=default`;

const conduits: MapsConduit[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  while (conduits.length > 0) await conduits.pop()?.stop();
});
const world = (options: Parameters<typeof mapsWorld>[1] = {}) => mapsWorld(conduits, options);
const bodyOf = (w: Awaited<ReturnType<typeof world>>, method: string, url: string): unknown => JSON.parse(w.conduit.calls.find((c) => c.method === method && c.url === url)?.body ?? "null");
/** The one call that may carry a map key: its own PUT. */
const carriesKey = (c: Call): boolean => c.method === "PUT" && /^\/v1\/admin\/maps\/providers\/[^/]+\/key$/.test(c.url);

/** The provider form's fields as posted for the hosted provider with nothing changed but `over`. */
const hostedForm = (over: Record<string, string> = {}): Record<string, string> => ({
  label: "Hosted tiles (synthetic)",
  kind: "raster",
  way: "address",
  address: "https://tiles.example.test/{z}/{x}/{y}.png?key={credential}",
  layer: "",
  tile_matrix_set: "",
  format: "",
  wmts_style: "",
  credential_param: "",
  proxy: "required",
  cache_days: "",
  style: "bundled:osprey-light",
  attribution: "Synthetic Tiles Ltd",
  licence_id: "Synthetic-Terms-1",
  client_scope: "per-deployment",
  redistributable: "yes",
  licence_note: "",
  ...over,
});
// Add a base map (the 6 December prototype; M1b): a tile file from the map folder, its name, credit and licence.
const newForm = (over: Record<string, string> = {}): Record<string, string> => ({
  label: "Supplier tiles (synthetic)",
  file: "file:///tiles/built/basemap-demo-region.pmtiles",
  attribution: "Supplier Maps Synthetic",
  licence_id: "Synthetic-Terms-2",
  ...over,
});

describe("Admin › Maps, providers and their keys (the govuk tree)", () => {
  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("MG9: a provider's page and its forms read the view first, as the person; a refusal or an unknown provider is the 404 page", async () => {
    const w = await world();
    const page = await getAs(w, HOSTED);
    expect(page.status).toBe(200);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/maps", "GET /v1/me/rights", ...FRAME_READS]);
    // A map's own page has its name as its heading (the 6 December prototype).
    expect(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(mainOf(page.text))?.[1]?.trim()).toBe("Hosted tiles (synthetic)");
    const section = await getAs(w, SECTION);
    expect(mainOf(section.text)).toContain('href="/admin?section=maps&amp;provider=hosted-synthetic"');
    expect(mainOf(section.text)).toContain('href="/admin?section=maps&amp;add=1"');
    const edit = await getAs(w, EDIT_HOSTED);
    expect(inputNamed(edit.text, "label")).toContain('value="Hosted tiles (synthetic)"');
    expect(formsOf(edit.text).find((f) => f.action === EDIT_HOSTED)?.fields).not.toContain("id");
    // Add a base map asks the name first; its id comes from the name (M1b).
    expect(formsOf((await getAs(w, ADD)).text).find((f) => f.action === ADD)?.fields[1]).toBe("label");
    const refused = await world({ rights: ["administer_system"] });
    for (const path of [HOSTED, EDIT_HOSTED, ADD, REMOVE_KEY_HOSTED, REMOVE_OGC]) {
      refused.conduit.calls.splice(0);
      expect(rightRefusalProblems(await getAs(refused, path), "manage_geospatial"), path).toEqual([]);
      expect(calls(refused.conduit), path).toEqual(["GET /v1/admin/maps"]);
    }
    for (const path of [`${SECTION}&provider=unknown`, `${HOSTED}&provider=local-streets`, `${HOSTED}&action=other`, KEY_HOSTED, DEFAULT_OGC, `${SECTION}&add=yes`]) {
      expect(notFoundProblems(await getAs(w, path), await getAs(w, NOWHERE)), path).toEqual([]);
    }
  });

  it("MG10: adding a base map is one POST of exactly {\"provider\": …} from its file, then a 303 to the section and its banner", async () => {
    const w = await world();
    const sent = await postAs(w, ADD, newForm());
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(SECTION);
    expect(writes(w.conduit).length).toBe(1);
    expect(bodyOf(w, "POST", "/v1/admin/maps/providers")).toEqual({
      provider: {
        id: "supplier-tiles-synthetic",
        label: "Supplier tiles (synthetic)",
        kind: "vector",
        source: "file:///tiles/built/basemap-demo-region.pmtiles",
        style: "bundled:osprey-dark",
        attribution: "Supplier Maps Synthetic",
        proxy: "none",
        licence: { id: "Synthetic-Terms-2", redistributable: false, client_scope: "per-deployment" },
      },
    });
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).toContain(ADMIN_MAPS_WORDS.checkedAndAdded("Supplier tiles (synthetic)"));
  });

  it("MG11: an edit says first that a new address removes the key, and sends no key; the banner says the key went", async () => {
    const w = await world();
    const form = await getAs(w, EDIT_HOSTED);
    expect(textOf(mainOf(form.text))).toContain(ADMIN_MAPS_WORDS.addressRemovesKey);
    expect(inputNamed(form.text, "key")).toBeUndefined();
    const sent = await postAs(w, EDIT_HOSTED, hostedForm({ address: "https://tiles-new.example.test/{z}/{x}/{y}.png?key={credential}" }));
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(HOSTED);
    const body = bodyOf(w, "PUT", "/v1/admin/maps/providers/hosted-synthetic") as { provider: Record<string, unknown> };
    expect(Object.keys(body)).toEqual(["provider"]);
    expect(body.provider["source"]).toBe("https://tiles-new.example.test/{z}/{x}/{y}.png?key={credential}");
    expect(body.provider["id"]).toBe("hosted-synthetic");
    const after = textOf(mainOf((await getAs(w, HOSTED)).text));
    expect(after).toContain(ADMIN_MAPS_WORDS.providerSaved("Hosted tiles (synthetic)", true));
    expect(after).toContain("No key");
    // An edit keeps what the form does not show, as React's `providerOf` keeps it: the installer's credential reference, for one.
    const o = await world();
    await postAs(o, `${OGC}&edit=1`, hostedForm({ label: "OGC service (synthetic)", way: "wmts", address: "https://ogc.example.test/wmts", layer: "base", attribution: "Synthetic Survey", licence_id: "OGL-UK-3.0", style: "" }));
    expect((bodyOf(o, "PUT", "/v1/admin/maps/providers/ogc-synthetic") as { provider: Record<string, unknown> }).provider["credential"]).toBe("env:OGC_SYNTHETIC_KEY");
    expect(writes(o.conduit).length).toBe(1);
  });

  it("MG12: removing a provider asks first; the default, or one an area uses, is refused in the Conduit's words, never its raw detail", async () => {
    const w = await world();
    expect(formsOf((await getAs(w, OGC)).text).some((f) => f.action.includes("action=remove"))).toBe(false);
    w.conduit.calls.splice(0);
    const asked = await getAs(w, REMOVE_OGC);
    expect(asked.status).toBe(200);
    expect(writes(w.conduit)).toEqual([]);
    expect(formsOf(asked.text).find((f) => f.action === REMOVE_OGC)?.fields).toEqual(["_csrf", "confirm"]);
    expect(notFoundProblems(await postAs(w, REMOVE_OGC, {}), await getAs(w, NOWHERE))).toEqual([]);
    const done = await postAs(w, REMOVE_OGC, { confirm: "yes" });
    expect(done.status).toBe(303);
    expect(writes(w.conduit)).toEqual(["DELETE /v1/admin/maps/providers/ogc-synthetic "]);
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).toContain(ADMIN_MAPS_WORDS.providerRemoved("OGC service (synthetic)"));
    // The default is not offered a removal; one an area uses is refused by the Conduit in its words.
    expect(notFoundProblems(await getAs(w, `${LOCAL}&action=remove`), await getAs(w, NOWHERE))).toEqual([]);
    const area = await postAs(w, `${HOSTED}&action=remove`, { confirm: "yes" });
    expect(area.status).toBe(409);
    expect(textOf(mainOf(area.text))).toContain(AREA_USES);
    const d = await world({ writeAnswer: mapRefused(409, DEFAULT_REMOVED) });
    expect(textOf(mainOf((await postAs(d, REMOVE_OGC, { confirm: "yes" })).text))).toContain(DEFAULT_REMOVED);
    const raw = await world({ writeAnswer: { status: 409, body: { detail: [{ msg: "raw-detail-synthetic" }] } } });
    const shown = await postAs(raw, REMOVE_OGC, { confirm: "yes" });
    expect(shown.text).not.toContain("raw-detail-synthetic");
    expect(textOf(mainOf(shown.text))).toContain(ADMIN_MAPS_WORDS.refused);
  });

  it("MG13: making a provider the default is one PUT of exactly {\"default\": id}; it is not offered on the default", async () => {
    const w = await world();
    expect(formsOf((await getAs(w, LOCAL)).text).some((f) => f.action.includes("action=default"))).toBe(false);
    expect(formsOf((await getAs(w, OGC)).text).find((f) => f.action === DEFAULT_OGC)?.fields).toEqual(["_csrf"]);
    w.conduit.calls.splice(0);
    const sent = await postAs(w, DEFAULT_OGC, {});
    expect(sent.status).toBe(303);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/maps/default ${JSON.stringify({ default: "ogc-synthetic" })}`]);
    expect(textOf(mainOf((await getAs(w, OGC)).text))).toContain(ADMIN_MAPS_WORDS.defaultSaid("OGC service (synthetic)"));
    // Now the default, it is offered no Make the default, and a post for it sends nothing.
    w.conduit.calls.splice(0);
    expect(notFoundProblems(await postAs(w, DEFAULT_OGC, {}), await getAs(w, NOWHERE))).toEqual([]);
    expect(writes(w.conduit)).toEqual([]);
  });

  it("MG14: no key is entered here (R105): a provider's page names the owner's command on the server and draws no key field; a key posted to it is the 404 page, nothing sent, the key nowhere", async () => {
    const w = await world();
    const page = await getAs(w, HOSTED);
    expect(inputNamed(page.text, "key")).toBeUndefined();
    expect(formsOf(page.text).some((f) => f.action === KEY_HOSTED)).toBe(false);
    expect(textOf(mainOf(page.text))).toContain(ADMIN_MAPS_WORDS.keyCommand("hosted-synthetic"));
    const sent = await postAs(w, KEY_HOSTED, { key: KEY });
    expect(sent.status).toBe(404);
    expect(writes(w.conduit)).toEqual([]);
    expect(keyFoundIn(w, carriesKey)).toEqual([]);
    // The fixture refuses the route as the Conduit does (rule 15): every caller, before any body is read.
    const direct = await fetch(`${w.conduit.url}/v1/admin/maps/providers/hosted-synthetic/key`, { method: "PUT", headers: { authorization: `Bearer ${w.token}` }, body: JSON.stringify({ key: KEY }) });
    expect(direct.status).toBe(403);
    expect(await direct.text()).not.toContain(KEY);
  });

  it("MG15: a tile server is added only from the approved list (R105): each by its name and credit, one POST of its id and no body; with the list empty, the page says the map is the tile pack and offers no server", async () => {
    const listed = { id: "listed-synthetic", label: "Listed tiles (synthetic)", kind: "raster", source: "https://tiles.listed.test/{z}/{x}/{y}.png", proxy: "required", attribution: "Listed Synthetic Ltd", licence: { id: "Listed-Terms-1", redistributable: false, client_scope: "per-deployment" } };
    const w = await world({ approvedServers: [listed] });
    const page = await getAs(w, ADD);
    expect(page.status).toBe(200);
    const form = formsOf(page.text).find((f) => f.fields.includes("server"));
    expect(form?.fields).toEqual(["_csrf", "way", "server"]);
    expect(textOf(mainOf(page.text))).toContain("Listed tiles (synthetic)");
    expect(textOf(mainOf(page.text))).toContain("Listed Synthetic Ltd");
    expect(page.text).not.toContain("tiles.listed.test");
    const sent = await postAs(w, ADD, { way: "approved", server: "listed-synthetic" });
    expect(sent.status).toBe(303);
    expect(writes(w.conduit)).toEqual(["POST /v1/admin/maps/approved/listed-synthetic "]);
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).toContain(ADMIN_MAPS_WORDS.checkedAndAdded("Listed tiles (synthetic)"));
    // A server the list does not offer is refused on the page, and nothing is sent.
    const other = await world({ approvedServers: [listed] });
    expect((await postAs(other, ADD, { way: "approved", server: "free-synthetic" })).status).toBe(400);
    expect(writes(other.conduit)).toEqual([]);
    // The list empty (0.7.5): the sentence, and no server to choose.
    const none = await world();
    const empty = await getAs(none, ADD);
    expect(textOf(mainOf(empty.text))).toContain(ADMIN_MAPS_WORDS.noApproved);
    expect(formsOf(empty.text).some((f) => f.fields.includes("server"))).toBe(false);
  });

  it("MG16: removing a key asks first; the confirmed form is one DELETE with no body, then a 303", async () => {
    const w = await world();
    expect(formsOf((await getAs(w, HOSTED)).text).some((f) => f.action.includes("remove-key"))).toBe(false);
    w.conduit.calls.splice(0);
    const asked = await getAs(w, REMOVE_KEY_HOSTED);
    expect(asked.status).toBe(200);
    expect(writes(w.conduit)).toEqual([]);
    expect(notFoundProblems(await postAs(w, REMOVE_KEY_HOSTED, {}), await getAs(w, NOWHERE))).toEqual([]);
    const done = await postAs(w, REMOVE_KEY_HOSTED, { confirm: "yes" });
    expect(done.status).toBe(303);
    expect(writes(w.conduit)).toEqual(["DELETE /v1/admin/maps/providers/hosted-synthetic/key "]);
    expect(textOf(mainOf((await getAs(w, HOSTED)).text))).toContain(ADMIN_MAPS_WORDS.keyRemovedSaid("Hosted tiles (synthetic)"));
    // A key from the installer's settings is not removed here, and a provider with none has nothing to remove.
    for (const path of [`${OGC}&action=remove-key`, `${LOCAL}&action=remove-key`]) {
      expect(notFoundProblems(await getAs(w, path), await getAs(w, NOWHERE)), path).toEqual([]);
    }
  });

  // M1b: a refused add keeps what was typed (MG38), where the old form came back empty.
  it("MG17: a field the Conduit refuses is said in its fixed words, never as a failure; the form drawn again with what was typed", async () => {
    const w = await world();
    const res = await postAs(w, ADD, newForm({ file: "ftp://elsewhere.example.test/map.pmtiles", attribution: "Typed attribution synthetic" }));
    expect(res.status).toBe(422);
    expect(textOf(mainOf(res.text))).toContain("provider.source: the address must be https:// or file://");
    expect(textOf(mainOf(res.text))).not.toContain(ADMIN_MAPS_WORDS.unreadable);
    expect(res.text).toContain('value="Typed attribution synthetic"');
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("MG18: every write by a person without the right: the 404 page, nothing sent, the key nowhere", async () => {
    for (const [path, fields] of [
      [ADD, newForm()],
      [EDIT_HOSTED, hostedForm()],
      [REMOVE_OGC, { confirm: "yes" }],
      [DEFAULT_OGC, {}],
      [KEY_HOSTED, { key: KEY }],
      [REMOVE_KEY_HOSTED, { confirm: "yes" }],
    ] as const) {
      const w = await world({ rights: ["administer_system"] });
      expect(rightRefusalProblems(await postAs(w, path, fields), "manage_geospatial"), path).toEqual([]);
      expect(writes(w.conduit), path).toEqual([]);
      expect(calls(w.conduit), path).toEqual(["GET /v1/admin/maps"]);
      expect(keyFoundIn(w, carriesKey)).toEqual([]);
    }
  });

  it("MG19: no anti-forgery token: refused before the handler, nothing sent, the key in no log line", async () => {
    for (const [path, fields] of [
      [KEY_HOSTED, { key: KEY }],
      [ADD, newForm()],
      [DEFAULT_OGC, {}],
    ] as const) {
      const w = await world();
      expect((await postAs(w, path, fields, null)).status, path).toBe(403);
      expect(w.conduit.calls, path).toEqual([]);
      expect(keyFoundIn(w, carriesKey)).toEqual([]);
    }
  });

  it("MG20: each form is a plain HTML post with a submit button: no script, no handler, no inline style", async () => {
    const w = await world();
    for (const path of [HOSTED, OGC, EDIT_HOSTED, ADD, REMOVE_KEY_HOSTED, REMOVE_OGC]) {
      const res = await getAs(w, path);
      expect(strip(res.text), path).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
      for (const form of formsOf(res.text)) expect(form.method, path).toBe("post");
      expect(mainOf(res.text), path).toMatch(/<button type="submit"/);
    }
  });
});
