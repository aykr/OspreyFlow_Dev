/**
 * The case past the cap on a saved view's page (slice GG2f3; scenario GV29 to GV37): *Save a smaller view* as a working form, posted to
 * the page's own path, and *Try again*. The real page service started for the GOV.UK tree and the real page list, in front of a fixture
 * Conduit that records every call and refuses what the real routes refuse (`viewOverCapConduit.ts`). Synthetic throughout (rule 9).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - "None of these has a page" left, a choice not offered, the types not the ontology's                    -> GV29, GV36
 *  - the filter in the workspace client's names, a second write, no open, no 303                             -> GV30, GV37
 *  - a window alone sent against a cap of items; nothing chosen, a bad date or a reversed window sent        -> GV31, GV32
 *  - a view that cannot help kept, or its removal claimed when it failed                                      -> GV33, GV34
 *  - a call made with anything but the person's bearer; a DELETE after a refused save; a refusal told apart  -> GV35
 */
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { OVER_CAP_WORDS } from "../../server/views/viewOverCapWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { overCapConduit } from "./viewOverCapConduit.js";
import type { OverCapConduit, OverCapItem, OverCapOptions, Recorded } from "./viewOverCapConduit.js";

const CASE = "c-depot";
const UNIT = "depot-unit";
const READER = "acct-reader";
const VIEW = "v-everything";
const TYPES = ["Supplier", "Order", "Delivery", "Vehicle", "Person"];
// Synthetic: 6 suppliers, 30 orders, 3 vehicles, 2 people, no deliveries; a cap of 20 items.
const ITEMS: OverCapItem[] = [
  ...Array.from({ length: 6 }, (_, i) => ({ id: `it-s${i}`, type: "Supplier", name: `Supplier ${i}` })),
  ...Array.from({ length: 30 }, (_, i) => ({ id: `it-o${i}`, type: "Order", name: `Order ${i}` })),
  ...Array.from({ length: 3 }, (_, i) => ({ id: `it-v${i}`, type: "Vehicle", name: `Van ${i}` })),
  { id: "it-p0", type: "Person", name: "Rowan Hale" },
  // Kept from the reader by the adapter's filter: never counted, never named.
  { id: "it-p1", type: "Person", name: "Hidden Person", hiddenFrom: [READER] },
];
const CAP = 20;

const fixtures: OverCapConduit[] = [];
afterEach(async () => {
  while (fixtures.length > 0) await fixtures.pop()?.stop();
});

interface World {
  app: ReturnType<typeof createApp>;
  fixture: OverCapConduit;
  token: string;
  cookie: string;
  csrf: string;
}

async function worldOf(over: Partial<OverCapOptions> & { rights?: string[]; cases?: string[] } = {}): Promise<World> {
  const token = bearer();
  const fixture = await overCapConduit({
    readers: [{ token, id: READER, unit: UNIT, rights: over.rights ?? ["investigate"], cases: over.cases ?? [CASE] }],
    cases: [{ id: CASE, owning_unit: UNIT }, { id: "c-other-unit", owning_unit: "another-unit" }],
    views: [{ id: VIEW, case_id: CASE, name: "Everything", created_by: READER, shared: false, items: ITEMS.map((i) => i.id) }],
    items: ITEMS,
    entityTypes: TYPES,
    cap: CAP,
    ...over,
  });
  fixtures.push(fixture);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: fixture.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const signed = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(signed);
  const home = await request(app).get("/").set("Cookie", cookie);
  fixture.calls.splice(0);
  return { app, fixture, token, cookie, csrf: csrfFromPage(home.text) };
}

