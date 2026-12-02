/**
 * A case's saved view drawn read-only, with its graph as paged tables, on the GOV.UK tree (slice GG2b; ADR-144 decision 2; ADR-152 decisions 1,
 * 3, 5, 6, 7, 9 and 12; FUNCTIONS row `saved-view`; scenario GV of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first).
 * `tests/glass_trees/test_govuk_saved_view_scenario.py` holds the scenario and this file in step: each case's id is a row of the scenario.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses what the real route
 * refuses (`savedViewConduit.ts`); the graph module's pure parts (`modules/graph/savedViewLogic.ts`) run here as they are, and its drawing in
 * a browser is the browser cases' (`saved-view.spec.ts`, `keyboard/`, `scripts-off/`, `test/csp/`, `test/perf/`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the module not loaded, loaded without its nonce, the view inlined in the data block, a table missing a row       -> GV1
 *  - a link's end looked up outside the route's items, a row out of the route's order                               -> GV2
 *  - the first 100 rows with no sentence, a page link missing, a row unreachable                                    -> GV3
 *  - one reader served another's answer, a count beyond a reader's rows                                             -> GV4
 *  - a view past the cap drawn in part, the module loaded, an option not said                                        -> GV5
 *  - `missing` said at zero, or made by the page                                                                    -> GV6
 *  - a refusal told apart, or in the Conduit's words                                                                -> GV7
 *  - a failed read drawn as an empty graph or table, an ended session not said, a stale answer drawn                 -> GV8
 *  - a missing required field read as empty                                                                          -> GV9
 *  - the data block growing with the view                                                                            -> GV10
 *  - Sigma outside the graph bundle, the bundle loaded by another page                                               -> GV11
 *  - an inline style, an inline script, a style attribute written by the module                                      -> GV12
 *  - an offered action not a canvas action, an editing action offered, a walk that goes wrong                        -> GV13
 *  - an item's or a link's id in the markup                                                                          -> GV14
 *  - the page in the Default tree, its path not in the route list once                                               -> GV15
 *  - the budget page or the perf harness served                                                                      -> GV16
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, cpSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { CANVAS_ACTIONS } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import {
  CENSUS,
  MODULE_WORDS,
  NOT_SENT,
  OFFERED_ACTIONS,
  REQUIRED,
  SAVED_VIEW_WORDS,
  readOpened,
  savedViewHref,
} from "../../server/views/savedViewWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { announcement, arrowStep, cycle, latestAnswerWins, linkCount, neighboursOf } from "../../modules/graph/savedViewLogic.js";
import { buildAssets } from "../../scripts/assets.mjs";
import { testClock } from "../support/clock.js";
import { budgetPageProblems } from "../support/budgetPage.js";
import type { Served } from "../support/budgetPage.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { NOT_FOUND_CASE, NOT_FOUND_VIEW, openedOf, savedViewConduit } from "./savedViewConduit.js";
import type { Item, Link, Reader, SavedViewConduit, SavedViewConduitOptions, View } from "./savedViewConduit.js";
import { checkPage } from "../kit/pageRules.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const PATH = "/cases/views";
const NOWHERE = "/nothing-is-served-here";
const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const BLAKE = "acct-blake";
const MODULE_KEY = "modules/graph/saved-view.page.ts";
const MODULE_FILE = "saved-view.page-ABCD1234.js";

// ------------------------------------------------------------------------------------------------ the world

/** A view of `n` items and `m` links, ids `vn-<i>` and `vl-<i>`, each item named, each link between two of them. */
function generated(prefix: string, n: number, m: number, marking: Item["marking"] = "OFFICIAL"): { items: Item[]; links: Link[] } {
  const items: Item[] = Array.from({ length: n }, (_, i) => ({ id: `${prefix}n-${i}`, type: i % 3 === 0 ? "Person" : i % 3 === 1 ? "Vessel" : "Location", properties: { name: `${prefix} item ${i}` }, marking }));
  const links: Link[] = Array.from({ length: m }, (_, i) => ({ id: `${prefix}l-${i}`, type: i % 2 === 0 ? "KNOWS" : "VISITED", source: `${prefix}n-${i % n}`, target: `${prefix}n-${(i * 7 + 1) % n}`, marking }));
  return { items, links };
}

const small = generated("s", 40, 60);
const big = generated("b", 4213, 0);
const huge = generated("h", 5000, 25000);

/** A shared view that holds an item above Casey's clearance, and a link to it: Alex may see both, Casey neither. */
const MIXED_ITEMS: Item[] = [
  { id: "m-vessel", type: "Vessel", properties: { name: "Morning Star" }, marking: "OFFICIAL" },
  { id: "m-owner", type: "Person", properties: { given_names: "Rowan", family_name: "Hale" }, marking: "OFFICIAL-SENSITIVE" },
  { id: "m-quay", type: "Location", properties: { name: "North quay" }, marking: "OFFICIAL" },
  { id: "m-blank", type: "Vehicle", properties: {}, marking: "OFFICIAL" },
];
const MIXED_LINKS: Link[] = [
  { id: "m-owns", type: "OWNS", source: "m-owner", target: "m-vessel", marking: "OFFICIAL" },
  { id: "m-moored", type: "MOORED_AT", source: "m-vessel", target: "m-quay", marking: "OFFICIAL" },
  { id: "m-seen", type: "SEEN_AT", source: "m-blank", target: "m-quay", marking: "OFFICIAL-SENSITIVE" },
];

