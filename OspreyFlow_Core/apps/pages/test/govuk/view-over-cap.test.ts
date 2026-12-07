/**
 * The case past the cap on a saved view's page (slice GG2f3; scenario GV29, GV30, GV35 and GV36), as the owner's answer of 7 December 2026
 * left it (R146; R96 whole; C-0154 Q2): no saved views of any kind in 0.7.5, so the page says the cap's figure, its two options in words
 * and *Try again*, and offers no *Save a smaller view*; the form's post is no page's. (GV31 to GV34 and GV37 were the form's, and went
 * with it.) The real page service started for the GOV.UK tree and the real page list, in front of a fixture Conduit that records every
 * call and refuses what the real routes refuse (`viewOverCapConduit.ts`). Synthetic throughout (rule 9).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a smaller view's form, or `save_as_view`'s words, offered again; the two options, the figure or Try again not said   -> GV29
 *  - the form's post, of any shape, still saving, opening or deleting a view, or answered as anything but the 404 page    -> GV30
 *  - a call made with anything but the person's bearer; a case they may not open told apart; a write of any kind         -> GV35
 *  - the ontology or the case's contents read for a page that now offers nothing to choose; an internal id in the page    -> GV36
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
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const writes = (calls: Recorded[]): string[] => calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.path}`);
const window: [string, string][] = [["from-day", "3"], ["from-month", "3"], ["from-year", "2026"], ["to-day", "9"], ["to-month", "3"], ["to-year", "2026"]];

describe("a saved view past the cap: the two options and Try again, and no smaller view (GG2f3, as R146 left it)", () => {
  it("GV29: the 409 page says the figure, the cap's two options in words and Try again, and offers no form and no smaller view", async () => {
    const w = await worldOf();
    const res = await overCapPage(w);
    expect(res.status).toBe(409);
    const text = mainText(res.text);
    expect(text).toContain("Too many for the canvas: 40 nodes against a limit of 20.");
    expect(text).not.toContain("None of these has a page in this service yet.");
    for (const option of OVER_CAP_WORDS.options) expect(text).toContain(option);
    expect([...res.text.matchAll(/<li>([^<]*)<\/li>/g)].map((m) => unescape(m[1] as string)).filter((li) => (OVER_CAP_WORDS.options as readonly string[]).includes(li))).toEqual([...OVER_CAP_WORDS.options]);
    expect(res.text).toContain(`<a href="/cases/views?case=${CASE}&amp;view=${VIEW}">${OVER_CAP_WORDS.tryAgain}</a>`);
    expect(text).not.toMatch(/smaller view/i);
    expect(res.text).not.toMatch(/<form method="post" action="\/cases\/views"/);
    expect(res.text).not.toContain('name="type" type="checkbox"');
  });

  it("GV30: the form's post, of any shape, is the page of a path nothing serves, and nothing is asked", async () => {
    const w = await worldOf();
    const unknown = await request(w.app).get("/nothing-is-served-here").set("Cookie", w.cookie);
    w.fixture.calls.splice(0);
    const shapes: [string, string][][] = [
      [["type", "Supplier"], ["type", "Vehicle"]], // two types
      [["type", "Supplier"], ...window], // types and a window
      window, // a window alone
      [], // nothing chosen
      [["type", "Supplier"], ["from-day", "31"], ["from-month", "2"], ["from-year", "2026"]], // a date that is not one
    ];
    for (const pairs of shapes) {
      const res = await save(w, pairs);
      expect(res.status, JSON.stringify(pairs)).toBe(404);
      expect(withoutNonce(res.text), JSON.stringify(pairs)).toBe(withoutNonce(unknown.text));
    }
    // From the live graph's form as it was (`back=graph`), and with the kind of links.
    expect((await save(w, [["type", "Supplier"]], [["case", CASE], ["kind", "edges"], ["back", "graph"], ["name", "X"]])).status).toBe(404);
    expect(w.fixture.calls).toEqual([]);
    expect(w.fixture.views.map((v) => v.id)).toEqual([VIEW]);
  });

  it("GV35: every call is the person's; a case they may not open is the one 404; nothing is written, for anyone", async () => {
    const w = await worldOf();
    await overCapPage(w);
    expect(w.fixture.calls.length).toBeGreaterThan(0);
    for (const call of w.fixture.calls) expect(call.bearer).toBe(w.token);
    expect(writes(w.fixture.calls)).toEqual([]);
    // Another unit's case, and one the reader holds no level on: the one 404 page, from the page or a hand post.
    const outside = await worldOf({ cases: [] });
    expect((await overCapPage(outside)).status).toBe(404);
    expect((await save(outside, [["type", "Supplier"]])).status).toBe(404);
    expect((await save(w, [["type", "Supplier"]], [["case", "c-other-unit"], ["kind", "nodes"], ["back", "graph"], ["name", "X"]])).status).toBe(404);
    // No right to investigate: a hand post is the same 404, and nothing is sent.
    const viewer = await worldOf({ rights: [] });
    expect((await save(viewer, [["type", "Supplier"]])).status).toBe(404);
    expect(writes(viewer.fixture.calls)).toEqual([]);
    // A form without the person's token is the CSRF guard's, never sent on.
    const forged = await request(w.app).post("/cases/views").set("Cookie", w.cookie).type("form").send(new URLSearchParams([["case", CASE], ["kind", "nodes"], ["back", "graph"], ["name", "X"], ["type", "Supplier"]]).toString());
    expect(forged.status).toBe(403);
    expect(writes(outside.fixture.calls)).toEqual([]);
  });

  it("GV36: the page reads only the view, never the ontology or the case's contents, and no internal id is in the page", async () => {
    const w = await worldOf();
    const res = await overCapPage(w);
    expect(w.fixture.calls.map((c) => `${c.method} ${c.path}`)).toEqual([`GET /v1/investigations/${CASE}/views/${VIEW}`]);
    for (const item of ITEMS) expect(res.text).not.toContain(item.id);
    expect(res.text).not.toContain("Hidden Person");
  });
});
