/**
 * The R54 sweep (batch 8, after the N1 to N3 review): a reader who may open a case but does not hold the right to investigate is never
 * sent to "Page not found" by anything the graph, or a page answered on the case's level alone, offers (REQ-044; CS7 answers a refusal
 * on a holder-only page with the 404 page, so offering such a page to this reader is the breach).
 *
 *  1. The reader holds the Analyst level on the case and every right but `investigate` (`GET /v1/me/rights`).
 *  2. The Conduit is a fake that refuses what the real one refuses: every route `services/api/app.py` gates on
 *     `require_right(Right.INVESTIGATE)` (R100: a case read asks investigate alone; ADR-112 Amendment 10),
 *     read from the Conduit's own source, answers 403 `right_required` (rule 15). Every other request
 *     is answered from the recordings, made one case's; a request no recording answers fails the test by name.
 *  3. From the graph and each page answered on the level alone, every link in the page's main landmark (the case bar's among them) is
 *     followed, and every form there sent by GET is sent with its own values (a search's words filled in). A page of the case reached that way is walked in turn.
 *  4. The test fails naming each page, link and address that lands on "Page not found".                                       -> B8S1
 *  5. The walk's starts are derived from the page list and the bar's rule; a new case page is a start or says why not       -> B8S11
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../server/app.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { holderOnly } from "../../server/caseBar.js";
import { ONE_THING_PAGES, OTHER_PLACES } from "../../server/views/casePartsWords.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer } from "../kit/page.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";

vi.setConfig({ testTimeout: 180_000 });

const CASE = "c-harbour";
const APP_PY = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "services", "api", "app.py");

/** Every route the Conduit gates on the right to investigate, as its method and a pattern of its path, read from `app.py`: the
 * decorator's own `dependencies`, inline or by a module-level list's name, with or without a leading underscore or a type
 * annotation (`CASE_GRAPH_READS`, the owner's R103: the case's saved views, working set and batch expansions). */
export function investigateGates(source: string): { method: string; path: RegExp; route: string }[] {
  const lists = new Set<string>();
  const refuses = (deps: string): boolean => deps.includes("Right.INVESTIGATE");
  for (const m of source.matchAll(/^(_?[A-Z][A-Z_]*)(?:\s*:[^=\n]+)?\s*=\s*\[([\s\S]*?)\]\n/gm)) if (refuses(m[2] ?? "")) lists.add(m[1] ?? "");
  const gates: { method: string; path: RegExp; route: string }[] = [];
  for (const m of source.matchAll(/@app\.(get|post|put|patch|delete)\(\s*"([^"]+)"([\s\S]*?)\)\n(?:@|async def|def)/g)) {
    const deps = m[3] ?? "";
    const gated = refuses(deps) || [...lists].some((name) => new RegExp(`dependencies=${name}\\b`).test(deps));
    if (!gated) continue;
    const route = m[2] ?? "";
    const pattern = route.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{[^}:]+:path\}/g, ".+").replace(/\{[^}]+\}/g, "[^/]+");
    gates.push({ method: (m[1] ?? "").toUpperCase(), path: new RegExp(`^${pattern}$`), route });
  }
  return gates;
}

const RIGHT_REQUIRED = { detail: { error: "right_required", right: "investigate" } };
/** Every right a built-in role gives, but the right to investigate. */
const NO_INVESTIGATE: Answer = {
  request: "GET /v1/me/rights",
  status: 200,
  body: { rights: ["administer_system", "remove_case", "work_cases", "edit_graph", "trace_ownership", "draw_on_boards", "extract_files"] },
};

/** The Reports viewer's rights: `read_reports` but not `investigate` (R151). */
const REPORTS_NO_INVESTIGATE: Answer = { request: "GET /v1/me/rights", status: 200, body: { rights: ["read_reports", "read_cases"] } };