const layoutOf = (ids: readonly string[]): Record<string, { x: number; y: number }> => Object.fromEntries(ids.map((id, i) => [id, { x: i * 10, y: -i * 5 }]));

const VIEWS: View[] = [
  { id: "v-small", case_id: CASE, name: "Forty on the quay", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: false, items: small.items.map((i) => i.id), layout: layoutOf(small.items.map((i) => i.id)) },
  { id: "v-big", case_id: CASE, name: "Every caller", created_by: ALEX, created_at: "2026-11-11T09:30:00Z", shared: false, items: big.items.map((i) => i.id), layout: {} },
  { id: "v-huge", case_id: CASE, name: "Whole network", created_by: ALEX, created_at: "2026-11-11T10:30:00Z", shared: false, items: huge.items.map((i) => i.id), layout: {} },
  { id: "v-mixed", case_id: CASE, name: "Harbour owners", created_by: BLAKE, created_at: "2026-11-12T09:30:00Z", shared: true, items: MIXED_ITEMS.map((i) => i.id), layout: layoutOf(MIXED_ITEMS.map((i) => i.id)) },
  { id: "v-gone", case_id: CASE, name: "Since thinned", created_by: ALEX, created_at: "2026-11-13T09:30:00Z", shared: false, items: ["m-vessel"], layout: {}, missing: 3 },
  { id: "v-one-gone", case_id: CASE, name: "One gone", created_by: ALEX, created_at: "2026-11-13T09:31:00Z", shared: false, items: ["m-vessel"], layout: {}, missing: 1 },
  { id: "v-empty", case_id: CASE, name: "Nothing left", created_by: ALEX, created_at: "2026-11-13T09:32:00Z", shared: false, items: [], layout: {} },
  // Not Alex's to see: Blake's private view, and another case's.
  { id: "v-blake", case_id: CASE, name: "Blake's own view", created_by: BLAKE, created_at: "2026-11-14T09:30:00Z", shared: false, items: ["m-vessel"], layout: {} },
  { id: "v-elsewhere", case_id: "c-other", name: "Another case's view", created_by: ALEX, created_at: "2026-11-14T09:31:00Z", shared: true, items: ["m-vessel"], layout: {} },
];
const ALL_ITEMS = [...small.items, ...big.items, ...huge.items, ...MIXED_ITEMS];
const ALL_LINKS = [...small.links, ...huge.links, ...MIXED_LINKS];
const CASES = [
  { id: CASE, owning_unit: UNIT },
  { id: "c-other", owning_unit: UNIT },
  { id: "c-elsewhere", owning_unit: "other-unit" },
  { id: "c-nolevel", owning_unit: UNIT },
];

const conduits: SavedViewConduit[] = [];
let assetsDir = "";
beforeAll(() => {
  mkdirSync(join(PAGES_DIR, "node_modules", ".cache"), { recursive: true });
  assetsDir = mkdtempSync(join(PAGES_DIR, "node_modules", ".cache", "saved-view-assets-"));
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
  conduit: SavedViewConduit;
  readers: Reader[];
  cookies: string[];
}

interface WorldOptions extends Partial<Omit<SavedViewConduitOptions, "readers">> {
  /** Each reader to sign in, by clearance (Alex first); default Alex alone. */
  clearances?: Reader["clearance"][];
  cases?: SavedViewConduitOptions["cases"];
  levels?: string[];
  tree?: "govuk";
  conduitUrl?: string;
  withAssets?: boolean;
}

async function world(options: WorldOptions = {}): Promise<World> {
  const clearances = options.clearances ?? ["OFFICIAL-SENSITIVE"];
  const readers: Reader[] = clearances.map((clearance, i) => ({ token: bearer(), id: i === 0 ? ALEX : `acct-casey-${i}`, unit: UNIT, cases: options.levels ?? [CASE, "c-other", "c-elsewhere"], clearance }));
  const { clearances: _c, levels: _l, tree: _t, conduitUrl: _u, withAssets: _a, ...rest } = options;
  const conduit = await savedViewConduit({ readers, cases: CASES, views: VIEWS, items: ALL_ITEMS, links: ALL_LINKS, ...rest });
  conduits.push(conduit);
  // One app, and one session for each reader: the provider signs each in with the next reader's token.
  let next = 0;
  const provider = {
    async signIn() {
      const reader = readers[next++] as Reader;
      return { subject: `sub-${reader.id}`, displayName: "Alex Example", accessToken: reader.token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
    },
  };
  void providerFor;
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: provider as never,
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: options.tree ?? "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: options.conduitUrl ?? conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    ...(options.withAssets === false ? {} : { assets: { dir: assetsDir, manifest: { "pages.css": "pages-ABCD1234.css", [MODULE_KEY]: MODULE_FILE } } }),
  });
  const cookies: string[] = [];
  for (const _ of readers) {
    const res = await request(app).get("/session/sign-in");
    if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
    cookies.push(cookieFrom(res));
  }
  conduit.calls.splice(0);
  return { app, conduit, readers, cookies };
}