const overCapPage = (w: World) => request(w.app).get(`/cases/views?case=${CASE}&view=${VIEW}`).set("Cookie", w.cookie);
function save(w: World, pairs: [string, string][], base: [string, string][] = [["case", CASE], ["kind", "nodes"], ["back", `view:${VIEW}`], ["name", "Suppliers and vans"]]) {
  const all: [string, string][] = [["_csrf", w.csrf], ...base, ...pairs];
  return request(w.app).post("/cases/views").set("Cookie", w.cookie).type("form").send(new URLSearchParams(all).toString());
}
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const mainText = (html: string): string => unescape(textOf(/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? ""));
const writes = (calls: Recorded[]): string[] => calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.path}`);
const window: [string, string][] = [["from-day", "3"], ["from-month", "3"], ["from-year", "2026"], ["to-day", "9"], ["to-month", "3"], ["to-year", "2026"]];

describe("a saved view past the cap: Save a smaller view and Try again (GG2f3)", () => {
  it("GV29: the 409 page offers the form with the ontology's types in its order, Try again and the batch sentence; never 'None of these…'", async () => {
    const w = await worldOf();
    const res = await overCapPage(w);
    expect(res.status).toBe(409);
    const text = mainText(res.text);
    expect(text).toContain("Too many for the canvas: 40 nodes against a limit of 20.");
    expect(text).not.toContain("None of these has a page in this service yet.");
    expect([...res.text.matchAll(/name="type" type="checkbox" value="([^"]+)"/g)].map((m) => m[1])).toEqual(TYPES);
    expect(text).toContain(OVER_CAP_WORDS.formTitle);
    expect(text).toContain(OVER_CAP_WORDS.batch);
    expect(res.text).toContain(`<a href="/cases/views?case=${CASE}&amp;view=${VIEW}">${OVER_CAP_WORDS.tryAgain}</a>`);
    expect(res.text).toMatch(/<form method="post" action="\/cases\/views"/);
    expect(res.text).toContain(`name="_csrf" value="${w.csrf}"`);
  });

  it("GV30: two types and no window send exactly the name and entity_types, then one open of the new view, then a 303 to it", async () => {
    const w = await worldOf();
    const res = await save(w, [["type", "Supplier"], ["type", "Vehicle"]]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`/cases/views?case=${CASE}&view=v-smaller-1`);
    const posts = w.fixture.calls.filter((c) => c.method === "POST");
    expect(posts.map((c) => c.body)).toEqual([{ name: "Suppliers and vans", filter: { entity_types: ["Supplier", "Vehicle"] } }]);
    expect(w.fixture.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /v1/ontology", `POST /v1/investigations/${CASE}/views`, `GET /v1/investigations/${CASE}/views/v-smaller-1`]);
    // A window goes as the day's start and the end of its last day, in the route's names.
    const w2 = await worldOf();
    await save(w2, [["type", "Supplier"], ...window]);
    expect(w2.fixture.calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Suppliers and vans", filter: { entity_types: ["Supplier"], valid_from: "2026-03-03T00:00:00Z", valid_to: "2026-03-09T23:59:59Z" } });
  });

  it("GV31: a window alone against a cap of items is refused in the workspace's words, and nothing is sent", async () => {
    const w = await worldOf();
    const res = await save(w, window);
    expect(res.status).toBe(422);
    expect(mainText(res.text)).toContain(OVER_CAP_WORDS.windowAlone);
    expect(writes(w.fixture.calls)).toEqual([]);
    // Against a cap of links, a window alone may be tried.
    const w2 = await worldOf();
    await save(w2, window, [["case", CASE], ["kind", "edges"], ["back", `view:${VIEW}`], ["name", "March"]]);
    expect(w2.fixture.calls.find((c) => c.method === "POST")?.body).toEqual({ name: "March", filter: { valid_from: "2026-03-03T00:00:00Z", valid_to: "2026-03-09T23:59:59Z" } });
  });

  it("GV32: nothing chosen, a date that is not one, or a window that ends before it starts, is refused on the page; nothing sent", async () => {
    const w = await worldOf();
    const nothing = await save(w, []);
    expect(nothing.status).toBe(422);
    expect(mainText(nothing.text)).toContain("Choose entity types, a date window, or both.");
    expect(nothing.text).toMatch(/class="govuk-error-summary"[^>]*tabindex="-1"[^>]*autofocus/);
    const bad = await save(w, [["type", "Supplier"], ["from-day", "31"], ["from-month", "2"], ["from-year", "2026"]]);
    expect(mainText(bad.text)).toContain(OVER_CAP_WORDS.badDate("from"));
    const reversed = await save(w, [["type", "Supplier"], ["from-day", "9"], ["from-month", "3"], ["from-year", "2026"], ["to-day", "3"], ["to-month", "3"], ["to-year", "2026"]]);
    expect(mainText(reversed.text)).toContain(OVER_CAP_WORDS.reversed);
    // A type the page did not offer is no choice; what was typed is kept.
    const unknown = await save(w, [["type", "Depot"]]);
    expect(mainText(unknown.text)).toContain("Choose entity types, a date window, or both.");
    expect(reversed.text).toContain('value="Suppliers and vans"');
    expect(writes(w.fixture.calls)).toEqual([]);
  });

  it("GV33: the new view still past the cap is deleted, and the form says so with 'No view was kept.'", async () => {
    const w = await worldOf();
    const res = await save(w, [["type", "Order"]]);
    expect(res.status).toBe(409);
    expect(mainText(res.text)).toContain("Too many for the canvas: 30 nodes against a limit of 20. No view was kept. Narrow the choice and try again.");
    expect(writes(w.fixture.calls)).toEqual([`POST /v1/investigations/${CASE}/views`, `DELETE /v1/investigations/${CASE}/views/v-smaller-1`]);
    expect(w.fixture.views.map((v) => v.id)).toEqual([VIEW]);
    // A delete that fails is said, never claimed.
    const w2 = await worldOf({ deleteFails: true });
    const kept = await save(w2, [["type", "Order"]]);
    expect(mainText(kept.text)).toContain('The view "Suppliers and vans" was saved and could not be removed: delete it from Saved views.');
  });

  it("GV34: the new view holding nothing is deleted, and 'Nothing matched that choice.'", async () => {
    const w = await worldOf();
    const res = await save(w, [["type", "Delivery"]]);
    expect(res.status).toBe(422);
    expect(mainText(res.text)).toContain("Nothing matched that choice. No view was kept. Choose other types or dates.");
    expect(writes(w.fixture.calls)).toEqual([`POST /v1/investigations/${CASE}/views`, `DELETE /v1/investigations/${CASE}/views/v-smaller-1`]);
  });

  it("GV35: every call is the person's; a case they may not open is the one 404; without investigate the page says so and nothing is deleted", async () => {
    const w = await worldOf();
    await overCapPage(w);
    await save(w, [["type", "Supplier"]]);
    expect(w.fixture.calls.length).toBeGreaterThan(3);
    for (const call of w.fixture.calls) expect(call.bearer).toBe(w.token);
    // Another unit's case, and one the reader holds no level on: the one 404 page, from the page or the save.
    const outside = await worldOf({ cases: [] });
    expect((await overCapPage(outside)).status).toBe(404);
    const refused = await save(outside, [["type", "Supplier"]]);
    expect(refused.status).toBe(404);
    expect(writes(outside.fixture.calls).filter((c) => c.startsWith("DELETE"))).toEqual([]);
    const other = await save(w, [["type", "Supplier"]], [["case", "c-other-unit"], ["kind", "nodes"], ["back", "graph"], ["name", "X"]]);
    expect(other.status).toBe(404);
    // No right to investigate: the route's 403 in the page's words, and no DELETE for a view never made.
    const viewer = await worldOf({ rights: [] });
    const no = await save(viewer, [["type", "Supplier"]]);
    expect(no.status).toBe(403);
    expect(mainText(no.text)).toContain(OVER_CAP_WORDS.rightNeeded);
    expect(writes(viewer.fixture.calls)).toEqual([`POST /v1/investigations/${CASE}/views`]);
    // A form without the person's token is the CSRF guard's, never sent on.
    const forged = await request(w.app).post("/cases/views").set("Cookie", w.cookie).type("form").send(new URLSearchParams([["case", CASE], ["kind", "nodes"], ["back", "graph"], ["name", "X"], ["type", "Supplier"]]).toString());
    expect(forged.status).toBe(403);
  });

  it("GV36: the types are the ontology's, never the case's contents, and no internal id is in the page but the new view's link", async () => {
    const w = await worldOf({ entityTypes: ["Supplier", "Depot"] });
    const res = await overCapPage(w);
    // The case holds Orders and People; the ontology names Supplier and Depot: the form offers what the ontology says.
    expect([...res.text.matchAll(/name="type" type="checkbox" value="([^"]+)"/g)].map((m) => m[1])).toEqual(["Supplier", "Depot"]);
    for (const item of ITEMS) expect(res.text).not.toContain(item.id);
    expect(res.text).not.toContain("Hidden Person");
    const failed = await worldOf({ ontologyFails: true });
    expect(mainText((await overCapPage(failed)).text)).toContain(OVER_CAP_WORDS.noTypes);
  });

  it("GV37: the fixture refuses as the route does: the workspace client's entityTypes, an empty filter and a reversed window are 422", async () => {
    const w = await worldOf({ views: [{ id: VIEW, case_id: CASE, name: "Everything", created_by: READER, shared: false, items: ITEMS.map((i) => i.id) }, { id: "v-theirs", case_id: CASE, name: "Theirs", created_by: "acct-other", shared: true, items: [] }] });
    const theirs = await fetch(`${w.fixture.url}/v1/investigations/${CASE}/views/v-theirs`, { method: "DELETE", headers: { Authorization: `Bearer ${w.token}` } });
    expect(theirs.status).toBe(403);
    const post = async (body: unknown): Promise<number> =>
      (await fetch(`${w.fixture.url}/v1/investigations/${CASE}/views`, { method: "POST", headers: { Authorization: `Bearer ${w.token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) })).status;
    expect(await post({ name: "A", filter: { entityTypes: ["Supplier"] } })).toBe(422);
    expect(await post({ name: "A", filter: {} })).toBe(422);
    expect(await post({ name: "A", filter: { valid_from: "2026-03-09T00:00:00Z", valid_to: "2026-03-03T00:00:00Z" } })).toBe(422);
    expect(await post({ name: "A", filter: { entity_types: ["Supplier"] } })).toBe(201);
    const del = await fetch(`${w.fixture.url}/v1/investigations/${CASE}/views/${VIEW}`, { method: "DELETE", headers: { Authorization: `Bearer ${bearer()}` } });
    expect(del.status).toBe(401);
  });
});
