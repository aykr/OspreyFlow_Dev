/**
 * The places in the GOV.UK header and the context banner (slice HM2; ADR-145 decisions 1 to 3; scenario FR, rows FR25 to FR34): the
 * places the person's rights open, from the one table the React switcher reads (`packages/glass-shared/src/shell/places.ts`), each
 * linked to its GOV.UK page when the tree serves it; the current one marked; "You are in …" under the header, with the case's name
 * from the page's own view. The rights are read once per render, after the page has decided: never for the 404 page.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - every place drawn, or not in the table's order                                  -> FR25
 *  - a place drawn on no right                                                       -> FR26 (access control)
 *  - the places, or the rights read, on the 404 page                                 -> FR27 (access control)
 *  - a failed rights read turned into an error page, or said                         -> FR28
 *  - no place marked current                                                         -> FR29
 *  - a link to a place whose page the tree does not serve                            -> FR30
 *  - a read made for the banner, or the case's name not the page's own               -> FR31
 *  - a second copy of the table                                                      -> FR32
 *  - the places not after the skip link, or needing a script                         -> FR33
 *  - any of this on the Default tree                                                 -> FR34
 * Every planted fault is the real app, frame or table with one thing changed (rule 15). Since 0.7.5 (S3) the places are the items of
 * GOV.UK Frontend's service navigation in the pack's frame (`packages/themes/govuk/frame.njk`), its nav labelled Places, and the banner
 * is GOV.UK's notification banner, titled Where you are.
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import type * as Real from "@ospreyflow/glass-shared";
import { PLACES } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import type { AppDeps } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { placeLinks, servedRoutes, whereFor } from "../../server/places.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { testClock } from "../support/clock.js";
import { fakeConduit } from "../support/fakeConduit.js";
import type { FakeConduit } from "../support/fakeConduit.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { loadConfig } from "../../server/config.js";

type Conforms<R, S> = R extends S ? true : never;
export const HM2_STUB_CONFORMS: [
  Conforms<typeof Real.PLACE_NAME, typeof Stub.PLACE_NAME>,
  Conforms<typeof Real.YOU_ARE_IN, typeof Stub.YOU_ARE_IN>,
  Conforms<typeof Real.placesFor, typeof Stub.placesFor>,
] = [true, true, true];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const TREE_GOVUK = join(PAGES_DIR, "tree-govuk");
/** The GOV.UK pack's page frame (0.7.5, S3), which every GOV.UK page stands in through `views/layout.njk`. */
const PACK_FRAME = join(CORE, "packages", "themes", "govuk", "frame.njk");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const conduits: FakeConduit[] = [];
const scratch: string[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

interface World {
  app: Express;
  conduit: FakeConduit;
  cookie: string;
}

async function world(rights: string[], over: Partial<AppDeps> = {}): Promise<World> {
  const token = bearer();
  const conduit = await fakeConduit([{ token, rights, cases: [] }]);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    ...over,
  });
  const res = await request(app).get("/session/sign-in");
  return { app, conduit, cookie: cookieFrom(res) };
}

const get = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const navOf = (html: string): string | undefined => /<nav\b[^>]*\baria-label="Places"[^>]*>([\s\S]*?)<\/nav>/.exec(strip(html))?.[1];
const linksOf = (html: string): [string, string, boolean][] =>
  [...(navOf(html) ?? "").matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => [
    textOf(m[2] as string),
    /href="([^"]*)"/.exec(m[1] as string)?.[1] ?? "",
    /aria-current="page"/.test(m[1] as string),
  ]);
/** The context banner's words: GOV.UK's notification banner, a region labelled by its title, Where you are. */
/** "Where you are": the context bar's breadcrumb line (FRAME_SKETCH_v3, layer 5, which replaced the notification banner), its words. */
const bannerOf = (html: string): string | undefined => /<p class="app-context-bar__where">([\s\S]*?)<\/p>/.exec(strip(html))?.[1];
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";
const rightsReads = (c: FakeConduit): number => c.calls.filter((call) => call.path === "/v1/me/rights").length;
/** A page with its per-session parts (the anti-forgery token, the nonce) made the same, so two readers' pages compare byte for byte. */
const sameForAll = (html: string): string => html.replace(/(name="_csrf" value=|name="csrf-token" content=|nonce=)"[^"]*"/g, '$1"x"');

/** Every keyboard stop in document order, as `frame.test.ts` reads them. */
function stops(html: string): string[] {
  const found: string[] = [];
  for (const m of strip(html).matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    if (m[1] === "a" && !/\shref=/.test(m[2] as string)) continue;
    found.push(`${m[1]}: ${textOf(m[3] ?? "")}`);
  }
  return found;
}

/**
 * The planted frame's folder, while a planted app is made. The pack's frame is searched after `views/` and before the tree's own
 * folder (`app.ts`), so the tree's `treeDir` seam cannot reach it: the pack's folders are the real ones with the planted folder first.
 */