const getAs = (w: World, path: string, who = 0) => request(w.app).get(path).set("Cookie", w.cookies[who] as string);
const viewPath = (viewId: string, caseId = CASE, extra = ""): string => `${PATH}?case=${encodeURIComponent(caseId)}&view=${encodeURIComponent(viewId)}${extra}`;
const viewCall = (viewId: string, caseId = CASE): string => `GET /v1/investigations/${encodeURIComponent(caseId)}/views/${encodeURIComponent(viewId)}`;
const calls = (c: SavedViewConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);

async function closedAddress(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return `http://127.0.0.1:${port}`;
}

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const dataBlockOf = (html: string): string => /<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
const withoutDataBlock = (html: string): string => html.replace(/<script type="application\/json" id="page-data"[^>]*>[\s\S]*?<\/script>/, "");

/** A Matrix table's body rows (slice GG2d: the Matrix took the place of GG2b's plain tables), as the text of each cell. */
const ENTITIES = "matrix-entities";
const LINKS = "matrix-links";
const PAGE_SIZE = 100;
function tableRows(html: string, id: string): string[][] {
  const table = new RegExp(`<table\\b[^>]*id="${id}"[^>]*>([\\s\\S]*?)</table>`).exec(strip(html))?.[1];
  if (table === undefined) return [];
  const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((row) => [...(row[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => unescape(textOf(cell[1] as string))));
}
const captionOf = (html: string, id: string): string => unescape(textOf(new RegExp(`<table\\b[^>]*id="${id}"[^>]*>\\s*<caption\\b[^>]*>([\\s\\S]*?)</caption>`).exec(strip(html))?.[1] ?? ""));
const linkHrefs = (html: string): string[] => [...strip(mainOf(html)).matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => unescape(m[1] as string));

async function notFoundPage(w: World): Promise<string> {
  return withoutNonce((await getAs(w, NOWHERE)).text);
}

// ------------------------------------------------------------------------------------------------ the cases

describe("the saved view page (scenario GV)", () => {
  it("B2E9: a saved view keeps every every-page rule (batch 2, the kit's checkPage)", async () => {
    const w = await world();
    const res = await getAs(w, viewPath("v-small"));
    await checkPage({ html: res.text, url: viewPath("v-small") });
    // The accessibility check of a page this size takes several seconds under a full run.
  }, 20_000);

  it("GV1: a view of 40 items and 60 links loads the graph module alone, with its nonce; the data block carries ids and words only; the tables hold the same 40 and 60", async () => {
    const w = await world();
    const res = await getAs(w, viewPath("v-small"));
    expect(res.status).toBe(200);
    // GG3i: the view's read, then the First seen table's one read of its items.
    // GG3d3: then the reader's rights, once, for each item row's risk link (offered to a holder of trace_ownership alone) and GG2h3's
    // link and split forms (a view of two items or more; this reader holds neither right), then the frame's reads.
    expect(calls(w.conduit)).toEqual([viewCall("v-small"), "POST /v1/analytics/first-seen", "GET /v1/me/rights", ...FRAME_READS]);
    const nonce = /'nonce-([^']+)'/.exec(String(res.headers["content-security-policy"]))?.[1];
    expect(nonce).toBeDefined();
    const scripts = [...res.text.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1] as string);
    const modules = scripts.filter((s) => /\ssrc="/.test(s));
    expect(modules).toEqual([` type="module" src="/assets/pages/${MODULE_FILE}" nonce="${nonce}"`]);
    const data = JSON.parse(dataBlockOf(res.text)) as Record<string, unknown>;
    expect(Object.keys(data).sort()).toEqual(["case", "page", "view", "words"]);
    expect(data).toMatchObject({ page: "saved-view", case: CASE, view: "v-small", words: MODULE_WORDS });
    // The canvas region is hidden until the module draws; the Matrix (GG2d) holds the same answer below it.
    expect(res.text).toMatch(/<div class="saved-view__graph" id="saved-view-graph" hidden>/);
    expect(res.text).toMatch(/<section class="matrix-view matrix-view--in-flow" aria-labelledby="matrix-heading">/);
    expect(tableRows(res.text, ENTITIES)).toHaveLength(40);
    expect(tableRows(res.text, LINKS)).toHaveLength(60);
    expect(captionOf(res.text, ENTITIES)).toContain("Rows 1 to 40 of 40.");
    expect(captionOf(res.text, LINKS)).toContain("Rows 1 to 60 of 60.");
    // The module reads the same view itself, through the forwarder, as the person.
    const forwarded = await getAs(w, `/v1/investigations/${CASE}/views/v-small`).set("Accept", "application/json");
    expect(forwarded.status).toBe(200);
    expect(readOpened(CASE, "v-small", forwarded.body)?.nodes).toHaveLength(40);
  });

  it("GV2: scripts off, two tables in the route's order; a link's ends named from the route's own items; an end outside them is could not be read", async () => {
    const w = await world();
    const res = await getAs(w, viewPath("v-mixed"));
    // Sorted by name, A to Z, as the workspace's Matrix opens (GG2d).
    expect(tableRows(res.text, ENTITIES).map((r) => r.slice(0, 2))).toEqual([
      ["A Vehicle with no name", "Vehicle"],
      ["Hale, Rowan", "Person"],
      ["Morning Star", "Vessel"],
      ["North quay", "Location"],
    ]);
    expect(tableRows(res.text, LINKS).map((r) => r.slice(0, 3))).toEqual([
      ["Moored at", "Morning Star", "North quay"],
      ["Owns", "Hale, Rowan", "Morning Star"],
      ["Seen at", "A Vehicle with no name", "North quay"],
    ]);
    // A row header for each item and each link's first cell; columns scoped.
    expect(res.text).toContain('<th scope="row" class="govuk-table__header">Morning Star</th>');
    expect(res.text).toContain('<th scope="col" class="govuk-table__header" aria-sort="ascending"><a class="matrix-grid__sort"');
    // The planted fault: a link whose end is not among the items sent. The page never looks it up elsewhere.
    const body = openedOf(VIEWS[3] as View, w.readers[0] as Reader, w.conduit.options);
    (body["edges"] as Record<string, unknown>[])[0]!["target"] = "m-elsewhere";
    expect(readOpened(CASE, "v-mixed", body)).toBeUndefined();
    const planted = await world({ answer: { status: 200, body } });
    const bad = await getAs(planted, viewPath("v-mixed"));
    expect(bad.status).toBe(502);
    expect(mainText(bad.text)).toContain(SAVED_VIEW_WORDS.unreadable);
    expect(bad.text).not.toContain("<table");
  });

  // Given 30 s, as CS61 is: with the frame's two reads on each render, its many renders passed 5 s (the frame's catch-up).
  it("GV3: 4,213 items: Rows 1 to 100 of 4,213, page links reach every row, the last page says 4,201 to 4,213; a page past the last is the 404 page", async () => {
    const w = await world();
    const first = await getAs(w, viewPath("v-big"));
    expect(captionOf(first.text, ENTITIES)).toContain("Rows 1 to 100 of 4,213.");
    expect(tableRows(first.text, ENTITIES)).toHaveLength(PAGE_SIZE);
    // Follow every "Next page" link: each row of the route's answer is reached once, in order.
    const seen: string[] = [];
    let path: string | undefined = viewPath("v-big");
    let pages = 0;
    while (path !== undefined) {
      const page = await getAs(w, path);
      expect(page.status).toBe(200);
      seen.push(...tableRows(page.text, ENTITIES).map((row) => row[0] as string));
      const next = /<a class="govuk-pagination__link" href="([^"]*)" rel="next">/.exec(page.text)?.[1];
      path = next === undefined ? undefined : unescape(next);
      pages += 1;
      if (path === undefined) expect(captionOf(page.text, ENTITIES)).toContain("Rows 4,201 to 4,213 of 4,213.");
    }
    expect(pages).toBe(43);
    expect(seen).toEqual(big.items.map((item) => item.properties["name"] as string).sort((a, b) => a.localeCompare(b, "en-GB", { numeric: true })));
    const second = await getAs(w, viewPath("v-big", CASE, "&entities=2"));
    expect(linkHrefs(second.text)).toContain(savedViewHref(CASE, "v-big"));
    const nowhere = await notFoundPage(w);
    for (const extra of ["&entities=44", "&entities=0", "&entities=-1", "&entities=x", "&entities=02", "&entities=2&entities=3", "&links=2", "&entities="]) {
      const res = await getAs(w, viewPath("v-big", CASE, extra));
      expect(res.status, extra).toBe(404);
      expect(withoutNonce(res.text), extra).toBe(nowhere);
    }
    // Over forty pages, each with the frame's two reads: past 5 s on a loaded machine (as CS61 was).
  }, 30_000);

  it("GV4: two readers of different clearance each see only what the route sent them, keyed by the session, with no count beyond their rows", async () => {
    const w = await world({ clearances: ["OFFICIAL-SENSITIVE", "OFFICIAL"] });
    const alex = await getAs(w, viewPath("v-mixed"), 0);
    const casey = await getAs(w, viewPath("v-mixed"), 1);
    const alexAgain = await getAs(w, viewPath("v-mixed"), 0);
    expect(tableRows(alex.text, ENTITIES).map((r) => r[0])).toEqual(["A Vehicle with no name", "Hale, Rowan", "Morning Star", "North quay"]);
    expect(tableRows(casey.text, ENTITIES).map((r) => r[0])).toEqual(["A Vehicle with no name", "Morning Star", "North quay"]);
    expect(tableRows(casey.text, LINKS).map((r) => r.slice(0, 3))).toEqual([["Moored at", "Morning Star", "North quay"]]);
    expect(withoutNonce(alexAgain.text)).toBe(withoutNonce(alex.text));
    // Nothing of what Casey may not see is anywhere in Casey's page, data block included; no figure but Casey's own rows.
    for (const hidden of ["Hale", "Rowan", "Owns", "Seen at", "m-owner", "4 items", "of 4", "view, 4"]) expect(casey.text).not.toContain(hidden);
    expect(captionOf(casey.text, ENTITIES)).toBe("Items in this view, 3. Sorted by name, A to Z. Rows 1 to 3 of 3.");
    expect(captionOf(casey.text, LINKS)).toBe("Links in this view, 1. Sorted by link, A to Z. Rows 1 to 1 of 1.");
    expect(dataBlockOf(casey.text)).toBe(dataBlockOf(alex.text));
    // Each read was made with the reader's own token, once per render.
    // GG3d3: the view's reads alone here; each render's rights read is held to its own reader below.
    const views = w.conduit.calls.filter((c) => c.method === "GET" && c.url.includes("/views/"));
    expect(views.map((c) => c.headers["authorization"])).toEqual([`Bearer ${w.readers[0]!.token}`, `Bearer ${w.readers[1]!.token}`, `Bearer ${w.readers[0]!.token}`]);
    // GG3i: each render's First seen read is made as the same reader as its view's read, never another's (rule 4).
    const reads = w.conduit.calls.map((c) => `${c.method} ${String(c.headers["authorization"])}`);
    for (let i = 0; i < reads.length; i += 1) if (reads[i]?.startsWith("POST")) expect(reads[i]?.slice(5)).toBe(reads[i - 1]?.slice(4));
    // GG3d3: each render's rights read is made as the same reader as its view's read, never another's (rule 4).
    const all = w.conduit.calls.map((c) => [c.url, String(c.headers["authorization"])] as const);
    for (let i = 0; i < all.length; i += 1) if (all[i]?.[0] === "/v1/me/rights") expect(all[i]?.[1]).toBe(all.slice(0, i).reverse().find(([url]) => url.includes("/views/"))?.[1]);
  });

  it("GV5: a view past the cap: the figure and the three options in words; no canvas, no module, no table", async () => {
    const w = await world({ cap: 10 });
    const res = await getAs(w, viewPath("v-small"));
    expect(res.status).toBe(409);
    const text = mainText(res.text);
    expect(text).toContain(SAVED_VIEW_WORDS.tooLargeTitle);
    expect(text).toContain("Too many for the canvas: 40 nodes against a limit of 10. Nothing of this view is shown.");
    for (const said of Object.values(SAVED_VIEW_WORDS.optionWords)) expect(text).toContain(said);
    expect(res.text).not.toContain("<table");
    expect(res.text).not.toContain("saved-view-graph");
    expect(res.text).not.toContain(MODULE_FILE);
    expect(text).not.toContain("item 0");
    // A 409 that is not the cap's shape is could not be read, never a partial view.
    const odd = await world({ answer: { status: 409, body: { error: "limit_exceeded", cap_kind: "nodes", cap: 10, would_be: 40, options: ["filter"] } } });
    expect((await getAs(odd, viewPath("v-small"))).status).toBe(502);
  });

  it("GV6: missing of 3 is said; 1 in the singular; 0 says nothing; the page never computes it", async () => {
    const w = await world();
    expect(mainText((await getAs(w, viewPath("v-gone"))).text)).toContain("3 items in this view have been deleted since it was saved");
    expect(mainText((await getAs(w, viewPath("v-one-gone"))).text)).toContain("1 item in this view has been deleted since it was saved");
    const none = mainText((await getAs(w, viewPath("v-small"))).text);
    expect(none).not.toContain("deleted since it was saved");
    // The figure is the route's: a body saying 7 over the same items says 7.
    const body = openedOf(VIEWS[4] as View, w.readers[0] as Reader, w.conduit.options);
    body["missing"] = 7;
    const told = await world({ answer: { status: 200, body } });
    expect(mainText((await getAs(told, viewPath("v-gone"))).text)).toContain("7 items in this view have been deleted since it was saved");
  });

  it("GV7: another's private view, another case's view, none, no level, a malformed address: the same 404 page as a path nothing serves", async () => {
    const w = await world({ levels: [CASE, "c-other"] });
    const nowhere = await notFoundPage(w);
    for (const path of [viewPath("v-blake"), viewPath("v-elsewhere"), viewPath("v-none"), viewPath("v-small", "c-nolevel"), viewPath("v-small", "c-elsewhere"), viewPath("v-small", "c-missing")]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, path);
      expect(res.status, path).toBe(404);
      expect(withoutNonce(res.text), path).toBe(nowhere);
      expect(w.conduit.calls, path).toHaveLength(1);
      for (const word of [NOT_FOUND_CASE.error, NOT_FOUND_VIEW.error]) expect(res.text).not.toContain(word);
    }
    // Batch 2 (0.7.5): the case alone is the case's saved views page (`test/batch2/risk-and-views.test.ts`), not a malformed address;
    // a case beside an unknown field still is.
    for (const path of [PATH, `${PATH}?case=${CASE}&extra=1`, `${PATH}?view=v-small`, `${PATH}?case=&view=v-small`, `${PATH}?case=${CASE}&view=`, `${PATH}?case=${CASE}&view=.`, `${PATH}?case=..&view=v-small`, `${PATH}?case=${CASE}&view=v-small&view=v-big`, `${PATH}?case=${CASE}&view=v-small%2Fshare`]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, path);
      expect(res.status, path).toBe(404);
      expect(withoutNonce(res.text), path).toBe(nowhere);
      expect(w.conduit.calls, path).toEqual([]);
    }
  });

  it("GV8: a Conduit that fails or is silent is the 502 could-not-be-read page; a 401 says sign in again; the module keeps only the latest answer", async () => {
    for (const options of [{ answer: { status: 500, body: { detail: "boom" } } }, { answer: { status: 429, body: { detail: "slow down" } } }, { no_answer: true }, { answer: { status: 200, body: "not json" } }] as WorldOptions[]) {
      const w = await world(options);
      const res = await getAs(w, viewPath("v-small"));
      expect(res.status).toBe(502);
      expect(mainText(res.text)).toContain(SAVED_VIEW_WORDS.unreadable);
      expect(res.text).not.toContain("<table");
      expect(res.text).not.toContain(MODULE_FILE);
    }
    const closed = await world({ conduitUrl: await closedAddress() });
    expect((await getAs(closed, viewPath("v-small"))).status).toBe(502);
    const ended = await world({ answer: { status: 401, body: { detail: "Not authenticated" } } });
    const res = await getAs(ended, viewPath("v-small"));
    expect(res.status).toBe(401);
    expect(mainText(res.text)).toContain(refusalWords(401, undefined, ""));
    // The module's own words for its own failed read are the page's, carried in the data block.
    expect(MODULE_WORDS.graphFailed).toContain("The Matrix below shows the same view.");
    expect(MODULE_WORDS.graphEnded).toContain("Sign in again");
    // Latest answer wins: an earlier request's answer arriving last is dropped.
    const guard = latestAnswerWins();
    const first = guard.begin();
    const second = guard.begin();
    expect(guard.isLatest(first)).toBe(false);
    expect(guard.isLatest(second)).toBe(true);
  });

  it("GV9: a body missing any required field, or with one of the wrong shape, is could not be read", async () => {
    const w = await world();
    const reader = w.readers[0] as Reader;
    const base = (): Record<string, unknown> => openedOf(VIEWS[3] as View, reader, w.conduit.options);
    expect(readOpened(CASE, "v-mixed", base())).toBeDefined();
    const where: Record<string, (body: Record<string, unknown>) => Record<string, unknown>> = {
      CaseViewOpened: (b) => b,
      CaseView: (b) => b["view"] as Record<string, unknown>,
      Node: (b) => (b["nodes"] as Record<string, unknown>[])[0] as Record<string, unknown>,
      Edge: (b) => (b["edges"] as Record<string, unknown>[])[0] as Record<string, unknown>,
      NodePosition: (b) => Object.values(b["layout"] as Record<string, Record<string, unknown>>)[0] as Record<string, unknown>,
    };
    let removed = 0;
    for (const [model, fields] of Object.entries(REQUIRED)) {
      if (model === "LimitExceeded") continue;
      for (const field of fields) {
        const body = base();
        delete (where[model] as (b: Record<string, unknown>) => Record<string, unknown>)(body)[field];
        expect(readOpened(CASE, "v-mixed", body), `${model}.${field} removed`).toBeUndefined();
        const wrong = base();
        // A value of a shape the field never has: text for a flag or an object, a flag for anything else (a list, text, a number, null).
        const holder = (where[model] as (b: Record<string, unknown>) => Record<string, unknown>)(wrong);
        const was = holder[field];
        holder[field] = typeof was === "boolean" || (typeof was === "object" && was !== null && !Array.isArray(was)) ? "text" : true;
        expect(readOpened(CASE, "v-mixed", wrong), `${model}.${field} of the wrong shape`).toBeUndefined();
        removed += 1;
      }
    }
    expect(removed).toBe(Object.entries(REQUIRED).filter(([m]) => m !== "LimitExceeded").reduce((n, [, f]) => n + f.length, 0));
    // Each of the cap's fields, removed in turn, is not the cap's refusal.
    for (const field of REQUIRED.LimitExceeded) {
      const body: Record<string, unknown> = { error: "limit_exceeded", cap_kind: "nodes", cap: 10, would_be: 40, options: ["save_as_view", "filter", "promote_to_batch"] };
      delete body[field];
      const planted = await world({ answer: { status: 409, body } });
      expect((await getAs(planted, viewPath("v-small"))).status, `LimitExceeded.${field}`).toBe(502);
    }
    // A body not the one asked for: another view, another case, a place for an item not sent, an id twice.
    const other = base();
    (other["view"] as Record<string, unknown>)["id"] = "v-small";
    expect(readOpened(CASE, "v-mixed", other)).toBeUndefined();
    const elsewhere = base();
    (elsewhere["view"] as Record<string, unknown>)["case_id"] = "c-other";
    expect(readOpened(CASE, "v-mixed", elsewhere)).toBeUndefined();
    const stray = base();
    (stray["layout"] as Record<string, unknown>)["m-hidden"] = { x: 1, y: 2 };
    expect(readOpened(CASE, "v-mixed", stray)).toBeUndefined();
    const twice = base();
    (twice["nodes"] as unknown[]).push((twice["nodes"] as unknown[])[0]);
    expect(readOpened(CASE, "v-mixed", twice)).toBeUndefined();
    // Nothing never sent is asked for.
    expect(NOT_SENT).toEqual(["Edge.weight_components"]);
    expect(REQUIRED.Edge).not.toContain("weight_components");
    // And the page: a missing field is the 502 page, never an empty table.
    const missing = base();
    delete missing["edges"];
    const page = await world({ answer: { status: 200, body: missing } });
    const res = await getAs(page, viewPath("v-mixed"));
    expect(res.status).toBe(502);
    expect(res.text).not.toContain("<table");
    expect(Object.keys(CENSUS)).toEqual(["CaseViewOpened", "CaseView", "NodePosition", "Node", "Edge", "LimitExceeded"]);
  });

  it("GV10: a view of 5,000 items and 25,000 links is paged on the server, and the data block does not grow with the view", async () => {
    const w = await world();
    const smallPage = await getAs(w, viewPath("v-small"));
    const hugePage = await getAs(w, viewPath("v-huge"));
    expect(hugePage.status).toBe(200);
    expect(captionOf(hugePage.text, ENTITIES)).toContain("Rows 1 to 100 of 5,000.");
    expect(captionOf(hugePage.text, LINKS)).toContain("Rows 1 to 100 of 25,000.");
    expect(dataBlockOf(hugePage.text).replace("v-huge", "v-small")).toBe(dataBlockOf(smallPage.text));
    expect(dataBlockOf(hugePage.text).length).toBeLessThan(2048);
    // The browser figure at 50,000 / 250,000 is the perf spec's, measured on the owner's Mac.
    expect(read(PAGES_DIR, "test", "perf", "saved-view.spec.ts")).toContain("FIRST_FRAME_GATE_MS = 30_000");
  });

  describe("the production build", () => {
    let out = "";
    let manifest: Record<string, string> = {};
    beforeAll(async () => {
      out = mkdtempSync(join(PAGES_DIR, "node_modules", ".cache", "saved-view-build-"));
      manifest = (await buildAssets({ outDir: join(out, "assets") })).manifest as Record<string, string>;
    }, 180_000);
    afterAll(() => {
      if (out) rmSync(out, { recursive: true, force: true });
    });

    it("GV11: Sigma only in the graph module's page bundle, none in a page module or the shared package, no React; only the view page loads it", async () => {
      expect(Object.keys(manifest)).toContain(MODULE_KEY);
      const files = readdirSync(join(out, "assets"), { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js"));
      const withSigma = files.filter((name) => read(out, "assets", name).includes("sigma-mouse"));
      // Each graph page's own entry (GG2e1 added the live graph's), the case map's (GG5f: the graph drawn over the map), and no other file.
      const graphEntries = Object.keys(manifest).filter((key) => /^modules\/graph\/[^/]+\.page\.ts$/.test(key));
      expect(graphEntries).toContain(MODULE_KEY);
      expect(withSigma.sort()).toEqual([...graphEntries, "modules/map/case-map.page.ts"].map((key) => manifest[key]).sort());
      for (const name of files) expect(read(out, "assets", name)).not.toMatch(/react-dom|__SECRET_INTERNALS/);
      // The shared package imports no drawing library (I13).
      const shared = readdirSync(join(CORE, "packages", "glass-shared", "src"), { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name));
      expect(shared.filter((name) => /^\s*import\s+(?!type\b)[^;]*?from\s+["'](?:sigma|@sigma\/|maplibre-gl)/m.test(read(CORE, "packages", "glass-shared", "src", name)))).toEqual([]);
      // The view page's template names the view's own entry, and no other template names it.
      const templates = readdirSync(join(PAGES_DIR, "tree-govuk"), { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".njk"));
      expect(templates.filter((name) => read(PAGES_DIR, "tree-govuk", name).includes(MODULE_KEY))).toEqual(["saved-view.njk"]);
      for (const name of templates.filter((t) => t !== "saved-view.njk")) expect(read(PAGES_DIR, "tree-govuk", name), name).not.toContain(MODULE_KEY);
      // The planted fault: a page module importing Sigma is still refused by the build.
      const scratch = mkdtempSync(join(PAGES_DIR, "node_modules", ".cache", "saved-view-plant-"));
      try {
        cpSync(join(PAGES_DIR, "modules"), join(scratch, "modules"), { recursive: true });
        writeFileSync(join(scratch, "modules", "planted.ts"), 'import Sigma from "sigma";\nexport const s = Sigma;\n');
        await expect(buildAssets({ outDir: join(scratch, "out"), modulesDir: join(scratch, "modules") })).rejects.toThrow(/sigma is imported by .*planted\.ts/);
      } finally {
        rmSync(scratch, { recursive: true, force: true });
      }
    });

    it("GV16: the budget page and the perf harness are still never served (O1 (a)), each check red with its fault planted", () => {
      const files = readdirSync(join(out, "assets"), { recursive: true, encoding: "utf8" });
      const routes = (read(PAGES_DIR, "tree-govuk", "routes.yaml").match(/^\s*-\s*(\S+)\s*$/gm) ?? []).map((line) => line.replace(/^\s*-\s*/, "").trim());
      const served: Served = { pages: PAGES, routes, files, manifest, read: (file: string) => read(out, "assets", file) };
      expect(budgetPageProblems(served)).toEqual([]);
      const plant = (over: Partial<Served>): string[] => budgetPageProblems({ ...served, ...over });
      expect(plant({ pages: [...PAGES, { id: "budget-page", path: "/perf/budget" }] })).toEqual([expect.stringContaining("budget-page")]);
      expect(plant({ routes: [...routes, "/perf/budget"] })).toEqual([expect.stringContaining("/perf/budget")]);
      expect(plant({ files: [...files, "test/perf/harness.html"] })).toEqual([expect.stringContaining("test/perf")]);
      expect(plant({ manifest: { ...manifest, "modules/graph/index.ts": "graph-ABCD1234.js" } })).toEqual([expect.stringContaining("modules/graph/index.ts")]);
      const studio = manifest["modules/studio-frame.ts"] as string;
      expect(plant({ read: (file) => (file === studio ? "sigma-mouse" : read(out, "assets", file)) })).toEqual([expect.stringContaining(studio)]);
      expect(plant({ read: (file) => (file === studio ? "budget-page.invalid" : read(out, "assets", file)) })).toEqual([expect.stringContaining("budget-page.invalid")]);
    });
  });

  it("GV12: the policy: no unsafe-inline, no inline style, no inline script but the data block; the module writes no style attribute", async () => {
    const w = await world();
    const res = await getAs(w, viewPath("v-small"));
    const policy = String(res.headers["content-security-policy"]);
    expect(policy).toContain("script-src 'self' 'nonce-");
    expect(policy).not.toContain("unsafe-inline");
    expect(policy).toContain("connect-src 'self'");
    expect(res.text).not.toMatch(/\sstyle="/);
    expect(res.text).not.toMatch(/\son[a-z]+="/);
    const inline = [...res.text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/\ssrc="/.test(m[1] as string));
    expect(inline.map((m) => /id="([^"]*)"/.exec(m[1] as string)?.[1])).toEqual(["page-data"]);
    // The module's source: no style attribute, no innerHTML, and a CSSOM write only inside its one named helper.
    const source = read(PAGES_DIR, "modules", "graph", "saved-view.page.ts");
    expect(source).not.toMatch(/setAttribute\(\s*["']style["']/);
    expect(source).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|cssText/);
    const helper = /function setCanvasHeight\([^)]*\)[^{]*\{([\s\S]*?)\n\}/.exec(source)?.[1] ?? "";
    expect(helper).toContain(".style.");
    expect(source.replace(helper, "").match(/\.style\./g)).toBeNull();
  });

  it("GV13: the page offers exactly the nine read-only canvas actions; each walk does what the workspace canvas does; the keyboard spec proves each once", () => {
    expect(OFFERED_ACTIONS).toHaveLength(9);
    for (const id of OFFERED_ACTIONS) expect(CANVAS_ACTIONS as readonly string[]).toContain(id);
    for (const editing of ["enter-expand", "space-toggle-ring-membership", "backslash-open-menu", "move-the-selection-with-shift-and-arrows"]) expect(OFFERED_ACTIONS as readonly string[]).not.toContain(editing);
    const order = ["a", "b", "c", "d"];
    expect(cycle(order, null, false)).toBe("a");
    expect(cycle(order, "d", false)).toBe("a");
    expect(cycle(order, "a", true)).toBe("d");
    expect(cycle(["a"], "a", false)).toBe("a");
    expect(cycle([], null, false)).toBeNull();
    const edges = [{ source: "a", target: "b" }, { source: "c", target: "a" }, { source: "a", target: "b" }, { source: "a", target: "a" }];
    expect(neighboursOf(edges, "a")).toEqual(["b", "c"]);
    expect(arrowStep(edges, "a", false)).toBe("b");
    expect(arrowStep(edges, "a", true)).toBe("c");
    expect(arrowStep(edges, "d", false)).toBeNull();
    expect(linkCount(edges, "a")).toBe(4);
    expect(announcement("North quay", "Location", 1, MODULE_WORDS)).toBe("North quay, Location, 1 link");
    expect(announcement("North quay", "Location", 2, MODULE_WORDS)).toBe("North quay, Location, 2 links");
    const spec = read(PAGES_DIR, "test", "govuk", "keyboard", "saved-view.spec.ts");
    for (const id of OFFERED_ACTIONS) expect(spec.match(new RegExp(`registerCovered\\("CANVAS_ACTIONS", "${id}"\\)`, "g")), id).toHaveLength(1);
    expect(spec).toContain('assertAllCovered("CANVAS_ACTIONS", OFFERED_ACTIONS)');
  });

  it("GV14: no item's or link's id is in the markup, outside the data block's case and view and a link's query", async () => {
    const w = await world();
    for (const viewId of ["v-small", "v-mixed"]) {
      const res = await getAs(w, viewPath(viewId));
      const markup = withoutDataBlock(res.text).replace(/href="[^"]*"/g, 'href=""');
      for (const id of [...small.items, ...MIXED_ITEMS].map((i) => i.id)) expect(markup, id).not.toMatch(new RegExp(`\\b${id}\\b`));
      for (const id of [...small.links, ...MIXED_LINKS].map((l) => l.id)) expect(markup, id).not.toMatch(new RegExp(`\\b${id}\\b`));
      const data = dataBlockOf(res.text);
      for (const id of [...small.items, ...MIXED_ITEMS, ...small.links, ...MIXED_LINKS].map((e) => e.id)) expect(data).not.toContain(`"${id}"`);
    }
  });

  it("GV15: /cases/views is in the route list once; the GOV.UK tree serves it", async () => {
    const routes = (read(PAGES_DIR, "tree-govuk", "routes.yaml").match(/^\s*-\s*(\S+)\s*$/gm) ?? []).map((line) => line.replace(/^\s*-\s*/, "").trim());
    expect(routes.filter((route) => route === PATH)).toHaveLength(1);
    const page = PAGES.find((p) => p.path === PATH);
    // GET, and the POST of *Save a smaller view* (slice GG2f3), on the same path.
    expect(page).toMatchObject({ id: "saved-view", methods: ["GET", "POST"], trees: ["govuk"] });
    const govuk = await world();
    expect((await getAs(govuk, viewPath("v-small"))).status).toBe(200);
    // No write: a POST with no token is refused before the page, and the page answers GET alone.
    expect((await request(govuk.app).post(viewPath("v-small")).set("Cookie", govuk.cookies[0] as string)).status).toBe(403);
    expect(read(PAGES_DIR, "FUNCTIONS.yaml")).toMatch(/- id: saved-view\n\s+name: "A saved view, drawn read-only, and its graph as tables"/);
  });
});
