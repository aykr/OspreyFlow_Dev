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
 *   nothing is asked. Without the right to read cases' paths (investigate or read_cases), the panel says which right, and offers none.
 *
 * Which test fails if it is broken (rule 12):
 *  - the panel missing, not where Find connections stood, its tabs not the prototype's, a tab not a plain link       -> AN1
 *  - From or To not the graph's items by name, an id written as text, the steps not the route's choices              -> AN1
 *  - more than one call, the wrong body, the steps not in the route's order, an id written as text                   -> AN2
 *  - an item off the graph named, or not counted                                                                      -> AN2
 *  - no route said as an empty answer, or not said                                                                   -> AN3
 *  - a choice the form does not offer asked of the route                                                              -> AN4
 *  - the panel offered to a reader the route refuses                                                                  -> AN5
 *  - Metrics not counted from the case's graph (ties by name), Query not reaching the query builder                  -> AN6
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
import { cookieFrom, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduit, Reader } from "./casesConduit.js";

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
}

async function world(rights: string[] = ["investigate"], level: "viewer" | "editor" = "viewer"): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights, levels: { [CASE]: level } };
  const paths: string[] = [];
  const conduit = await casesConduit(
    byRole({ readers: [reader], cases: CASES, members: { [CASE]: MEMBERS }, paths: { "n-ryan>n-phone": [PATH_RYAN_PHONE], "n-callum>n-phone": [PATH_CALLUM_PHONE] }, paths_calls: paths }),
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
  return { app, conduit, cookie, paths };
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

  it("AN5: a reader without the right to read cases' paths is told which right; no form, nothing asked", async () => {
    // An Editor by their role (`work_cases`) holding neither `investigate` nor `read_cases`: the graph is theirs to open, the paths
    // route's `require_case_read()` refuses them. A Viewer's role holds `read_cases`, which the route takes.
    const w = await world([], "editor");
    const { d } = await open(w, `${GRAPH}&analyse=connected&source=n-ryan&target=n-phone&steps=6`);
    const panel = panelOf(d);
    expect(panel?.querySelector("form#analyse-connected")).toBeNull();
    expect(words(panel)).toContain("You need the right to investigate cases to analyse this graph.");
    expect(pathCalls(w)).toEqual([]);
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
    expect(words(panel?.querySelector("[data-analyse-said]"))).toBe("3 items chosen. 2 links join 2 of them, shown on the graph.");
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

  it("AN6: Metrics names the most connected items on the case's graph, counted from what it holds; Query opens the query builder", async () => {
    const w = await world();
    const metrics = panelOf((await open(w, `${GRAPH}&analyse=metrics`)).d);
    expect(Array.from(metrics?.querySelectorAll("ol[data-analyse-most] li") ?? []).map(words)).toEqual(["Seized handset (2 links)", "Vance, Ryan (2 links)", "07700 900418 (1 link)"]);
    expect(words(metrics)).toContain("Counts only what is on this case's graph. A missing record changes the answer.");
    const query = panelOf((await open(w, `${GRAPH}&analyse=query`)).d);
    expect(query?.querySelector("a[href='/cases/patterns?case=c-harbour']")).not.toBeNull();
    expect(pathCalls(w)).toEqual([]);
  });
});
