/**
 * FC2 (R96, R97; the governing prototype's `graph` screen, its Analyse panel): one panel in the graph's side column, where Find
 * connections stood (R96: "How are these two connected? (paths and connections merged), Query, Metrics"), drawn by the server and
 * complete with no script: three tabs, each a link on the graph's own address (`&analyse=…`), and How are these connected? a GET form.
 *
 * - **How are these connected?** From and To, each one of the items on the case's graph (its working set as this reader may see it,
 *   by name; an id only in an option's value; the fields `source` and `target`, as the paths route names them, since `from` and `to`
 *   are the graph's timeline dates), and Up to 3, 4, 5, 6 or 8 steps (6 at first; 8 is the paths route's ceiling,
 *   `PathRequest.max_hops`, ADR-033). One `POST …/paths` (`k` 1): the steps in order, said as the prototype says them, "N steps, shown
 *   on the graph", each item named, the link's type before it; the route's items handed to the module to light (`analyseLit`), never
 *   written as text; an item the route found that the graph does not hold is counted, never named by id. No route: said in words.
 * - **Query** opens the query builder; **Metrics** names the most connected items on the case's graph, counted from what it holds
 *   ("Counts only what is in this case").
 * - A choice the form does not offer (an item not on the graph, the same item twice, a step count not offered) is said in words, and
 *   nothing is asked. Without the right to investigate, which the paths and members routes both take, the panel says which right,
 *   and offers none.
 *
 * Which test fails if it is broken (rule 12):
 *  - the panel missing, not where Find connections stood, its tabs not the prototype's, a tab not a plain link       -> AN1
 *  - From or To not the graph's items by name, an id written as text, the steps not the route's choices              -> AN1
 *  - more than one call, the wrong body, the steps not in the route's order, an id written as text                   -> AN2
 *  - an item off the graph named, or not counted                                                                      -> AN2
 *  - no route said as an empty answer, or not said                                                                   -> AN3
 *  - a choice the form does not offer asked of the route                                                              -> AN4
 *  - the panel offered to a reader the route refuses (read_cases alone, a Reports viewer: the review's M2)              -> AN5
 *  - the graph's items past the cap or unread said as an empty graph (M3)                                            -> AN8
 *  - rights not read said as a missing right (S1)                                                                     -> AN9
 *  - a refusal of the paths route said as a passing fault (S2)                                                        -> AN10
 *  - the 25 ceiling removed, or one item asked (M5)                                                                   -> AN7b
 *  - items with no links said as an empty graph on Metrics (S4)                                                       -> AN6
 *  - Metrics not counted from the case's graph (ties by name), Query not reaching the query builder                  -> AN6
 *  - FC1 (R96, C-0154): Add them to the case not offered under a route with items off the graph, offered to a Viewer or
 *    on a route wholly on the graph, or an id in its form                                                            -> AN16
 *  - the add not asked as the person, of exactly the route's items, or not said once on the way back                  -> AN17
 *  - a refusal of the add (the level, the cap, a failure) said as a success, or a form not the panel's asked, or an
 *    end not on the case's graph asked (the review's S3)                                                            -> AN18
 *  - a route other than the one shown added (the review's M1: the shown route's check, bound to the reader)          -> AN19
 *  - a link the add could not keep left out of what is said (S2)                                                     -> AN20
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduit, CasesConduitOptions, Reader } from "./casesConduit.js";
import { capOf } from "../../server/views/batchWords.js";
import { routeCheck } from "../../server/analyse.js";

/** The Reports viewer role's own rights, as `packages/schemas/rights.py`'s `REPORTS_VIEWER` gives them (R121's RV tests' list). */
const REPORTS_VIEWER_RIGHTS = ["read_cases", "read_alert_queue", "read_reports", "read_report_feed", "read_data_feeds"];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CASE = "c-harbour";
const UNIT = "harbour-unit";
const GRAPH = `/cases/graph?case=${CASE}`;
const MODULE_KEY = "modules/graph/live-graph.page.ts";
const CASES = [
  { id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } },
] as Case[];

const handling = { classification: "OFFICIAL", handling_code: null, caveats: [] };
const node = (id: string, name: string, type = "Person") => ({ id, type, properties: { name }, handling, datasets: ["ds-a"] });
const edge = (id: string, type: string, source: string, target: string) => ({ id, type, source, target, properties: {}, handling, datasets: ["ds-a"] });
const RYAN = node("n-ryan", "Vance, Ryan");
const CALLUM = node("n-callum", "Vance, Callum");
const HANDSET = node("n-handset", "Seized handset", "Device");
const PHONE = node("n-phone", "07700 900418", "Endpoint");
const OFF_GRAPH = node("n-kestrel", "Kestrel Holdings", "Organisation");
const MEMBERS = {
  nodes: [RYAN, CALLUM, HANDSET, PHONE],
  edges: [edge("e-1", "USES", "n-ryan", "n-handset"), edge("e-2", "CALLED", "n-handset", "n-phone"), edge("e-3", "FAMILY_OF", "n-ryan", "n-callum")],
};
const PATH_RYAN_PHONE = { nodes: [RYAN, HANDSET, PHONE], edges: [edge("e-1", "USES", "n-ryan", "n-handset"), edge("e-2", "CALLED", "n-handset", "n-phone")], length: 2 };
const PATH_CALLUM_PHONE = {
  nodes: [CALLUM, OFF_GRAPH, PHONE],
  edges: [edge("e-9", "DIRECTOR_OF", "n-callum", "n-kestrel"), edge("e-10", "PAID_BY", "n-kestrel", "n-phone")],
  length: 2,
};

