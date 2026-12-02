/**
 * Admin › Maps, read-only, a section of the Admin page on the GOV.UK tree (slice AD3r; ADR-147; ADR-152 decisions 5 and 12; scenario MG
 * of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first; the owner's key rules: never reveal). Map data here is synthetic, and no provider
 * is reached (rule 9).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a tier or a key's state said by its identifier, or a key drawn                                                     -> MG1, MG4
 *  - the history asked after the view's refusal, or the view drawn alone after the history's                            -> MG2, MG3
 *  - an area dropped, or the schedule not said                                                                          -> MG5
 *  - who made a change or set a key named                                                                               -> MG6
 *  - a control in the main landmark, a stop out of order                                                                -> MG7, MG8
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_MAPS_WORDS } from "../../server/views/adminMapsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { MANAGE_GEOSPATIAL, mapsConduit, mapsHistoryBody, mapsViewBody } from "./adminMapsConduit.js";
import type { MapsConduit, MapsConduitOptions } from "./adminMapsConduit.js";
import type * as Real from "@ospreyflow/glass-shared";
import type * as Stub from "../../server/types/glassShared.js";

type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.MAP_KEY_WORDS, typeof Stub.MAP_KEY_WORDS>,
  Conforms<typeof Real.MAP_TIER_WORDS, typeof Stub.MAP_TIER_WORDS>,
  Conforms<typeof Real.MAP_SCHEDULES, typeof Stub.MAP_SCHEDULES>,
] = [true, true, true];

const SECTION = "/admin?section=maps";
const NOWHERE = "/nothing-is-served-here";
const PLANTED_KEY = "sk-test-0000-synthetic";

const conduits: MapsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: MapsConduit;
  cookie: string;
  store: MemorySessionStore;
  logged: string[];
}

async function world(options: Partial<MapsConduitOptions> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await mapsConduit({ readers: [{ token, rights: rights ?? [MANAGE_GEOSPATIAL] }], ...rest });
  conduits.push(conduit);
  const store = new MemorySessionStore({ clock: testClock() });
  const logged: string[] = [];
  const app = createApp({
    store,
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    log: (message: string) => void logged.push(message),
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, store, logged };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const calls = (c: MapsConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];
function rowsOf(html: string, caption: string): string[][] {
  const table = [...mainOf(html).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)].find((t) => textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(t[1] as string)?.[1] ?? "") === caption);
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table?.[1] ?? "")?.[1] ?? "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)));
}
const PEOPLE = ["Keyholder Synthetic", "Mapper Synthetic"];

describe("Admin › Maps (the govuk tree)", () => {
  it("MG1: each provider's tier and key in the React section's words, never an identifier; the default marked", async () => {
    const res = await getAs(await world(), SECTION);
    expect(res.status).toBe(200);
    const rows = rowsOf(res.text, ADMIN_MAPS_WORDS.providersCaption);
    expect(rows.map((r) => r[0])).toEqual([`Local streets (local-streets) ${ADMIN_MAPS_WORDS.isDefault}`, "Hosted tiles (synthetic) (hosted-synthetic)", "OGC service (synthetic) (ogc-synthetic)"]);
    expect(rows.map((r) => r[1])).toEqual(["Tier 1: OpenStreetMap, built here", "Tier 3: hosted, through the Conduit", "Tier 4: an OGC service"]);
    expect(rows.map((r) => r[3]?.split(" Set on ")[0])).toEqual(["No key needed", "Key set", "Key from the installer's settings"]);
    expect(rows[1]?.[3]).toContain("Set on 21 Nov 2026");
    expect(rows[0]?.[2]).toBe("© OpenStreetMap contributors ODbL-1.0: © OpenStreetMap contributors");
    expect(rows.map((r) => r[4])).toEqual(["Ready", "Ready", "A key is named in osprey.yaml"]);
    for (const row of rows) expect(row[3]).not.toMatch(/^(?:set|env|none)\b/);
    expect(textOf(mainOf(res.text))).toContain(ADMIN_MAPS_WORDS.changedHere);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("MG2: a person without the right: the view refused, the 404 page, the history not asked", async () => {
    const w = await world({ rights: ["administer_system"] });
    expect(rightRefusalProblems(await getAs(w, SECTION), "manage_geospatial")).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/maps"]);
  });

  it("MG3: the history refused after the view: the 404 page, nothing of the section, nothing more asked", async () => {
    const w = await world({ answers: { history: { status: 403, body: {} } } });
    const res = await getAs(w, SECTION);
    expect(notFoundProblems(res, await getAs(w, NOWHERE))).toEqual([]);
    expect(res.text).not.toContain("Local streets");
    expect(calls(w.conduit).filter((c) => c.includes("/v1/me/rights"))).toEqual([]);
  });

  it("MG4: a provider is drawn from its named fields alone: a key planted in the answer is nowhere, nor its address or credential", async () => {
    const view = mapsViewBody();
    const providers = (view["providers"] as Record<string, unknown>[]).map((p) => ({ ...p, key: PLANTED_KEY, provider: { ...(p["provider"] as object), api_key: PLANTED_KEY } }));
    const w = await world({ view: { ...view, providers } });
    const res = await getAs(w, SECTION);
    expect(res.status).toBe(200);
    expect(res.text).not.toContain(PLANTED_KEY);
    // The address a key goes to and the installer's variable name are not the page's to show.
    for (const hidden of ["tiles.example.test", "OGC_SYNTHETIC_KEY", "{credential}"]) expect(res.text).not.toContain(hidden);
    expect(JSON.stringify([...(w.store as unknown as { entries: Map<string, unknown> }).entries])).not.toContain(PLANTED_KEY);
    expect(w.logged.join("\n")).not.toContain(PLANTED_KEY);
  });

  it("MG5: the local basemap, the prefetch areas as boxes and zooms, the schedule in words and the next run", async () => {
    const res = await getAs(await world(), SECTION);
    const basemaps = rowsOf(res.text, ADMIN_MAPS_WORDS.basemapCaption);
    expect(basemaps).toEqual([
      ["local-streets", "basemap-synthetic.pmtiles", "Built 20 Nov 2026 06:00 UTC, 52.4 MB"],
      [ADMIN_MAPS_WORDS.glyphFonts, "Noto Sans Regular", "Installed"],
    ]);
    const areas = rowsOf(res.text, ADMIN_MAPS_WORDS.areasCaption);
    expect(areas.map((r) => r[0])).toEqual(["Depot north", "Supplier yard"]);
    expect(areas[0]?.slice(1)).toEqual(["hosted-synthetic", "-1.5, 52.4 to -1.4, 52.5; zooms 10 to 14 (1,234 tiles)", "28 Nov 2026 02:00 UTC: 200 fetched, 1,034 already kept"]);
    expect(areas[1]?.[3]).toBe(ADMIN_MAPS_WORDS.notRunYet);
    const text = textOf(mainOf(res.text));
    expect(text).toContain(`${ADMIN_MAPS_WORDS.scheduleLabel}: Every day`);
    expect(text).toContain(ADMIN_MAPS_WORDS.nextRun("30 Nov 2026 02:00 UTC"));
    const none = await getAs(await world({ view: mapsViewBody({ areas: [], schedule: { every_hours: null }, next_run_at: null }) }), SECTION);
    expect(textOf(mainOf(none.text))).toContain(ADMIN_MAPS_WORDS.noAreas);
    expect(textOf(mainOf(none.text))).toContain(`${ADMIN_MAPS_WORDS.scheduleLabel}: By hand only`);
  });

  it("MG6: the history says when, what, which provider and the outcome; never who", async () => {
    const res = await getAs(await world(), SECTION);
    const history = rowsOf(res.text, ADMIN_MAPS_WORDS.historyCaption);
    expect(history.map((r) => r.slice(1))).toEqual([["key set", "hosted-synthetic", "set"], ["areas changed", "", "saved"]]);
    for (const p of PEOPLE) expect(res.text).not.toContain(p);
    expect(mapsHistoryBody()["entries"]).toHaveLength(2);
  });

  it("MG7: no form or control in the main landmark; no map drawn", async () => {
    const res = await getAs(await world(), SECTION);
    expect(mainOf(res.text)).not.toMatch(/<(form|input|button|select|textarea|canvas|svg)\b/);
    expect(strip(res.text)).not.toMatch(/<script\b(?![^>]*application\/json)|\son[a-z]+=|\sstyle=/);
  });

  it("MG8: the reads are the view, then the history, once each, then the rights; a failure is 502 with nothing drawn", async () => {
    const w = await world();
    await getAs(w, SECTION);
    expect(calls(w.conduit)).toEqual(["GET /v1/admin/maps", "GET /v1/admin/maps/history", "GET /v1/me/rights", ...FRAME_READS]);
    for (const answers of [{ view: { status: 500, body: {} } }, { view: { status: 200, body: { providers: "x" } } }, { history: { status: 200, body: { entries: [{ at: 1 }] } } }]) {
      const failed = await getAs(await world({ answers }), SECTION);
      expect(failed.status, JSON.stringify(answers)).toBe(502);
      expect(textOf(mainOf(failed.text))).toContain(ADMIN_MAPS_WORDS.unreadable);
    }
    expect(notFoundProblems(await getAs(w, `${SECTION}&provider=x`), await getAs(w, NOWHERE))).toEqual([]);
  });
});