/** The address a link goes to, as a path and query. */
const addressOf = (a: Element, at: string): string => {
  const target = new URL(a.getAttribute("href") ?? "", `https://pages.test${at}`);
  return target.pathname + target.search;
};
/** Every link in the main landmark to the case's live graph or the case's page (any query): what this reader is never offered. */
function offeredToTheCase(html: string, at: string): string[] {
  const d = new JSDOM(html).window.document;
  const found: string[] = [];
  for (const a of Array.from(d.querySelectorAll("main a[href]"))) {
    const target = new URL(a.getAttribute("href") ?? "", `https://pages.test${at}`);
    if (target.host !== "pages.test" || addressOf(a, at) === at) continue;
    if (target.pathname === "/cases/graph" || (target.pathname === "/cases" && target.searchParams.has("case"))) found.push(`${at}: "${(a.textContent ?? "").replace(/\s+/g, " ").trim()}" -> ${addressOf(a, at)}`);
  }
  return found;
}
/** Every link in the main landmark worded as the way to the case's published reports, as the page draws it. */
function publishedWays(html: string, at: string): string[] {
  const d = new JSDOM(html).window.document;
  return Array.from(d.querySelectorAll("main a[href]"))
    .filter((a) => (a.textContent ?? "").replace(/\s+/g, " ").trim() === "Back to the case's published reports")
    .map((a) => `${at}: "Back to the case's published reports" -> ${addressOf(a, at)}`);
}

/** The recordings the pages of one case are answered from, each with the names it is made `c-harbour`'s by. The first answer for a
 * request wins. The map's saved view is made each of the graph's two saved views. */
const SOURCES: [string, [string, string][]][] = [
  ["graph", []],
  ["case-page", [["c-quay", CASE]]],
  ["search-results", [["c-quay", CASE]]],
  ["ownership-analyst", []],
  ["map-choose", []],
  ["sites-list", []],
  ["document-add", [["c-quay", CASE]]],
  ["batch8-case-map", [["c-quay", CASE]]],
  ["batch8-case-map", [["c-quay", CASE], ["v-quay", "v-spring"]]],
  // An item's dossier, which Search links to (its Conduit read, `…/nodes/{node}/documents`, is not yet a route of the Conduit's).
  ["dossier-item", [["c-quay", CASE]]],
  // Home, which a page's "Back" leads to: not a page of the case, so opened and not walked.
  ["home", []],
];
/** Home's read of the service's health, which an administrator's Home makes (as `test/govuk/home.test.ts` answers it). */
const SYSTEM: Answer = { request: "GET /v1/admin/system", status: 200, body: { components: [{ name: "Graph store", ok: true }] } };
function answers(): Answer[] {
  return SOURCES.flatMap(([name, names]) => {
    let text = JSON.stringify(recording(name));
    for (const [from, to] of names) text = text.replaceAll(from, to);
    return (JSON.parse(text) as { answers: Answer[] }).answers;
  });
}

interface World {
  /** The page at `path`, and the Conduit's routes it was refused for want of the right. */
  get(path: string): Promise<{ status: number; html: string; location?: string; refusedBy: string[] }>;
  unrecorded: Set<string>;
  refused: Set<string>;
  close(): Promise<void>;
}

/** The second recording (the sweep's review, S3): the same case with no saved view, so its graph is empty and the saved views list and
 * the map draw their empty states, which the first recording never draws. */
const NO_VIEWS: Answer = { request: `GET /v1/investigations/${CASE}/views`, status: 200, body: [] };

/** Batch 7 (R68): the graph's Map link opens the case's graph now on the map, which reads the working set as the reader may see it
 * (`GET …/working-set/members`, a `Subgraph`): the map's saved view's items and links, or none on the case with no saved view. */
function members(empty: boolean): Answer {
  const view = answers().find((a) => a.request === `GET /v1/investigations/${CASE}/views/v-quay`)?.body as { nodes: unknown[]; edges: unknown[] } | undefined;
  return { request: `GET /v1/investigations/${CASE}/working-set/members`, status: 200, body: empty || !view ? { nodes: [], edges: [] } : { nodes: view.nodes, edges: view.edges } };
}