const conduits: CasesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: CasesConduit;
  cookie: string;
  paths: string[];
  adds: unknown[];
}

async function world(rights: string[] = ["investigate"], level: "viewer" | "editor" = "viewer", more: Partial<CasesConduitOptions> = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights, levels: { [CASE]: level } };
  const paths: string[] = [];
  const adds: unknown[] = [];
  const conduit = await casesConduit(
    byRole({ readers: [reader], cases: CASES, members: { [CASE]: MEMBERS }, paths: { "n-ryan>n-phone": [PATH_RYAN_PHONE], "n-callum>n-phone": [PATH_CALLUM_PHONE] }, paths_calls: paths, add_calls: adds, ...more }),
  );
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    assets: { dir: PAGES_DIR, manifest: { [MODULE_KEY]: "live-graph.page-ABCD1234.js" } },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  conduit.calls.splice(0);
  return { app, conduit, cookie, paths, adds };
}

const open = async (w: World, path: string): Promise<{ status: number; d: Document; html: string }> => {
  const res = await request(w.app).get(path).set("Cookie", w.cookie);
  return { status: res.status, d: new JSDOM(res.text, { url: "https://pages.test/" } as never).window.document, html: res.text };
};
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const panelOf = (d: Document): Element | null => d.querySelector("[data-panel-slot='connections']");
const dataOf = (d: Document): Record<string, unknown> => JSON.parse(d.getElementById("page-data")?.textContent ?? "{}") as Record<string, unknown>;
const pathCalls = (w: World): string[] => w.conduit.calls.filter((c) => c.url.endsWith("/paths")).map((c) => `${c.method} ${c.url}`);
const TABS = ["How are these connected?", "Query", "Metrics"];