const planting = vi.hoisted(() => ({ frameDir: undefined as string | undefined }));
vi.mock("../../server/pack.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../server/pack.js")>();
  return {
    ...real,
    packTemplateFolders: (name: Parameters<typeof real.packTemplateFolders>[0]): string[] => [
      ...(planting.frameDir === undefined ? [] : [planting.frameDir]),
      ...real.packTemplateFolders(name),
    ],
  };
});

/** The world with the pack's frame changed (rule 15): the app's templates are configured while the planted frame is searched first. */
async function plantedWorld(rights: string[], change: (text: string) => string): Promise<World> {
  const dir = mkdtempSync(join(tmpdir(), "hm2-plant-"));
  scratch.push(dir);
  const before = read(PACK_FRAME);
  const after = change(before);
  if (after === before) throw new Error("the plant changed nothing in frame.njk");
  writeFileSync(join(dir, "frame.njk"), after);
  planting.frameDir = dir;
  try {
    return await world(rights);
  } finally {
    planting.frameDir = undefined;
  }
}

/** A copy of the GOV.UK tree with one file changed (rule 15). */
function plantedTree(file: string, change: (text: string) => string): string {
  const dir = mkdtempSync(join(tmpdir(), "hm2-plant-"));
  scratch.push(dir);
  cpSync(TREE_GOVUK, dir, { recursive: true });
  const before = read(dir, file);
  const after = change(before);
  if (after === before) throw new Error(`the plant changed nothing in ${file}`);
  writeFileSync(join(dir, file), after);
  return dir;
}