async function world(empty = false, first: Answer[] = [], rights: Answer = NO_INVESTIGATE, demo = false): Promise<World> {
  const token = bearer();
  const gates = investigateGates(readFileSync(APP_PY, "utf8"));
  const known = [...first, rights, SYSTEM, ...(empty ? [NO_VIEWS] : []), members(empty), ...answers()];
  const unrecorded = new Set<string>();
  const refused = new Set<string>();
  let current = "";
  let refusedNow: string[] = [];
  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://fake");
    const send = (status: number, body?: unknown): void => {
      res.writeHead(status, body === undefined ? {} : { "content-type": "application/json" });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    req.resume();
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { detail: "Not authenticated" });
    if (`${req.method} ${url.pathname}` === "POST /v1/session-events") return send(202);
    if (gates.some((g) => g.method === req.method && g.path.test(url.pathname))) {
      refused.add(`${req.method} ${url.pathname}`);
      refusedNow.push(`${req.method} ${url.pathname}`);
      return send(403, RIGHT_REQUIRED);
    }
    const answer = known.find((a) => a.request === `${req.method} ${url.pathname}${url.search}`) ?? known.find((a) => a.request === `${req.method} ${url.pathname}`);
    if (!answer) {
      unrecorded.add(`${req.method} ${url.pathname}${url.search} (for ${current})`);
      return send(501, { detail: "no recording" });
    }
    send(answer.status, answer.body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: ALL_PAGES,
    tree: "govuk",
    forward: { conduitUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, bodyMaxBytes: 1 << 20, uploadMaxBytes: 1 << 20, upstreamTimeoutSeconds: 2 },
    // The review (R151, R162): the walk again with the demo walkthrough's panel on its screens.
    ...(demo ? { frame: { phase: "beta" as const, demoWalkthrough: true } } : {}),
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  return {
    async get(path) {
      current = path;
      refusedNow = [];
      const res = await request(app).get(path).set("Cookie", cookie);
      const location = res.headers["location"];
      return { status: res.status, html: res.text, refusedBy: refusedNow, ...(typeof location === "string" ? { location } : {}) };
    },
    unrecorded,
    refused,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

const words = (el: Element): string => (el.textContent ?? "").replace(/\s+/g, " ").trim();
const isNotFound = (page: { status: number; html: string }): boolean => page.status === 404 || /<title>\s*Page not found/.test(page.html);
/** Whether an address is one of the case's own pages (walked in turn), not the service's header, help or sign-out. */
const ofTheCase = (path: string): boolean => new URL(path, "https://pages.test").searchParams.get("case") === CASE;

/** Every way on from a page with no script: each link to the service, and each form sent by GET with its own values. */
function waysOn(html: string, at: string): { how: string; to: string }[] {
  const dom = new JSDOM(html);
  const d = dom.window.document;
  const ways: { how: string; to: string }[] = [];
  for (const a of Array.from(d.querySelectorAll("main a[href]"))) {
    const href = a.getAttribute("href") ?? "";
    if (href.startsWith("#") || /^\s*(javascript|mailto):/i.test(href)) continue;
    const target = new URL(href, `https://pages.test${at}`);
    if (target.host !== "pages.test" || target.pathname.startsWith("/session/") || /\.(css|js|svg|png|ico|woff2?)$/.test(target.pathname)) continue;
    ways.push({ how: `link "${words(a)}"`, to: target.pathname + target.search });
  }
  for (const form of Array.from(d.querySelectorAll("main form"))) {
    if ((form.getAttribute("method") ?? "get").toLowerCase() !== "get") continue;
    const target = new URL(form.getAttribute("action") || at, `https://pages.test${at}`);
    const body = new URLSearchParams();
    for (const c of Array.from(form.querySelectorAll("input, select, textarea")) as HTMLInputElement[]) {
      if (!c.name || c.disabled || ["submit", "button", "reset", "file", "image"].includes(c.type)) continue;
      if (["checkbox", "radio"].includes(c.type) && !c.checked) continue;
      // An empty field of words is given a search's words; a number's field is sent as served (empty asks the page's own default).
      const wordsField = (["text", "search"].includes(c.type) && c.getAttribute("inputmode") !== "numeric") || c.tagName === "TEXTAREA";
      body.append(c.name, c.value || (wordsField ? "harbour" : ""));
    }
    // The button pressed sends its own name and value, as a browser's does.
    const button = form.querySelector("button:not([type=button]), input[type=submit]") as HTMLButtonElement | null;
    if (button?.name) body.append(button.name, button.value);
    target.search = body.toString();
    ways.push({ how: `form "${button ? words(button) || (button.getAttribute("value") ?? "") : "?"}"`, to: target.pathname + target.search });
  }
  dom.window.close();
  return ways;
}

/** The one exception to R54 in this sweep (R151 and R153; the owner may overrule): the live graph's address, for this sweep's reader,
 * who holds no right to investigate (`NO_INVESTIGATE`). R151 answers that reader there with the case's 404 page, the same as a case
 * they cannot see (B8S7); R153 lets the walk take a link to it as that ruled 404. Exactly that target: this case's plain graph
 * address, the path `/cases/graph` with the query `case=` this case and nothing else (the C2 clearing review's S1: another case's
 * graph, a tab the graph has none of, `/cases/graph/add` and every other page are not it, B8S8 and B8S9), and exactly that reason:
 * the exception holds only while the reader's rights lack investigate, and only for an answer that is the 404 page. What the
 * nineteen pages' "Back to the case" offer this reader is C4's, with FE12 and R151's case-page half, and this exception is removed
 * there. */
const READER_INVESTIGATES = (NO_INVESTIGATE.body as { rights: string[] }).rights.includes("investigate");
function ruledNotFound(to: string): boolean {
  const url = new URL(to, "https://pages.test");
  return !READER_INVESTIGATES && url.pathname === "/cases/graph" && url.search === `?case=${CASE}`;
}

/** The walk's starts (the gate sweep, R185 and R188: the list was kept by hand), derived from the one page list (`ALL_PAGES`) and the bar's
 * own rule (`holderOnly`, B8O11): every case page answered on the case's level alone, at its address for this case. Where that address
 * carries more than `case=` (a sub-page, an item, words to search), `START_QUERIES` gives it; a level-alone page that is no start is in
 * `NOT_A_START` with why. A new case page is a start, or the derivation fails (B8S11). */
const START_QUERIES: Record<string, readonly string[]> = {
  // The case's own page is the holder's; its settings, the level's.
  "/cases": ["settings=1"],
  "/cases/map": ["graph=now"],
  "/cases/search": ["", "q=harbour"],
  // The link types list is the holder's; its form is answered on the level alone.
  "/cases/link-types": ["new=1"],
  // The reader's own page is the holder's; adding a document, the level's.
  "/cases/document": ["add=1"],
  "/cases/dossier": ["node=n-crane"],
};
/** Case pages answered on the level alone that the walk does not start from, each with why. Besides these, a page that needs one thing
 * (`ONE_THING_PAGES`: an item, a document, a boundary) starts only where `START_QUERIES` gives that thing, and a page no other links
 * (`OTHER_PLACES`) does not start at all: each is reached from the page `linkedFrom` names, or not reached. */
const NOT_A_START: Record<string, string> = {
  "/cases/graph": "R151: the case's 404 page for this reader, who holds no right to investigate (B8S7)",
};
/** Why a case page is not a start, or undefined when it is one. */
function notAStart(path: string): string | undefined {
  if (path in NOT_A_START) return NOT_A_START[path];
  if (path in START_QUERIES) return undefined;
  const one = ONE_THING_PAGES.find((p) => p.path === path);
  if (one !== undefined) return `needs ${one.needs}; reached from ${one.linkedFrom}`;
  const other = OTHER_PLACES.find((p) => p.path === path);
  return other === undefined ? undefined : `reached from ${other.reachedFrom}`;
}
/** The addresses the hand-kept list held: each still a start (B8S11), so the derivation never drops one silently. */
const KEPT_BY_HAND = [
  `/cases?case=${CASE}&settings=1`, `/cases/graph/add?case=${CASE}`, `/cases/map?case=${CASE}&graph=now`, `/cases/search?case=${CASE}`,
  `/cases/search?case=${CASE}&q=harbour`, `/cases/ownership?case=${CASE}`, `/cases/sites?case=${CASE}`, `/cases/paths?case=${CASE}`,
  `/cases/connections?case=${CASE}`, `/cases/link-types?case=${CASE}&new=1`, `/cases/document?case=${CASE}&add=1`,
  `/cases/dossier?case=${CASE}&node=n-crane`, `/connection-strength?case=${CASE}`,
];
function startsOf(pages: readonly { path: string }[]): string[] {
  const casePages = [...new Set(pages.map((p) => p.path))].filter((p) => p.startsWith("/cases") || p === "/connection-strength").sort();
  return casePages
    .filter((path) => notAStart(path) === undefined)
    .flatMap((path) => (START_QUERIES[path] ?? [""]).map((q) => `${path}?case=${CASE}${q === "" ? "" : `&${q}`}`))
    .filter((to) => {
      const url = new URL(to, "https://pages.test");
      return !holderOnly(url.pathname, Object.fromEntries(url.searchParams));
    });
}
const STARTS = startsOf(ALL_PAGES);

/** A plant (rule 15): on the page at `at`, one link's address changed before its ways on are read, as a page's own link would be. */
interface Plant {
  at: string;
  from: string;
  to: string;
}

/** The walk: from every start, every way on, each address opened once; what lands on Page not found, and what no recording answers. */
async function walk(w: World): Promise<void> {
  const { lost, unrecorded, opened, ruled } = await walked(w);
  // What lands on Page not found, and any request no recording answers (a page given a 501 is not a page walked), together.
  expect({ lost, unrecorded }).toEqual({ lost: [], unrecorded: [] });
  // The walk reached the pages it set out from, and the Conduit's gates were met (the fake refused something).
  expect(opened).toBeGreaterThan(STARTS.length);
  expect(w.refused.size).toBeGreaterThan(0);
  // C4 (R155): this reader is offered no way to the case's live graph, so R153's ruled 404 is never met; a link to it put back would be
  // swallowed as ruled rather than lost, so its absence is asserted here (B8S9 plants one in the shape the pages draw).
  expect(ruled).toEqual([]);
}

async function walked(w: World, plant?: Plant): Promise<{ lost: string[]; unrecorded: string[]; opened: number; ruled: string[] }> {
  // Each address is opened once; every way to it is judged by what it opened, so each page offering a way to Page not found is named.
  const opened = new Map<string, string | null>();
  const lost: string[] = [];
  const ruled: string[] = [];
  const queue: { from: string; how: string; to: string }[] = STARTS.map((to) => ({ from: "(start)", how: "opened", to }));
  while (queue.length > 0 && opened.size < 400) {
    const next = queue.shift();
    if (!next) break;
    if (!opened.has(next.to)) {
      let page = await w.get(next.to);
      let at = next.to;
      for (let i = 0; i < 5 && page.status >= 300 && page.status < 400 && page.location; i++) {
        const u = new URL(page.location, `https://pages.test${at}`);
        at = u.pathname + u.search;
        page = await w.get(at);
      }
      const notFound = isNotFound(page);
      const said = `${at} (${page.status}${page.refusedBy.length > 0 ? `; refused ${page.refusedBy.join(", ")}` : ""})`;
      // R151/R153: the graph's 404 for this reader is ruled, and recorded as met; anything else there is judged as any page is.
      if (notFound && page.status === 404 && ruledNotFound(at)) {
        ruled.push(said);
        opened.set(next.to, null);
        continue;
      }
      opened.set(next.to, notFound ? said : null);
      const html = plant && at === plant.at ? page.html.replace(plant.from, plant.to) : page.html;
      if (!notFound && ofTheCase(at)) for (const way of waysOn(html, at)) queue.push({ from: at, ...way });
    }
    const landed = opened.get(next.to);
    if (landed) lost.push(`${next.from}: ${next.how} -> ${landed}`);
  }
  return { lost, unrecorded: [...w.unrecorded], opened: opened.size, ruled };
}

describe("the sweep: nothing a reader without the right to investigate is offered leads to Page not found (R54)", () => {
  let w: World | undefined;
  afterEach(async () => {
    await w?.close();
    await closeAll();
  });

  it("B8S1: from every page answered on the case's level alone, no link or GET form lands on Page not found, and none leads to the graph (R151, R155)", async () => {
    w = await world();
    await walk(w);
  });

  it("B8S5: the same walk on a case with no saved view, so the graph is empty and the saved views list and the map draw their empty states", async () => {
    w = await world(true);
    await walk(w);
  });

  it("B8S8: a reader with read_reports and no investigate is offered no way to the case's live graph or page; a page that drew one draws the way to the case's published reports, or Home (R151, R153, R155, R162)", async () => {
    w = await world(true, [], REPORTS_NO_INVESTIGATE);
    const offered: string[] = [];
    const reportsWays: string[] = [];
    const seen = new Set<string>();
    const queue = [...STARTS];
    while (queue.length > 0 && seen.size < 200) {
      const path = queue.shift() as string;
      if (seen.has(path)) continue;
      seen.add(path);
      const page = await w.get(path);
      if (page.status >= 300 && page.status < 400) continue;
      offered.push(...offeredToTheCase(page.html, path));
      reportsWays.push(...publishedWays(page.html, path));
      // Walk on through the case's own pages (never the reports pages, which this walk has no recordings for).
      if (ofTheCase(path)) for (const way of waysOn(page.html, path)) if (way.to.startsWith("/cases") || way.to.startsWith("/connection-strength")) queue.push(way.to);
    }
    expect(offered).toEqual([]);
    // The pages that drew a way back to the case now draw the way to its published reports.
    expect(reportsWays.length).toBeGreaterThanOrEqual(10);
    for (const way of reportsWays) expect(way).toMatch(/-> \/reports\/published\?case=c-harbour$/);
  });

  it("B8S8w: with the demo walkthrough on, a reader with read_reports and no investigate is still offered no way to the case's live graph or page; a page that drew one draws the way to the case's published reports, or Home (R151, R153, R155, R162)", async () => {
    w = await world(true, [], REPORTS_NO_INVESTIGATE, true);
    let panels = 0;
    const offered: string[] = [];
    const reportsWays: string[] = [];
    const seen = new Set<string>();
    const queue = [...STARTS];
    while (queue.length > 0 && seen.size < 200) {
      const path = queue.shift() as string;
      if (seen.has(path)) continue;
      seen.add(path);
      const page = await w.get(path);
      if (page.status >= 300 && page.status < 400) continue;
      offered.push(...offeredToTheCase(page.html, path));
      if (page.html.includes('data-part="walkthrough"')) {
        panels += 1;
        // The panel's own Previous and Next, as the panel words them: never a way to the graph rewritten after it was drawn (C4's
        // rewrite on the case's pages hid the panel's link to the graph as "Back to the case's published reports").
        const nav = Array.from(new JSDOM(page.html).window.document.querySelectorAll("[data-part='walkthrough-nav'] a")).map((a) => (a.textContent ?? "").trim());
        for (const text of nav) if (!/^(Previous|Next): /.test(text)) offered.push(`${path}: the panel's "${text}"`);
      }
      reportsWays.push(...publishedWays(page.html, path));
      // Walk on through the case's own pages (never the reports pages, which this walk has no recordings for).
      if (ofTheCase(path)) for (const way of waysOn(page.html, path)) if (way.to.startsWith("/cases") || way.to.startsWith("/connection-strength")) queue.push(way.to);
    }
    expect(offered).toEqual([]);
    // The panel was drawn on the walk (Maps and sites), so its links were among those judged.
    expect(panels).toBeGreaterThan(0);
    // The pages that drew a way back to the case now draw the way to its published reports.
    expect(reportsWays.length).toBeGreaterThanOrEqual(10);
    for (const way of reportsWays) expect(way).toMatch(/-> \/reports\/published\?case=c-harbour$/);
  });

  it("B8S9: a link to the live graph or the case's page put back for this reader is flagged, in the shape the pages draw (rule 15)", () => {
    const at = `/cases/search?case=${CASE}`;
    const planted = (href: string, label: string): string => `<main><p><a class="govuk-back-link" href="${href}">${label}</a></p></main>`;
    expect(offeredToTheCase(planted(`/cases/graph?case=${CASE}`, "Back to the case"), at)).toEqual([`${at}: "Back to the case" -> /cases/graph?case=${CASE}`]);
    expect(offeredToTheCase(planted(`/cases?case=${CASE}&settings=1`, "Back to this case"), at)).toHaveLength(1);
    expect(offeredToTheCase(planted(`/reports/published?case=${CASE}`, "Back to the case's published reports"), at)).toEqual([]);
    expect(offeredToTheCase(planted("/", "Home"), at)).toEqual([]);
    expect(publishedWays(planted(`/reports/published?case=${CASE}`, "Back to the case's published reports"), at)).toHaveLength(1);
  });

  it("B8S10: a reader who holds investigate is still offered Back to the case, to the graph, on at least two of the pages that drew it", async () => {
    w = await world(false, [], { request: "GET /v1/me/rights", status: 200, body: { rights: [...(NO_INVESTIGATE.body as { rights: string[] }).rights, "investigate", "read_reports"] } });
    const keeping: string[] = [];
    for (const path of [`/cases/search?case=${CASE}`, `/cases/ownership?case=${CASE}`, `/cases/sites?case=${CASE}`, `/cases/paths?case=${CASE}`, `/cases/connections?case=${CASE}`]) {
      const page = await w.get(path);
      if (page.status === 200 && offeredToTheCase(page.html, path).some((o) => /Back to (the|this) case/.test(o) && o.includes(`/cases/graph?case=${CASE}`))) keeping.push(path);
    }
    expect(keeping.length, keeping.join(", ")).toBeGreaterThanOrEqual(2);
  });

  it("B8S11: the walk's starts are derived from the page list and the bar's rule: every hand-kept start is one, and a new case page answered on the level alone is one (the gate sweep, R185 and R188; rule 15)", () => {
    for (const kept of KEPT_BY_HAND) expect(STARTS, kept).toContain(kept);
    // Each case page the list serves is a start, holder-only, or not a start with why: none is left unaccounted.
    const casePages = [...new Set(ALL_PAGES.map((p) => p.path))].filter((p) => p.startsWith("/cases") || p === "/connection-strength");
    const unaccounted = casePages.filter((page) => !STARTS.some((s) => s.startsWith(`${page}?`)) && !holderOnly(page, { case: CASE }) && notAStart(page) === undefined);
    expect(unaccounted).toEqual([]);
    // The plants: a new level-alone case page in the list is walked; a page taken out of the list is no longer a start; one that needs one
    // thing and gives none is not a start, and says why.
    expect(startsOf([...ALL_PAGES, { path: "/cases/planted" }])).toContain(`/cases/planted?case=${CASE}`);
    expect(startsOf(ALL_PAGES.filter((p) => p.path !== "/cases/ownership"))).not.toContain(`/cases/ownership?case=${CASE}`);
    expect(notAStart("/cases/map/near")).toBe("needs a boundary drawn on the case map; reached from /cases/map");
  });

  it("B8S6: a saved view and the case's own map tell a reader without the right to investigate the right (R103), with the way Home", async () => {
    w = await world(true);
    const text = (html: string): string => (new JSDOM(html).window.document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
    const hrefs = (html: string): string[] => Array.from(new JSDOM(html).window.document.querySelectorAll("main a")).map((a) => a.getAttribute("href") ?? "");
    // The owner's R103: the case's saved views ask `investigate`, and each of these pages reads them first. The right is true of the
    // person whatever the case (REQ-044, rule 3), so it is said; the way on is Home, never the graph, which would say it again.
    // The graph is no longer among them: R151 answers this reader there with the case's 404 page (B8S7).
    for (const [path, doing] of [
      // The case's own map (its working-set members read; C-0154, Q3: never a view's) and the saved view itself read closed routes
      // (R103): each says the right, never Page not found (the G4 map fix).
      [`/cases/map?case=${CASE}&graph=now`, "open the case's map"],
      [`/cases/views?case=${CASE}&view=v-quay`, "open the case's saved view"],
    ] as const) {
      const page = await w.get(path);
      expect(page.status, path).toBe(403);
      expect(text(page.html), path).toContain(`You need the right “Investigate” to ${doing}.`);
      expect(text(page.html), path).toContain("Ask an administrator to give you the right, then try again.");
      expect(hrefs(page.html), path).toContain("/");
      expect(hrefs(page.html).filter((href) => href.startsWith("/cases")), path).toEqual([]);
    }
    // The choose page's rights read (whether a view may be saved) went with the choice of a view (C-0154, Q3): the case alone is a 303.
  });

  it("B8S7: the graph's plain address answers a reader without the right to investigate with the case's 404 page, the same page and status as a case they cannot see (R151; rules 3 and 4)", async () => {
    // R151 (the owner, 7 December 2026, superseding R103 on the graph): a Reports viewer, or any reader of the case without investigate,
    // is told nothing of the right; the answer cannot be told apart from a case that is not there or not theirs (rule 3).
    const unseen = "c-unseen";
    w = await world(false, [{ request: `GET /v1/investigations/${unseen}`, status: 404, body: { error: "investigation_not_found" } }]);
    const doc = (html: string): Document => new JSDOM(html).window.document;
    const said = (html: string): string => `${doc(html).title} | ${(doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim()}`;
    const noRight = await w.get(`/cases/graph?case=${CASE}`);
    const noCase = await w.get(`/cases/graph?case=${unseen}`);
    expect(noCase.status).toBe(404);
    expect(noRight.status).toBe(404);
    expect(said(noRight.html)).toBe(said(noCase.html));
    expect(said(noRight.html)).toContain("That page could not be found.");
    expect(said(noRight.html)).not.toMatch(/investigate|right/i);
    expect(w.unrecorded).toEqual(new Set());
  });

  it("B8S3: the graph that could not be read offers no way to About this case: its way on opens the graph again", async () => {
    // FC1 (C-0154 Q1): the graph no longer reads the saved views; the case's own read failing is what leaves the graph unread.
    const failed: Answer = { request: `GET /v1/investigations/${CASE}`, status: 503, body: { detail: "unavailable" } };
    const page = await openPage(`/cases/graph?case=${CASE}`, { recording: { answers: [NO_INVESTIGATE, failed, ...recording("graph").answers] } });
    expect(page.status).toBe(502);
    const hrefs = Array.from(new JSDOM(page.html).window.document.querySelectorAll("main a")).map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.filter((href) => href === `/cases?case=${CASE}` || href.startsWith(`/cases?case=${CASE}#`))).toEqual([]);
    // A failed read is not a refusal for want of a right (the real graph answers this reader a 403, not a 502): its retry stays.
    expect(hrefs).toContain(`/cases/graph?case=${CASE}`);
  });

  it("B8S4: what the sweep found is said as the right, a 403, on each page whose own action needs it; no link to the link types list", async () => {
    w = await world();
    const words = (html: string): string => (new JSDOM(html).window.document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
    const RIGHT = "the right to investigate, which your account does not hold. Ask an administrator to give it to you.";
    const said: [string, string][] = [
      [`/cases/connections?case=${CASE}&from_name=harbour&to_name=quay&step=match`, `Finding connections needs ${RIGHT}`],
      [`/cases/risk?case=${CASE}&q=harbour`, `Finding an item needs ${RIGHT}`],
      [`/cases/sites?case=${CASE}&site=site-north`, "You need the right “Investigate” to open this site plan."],
      [`/cases/link-types?case=${CASE}`, `The case's link types need ${RIGHT}`],
    ];
    for (const [path, sentence] of said) {
      const page = await w.get(path);
      expect(page.status, path).toBe(403);
      expect(words(page.html), path).toContain(sentence);
    }
    // The new link type's page (here its refusal: this reader does not hold the right to propose link types) offers the case's list of
    // link types to no one without the right to investigate, and its way back is the graph.
    const form = await w.get(`/cases/link-types?case=${CASE}&new=1`);
    expect(form.status).toBe(403);
    const hrefs = Array.from(new JSDOM(form.html).window.document.querySelectorAll("main a")).map((a) => a.getAttribute("href"));
    expect(hrefs).not.toContain(`/cases/link-types?case=${CASE}`);
    // The way back is Home for this reader, who holds neither investigate nor read_reports (R153, R162), as the graph itself says.
    expect(hrefs).not.toContain(`/cases/graph?case=${CASE}`);
    expect(hrefs).toContain("/");
  });

  it("B8S2: the gates are read from the Conduit's own source: the expansion, the strength influencers and the connections are among them", () => {
    const gates = investigateGates(readFileSync(APP_PY, "utf8"));
    const gated = (method: string, path: string): boolean => gates.some((g) => g.method === method && g.path.test(path));
    expect(gated("POST", "/v1/investigations/c/expand")).toBe(true);
    expect(gated("GET", "/v1/investigations/c/strength-influencers")).toBe(true);
    expect(gated("POST", "/v1/investigations/c/connections")).toBe(true);
    // R100: the case's reads a Reports viewer lost again (ADR-112 Amendment 10) ask investigate.
    expect(gated("GET", "/v1/investigations/c/questions")).toBe(true);
    expect(gated("GET", "/v1/investigations/c/boards")).toBe(true);
    // A route on the case's level alone is not.
    expect(gated("GET", "/v1/me/rights")).toBe(false);
    expect(gates.length).toBeGreaterThanOrEqual(74);
  });

  it("B8S7: a module-level list of checks is read with a type annotation and without a leading underscore (R103's `CASE_GRAPH_READS`)", () => {
    // `CASE_GRAPH_READS` as the owner's yes would make it (ADR-112 Amendment 10): the four case reads that name it are gated.
    const source = [
      "CASE_GRAPH_READS: list[Any] = [Depends(require_right(Right.INVESTIGATE))]",
      "",
      "@app.get(",
      '    "/v1/investigations/{investigation_id}/views",',
      "    dependencies=CASE_GRAPH_READS,",
      ")",
      "async def list_case_views() -> None: ...",
      "",
    ].join("\n");
    const gates = investigateGates(source);
    expect(gates.map((g) => `${g.method} ${g.route}`)).toEqual(["GET /v1/investigations/{investigation_id}/views"]);
  });
});
