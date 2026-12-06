/**
 * Admin › Maps as the 6 December prototype (`admin` › Maps, its map's page; WP part A, M1a; the conductor's 07:21 order): the base maps
 * people choose from, over the routes the section already has (ADR-147). Each base map by its name, the default tagged; where its tiles
 * come from, its detail levels, its health and whether it is live. A map's own page: back to Maps, its source, the credit shown on the
 * map, its detail, its health with Check now, its state; the default said, or Make this the default map for a live one; its key, set or
 * not, never shown back; and Remove, never for the default.
 *
 * What would be wrong, and the case that fails for it:
 *  - the providers' old table (an id, a tier, a key per row) where the prototype lists base maps                -> MG33
 *  - a map's page without the frame's way back to Maps, its own name as the heading, or Check now                -> MG34
 *  - the default offered again, a map not live offered as the default                                            -> MG34
 *  - a key shown back, or its words not saying it is never shown again; a key offered where none is needed      -> MG35
 *  - the default offered for removal, or what removal does to people who chose it left unsaid                    -> MG36
 *  - Add a base map with a free address, without the map folder's files, or with no Check it and add it          -> MG37
 *  - a file's base map not sent from the file, or the Conduit's refusal of a file that is not tiles lost          -> MG38
 *  - a base map sent without a name, a file, a credit or a licence                                               -> MG39
 *  - the site plans not listed, an id drawn for who added one, or a case named the reader does not hold           -> MG40
 *  - a failed site plans read drawn as none                                                                       -> MG41
 *  - a plan removed without its question, or a plan not in the reader's list offered for removal                  -> MG42
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { MANAGE_GEOSPATIAL, mapsConduit, mapsViewBody } from "./adminMapsConduit.js";
import type { MapsConduit, MapsConduitOptions } from "./adminMapsConduit.js";


const SECTION = "/admin?section=maps";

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
function rowsOf(html: string, caption: string): string[][] {
  const table = [...mainOf(html).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)].find((t) => textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(t[1] as string)?.[1] ?? "") === caption);
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table?.[1] ?? "")?.[1] ?? "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)));
}
const BASE_MAPS = "Base maps";
const ZOOMED = mapsViewBody({
  providers: (mapsViewBody()["providers"] as Record<string, unknown>[]).map((p, i) =>
    i === 0 ? { ...p, provider: { ...(p["provider"] as Record<string, unknown>), zoom_min: 0, zoom_max: 16 } } : i === 2 ? { ...p, ready: false, state: "A key is named in osprey.yaml" } : p,
  ),
});
const csrfOf = (html: string): string => /name="_csrf" value="([^"]*)"/.exec(html)?.[1] ?? "";
const frameOf = (html: string): { back: string; caption: string; h1: string } => ({
  back: textOf(/<a\b(?=[^>]*class="govuk-back-link")[^>]*>([\s\S]*?)<\/a>/.exec(mainOf(html))?.[1] ?? "").trim(),
  caption: textOf(/<span class="govuk-caption-m">([\s\S]*?)<\/span>/.exec(mainOf(html))?.[1] ?? "").trim(),
  h1: textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(mainOf(html))?.[1] ?? "").trim(),
});

describe("Admin › Maps as the 6 December prototype (M1a)", () => {
  it("MG33: the section lists the base maps: each by its name, the default tagged, where its tiles come from, its detail levels, its health and whether it is live", async () => {
    const res = await getAs(await world({ view: ZOOMED }), SECTION);
    expect(res.status).toBe(200);
    expect(frameOf(res.text)).toEqual({ back: "Admin", caption: "Data", h1: "Maps" });
    expect(textOf(mainOf(res.text))).toContain("The base maps people choose from in Maps and sites, and the site plans pinned onto them. Every change here is audited.");
    expect(mainOf(res.text)).toMatch(/<th\b[^>]*>Map<\/th>\s*<th\b[^>]*>Source<\/th>\s*<th\b[^>]*>Detail<\/th>\s*<th\b[^>]*>Health<\/th>\s*<th\b[^>]*>State<\/th>/);
    expect(rowsOf(res.text, BASE_MAPS)).toEqual([
      ["Local streets Default", "A tile file on this server", "Levels 0 to 16", "Ready", "Live"],
      ["Hosted tiles (synthetic)", "A tile server", "Every level its source has", "Ready", "Live"],
      ["OGC service (synthetic)", "An OGC map service", "Every level its source has", "A key is named in osprey.yaml", "Not live"],
    ]);
    expect(mainOf(res.text)).toContain('href="/admin?section=maps&amp;add=1"');
    expect(textOf(mainOf(res.text))).toContain("Add a base map");
    // An identifier is no word a person reads (rule 7): the old table's "(local-streets)" is gone.
    expect(textOf(mainOf(res.text))).not.toContain("(local-streets)");
  });

  it("MG34: a map's page is the frame one level down: back to Maps, its name the heading; its source, credit, detail, health with Check now, state; the default said, a live map offered as the default, a map not live not", async () => {
    const w = await world({ view: ZOOMED });
    const local = await getAs(w, `${SECTION}&provider=local-streets`);
    expect(frameOf(local.text)).toEqual({ back: "Maps", caption: "Maps", h1: "Local streets" });
    const said = textOf(mainOf(local.text));
    for (const words of ["Source", "A tile file on this server: basemap-synthetic.pmtiles", "Credit shown on the map", "© OpenStreetMap contributors", "Detail", "Levels 0 to 16", "Health", "Ready", "State", "Live"]) expect(said).toContain(words);
    expect(mainOf(local.text)).toMatch(/<a href="\/admin\?section=maps&amp;verify=1"[^>]*>Check now<\/a>/);
    expect(said).toContain("This is the default map. People see it first; they can choose another in Maps and sites.");
    expect(said).not.toContain("Make this the default map");
    const hosted = textOf(mainOf((await getAs(w, `${SECTION}&provider=hosted-synthetic`)).text));
    expect(hosted).toContain("Make this the default map");
    const ogc = textOf(mainOf((await getAs(w, `${SECTION}&provider=ogc-synthetic`)).text));
    expect(ogc).not.toContain("Make this the default map");
    expect(ogc).toContain("It can be made the default once it is live.");
  });

  it("MG35: a map's key: set, said as never shown again, and Remove (R105: never entered here, the owner's command named); none, said the map cannot be used until one is; no key part where none is needed; never the key", async () => {
    const w = await world({ view: ZOOMED });
    const hosted = await getAs(w, `${SECTION}&provider=hosted-synthetic`);
    const said = textOf(mainOf(hosted.text));
    expect(mainOf(hosted.text)).toContain("<h2>Key</h2>");
    expect(said).toContain("A key is set. It is never shown again.");
    expect(said).toContain("Remove the key");
    // R105 (ADR-147 Amendment 7): no key is entered here; the owner's command on the server is the one way in, and the page says so.
    expect(said).toContain("A key is entered by the deployment's owner on the server, with the command ospreyflow map key hosted-synthetic.");
    expect(mainOf(hosted.text)).not.toMatch(/name="key"/);
    expect(mainOf(hosted.text)).not.toMatch(/Replace the key|Save the key/);
    expect(mainOf((await getAs(w, `${SECTION}&provider=local-streets`)).text)).not.toContain("<h2>Key</h2>");
    // A key the installer named in osprey.yaml is said as such, never as one set here.
    const ogc = textOf(mainOf((await getAs(w, `${SECTION}&provider=ogc-synthetic`)).text));
    expect(ogc).toContain("Key from the installer's settings.");
    expect(ogc).not.toContain("A key is set. It is never shown again.");
  });

  it("MG36: Remove, never for the default: the default says another must be made the default first; any other says what removal does to people who chose it and to site plans", async () => {
    const w = await world({ view: ZOOMED });
    const local = textOf(mainOf((await getAs(w, `${SECTION}&provider=local-streets`)).text));
    expect(local).toContain("The default map cannot be removed. Make another map the default first.");
    expect(local).not.toMatch(/Remove Local streets/);
    const hosted = await getAs(w, `${SECTION}&provider=hosted-synthetic`);
    expect(mainOf(hosted.text)).toContain("<h2>Remove this map</h2>");
    expect(textOf(mainOf(hosted.text))).toContain("People who chose it see the default map instead. Site plans are pinned by their own points, so they stay on whichever map is open.");
    expect(mainOf(hosted.text)).toMatch(/<a href="\/admin\?section=maps&amp;provider=hosted-synthetic&amp;action=remove"[^>]*>Remove Hosted tiles \(synthetic\)<\/a>/);
  });
});

describe("Add a base map as the 6 December prototype (M1b)", () => {
  const ADD = `${SECTION}&add=1`;
  const formOf = (html: string): string => /<form\b[^>]*method="post"[^>]*action="\/admin\?section=maps&amp;add=1"[^>]*>([\s\S]*?)<\/form>/.exec(mainOf(html))?.[1] ?? "";

  it("MG37: the page is the frame one level down; a tile file on this server, chosen from the map folder (one in use says so), its name, credit and licence; Check it and add it; no free address", async () => {
    const res = await getAs(await world(), ADD);
    expect(res.status).toBe(200);
    expect(frameOf(res.text)).toEqual({ back: "Maps", caption: "Maps", h1: "Add a base map" });
    const form = formOf(res.text);
    expect(form).toContain('name="label"');
    expect(textOf(form)).toContain("Name people see");
    expect(textOf(form)).toContain("Tile file");
    expect(textOf(form)).toContain("Files in the service's map folder. A server administrator puts a file there, or runs ospreyflow map add with it.");
    expect(form).toContain('value="file:///tiles/built/basemap-demo-region.pmtiles"');
    expect(textOf(form)).toContain("basemap-synthetic.pmtiles (used by Local streets)");
    expect(textOf(form)).toContain("Credit shown on the map");
    expect(form).toContain('name="attribution"');
    expect(form).toContain('name="licence_id"');
    expect(form).toMatch(/<button\b[^>]*>\s*Check it and add it\s*<\/button>/);
    // No free address (the brief: tile servers come from an approved list, M4); the provider form's other fields are not asked here.
    for (const gone of ['name="address"', 'name="way"', 'name="proxy"', 'name="id"']) expect(form).not.toContain(gone);
  });

  it("MG38: Check it and add it sends the base map from the file, its id from its name; the Conduit's check refuses a file that does not read as tiles, said with the form kept", async () => {
    const w = await world({ untiled: { "basemap-demo-region.pmtiles": "The tile file basemap-demo-region.pmtiles holds no tiles." } });
    const page = await getAs(w, ADD);
    const csrf = csrfOf(page.text);
    const send = (over: Record<string, string> = {}) =>
      request(w.app).post(ADD).set("Cookie", w.cookie).type("form").send({ _csrf: csrf, label: "Local map, detailed", file: "file:///tiles/built/basemap-demo-region.pmtiles", attribution: "© OpenStreetMap contributors", licence_id: "ODbL-1.0", ...over });
    const refused = await send();
    expect(refused.status).toBe(409);
    expect(textOf(mainOf(refused.text))).toContain("The tile file basemap-demo-region.pmtiles holds no tiles.");
    expect(mainOf(refused.text)).toContain('value="Local map, detailed"');
    const posted = w.conduit.calls.filter((c) => c.method === "POST" && c.url === "/v1/admin/maps/providers");
    expect(posted).toHaveLength(1);
    const provider = (JSON.parse(posted[0]?.body ?? "{}") as { provider: Record<string, unknown> }).provider;
    expect(provider).toMatchObject({ id: "local-map-detailed", label: "Local map, detailed", kind: "vector", source: "file:///tiles/built/basemap-demo-region.pmtiles", attribution: "© OpenStreetMap contributors", licence: { id: "ODbL-1.0" } });
    expect(provider).not.toHaveProperty("credential");
  });

  it("MG39: a name, a file, a credit and a licence are each needed: one left out is said against its field, and nothing is sent", async () => {
    const w = await world();
    const csrf = csrfOf((await getAs(w, ADD)).text);
    for (const [field, words] of [["label", "Enter the name people see"], ["file", "Choose a tile file"], ["attribution", "Enter the credit shown on the map"], ["licence_id", "Enter the licence"]] as const) {
      const sent = { _csrf: csrf, label: "Local map", file: "file:///tiles/built/basemap-demo-region.pmtiles", attribution: "© OpenStreetMap contributors", licence_id: "ODbL-1.0", [field]: "" };
      const res = await request(w.app).post(ADD).set("Cookie", w.cookie).type("form").send(sent);
      expect(res.status, field).toBe(400);
      expect(textOf(mainOf(res.text)), field).toContain(words);
    }
    expect(w.conduit.calls.filter((c) => c.method === "POST")).toEqual([]);
  });
});

describe("Admin › Maps' site plans (M2)", () => {
  const PLANS = "Site plans";
  it("MG40: the site plans of the reader's units: each its name, unit, who added it and when, whether it is pinned, its case where the reader holds it, and Remove; how plans are added said", async () => {
    const res = await getAs(await world(), SECTION);
    expect(res.status).toBe(200);
    expect(mainOf(res.text)).toContain("<h2>Site plans</h2>");
    expect(textOf(mainOf(res.text))).toContain("Plans of a site, pinned onto a base map by three points. People add them in a case, in Maps and sites, with the right Add site plans; here you can see them all and remove one.");
    expect(rowsOf(res.text, PLANS)).toEqual([
      ["Fenwick Moor: the site plan", "unit-north", "Priya Shah, 20 Nov 2026", "Pinned by three points", "Fenwick Moor throw-overs", "Remove Fenwick Moor: the site plan"],
      ["Harwood Grange: the site plan", "unit-north", "22 Nov 2026", "Not pinned yet", "A case not in your list", "Remove Harwood Grange: the site plan"],
    ]);
    expect(mainOf(res.text)).toContain('href="/admin?section=maps&amp;plan=site-fenwick&amp;action=remove"');
    expect(mainOf(res.text)).toMatch(/<a href="\/cases"[^>]*>Add a site plan in a case<\/a>/);
  });

  it("MG41: a site plans read that fails is said in its place, never as none; the base maps are drawn all the same", async () => {
    const res = await getAs(await world({ plansAnswer: { status: 503, body: {} } }), SECTION);
    expect(res.status).toBe(200);
    expect(textOf(mainOf(res.text))).toContain("The site plans could not be read just now. Try again in a few minutes.");
    expect(rowsOf(res.text, PLANS)).toEqual([]);
    expect(rowsOf(res.text, "Base maps").length).toBe(3);
  });

  it("MG42: a plan is removed after its question: the question says what happens to its case and its file; Remove sends one DELETE, then the section and its banner; a plan not in the list is the 404 page", async () => {
    const w = await world();
    const ASK = `${SECTION}&plan=site-fenwick&action=remove`;
    const question = await getAs(w, ASK);
    expect(question.status).toBe(200);
    expect(frameOf(question.text)).toEqual({ back: "Maps", caption: "Maps", h1: "Remove Fenwick Moor: the site plan?" });
    // The 6 December prototype's promise, which the Conduit's daily purge keeps (`site_purge.py`; R107 as corrected on 6 December).
    expect(textOf(mainOf(question.text))).toContain("It leaves its case at once. Its file is kept for 30 days, then deleted. The audit log records who removed it.");
    expect(mainOf(question.text)).toMatch(/<button\b[^>]*>\s*Remove the site plan\s*<\/button>/);
    const sent = await request(w.app).post(ASK).set("Cookie", w.cookie).type("form").send({ _csrf: csrfOf(question.text), confirm: "yes" });
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(SECTION);
    expect(w.conduit.calls.filter((c) => c.method === "DELETE").map((c) => c.url)).toEqual(["/v1/admin/maps/site-plans/site-fenwick"]);
    const after = await getAs(w, SECTION);
    expect(textOf(mainOf(after.text))).toContain("Fenwick Moor: the site plan is removed.");
    expect(rowsOf(after.text, PLANS).map((r) => r[0])).toEqual(["Harwood Grange: the site plan"]);
    expect((await getAs(w, `${SECTION}&plan=site-nobody&action=remove`)).status).toBe(404);
    expect((await getAs(w, `${SECTION}&plan=site-fenwick&action=remove`)).status).toBe(404);
  });
});