describe("the Analyse panel (FC2; R96, R97)", () => {
  it("AN1: where Find connections stood, titled Analyse, its three tabs links on the graph's address, How are these connected? a GET form of the graph's items", async () => {
    const w = await world();
    const { status, d } = await open(w, GRAPH);
    expect(status).toBe(200);
    const panel = panelOf(d);
    expect(words(panel?.querySelector("[data-panel-header='connections']"))).toContain("Analyse");
    const tabs = Array.from(panel?.querySelectorAll("nav[aria-label='Analyse'] li") ?? []);
    expect(tabs.map(words)).toEqual(TABS);
    expect(tabs[0]?.querySelector("[aria-current='page']")).not.toBeNull();
    expect(tabs.slice(1).map((t) => t.querySelector("a")?.getAttribute("href"))).toEqual([`${GRAPH}&analyse=query#analyse`, `${GRAPH}&analyse=metrics#analyse`]);
    const form = panel?.querySelector("form#analyse-connected");
    expect(form?.getAttribute("method")).toBe("get");
    expect(form?.getAttribute("action")).toBe("/cases/graph");
    expect(form?.querySelector<HTMLInputElement>("input[type='hidden'][name='case']")?.value).toBe(CASE);
    expect(form?.querySelector<HTMLInputElement>("input[type='hidden'][name='analyse']")?.value).toBe("connected");
    // A choice of fewer than seven is radios (REQ-006), else a select: read either, value and words.
    const options = (name: string): string[][] => {
      const select = form?.querySelector(`select[name='${name}']`);
      if (select) return Array.from(select.querySelectorAll<HTMLOptionElement>("option")).map((o) => [o.value, words(o)]);
      return Array.from(form?.querySelectorAll<HTMLInputElement>(`input[type='radio'][name='${name}']`) ?? []).map((r) => [r.value, words(form?.querySelector(`label[for='${r.id}']`))]);
    };
    const items = [["n-phone", "07700 900418"], ["n-handset", "Seized handset"], ["n-callum", "Vance, Callum"], ["n-ryan", "Vance, Ryan"]];
    expect(options("source")).toEqual(items);
    expect(options("target")).toEqual(items);
    expect(options("steps")).toEqual([["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"], ["8", "8"]]);
    expect(form?.querySelector<HTMLInputElement>("input[name='steps']:checked")?.value).toBe("6");
    expect(Array.from(form?.querySelectorAll("legend") ?? []).map(words)).toEqual(["From", "To", "Up to how many steps"]);
    expect(Array.from(form?.querySelectorAll("button") ?? []).map(words)).toEqual(["Find the connection"]);
    expect(words(panel)).toContain("steps");
    // No id as text: an id is only an option's value.
    for (const id of ["n-ryan", "n-callum", "n-handset", "n-phone"]) expect(words(panel), id).not.toContain(id);
    expect(pathCalls(w)).toEqual([]);
  });

  it("AN2: one paths call; the steps in order, named, each link's type before its item, lit on the graph; an item off the graph counted, not named by id", async () => {
    const w = await world();
    const { d } = await open(w, `${GRAPH}&analyse=connected&source=n-ryan&target=n-phone&steps=5`);
    expect(pathCalls(w)).toEqual([`POST /v1/investigations/${CASE}/paths`]);
    expect(w.paths.map((b) => JSON.parse(b) as unknown)).toEqual([{ source: "n-ryan", target: "n-phone", max_hops: 5, k: 1 }]);
    const panel = panelOf(d);
    expect(words(panel?.querySelector("[data-analyse-said]"))).toBe("2 steps, shown on the graph:");
    expect(Array.from(panel?.querySelectorAll("ol[data-analyse-steps] li") ?? []).map(words)).toEqual(["Vance, Ryan", "USES → Seized handset", "CALLED → 07700 900418"]);
    expect(dataOf(d)["analyseLit"]).toEqual({ nodes: ["n-ryan", "n-handset", "n-phone"], edges: ["e-1", "e-2"] });
    // The form keeps what was asked.
    expect(panel?.querySelector<HTMLInputElement>("input[name='source']:checked")?.value).toBe("n-ryan");
    expect(panel?.querySelector<HTMLInputElement>("input[name='target']:checked")?.value).toBe("n-phone");
    expect(panel?.querySelector<HTMLInputElement>("input[name='steps']:checked")?.value).toBe("5");
    const off = await open(w, `${GRAPH}&analyse=connected&source=n-callum&target=n-phone&steps=6`);
    const said = words(panelOf(off.d));
    expect(said).toContain("Kestrel Holdings");
    expect(said).toContain("1 of these isn't on the case's graph yet.");
    expect(said).not.toContain("n-kestrel");
  });

  it("AN3: no route within the steps is said in words, and nothing is lit", async () => {
    const w = await world();
    const { d } = await open(w, `${GRAPH}&analyse=connected&source=n-ryan&target=n-callum&steps=3`);
    expect(pathCalls(w)).toHaveLength(1);
    expect(words(panelOf(d)?.querySelector("[data-analyse-said]"))).toBe("No connection within 3 steps between Vance, Ryan and Vance, Callum.");
    expect(dataOf(d)["analyseLit"]).toBeUndefined();
  });

  it("AN4: a choice the form does not offer is said in words, and nothing is asked", async () => {
    const w = await world();
    for (const [query, said] of [
      ["&source=n-ryan&target=n-ryan&steps=6", "Choose two different items."],
      ["&source=n-kestrel&target=n-phone&steps=6", "Choose items on the case's graph."],
      ["&source=n-ryan&target=n-phone&steps=10", "Choose up to 3, 4, 5, 6 or 8 steps."],
      ["&source=n-ryan&target=n-phone&steps=x", "Choose up to 3, 4, 5, 6 or 8 steps."],
      ["&source=n-ryan&steps=6", "Choose two different items."],
    ] as const) {
      const { status, d } = await open(w, `${GRAPH}&analyse=connected${query}`);
      expect(status, query).toBe(200);
      expect(words(panelOf(d)?.querySelector("[data-analyse-problem]")), query).toBe(said);
    }
    expect(pathCalls(w)).toEqual([]);
    expect((await open(w, `${GRAPH}&analyse=elsewhere`)).status).toBe(404);
  });

  it("AN5: a reader without the right to investigate, the paths route's only right, is given the case's 404 page (R151); no form, nothing asked", async () => {
    // The review of FC2, M2: the paths route declares `require_right(Right.INVESTIGATE)` alone (`app.py`), and the members route
    // `CASE_GRAPH_READS` (investigate, R103). An Editor by their role holding no right; a Viewer holding `read_cases` alone; and a
    // Reports viewer with the role's own rights (R100, R103, R121): each is refused by both routes, so each is told the right.
    for (const [rights, level] of [[[], "editor"], [["read_cases"], "viewer"], [REPORTS_VIEWER_RIGHTS, "viewer"]] as const) {
      const w = await world([...rights], level);
      // R151 (superseding R103 here): the graph itself is the case's 404 page for them (its rights read), with no word of the right;
      // the panel is never drawn, and nothing of the graph is asked.
      const { status, d } = await open(w, `${GRAPH}&analyse=connected&source=n-ryan&target=n-phone&steps=6`);
      expect(status, rights.join(",")).toBe(404);
      expect(words(d.querySelector("main")), rights.join(",")).toContain("If you typed the web address, check it is correct.");
      expect(words(d.querySelector("main")), rights.join(",")).not.toMatch(/investigate|right/i);
      expect(d.querySelector("form#analyse-connected"), rights.join(",")).toBeNull();
      expect(pathCalls(w), rights.join(",")).toEqual([]);
      const metrics = await open(w, `${GRAPH}&analyse=metrics`);
      expect(metrics.status, rights.join(",")).toBe(404);
      expect(metrics.d.querySelector("[data-analyse-most]"), rights.join(",")).toBeNull();
    }
  });

  // AN8, AN10 and AN7b each open several worlds (up to eight): on a loaded machine past vitest's 5-second default, so each has its own
  // limit.
  it("AN8: the graph's items past the cap, or not read, are said so, never as an empty graph; an empty graph is said as one", { timeout: 30_000 }, async () => {
    // The review of FC2, M3 (rules 2 and 3): the members route's typed 409 is the cap's refusal, in its own words; any other failure
    // is unread; only a 200 with no items is an empty graph. On How are these connected? and on Metrics alike.
    const cap = { error: "limit_exceeded", cap_kind: "working_set", cap: 500, would_be: 612, options: ["narrow", "page", "raise"] };
    const capWords = capOf(cap) as string;
    expect(capWords).toBeTruthy();
    const EMPTY = "Nothing is on this case's graph yet, so there is nothing to analyse.";
    for (const tab of ["connected", "metrics"]) {
      const over = await world(["investigate"], "viewer", { members_answer: { status: 409, body: cap } });
      const o = words(panelOf((await open(over, `${GRAPH}&analyse=${tab}`)).d));
      expect(o, tab).toContain(capWords);
      expect(o, tab).toContain("so it cannot be analysed here");
      expect(o, tab).not.toContain(EMPTY);
      const unread = await world(["investigate"], "viewer", { members_answer: { status: 500, body: { detail: "boom" } } });
      const u = words(panelOf((await open(unread, `${GRAPH}&analyse=${tab}`)).d));
      expect(u, tab).toContain("The items on this case's graph could not be read just now, so there is nothing to analyse. Try again in a moment.");
      expect(u, tab).not.toContain(EMPTY);
      const empty = await world(["investigate"], "viewer", { members: { [CASE]: { nodes: [], edges: [] } } });
      expect(words(panelOf((await open(empty, `${GRAPH}&analyse=${tab}`)).d)), tab).toContain(EMPTY);
      for (const w of [over, unread, empty]) expect(pathCalls(w)).toEqual([]);
    }
  });

  it("AN9: rights that could not be read are said so, not as a missing right; no form, nothing asked", async () => {
    // The review of FC2, S1: as the page's own tools say it (`LIVE_WORDS.toolsUnread`), apart from a right not held (R121).
    const w = await world(["investigate"], "viewer", { rights_answer: { status: 500, body: { detail: "boom" } } });
    const panel = panelOf((await open(w, `${GRAPH}&analyse=connected&source=n-ryan&target=n-phone&steps=6`)).d);
    expect(words(panel)).toContain("Whether you may analyse this graph could not be read just now. Try again in a moment.");
    expect(words(panel)).not.toContain("You need the right");
    expect(panel?.querySelector("form#analyse-connected")).toBeNull();
    expect(pathCalls(w)).toEqual([]);
  });

  it("AN10: each refusal of the paths route is said for what it is, not as a passing fault", { timeout: 30_000 }, async () => {
    // The review of FC2, S2: as `paths.ts` tells them apart: the right (403), the case (404), a request the route could not take (422);
    // anything else is the passing fault. For two ends and for the chosen alike.
    for (const [status, body, said] of [
      [403, { detail: { error: "right_required", right: "investigate" } }, "You need the right to investigate cases to analyse this graph."],
      [404, { detail: "Investigation not found" }, "This case could not be found, or you cannot open it, so nothing was found."],
      [422, { detail: [{ type: "less_than_equal", loc: ["body", "max_hops"], msg: "x" }] }, "The connection could not be asked as chosen. Choose the items and steps again."],
      [500, { detail: "boom" }, "The connection could not be found just now. Try again in a moment."],
    ] as const) {
      for (const query of ["&source=n-ryan&target=n-phone&steps=6", "&choose=n-ryan&choose=n-phone&steps=6"]) {
        const w = await world(["investigate"], "viewer", { paths_answer: { status, body } });
        const panel = panelOf((await open(w, `${GRAPH}&analyse=connected${query}`)).d);
        expect(words(panel?.querySelector("[data-analyse-problem]")), `${status} ${query}`).toBe(said);
      }
    }
  });

  // The prototype's other way in (R97: "Analyse on 2 to 25 selected items"): the items chosen by Shift-click on the graph or on the
  // case's search arrive as `choose=`. No route connects a set (the paths route takes two ends), so the panel asks one paths call from
  // the first to each of the others, at most 24, and says how many links join how many of them, naming those not joined.
  it("AN7: 2 to 25 chosen: one paths call from the first to each other; the links that join them lit and counted; those not joined named", async () => {
    const w = await world();
    const { d } = await open(w, `${GRAPH}&analyse=connected&choose=n-ryan&choose=n-phone&choose=n-callum&steps=6`);
    expect(w.paths.map((b) => JSON.parse(b) as unknown)).toEqual([
      { source: "n-ryan", target: "n-phone", max_hops: 6, k: 1 },
      { source: "n-ryan", target: "n-callum", max_hops: 6, k: 1 },
    ]);
    const panel = panelOf(d);
    expect(words(panel?.querySelector("[data-analyse-said]"))).toBe("3 items selected (Shift-click on the graph, up to 25). 2 links join 2 of them, shown on the graph.");
    expect(words(panel?.querySelector("[data-analyse-unjoined]"))).toBe("Not connected within 6 steps: Vance, Callum.");
    expect(dataOf(d)["analyseLit"]).toEqual({ nodes: ["n-ryan", "n-handset", "n-phone"], edges: ["e-1", "e-2"] });
    // One chosen, or an item off the graph: said, nothing asked.
    w.paths.splice(0);
    const one = await open(w, `${GRAPH}&analyse=connected&choose=n-ryan&choose=n-ryan`);
    expect(words(panelOf(one.d)?.querySelector("[data-analyse-problem]"))).toBe("Choose 2 to 25 items on the case's graph.");
    const off = await open(w, `${GRAPH}&analyse=connected&choose=n-ryan&choose=n-kestrel`);
    expect(words(panelOf(off.d)?.querySelector("[data-analyse-problem]"))).toBe("Choose items on the case's graph.");
    expect(w.paths).toEqual([]);
  });

  it("AN7b: the 25 ceiling: one chosen, or 26 chosen all on the graph, said in words and nothing asked; 25 asked", { timeout: 30_000 }, async () => {
    // The review of FC2, M5 (rules 2 and 12): 26 items on the graph, so with the ceiling removed 26 would ask 25 paths calls.
    const many = Array.from({ length: 26 }, (_, i) => node(`n-${String(i).padStart(2, "0")}`, `Item ${String(i).padStart(2, "0")}`));
    const w = await world(["investigate"], "viewer", { members: { [CASE]: { nodes: many, edges: [] } } });
    const chooseOf = (n: number): string => many.slice(0, n).map((m) => `&choose=${m.id}`).join("");
    for (const n of [1, 26]) {
      const { d } = await open(w, `${GRAPH}&analyse=connected${chooseOf(n)}`);
      expect(words(panelOf(d)?.querySelector("[data-analyse-problem]")), String(n)).toBe("Choose 2 to 25 items on the case's graph.");
      expect(w.paths, String(n)).toEqual([]);
    }
    const { d } = await open(w, `${GRAPH}&analyse=connected${chooseOf(25)}`);
    expect(panelOf(d)?.querySelector("[data-analyse-problem]")).toBeNull();
    expect(w.paths).toHaveLength(24);
  });

  it("AN11: the graph toolbar's Tools marks Analyse as where the reader is on the panel's address, and on no other", async () => {
    // The review of FC2, S6: Analyse current on `&analyse=…`, still a link (to its panel's place), said with `aria-current`; the Graph tab
    // stays the page's own current. P3 (R225): Analyse is under the toolbar's Tools now, not the case's row.
    const w = await world();
    const analyseLink = (d: Document): Element | undefined =>
      Array.from(d.querySelectorAll(".live-graph__toolbar details a")).find((a) => words(a) === "Analyse");
    for (const tab of ["connected", "query", "metrics"]) {
      const link = analyseLink((await open(w, `${GRAPH}&analyse=${tab}`)).d);
      expect(link?.getAttribute("aria-current"), tab).toBe("true");
      expect(link?.getAttribute("href"), tab).toBe(`${GRAPH}&analyse=connected#analyse`);
    }
    const plain = (await open(w, GRAPH)).d;
    expect(analyseLink(plain)?.hasAttribute("aria-current")).toBe(false);
    // In the case's own header, only the Graph tab is current on the plain address.
    expect(Array.from(plain.querySelectorAll(".app-case-header [aria-current]")).map(words)).toEqual(["Graph"]);
  });

  it("AN6: Metrics names the most connected items on the case's graph, counted from what it holds; Query opens the query builder", async () => {
    const w = await world();
    const metrics = panelOf((await open(w, `${GRAPH}&analyse=metrics`)).d);
    expect(Array.from(metrics?.querySelectorAll("ol[data-analyse-most] li") ?? []).map(words)).toEqual(["Seized handset (2 links)", "Vance, Ryan (2 links)", "07700 900418 (1 link)"]);
    expect(words(metrics)).toContain("Counts only what is in this case. A missing record changes the answer.");
    // The review of FC2, S4: items with no link between them are not an empty graph.
    const unlinked = await world(["investigate"], "viewer", { members: { [CASE]: { nodes: MEMBERS.nodes, edges: [] } } });
    const none = panelOf((await open(unlinked, `${GRAPH}&analyse=metrics`)).d);
    expect(words(none)).toContain("No item on this case's graph is linked to another yet.");
    expect(words(none)).not.toContain("Nothing is on this case's graph yet");
    const query = panelOf((await open(w, `${GRAPH}&analyse=query`)).d);
    expect(query?.querySelector("a[href='/cases/patterns?case=c-harbour']")).not.toBeNull();
    expect(pathCalls(w)).toEqual([]);
  });

  // FC3 (R97; the conductor's C-2108): Ask AI's Try link opens this panel with `&via=ai`, and the tool's answer is labelled for where the
  // question came from. `via=ai` changes only the label: never the cap, the steps or a check.
  const VIA_LABEL = "Asked through AI. AI named these two items; the route below is worked out by the tool, not the model.";
  // The FC3 review, S2: the label is true only for a pair among the latest answer's own Try pairs for this reader and case. This answer
  // cites Ryan, the phone and Callum: its pairs are Ryan to the phone, Ryan to Callum, the phone to Callum.
  const answerCiting = (ids: string[][]) => ({
    id: "q-cites", author: "acct-reader", author_name: null, question: "Who called the phone?", answer: "Named [G-1].", citations: [], candidates: [], unplaced: 0,
    created_at: "2026-11-05T09:00:00Z", graph_citations: ids.map((node_ids, i) => ({ number: i + 1, label: `[G-${i + 1}]`, node_ids, link_ids: [], about: "named" })),
    engine: "local", model: "m", read: null, search_citations: [], in_dataset: [],
  });
  const ASKED = { questions: { [CASE]: [answerCiting([["n-ryan", "n-phone"], ["n-callum"]])] } };
  it("AN12: with via=ai the tool's answer is labelled Asked through AI, above it; the same address without it has no label; the call is the same", async () => {
    const w = await world(["investigate"], "viewer", ASKED);
    const via = panelOf((await open(w, `${GRAPH}&analyse=connected&source=n-ryan&target=n-phone&steps=6&via=ai`)).d);
    expect(words(via?.querySelector("[data-analyse-via]"))).toBe(VIA_LABEL);
    const label = via?.querySelector("[data-analyse-via]");
    const said = via?.querySelector("[data-analyse-said]");
    expect(label && said ? label.compareDocumentPosition(said) & 4 : 0, "the label above the answer").toBe(4);
    expect(words(said)).toBe("2 steps, shown on the graph:");
    // No route within the steps is still the tool's own answer, labelled the same.
    const none = panelOf((await open(w, `${GRAPH}&analyse=connected&source=n-ryan&target=n-callum&steps=3&via=ai`)).d);
    expect(words(none?.querySelector("[data-analyse-via]"))).toBe(VIA_LABEL);
    const plain = panelOf((await open(w, `${GRAPH}&analyse=connected&source=n-ryan&target=n-phone&steps=6`)).d);
    expect(plain?.querySelector("[data-analyse-via]")).toBeNull();
    expect(words(plain)).not.toContain("Asked through AI");
    // The form the reader sends again is their own question: it carries no via.
    expect(via?.querySelector("input[name='via']")).toBeNull();
    expect(w.paths.map((b) => JSON.parse(b) as unknown)).toEqual([
      { source: "n-ryan", target: "n-phone", max_hops: 6, k: 1 },
      { source: "n-ryan", target: "n-callum", max_hops: 3, k: 1 },
      { source: "n-ryan", target: "n-phone", max_hops: 6, k: 1 },
    ]);
  });

  it("AN13: with via=ai, a pair the reader cannot read, a step not offered or a refusal of the paths route gets the tool's own words, never the label", { timeout: 30_000 }, async () => {
    const w = await world(["investigate"], "viewer", ASKED);
    // An item not among the graph's members as this reader is sent them: the panel's own check, nothing asked.
    const unread = panelOf((await open(w, `${GRAPH}&analyse=connected&source=n-ryan&target=n-kestrel&steps=6&via=ai`)).d);
    expect(words(unread?.querySelector("[data-analyse-problem]"))).not.toBe("");
    expect(unread?.querySelector("[data-analyse-via]")).toBeNull();
    const steps = panelOf((await open(w, `${GRAPH}&analyse=connected&source=n-ryan&target=n-phone&steps=7&via=ai`)).d);
    expect(steps?.querySelector("[data-analyse-via]")).toBeNull();
    expect(pathCalls(w)).toEqual([]);
    // The route's own refusal (the reader without the right at the route, or the case gone): said as the tool says it, unlabelled.
    for (const status of [403, 404]) {
      const refused = await world(["investigate"], "viewer", { ...ASKED, paths_answer: { status, body: { detail: "refused" } } });
      const panel = panelOf((await open(refused, `${GRAPH}&analyse=connected&source=n-ryan&target=n-phone&steps=6&via=ai`)).d);
      expect(words(panel?.querySelector("[data-analyse-problem]")), String(status)).not.toBe("");
      expect(panel?.querySelector("[data-analyse-via]"), String(status)).toBeNull();
    }
    // A reader without investigate is given the case's 404 page, as without via (R151).
    const viewer = await open(await world(["read_cases"]), `${GRAPH}&analyse=connected&source=n-ryan&target=n-phone&steps=6&via=ai`);
    expect(viewer.status).toBe(404);
    expect(viewer.d.querySelector("[data-analyse-via]")).toBeNull();
  });

  // The FC3 review's S2, each way a hand-made `via=ai` address could claim the label, its own case and its own plant (the review of S2).
  const unlabelled = async (w: World, pair: string): Promise<void> => {
    const res = await open(w, `${GRAPH}&analyse=connected&${pair}&steps=6&via=ai`);
    expect(res.status, pair).toBe(200);
    const panel = panelOf(res.d);
    expect(words(panel?.querySelector("[data-analyse-said]")), pair).not.toBe("");
    expect(panel?.querySelector("[data-analyse-via]") === null, pair).toBe(true);
  };
  it("AN14a: an item the latest answer did not cite: the tool's answer unlabelled (planted red: the label taken from the address)", async () => {
    await unlabelled(await world(["investigate"], "viewer", ASKED), "source=n-handset&target=n-phone");
  });
  it("AN14b: the answer's pair the other way round: unlabelled (planted red: the pair compared unordered)", async () => {
    await unlabelled(await world(["investigate"], "viewer", ASKED), "source=n-phone&target=n-ryan");
  });
  it("AN14c: an older answer's pair, not the latest's: unlabelled (planted red: the first answer read in place of the latest)", async () => {
    const older = await world(["investigate"], "viewer", { questions: { [CASE]: [answerCiting([["n-ryan", "n-phone"]]), answerCiting([["n-callum", "n-handset"]])] } });
    await unlabelled(older, "source=n-ryan&target=n-phone");
  });
  it("AN14d: no conversation at all: unlabelled (planted red: an empty conversation taken as a match)", async () => {
    await unlabelled(await world(["investigate"], "viewer"), "source=n-ryan&target=n-phone");
  });
  it("AN15: the conversation refused (403) or failing (500): fails closed, the tool's answer unlabelled on a 200 page", { timeout: 30_000 }, async () => {
    for (const [status, body] of [
      [403, { detail: { error: "right_required", right: "investigate" } }],
      [500, { detail: "boom" }],
    ] as const) {
      const w = await world(["investigate"], "viewer", { ...ASKED, questions_answer: { status, body } });
      await unlabelled(w, "source=n-ryan&target=n-phone");
      expect(w.conduit.calls.some((c) => c.url.endsWith("/questions")), String(status)).toBe(true);
    }
  });

  // FC1 (R96; the conductor's ruling C-0154; the prototype's "Add them to the case" under a found path): an Editor or Author holding the
  // right to investigate, the add route's own gates, is offered a plain form under a route with items off the case's graph. It carries the
  // search the address already holds, never an item's id; the page asks the route again as the person and adds that route's items.
  const OFF_ROUTE = `${GRAPH}&analyse=connected&source=n-callum&target=n-phone&steps=6`;
  const addForm = (d: Document): HTMLFormElement | null => panelOf(d)?.querySelector<HTMLFormElement>("form[data-analyse-add]") ?? null;
  // The review's M1: the form carries the shown route's check, HMAC-SHA256 under the page's derived key of the reader (the session's
  // subject, `providerFor`'s), the case and the route's sorted node and link ids. A hand-made post (a Viewer's, AN18) carries the check of
  // the route they were shown, worked out here as the page works it out.
  const SUBJECT = "sub-studio-test";
  const shownCheck = (w: World, route: { nodes: { id: string }[]; edges: { id: string }[] } = PATH_CALLUM_PHONE): string =>
    routeCheck(w.app.locals["routeCheckKey"] as Buffer, SUBJECT, CASE, route.nodes.map((n) => n.id), route.edges.map((e) => e.id));
  const post = async (w: World, fields: Record<string, string>) => {
    // The token from the graph's plain address, which asks no route, so each paths call counted is the post's own.
    const page = await request(w.app).get(GRAPH).set("Cookie", w.cookie);
    return request(w.app).post(GRAPH).set("Cookie", w.cookie).type("form").send(new URLSearchParams({ _csrf: csrfFromPage(page.text), route: shownCheck(w), ...fields }).toString());
  };
  const ADD_ASKED = { add_path: "1", source: "n-callum", target: "n-phone", steps: "6" };

  it("AN16: an Editor is offered Add them to the case under a route with items off the graph: a POST to the graph, the search alone, no id; a Viewer is not, nor a route wholly on the graph", async () => {
    const editor = await world(["investigate"], "editor");
    const { d } = await open(editor, OFF_ROUTE);
    const form = addForm(d);
    expect(form?.getAttribute("method")).toBe("post");
    expect(form?.getAttribute("action")).toBe(GRAPH);
    expect(words(form?.querySelector("button"))).toBe("Add them to the case");
    const fields = Array.from(form?.querySelectorAll<HTMLInputElement>("input") ?? []).map((i) => `${i.name}=${i.name === "_csrf" ? "…" : i.value}`);
    expect(fields).toEqual(["_csrf=…", "add_path=1", "source=n-callum", "target=n-phone", "steps=6", `route=${shownCheck(editor)}`]);
    expect(form?.querySelector<HTMLInputElement>("input[name='route']")?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(form?.outerHTML).not.toContain("n-kestrel");
    // Wholly on the graph: nothing to add, so nothing offered.
    expect(addForm((await open(editor, `${GRAPH}&analyse=connected&source=n-ryan&target=n-phone&steps=6`)).d)).toBeNull();
    // A Viewer: the add route's Editor gate, so it is not offered (rule 4: the route refuses all the same, AN18).
    const viewer = await world(["investigate"], "viewer");
    const seen = await open(viewer, OFF_ROUTE);
    expect(words(panelOf(seen.d))).toContain("1 of these isn't on the case's graph yet.");
    expect(addForm(seen.d)).toBeNull();
    expect(editor.adds).toEqual([]);
  });

  it("AN17: Add them to the case asks the route again as the person, adds exactly its items, and says once on the way back how many, Case history recording it", async () => {
    const w = await world(["investigate"], "editor");
    const res = await post(w, ADD_ASKED);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${OFF_ROUTE}#analyse`);
    expect(w.paths.map((b) => JSON.parse(b) as unknown)).toEqual([{ source: "n-callum", target: "n-phone", max_hops: 6, k: 1 }]);
    expect(w.adds).toEqual([{ node_ids: ["n-callum", "n-kestrel", "n-phone"], link_ids: ["e-9", "e-10"] }]);
    const back = await open(w, OFF_ROUTE);
    expect(words(panelOf(back.d)?.querySelector("[data-analyse-added]"))).toBe("1 item added to the case. Case history records it.");
    expect(back.html).not.toMatch(/n-kestrel"?[^,]*added/);
    const again = await open(w, OFF_ROUTE);
    expect(panelOf(again.d)?.querySelector("[data-analyse-added]")).toBeNull();
  });

  it("AN18: a refusal of the add is said for what it is, never as added; a post that is not the panel's form is the 404 page and nothing is asked", { timeout: 30_000 }, async () => {
    const viewer = await world(["investigate"], "viewer");
    await post(viewer, ADD_ASKED);
    expect(words(panelOf((await open(viewer, OFF_ROUTE)).d)?.querySelector("[data-analyse-added]"))).toBe("You need the Editor level on this case to add to it. Nothing was added.");
    const capped = await world(["investigate"], "editor", { add_answer: { status: 409, body: { error: "limit_exceeded", cap: 50_000, would_be: 50_002, options: ["filter", "promote_to_batch"] } } });
    await post(capped, ADD_ASKED);
    const capSaid = words(panelOf((await open(capped, OFF_ROUTE)).d)?.querySelector("[data-analyse-added]"));
    expect(capSaid).toContain("50,000");
    expect(capSaid).toContain("Nothing was added.");
    const failing = await world(["investigate"], "editor", { add_answer: { status: 500, body: {} } });
    await post(failing, ADD_ASKED);
    expect(words(panelOf((await open(failing, OFF_ROUTE)).d)?.querySelector("[data-analyse-added]"))).toBe("The items could not be added just now. Nothing was added. Try again.");
    const w = await world(["investigate"], "editor");
    // The review's S3: an end not on the case's graph (the panel never offers one) and a check of the wrong shape are not the panel's form.
    for (const fields of [{ ...ADD_ASKED, node_ids: "n-kestrel" }, { ...ADD_ASKED, steps: "10" }, { ...ADD_ASKED, source: "n-callum", target: "n-callum" }, { add_path: "1", source: "n-callum", target: "n-phone" }, { ...ADD_ASKED, source: "n-kestrel" }, { ...ADD_ASKED, route: "not-a-check" }]) {
      w.paths.splice(0);
      const res = await post(w, fields);
      expect(res.status, JSON.stringify(fields)).toBe(404);
      expect(w.paths, JSON.stringify(fields)).toEqual([]);
    }
    expect(w.adds).toEqual([]);
  });

  // The review's M1: the route found again is not the one shown (another path of the same length, the dataset changed between): nothing
  // is added, and the page says so.
  it("AN19: a route found again that is not the one shown adds nothing and says the connection has changed", async () => {
    const MORNING_STAR = node("n-star", "Morning Star", "Vessel");
    const other = { nodes: [CALLUM, MORNING_STAR, PHONE], edges: [edge("e-21", "OWNS", "n-callum", "n-star"), edge("e-22", "CALLED", "n-star", "n-phone")], length: 2 };
    const routes: Record<string, unknown[]> = { "n-ryan>n-phone": [PATH_RYAN_PHONE], "n-callum>n-phone": [PATH_CALLUM_PHONE] };
    const w = await world(["investigate"], "editor", { paths: routes });
    const shown = addForm((await open(w, OFF_ROUTE)).d)?.querySelector<HTMLInputElement>("input[name='route']")?.value ?? "";
    expect(shown).toBe(shownCheck(w));
    routes["n-callum>n-phone"] = [other];
    const res = await post(w, { ...ADD_ASKED, route: shown });
    expect(res.status).toBe(303);
    expect(w.adds).toEqual([]);
    expect(words(panelOf((await open(w, OFF_ROUTE)).d)?.querySelector("[data-analyse-added]"))).toBe("That connection has changed. Look at it again. Nothing was added.");
  });

  // The review's S2: the real `add_by_ids` counts in `not_shown` every id asked that it could not keep, links among them; a link it could
  // not keep (re-marked since the route was shown) is said as a count, never named.
  it("AN20: a link the add could not keep is counted in what is said, never named", async () => {
    const w = await world(["investigate"], "editor", { add_unreadable: ["e-9"] });
    await post(w, ADD_ASKED);
    const said = words(panelOf((await open(w, OFF_ROUTE)).d)?.querySelector("[data-analyse-added]"));
    expect(said).toBe("1 item added to the case. Case history records it. 1 of them could not be added.");
    expect(said).not.toContain("e-9");
  });
});