describe("the places in the GOV.UK header", () => {
  it("FR25: a holder of investigate and manage_people is offered the Glass and Admin, in the table's order, each linked to its page", async () => {
    const w = await world(["investigate", "manage_people"]);
    const res = await get(w, "/help");
    expect(res.status).toBe(200);
    expect(linksOf(res.text)).toEqual([
      ["Analyse networks", "/cases", false],
      ["Admin", "/admin", false],
    ]);
    expect(rightsReads(w.conduit)).toBe(1);
    // Planted: every place drawn whatever the rights (the rule given every right).
    const every = placeLinks(new Set(PLACES.flatMap((p) => [...p.rights, ...(p.needs ?? [])])), servedRoutes(TREE_GOVUK), null).map((l) => l.name);
    expect(every).not.toEqual(["Analyse networks", "Admin"]);
    // The Ingest Studio is a page of the tree since STUDIO1.
    expect(every).toEqual(["Analyse networks", "Load data", "Rules and alerts", "Admin"]);
  });

  it("FR26: access control: with no rights there are no places and no banner, and the page's own content is what it was", async () => {
    const none = await world([]);
    const res = await get(none, "/help");
    expect(res.status).toBe(200);
    expect(navOf(res.text)).toBeUndefined();
    const without = await world([], { forward: undefined });
    const before = await get(without, "/help");
    expect(mainOf(res.text)).toBe(mainOf(before.text));
    // Planted: a place drawn on no right, in the frame.
    const p = await plantedWorld([], (t) =>
      t.replace('<header class="app-frame-header">', '<header class="app-frame-header"><nav aria-label="Places"><a href="/admin/people">Admin</a></nav>'),
    );
    expect(linksOf((await get(p, "/help")).text)).toEqual([["Admin", "/admin/people", false]]);
  });

  it("FR27: access control: the 404 page is byte for byte the same for every reader, with no places, and no rights read is made for it", async () => {
    const all = await world(["investigate", "manage_people", "author_rules", "read_alert_queue", "edit_pipelines"]);
    const none = await world([]);
    const a = await get(all, "/nothing-is-here");
    const b = await get(none, "/nothing-is-here");
    expect(a.status).toBe(404);
    expect(sameForAll(a.text)).toBe(sameForAll(b.text));
    expect(navOf(a.text)).toBeUndefined();
    // The context bar is on every page (FRAME_SKETCH_v3); on the 404 page it names the page's title alone, no place, for every reader.
    expect(textOf(bannerOf(a.text) ?? "")).toMatch(/^Where you are: /);
    for (const place of ["Analyse networks", "Load data", "Rules and alerts", "Admin"]) expect(textOf(bannerOf(a.text) ?? "")).not.toContain(place);
    // A page under a place that answers 404 (the cases page asked for a case the fake does not hold) is the same page too.
    const c = await get(all, "/cases?case=not-a-case");
    const d = await get(none, "/cases?case=not-a-case");
    expect([c.status, d.status]).toEqual([404, 404]);
    expect(sameForAll(c.text)).toBe(sameForAll(d.text));
    expect(sameForAll(c.text)).toBe(sameForAll(a.text));
    expect(rightsReads(all.conduit)).toBe(0);
    expect(rightsReads(none.conduit)).toBe(0);
  });

  it("FR28: a rights read that fails draws no places and no banner and says nothing; the page is unchanged", async () => {
    const w = await world(["investigate"]);
    w.conduit.failing.add("/v1/me/rights");
    const res = await get(w, "/help");
    expect(res.status).toBe(200);
    expect(navOf(res.text)).toBeUndefined();
    // The same Conduit with no rights (FR26: no places, no banner): the page's own content, the marking strip's scheme read alike.
    const without = await world([]);
    expect(sameForAll(res.text)).toBe(sameForAll((await get(without, "/help")).text));
  });

  it("FR29: the current place is marked aria-current=page, and Where you are names it", async () => {
    expect(whereFor("rules", servedRoutes(TREE_GOVUK), undefined, false)).toEqual({ place: { name: "Rules and alerts", href: "/alert-queue" }, inCase: false, caseName: null });
    expect(placeLinks(new Set(["investigate", "manage_people"]), servedRoutes(TREE_GOVUK), "admin")).toEqual([
      { name: "Analyse networks", href: "/cases", current: false },
      { name: "Admin", href: "/admin", current: true },
    ]);
    // Through the real app: the cases list is the Glass's.
    const w = await world(["investigate"]);
    const res = await get(w, "/cases");
    expect(res.status).toBe(200);
    expect(linksOf(res.text)).toEqual([["Analyse networks", "/cases", true]]);
    expect(textOf(bannerOf(res.text) ?? "")).toBe("Where you are: Analyse networks");
    // Planted: none marked.
    const p = await plantedWorld(["investigate"], (t) => t.replace("active: place.current, current: place.current", "active: false, current: false"));
    const pres = await get(p, "/cases");
    expect(pres.status).toBe(200);
    expect(linksOf(pres.text).some(([, , current]) => current)).toBe(false);
  });

  it("FR30: a place whose page the tree does not serve is not linked: the Ingest Studio, linked since /studio is in the route list", async () => {
    // STUDIO1 put /studio in the route list, so the Ingest Studio is linked.
    expect(servedRoutes(TREE_GOVUK).has("/studio")).toBe(true);
    const w = await world(["edit_pipelines", "investigate"]);
    expect(linksOf((await get(w, "/help")).text).map(([name, href]) => `${name} ${href}`)).toEqual(["Analyse networks /cases", "Load data /studio"]);
    // Planted: /studio taken out of the list, and the Studio is not linked.
    const planted = plantedTree("routes.yaml", (t) => t.replace(/^  - \/studio\n/m, ""));
    const p = await world(["edit_pipelines", "investigate"], { treeDir: planted });
    expect(linksOf((await get(p, "/help")).text).map(([name]) => name)).toEqual(["Analyse networks"]);
  });

  it("FR31: on a case's page Where you are says the case's name from the page's own view, and nothing more is read for it", () => {
    const served = servedRoutes(TREE_GOVUK);
    expect(whereFor("glass", served, { kind: "case", name: "Harbour watch" }, true)).toEqual({ place: { name: "Analyse networks", href: "/cases" }, inCase: true, caseName: "Harbour watch" });
    expect(whereFor("glass", served, { kind: "list", name: "Harbour watch" }, false)).toEqual({ place: { name: "Analyse networks", href: "/cases" }, inCase: false, caseName: null });
    expect(whereFor(null, served, { kind: "case", name: "Harbour watch" }, true)).toEqual({ place: null, inCase: true, caseName: null });
    // The middleware reads the view's own name and makes one call, the rights: `cases.test.ts`' call pins (CS8) count every call
    // one render of a case's page makes, and the frame's rights read is the only one added.
  });

  it("FR32: the places' table is kept once, in the shared package, (the React workspace that also read it went in 0.7.5 slice D3)", () => {
    expect(existsSync(join(CORE, "packages", "glass-shared", "src", "shell", "places.json"))).toBe(true);
    expect(PLACES.map((p) => p.id)).toEqual(["glass", "ingest", "rules", "admin"]);
  });

  it("FR33: the places come after the skip link and before the sign-out, plain links that need no script", async () => {
    const w = await world(["investigate", "manage_people"]);
    const html = (await get(w, "/help")).text;
    // Then the frame's Search (FE1, R96), before the account.
    // R223 (P2): the plain Search link, shown in a narrow window in the box's place, comes first.
    expect(stops(html).slice(0, 8)).toEqual(["a: Skip to main content", "a: Home", "a: Analyse networks", "a: Admin", "a: Search", "button: Search", "a: Your account", "button: Sign out"]);
    expect(navOf(html)).not.toMatch(/<script|\son[a-z]+=/i);
  });

});

describe("one tree (0.7.5, slice D4)", () => {
  it("FR34: there is one tree: the Default tree is gone, and a service asked for it refuses to start, in words", () => {
    expect(() => loadConfig({ OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_TREE: "default" })).toThrow(/the Default tree was removed in 0\.7\.5/);
    expect(loadConfig({ OSPREY_PAGES_SESSION_SECRET: generateSecret(48) }).tree).toBe("govuk");
  });
});
