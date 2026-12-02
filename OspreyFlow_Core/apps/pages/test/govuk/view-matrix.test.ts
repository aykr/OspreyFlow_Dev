/**
 * The Matrix on the saved view page (slice GG2d; the owner, 26 November 2026: "The Matrix is GG2d's"; O2 (a) of 28 November; scenario GV,
 * rows GV17 to GV28, written first). `tests/glass_trees/test_govuk_saved_view_scenario.py` holds those rows and this file in step.
 *
 * The proof is the real service for the GOV.UK tree, the real page list and the saved view's fixture Conduit (`savedViewConduit.ts`),
 * which refuses what the real route refuses; the move is held by reading the two homes; the grid's keys in a browser are
 * `keyboard/view-matrix.spec.ts`'s.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a copy of the Matrix's rows or the default label left in the workspace, or reached by a relative path       -> GV17
 *  - a column missing, an inferred item said as asserted or confirmed                                            -> GV18
 *  - a page with no caption saying its rows, a row unreachable                                                   -> GV19
 *  - the page's own rows sorted alone, a sort not said                                                           -> GV20
 *  - an item the route did not send counted or named                                                             -> GV21
 *  - a cell of the grid left in the tab order with scripts off broken (the markup the module reads)              -> GV22
 *  - an offered id with no case, a canvas-bound id offered                                                       -> GV23
 *  - a strength column, or a request to either route                                                             -> GV24
 *  - an item's id as its name                                                                                     -> GV25
 *  - the server reading a label choice                                                                           -> GV26
 *  - an id in a row's data attribute                                                                             -> GV27
 *  - React or a drawing library in the Matrix's bundle or the moved files                                        -> GV28
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import * as Real from "@ospreyflow/glass-shared";
import { MATRIX_ACTIONS, defaultLabel, entityRowsOf, linkRowsOf, namedLabel } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { MATRIX_WORDS, NOT_OFFERED_MATRIX_ACTIONS, OFFERED_MATRIX_ACTIONS } from "../../server/views/matrixWords.js";
import type * as Stub from "../../server/types/glassShared.js";
import { buildAssets } from "../../scripts/assets.mjs";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { FRAME_READS } from "../support/frameRead.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, textOf } from "../support/studioWorld.js";
import { savedViewConduit } from "./savedViewConduit.js";
import type { Item, Link, Reader, SavedViewConduit, SavedViewConduitOptions, View } from "./savedViewConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";

// The compiled service is checked against `server/types/glassShared.d.ts`, not the package's source (`tsconfig.build.json`); this holds
// the Matrix's declarations there to the package's own types (`npm run typecheck` fails when either side changes a shape the other has).
type Conforms<A, B> = A extends B ? true : never;
export const MATRIX_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<Real.EntityRow, Stub.EntityRow>,
  Conforms<Stub.EntityRow, Real.EntityRow>,
  Conforms<Real.LinkRow, Stub.LinkRow>,
  Conforms<Stub.LinkRow, Real.LinkRow>,
  Conforms<Real.SortDirection, Stub.SortDirection>,
  Conforms<Stub.SortDirection, Real.SortDirection>,
  Conforms<typeof Real.provenanceText, typeof Stub.provenanceText>,
  Conforms<typeof Real.pageOf, typeof Stub.pageOf>,
  Conforms<typeof Real.sortRows, typeof Stub.sortRows>,
  Conforms<ReturnType<typeof Real.namedLabel>, ReturnType<typeof Stub.namedLabel>>,
  Conforms<Real.EntityRow["provenance"], Stub.ProvenanceState>,
] = [true, true, true, true, true, true, true, true, true, true, true];

// ------------------------------------------------------------------------------------------------ the world

const FORTY: Item[] = Array.from({ length: 40 }, (_, i) => ({ id: `fn-${i}`, type: i % 2 === 0 ? "Person" : "Vessel", properties: { name: `Forty ${String(i).padStart(2, "0")}` }, marking: i % 5 === 0 ? "OFFICIAL-SENSITIVE" : "OFFICIAL" }));
const SIXTY: Link[] = Array.from({ length: 60 }, (_, i) => ({ id: `fl-${i}`, type: "KNOWS", source: `fn-${i % 40}`, target: `fn-${(i * 7 + 1) % 40}`, marking: "OFFICIAL" }));
// Named so that the route's order is no sort's: a page that sorted only the 100 rows it shows would show it.
const BIG: Item[] = Array.from({ length: 4213 }, (_, i) => ({ id: `bn-${i}`, type: ["Person", "Vessel", "Location", "Account"][(i * 7) % 4] as string, properties: { name: `Caller ${String((i * 7919) % 4213).padStart(4, "0")}` }, marking: "OFFICIAL" }));
const ODD: Item[] = [
  { id: "o-nameless", type: "Person", properties: {}, marking: "OFFICIAL" },
  { id: "o-org", type: "Organisation", properties: {}, marking: "OFFICIAL" },
  { id: "o-phone", type: "Device", properties: { imei: "356938035643809" }, marking: "OFFICIAL" },
  { id: "o-secret", type: "Person", properties: { name: "Hidden informant" }, marking: "SECRET" },
  { id: "o-quay", type: "Location", properties: { name: "North quay" }, marking: "OFFICIAL" },
];
const ODD_LINKS: Link[] = [
  { id: "ol-seen", type: "SEEN_AT", source: "o-nameless", target: "o-quay", marking: "OFFICIAL" },
  { id: "ol-meets", type: "MEETS", source: "o-secret", target: "o-quay", marking: "OFFICIAL" },
];

const VIEWS: View[] = [
  { id: "v-forty", case_id: CASE, name: "Forty on the quay", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: false, items: FORTY.map((i) => i.id), layout: {} },
  { id: "v-big", case_id: CASE, name: "Every caller", created_by: ALEX, created_at: "2026-11-11T09:30:00Z", shared: false, items: BIG.map((i) => i.id), layout: {} },
  { id: "v-odd", case_id: CASE, name: "Odd ones", created_by: ALEX, created_at: "2026-11-12T09:30:00Z", shared: false, items: ODD.map((i) => i.id), layout: {} },
];

const conduits: SavedViewConduit[] = [];
let assetsDir = "";
const ASSETS = { "pages.css": "pages-ABCD1234.css", "modules/graph/saved-view.page.ts": "saved-view.page-ABCD1234.js", "modules/matrix.ts": "matrix-ABCD1234.js" };
beforeAll(() => {
  mkdirSync(join(PAGES_DIR, "node_modules", ".cache"), { recursive: true });
  assetsDir = mkdtempSync(join(PAGES_DIR, "node_modules", ".cache", "view-matrix-assets-"));
  for (const file of Object.values(ASSETS)) writeFileSync(join(assetsDir, file), "\n");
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
  cookie: string;
}

async function world(over: Partial<SavedViewConduitOptions> = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, id: ALEX, unit: UNIT, cases: [CASE], clearance: "OFFICIAL-SENSITIVE" };
  const conduit = await savedViewConduit({ readers: [reader], cases: [{ id: CASE, owning_unit: UNIT }], views: VIEWS, items: [...FORTY, ...BIG, ...ODD], links: [...SIXTY, ...ODD_LINKS], ...over });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: { async signIn() { return { subject: "sub-alex", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 }; } } as never,
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    assets: { dir: assetsDir, manifest: ASSETS },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  conduit.calls.splice(0);
  return { app, conduit, cookie };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const viewPath = (viewId: string, extra = ""): string => `/cases/views?case=${CASE}&view=${viewId}${extra}`;
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");

interface Table {
  caption: string;
  headers: string[];
  sorted: Record<string, string>;
  rows: string[][];
  rowAttributes: string[];
}

/** A Matrix table by its id (`matrix-entities`, `matrix-links`): caption, headers, aria-sort, each body row's cells. */
function table(html: string, id: string): Table | undefined {
  const found = new RegExp(`<table\\b[^>]*id="${id}"[^>]*>([\\s\\S]*?)</table>`).exec(strip(html));
  if (!found) return undefined;
  const body = found[1] as string;
  const caption = unescape(textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(body)?.[1] ?? ""));
  const head = /<thead>([\s\S]*?)<\/thead>/.exec(body)?.[1] ?? "";
  const headerCells = [...head.matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th>/g)];
  const headers = headerCells.map((m) => unescape(textOf(m[2] as string)));
  const sorted = Object.fromEntries(headerCells.filter((m) => /aria-sort="/.test(m[1] as string)).map((m) => [unescape(textOf(m[2] as string)), /aria-sort="([^"]*)"/.exec(m[1] as string)?.[1] as string]));
  const tbody = /<tbody>([\s\S]*?)<\/tbody>/.exec(body)?.[1] ?? "";
  const rowMatches = [...tbody.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g)];
  return {
    caption,
    headers,
    sorted,
    rows: rowMatches.map((r) => [...(r[2] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => unescape(textOf(c[1] as string)))),
    rowAttributes: rowMatches.map((r) => r[1] as string),
  };
}
const nextOf = (html: string, id: string): string | undefined => {
  const nav = new RegExp(`<nav\\b[^>]*data-pager="${id}"[^>]*>([\\s\\S]*?)</nav>`).exec(html)?.[1] ?? "";
  const href = /<a class="govuk-pagination__link" href="([^"]*)" rel="next">/.exec(nav)?.[1];
  return href === undefined ? undefined : unescape(href);
};

/** Every `.ts` file under a folder, by its path inside it. */
const sourcesUnder = (root: string): string[] => readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes("node_modules"));

// ------------------------------------------------------------------------------------------------ the cases

describe("the Matrix on the saved view page (scenario GV, GG2d)", () => {
  it("GV17: the Matrix's rows and the default label have one home, the shared package (the React workspace that also held them went in 0.7.5 slice D3)", () => {
    expect(read(CORE, "packages", "glass-shared", "src", "matrix", "matrixRows.ts")).toMatch(/export function entityRows\(\s*graph: WorkingSetGraph,\s*label: \(node: Node\) => string/);
    // The server bundles no graph library: the page's rows come from lists, through the same row shape (the shared package's own test).
    expect(read(PAGES_DIR, "server", "views", "matrixWords.ts")).not.toMatch(/graphology|matrixGraph/);
    expect(read(CORE, "packages", "glass-shared", "src", "canvas", "defaultLabel.ts")).toMatch(/export function defaultLabel\(node: Node\): string/);
    // The moved functions, behaviour unchanged: a node with no name falls back to its id in the workspace's rule alone.
    const nameless = { id: "n-1", type: "Person", properties: {}, provenance: { state: "asserted", sources: [], first_seen: "2026-01-01T00:00:00Z" }, handling: { classification: "OFFICIAL", handling_code: "P", originator: "u", owning_unit: "u" }, audit: { created_at: "2026-01-01T00:00:00Z", created_by: "x" } } as never;
    expect(defaultLabel(nameless)).toBe("n-1");
    expect(namedLabel(nameless)).toBeNull();
    expect(entityRowsOf([nameless], [], () => "named").map((r) => r.name)).toEqual(["named"]);
    expect(linkRowsOf([nameless], [], [], () => "named")).toEqual([]);
  });

  it("B2M1: the matrix keeps internal and tool names off the screen (REQ-058): items, where each came from, in plain words", async () => {
    const w = await world();
    const res = await getAs(w, viewPath("v-forty"));
    const entities = table(res.text, "matrix-entities");
    const links = table(res.text, "matrix-links");
    expect(entities?.headers).toEqual(["Name", "Type", "Marking", "Where it came from", "Links in view"]);
    expect(links?.headers).toEqual(["Link", "From", "To", "Marking", "Where it came from"]);
    expect(entities?.caption).toMatch(/^Items in this view, 40\./);
    expect(entities?.rows[0]?.[3]).toBe("Recorded");
    for (const word of ["Asserted", "Provenance", "Entities"]) expect(res.text, word).not.toMatch(new RegExp(`>[^<]*\\b${word}\\b`));
  });

  it("GV18: scripts off, a view of 40 and 60: two tables with spec/02's columns, the name as the row header, provenance in words", async () => {
    const w = await world();
    const res = await getAs(w, viewPath("v-forty"));
    expect(res.status).toBe(200);
    const entities = table(res.text, "matrix-entities");
    const links = table(res.text, "matrix-links");
    expect(entities?.headers).toEqual(["Name", "Type", "Marking", "Where it came from", "Links in view"]);
    expect(links?.headers).toEqual(["Link", "From", "To", "Marking", "Where it came from"]);
    expect(entities?.rows).toHaveLength(40);
    expect(links?.rows).toHaveLength(60);
    const linksOfFirst = SIXTY.filter((l) => l.source === "fn-0" || l.target === "fn-0").length;
    expect(entities?.rows[0]).toEqual(["Forty 00", "Person", "OFFICIAL-SENSITIVE", "Recorded", String(linksOfFirst)]);
    expect(res.text).toContain('<th scope="row" class="govuk-table__header">Forty 00</th>');
    // An inferred item says so (rule 5): the route's own state, never promoted; in plain words since batch 2 (REQ-058).
    const body = JSON.parse(JSON.stringify((await getAs(w, `/v1/investigations/${CASE}/views/v-forty`).set("Accept", "application/json")).body)) as Record<string, Record<string, unknown>[]>;
    (body["nodes"]![0]!["provenance"] as Record<string, unknown>)["state"] = "inferred";
    (body["edges"]![0]!["provenance"] as Record<string, unknown>)["state"] = "unresolved";
    const told = await world({ answer: { status: 200, body } });
    const page = await getAs(told, viewPath("v-forty"));
    expect(table(page.text, "matrix-entities")?.rows[0]?.[3]).toBe("Inferred by a model, not yet confirmed");
    expect(table(page.text, "matrix-links")?.rows.find((r) => r[1] === "Forty 00" && r[2] === "Forty 01")?.[4]).toBe("Not yet matched");
    expect(page.text).not.toContain("Confirmed");
    // GG2b's plain tables are gone: the Matrix takes their place.
    expect(res.text).not.toContain("The graph as tables");
  });

  // Given 30 s, as CS61 is: with the frame's two reads on each render, its many renders passed 5 s (the frame's catch-up).
  it("GV19: 4,213 items: the caption says Rows 1 to 100 of 4,213; Next page reaches every row", async () => {
    const w = await world();
    const first = await getAs(w, viewPath("v-big"));
    expect(table(first.text, "matrix-entities")?.caption).toBe("Items in this view, 4,213. Sorted by name, A to Z. Rows 1 to 100 of 4,213.");
    const seen: string[] = [];
    let path: string | undefined = viewPath("v-big");
    let pages = 0;
    while (path !== undefined) {
      const page = await getAs(w, path);
      expect(page.status, path).toBe(200);
      seen.push(...(table(page.text, "matrix-entities")?.rows ?? []).map((r) => r[0] as string));
      path = nextOf(page.text, "entities");
      pages += 1;
      if (path === undefined) expect(table(page.text, "matrix-entities")?.caption).toContain("Rows 4,201 to 4,213 of 4,213.");
    }
    expect(pages).toBe(43);
    expect(seen).toHaveLength(4213);
    expect(new Set(seen).size).toBe(4213);
    for (const extra of ["&entities=44", "&entities=0", "&entities=x", "&entities=2&entities=3"]) expect((await getAs(w, viewPath("v-big", extra))).status, extra).toBe(404);
    // Over forty pages, each with the frame's two reads: past 5 s on a loaded machine (as CS61 was).
  }, 30_000);

  it("GV20: a sort by a link sorts the whole set, then pages it; aria-sort and the caption say how", async () => {
    const w = await world();
    const byName = (await getAs(w, viewPath("v-big"))).text;
    const names = (table(byName, "matrix-entities")?.rows ?? []).map((r) => r[0] as string);
    const all = BIG.map((i) => i.properties["name"] as string).sort((a, b) => a.localeCompare(b, "en-GB", { numeric: true }));
    expect(names).toEqual(all.slice(0, 100));
    expect(table(byName, "matrix-entities")?.sorted).toEqual({ Name: "ascending" });
    const byType = await getAs(w, viewPath("v-big", "&sort=type&order=descending&entities=2"));
    const t = table(byType.text, "matrix-entities");
    expect(t?.caption).toBe("Items in this view, 4,213. Sorted by type, Z to A. Rows 101 to 200 of 4,213.");
    expect(t?.sorted).toEqual({ Type: "descending" });
    // The whole set, sorted, then paged: page 2 of a sort by type, Z to A, is all Vessels (over a thousand of them come first).
    expect(new Set(t?.rows.map((r) => r[1]))).toEqual(new Set(["Vessel"]));
    // Each header is a link to its own sort; the sorted column's link turns it round. The other table's sort and page are kept.
    expect(byType.text).toContain(`href="${viewPath("v-big", "&sort=type&order=ascending").replace(/&/g, "&amp;")}"`);
    const linkSorted = await getAs(w, viewPath("v-forty", "&linksort=to&linkorder=ascending"));
    expect(table(linkSorted.text, "matrix-links")?.sorted).toEqual({ To: "ascending" });
    expect(table(linkSorted.text, "matrix-links")?.caption).toContain("Sorted by to, A to Z.");
    for (const extra of ["&sort=id", "&sort=strength", "&order=up", "&linksort=rarity", "&sort=type&sort=name"]) expect((await getAs(w, viewPath("v-forty", extra))).status, extra).toBe(404);
  });

  it("GV21: an item above the reader's clearance is in no row, no count and no caption, and its links are in no row", async () => {
    const w = await world();
    const res = await getAs(w, viewPath("v-odd"));
    const entities = table(res.text, "matrix-entities");
    expect(entities?.caption).toContain("Items in this view, 4.");
    expect(entities?.rows.map((r) => r[0])).not.toContain("Hidden informant");
    expect(res.text).not.toContain("Hidden informant");
    expect(res.text).not.toContain("MEETS");
    // The link by its type's label, as the canvas reads it (`linkTypeName`, ADR-091): "Seen at", never the stored key.
    expect(table(res.text, "matrix-links")?.rows).toEqual([["Seen at", "A Person with no name", "North quay", "OFFICIAL", "Recorded"]]);
    expect(entities?.rows.find((r) => r[0] === "North quay")?.[4]).toBe("1");
  });

  it("GV22: the markup the grid module reads: each table a grid-ready table with its keys said, one row header per row, the module loaded with the page's nonce", async () => {
    const w = await world();
    const res = await getAs(w, viewPath("v-forty"));
    expect(res.text).toMatch(/<table class="table govuk-table matrix-grid" id="matrix-entities" data-matrix="entities" aria-describedby="matrix-keys">/);
    expect(res.text).toMatch(/<p id="matrix-keys" class="govuk-hint">[^<]*Page Down/);
    const nonce = /'nonce-([^']+)'/.exec(String(res.headers["content-security-policy"]))?.[1];
    expect(res.text).toContain(`<script type="module" src="/assets/pages/matrix-ABCD1234.js" nonce="${nonce}" data-module="matrix"></script>`);
  });

  it("GV23: the Matrix offers the seven ids, leaves the canvas-bound four and the strength sort to GG2e2, and the keyboard spec proves each once", () => {
    expect([...OFFERED_MATRIX_ACTIONS]).toEqual(["reach-the-matrix-view-by-keyboard", "move-between-cells-by-keyboard", "select-a-row-by-keyboard", "add-a-row-to-the-selection-by-keyboard", "sort-a-column-by-keyboard", "turn-the-page-by-keyboard", "select-a-link-row-by-keyboard"]);
    expect(Object.keys(NOT_OFFERED_MATRIX_ACTIONS).sort()).toEqual(["canvas-selection-carried-to-the-matrix", "expand-from-a-row-by-keyboard", "selection-carried-to-the-canvas", "show-a-row-on-the-graph-by-keyboard", "sort-links-by-strength-and-rarity-by-keyboard"]);
    expect(new Set(Object.values(NOT_OFFERED_MATRIX_ACTIONS))).toEqual(new Set(["GG2e2"]));
    expect([...OFFERED_MATRIX_ACTIONS, ...Object.keys(NOT_OFFERED_MATRIX_ACTIONS)].sort()).toEqual([...MATRIX_ACTIONS].sort());
    const spec = read(PAGES_DIR, "test", "govuk", "keyboard", "view-matrix.spec.ts");
    for (const id of OFFERED_MATRIX_ACTIONS) expect(spec.match(new RegExp(`registerCovered\\("MATRIX_ACTIONS", "${id}"\\)`, "g")), id).toHaveLength(1);
    expect(spec).toContain('assertAllCovered("MATRIX_ACTIONS", OFFERED_MATRIX_ACTIONS)');
  });

  it("GV24: no strength or rarity sort on a saved view; the sentence; neither route asked", async () => {
    const w = await world();
    const res = await getAs(w, viewPath("v-forty"));
    expect(table(res.text, "matrix-links")?.headers).not.toContain("Strength");
    expect(table(res.text, "matrix-links")?.headers).not.toContain("Rarity");
    expect(unescape(textOf(res.text))).toContain("Sorting links by connection strength is offered on the live graph.");
    expect(w.conduit.calls.map((c) => c.url).filter((u) => /connection-strength|rarity/.test(u))).toEqual([]);
    // The view's one read, then the frame's two.
    // One read of the view (GG3i's First seen read is the table's, after it, and asks no sort; the rights read, once, for GG3d3's risk
    // links and GG2h3's forms, asks no sort either).
    expect(w.conduit.calls.filter((c) => c.method === "GET" && c.url.includes("/views/"))).toHaveLength(1);
    for (const source of [read(PAGES_DIR, "modules", "matrix.ts"), read(PAGES_DIR, "server", "views", "matrixWords.ts")]) expect(source).not.toMatch(/connection-strength|\/rarity/);
  });

  it("GV25: an item with no name or identifier is said as its type, never its id; one with an identifier by it", async () => {
    const w = await world();
    const res = await getAs(w, viewPath("v-odd"));
    const names = (table(res.text, "matrix-entities")?.rows ?? []).map((r) => r[0]);
    expect(names).toEqual(["356938035643809", "A Person with no name", "An Organisation with no name", "North quay"]);
    expect(MATRIX_WORDS.noName("Person")).toBe("A Person with no name");
    expect(res.text).not.toMatch(/\bo-nameless\b|\bo-org\b/);
  });

  it("GV26: the server reads no label choice: a cookie or header naming one changes nothing; the module redraws from the graph module's read", async () => {
    const w = await world();
    const plain = await getAs(w, viewPath("v-odd"));
    const asked = await request(w.app).get(viewPath("v-odd")).set("Cookie", `${w.cookie}; ospreyflow.node-labels=%7B%22Device%22%3A%22imei%22%7D`).set("X-Label-Choice", "Location=name");
    expect(table(asked.text, "matrix-entities")?.rows).toEqual(table(plain.text, "matrix-entities")?.rows);
    const module = read(PAGES_DIR, "modules", "matrix.ts");
    expect(module).toContain("ospreyflow.node-labels");
    expect(module).toContain("saved-view:read");
    expect(module).not.toMatch(/\bfetch\(/);
    expect(read(PAGES_DIR, "modules", "graph", "saved-view.page.ts")).toContain("saved-view:read");
    for (const source of [read(PAGES_DIR, "server", "savedView.ts"), read(PAGES_DIR, "server", "views", "matrixWords.ts")]) expect(source).not.toContain("node-labels");
  });

  it("GV27: a row's data-id is its place in the route's answer, never an item's or a link's id", async () => {
    const w = await world();
    const res = await getAs(w, viewPath("v-forty", "&sort=type"));
    const entities = table(res.text, "matrix-entities");
    for (const attrs of entities?.rowAttributes ?? []) expect(attrs).toMatch(/^ data-id="e\d+"$/);
    for (const attrs of table(res.text, "matrix-links")?.rowAttributes ?? []) expect(attrs).toMatch(/^ data-id="l\d+" data-from="e\d+" data-to="e\d+"$/);
    const markup = res.text.replace(/<script type="application\/json" id="page-data"[^>]*>[\s\S]*?<\/script>/, "");
    for (const id of [...FORTY.map((i) => i.id), ...SIXTY.map((l) => l.id)]) expect(markup, id).not.toMatch(new RegExp(`\\b${id}\\b`));
    // The place is the route's: the first row sorted by type, A to Z, is the route's item 0 ("Forty 00", a Person).
    expect(entities?.rowAttributes[0]).toBe(' data-id="e0"');
  });

  it("GV28: the Matrix module bundles no React and no drawing library; the moved files import neither", async () => {
    const out = join(PAGES_DIR, "node_modules", ".cache", `view-matrix-build-${process.pid}`);
    const { manifest } = await buildAssets({ outDir: out });
    const bundle = read(out, manifest["modules/matrix.ts"] as string);
    expect(bundle).not.toContain("sigma-mouse");
    expect(bundle).not.toMatch(/react-dom|__SECRET_INTERNALS/);
    for (const moved of [["matrix", "matrixRows.ts"], ["canvas", "defaultLabel.ts"]]) {
      const text = read(CORE, "packages", "glass-shared", "src", ...moved);
      expect(text).not.toMatch(/from\s+["'](?:sigma|@sigma\/|maplibre-gl|react)/);
    }
  }, 120_000);
});
