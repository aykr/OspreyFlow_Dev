/**
 * The panel frame on the live graph (slice PL8c; the owner's F1 (a) and F2 (a); ADR-152 decisions 3 and 8; PL8b's frame; scenario GW's
 * rows GW137 to GW145, written first). `tests/glass_trees/test_govuk_live_graph_scenario.py` holds the scenario and this file in step;
 * the keys and the scroll are `keyboard/live-frame.spec.ts`'s.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a slot missing, out of order or unnamed                                                       -> GW137
 *  - a control written by the server; the scripts-off sentence or its way to the case's map gone  -> GW138
 *  - a filler that needs the template edited, or that fills another slot                           -> GW139
 *  - a second filler for one slot silently winning                                                 -> GW140
 *  - the side column not its own scroll box                                                        -> GW141
 *  - the panel module not on the page                                                              -> GW142
 *  - a stored order trusted whole                                                                  -> GW143
 *  - the frame given anything of the case's to ask with                                            -> GW144
 *  - a style attribute in the markup; each check red with one thing changed                        -> GW145
 */
import { FRAME_READS } from "../support/frameRead.js";
import { readFileSync } from "node:fs";

import { JSDOM } from "jsdom";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { SIDE_PANEL_IDS, normaliseSidePanelOrder } from "@ospreyflow/glass-shared";
import type * as Real from "@ospreyflow/glass-shared";
import type { Express } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { LIVE_PANEL_WORDS, PANEL_FILLERS, slotsOf } from "../../server/views/livePanels.js";
import type { PanelFiller } from "../../server/views/livePanels.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import type * as Stub from "../../server/types/glassShared.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduit, Reader } from "./casesConduit.js";

// The build's declaration of the panel ids, held to the package's own both ways (as the other pages' stubs are).
type Conforms<R, S> = R extends S ? true : never;
export const LIVE_FRAME_STUB_CONFORMS: [Conforms<typeof Real.SIDE_PANEL_IDS, typeof Stub.SIDE_PANEL_IDS>, Conforms<typeof Stub.SIDE_PANEL_IDS, typeof Real.SIDE_PANEL_IDS>, Conforms<Real.SidePanelId, Stub.SidePanelId>, Conforms<Stub.SidePanelId, Real.SidePanelId>] = [true, true, true, true];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");
const CASE = "c-harbour";
const UNIT = "harbour-unit";
const PATH = `/cases/graph?case=${CASE}`;
const MODULES = { "modules/graph/live-graph.page.ts": "live-graph.page-ABCD1234.js", "modules/panel-frame.ts": "panel-frame-ABCD1234.js" };

const CASES: Case[] = [{ id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } }] as Case[];
const conduits: CasesConduit[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.resetModules();
  while (conduits.length > 0) await conduits.pop()?.stop();
});
async function world(): Promise<{ app: Express; conduit: CasesConduit; cookie: string }> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights: ["investigate"], levels: { [CASE]: "viewer" } };
  const conduit = await casesConduit(byRole({ readers: [reader], cases: CASES, views: [{ id: "v-quay", case_id: CASE, name: "Quay sketch", created_by: "acct-reader", created_at: "2026-11-10T09:30:00Z", shared: true, items: [] }] }));
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    assets: { dir: PAGES_DIR, manifest: MODULES },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  conduit.calls.splice(0);
  return { app, conduit, cookie };
}
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";

/** The side column's slots, in the markup's order: each id, its heading and its body's words (GW137). */
function slotsIn(html: string): { id: string; title: string; body: string }[] {
  return [...mainOf(html).matchAll(/<section class="panel-frames__slot" data-panel-slot="([^"]+)"[\s\S]*?<h2[^>]*>([^<]*)<\/h2>[\s\S]*?data-panel-body="[^"]+">([\s\S]*?)<\/div>\s*<\/section>/g)].map((m) => ({
    id: m[1] as string,
    title: m[2] as string,
    body: textOf(m[3] as string),
  }));
}
// FC2 (R96): the Analyse panel stands in Find connections' slot, and says its own words: its tabs, and (this fixture's members read
// answering no items) that nothing is on the graph to analyse.
// 0.7.5 P5 (the owner's 7c, R223): two panels, Inspector and Analyse, which holds Query and Metrics as its tabs.
const NAMES = ["Inspector", "Analyse"];
const PANEL_IDS = ["inspector", "connections"];
const INSPECTOR = {
  inspector: "Select an item or a link on the graph to see it here.",
  connections: "How are these connected? Query Metrics Nothing is on this case's graph yet, so there is nothing to analyse.",
};

/** What the frame on this page must be: the four slots in order, each named and, unless filled, empty in words (GW137, GW139). */
function frameProblems(html: string, filled: Record<string, string> = {}): string[] {
  const found: string[] = [];
  const slots = slotsIn(html);
  if (JSON.stringify(slots.map((s) => s.id)) !== JSON.stringify(PANEL_IDS)) found.push(`the slots are ${JSON.stringify(slots.map((s) => s.id))}`);
  slots.forEach((slot, i) => {
    if (slot.title !== NAMES[i]) found.push(`slot ${slot.id} is named ${slot.title}`);
    const want = filled[slot.id] ?? LIVE_PANEL_WORDS.empty;
    if (slot.body !== want) found.push(`slot ${slot.id} says ${JSON.stringify(slot.body)}, not ${JSON.stringify(want)}`);
  });
  if (!/<div class="panel-frames__canvas">[\s\S]*id="live-graph"/.test(mainOf(html))) found.push("the live graph is not in the frame's main area");
  return found;
}
/** Scripts off: no control in the frame, and no style anywhere (GW138, GW145). */
function markupProblems(html: string): string[] {
  const found: string[] = [];
  // Batch 8 (R50 E): read through the DOM, not "up to the last </section></div>", which since the folds under the frame (each a
  // section inside a details) ran past the frame into match strictness's own form.
  const doc = new JSDOM(mainOf(html)).window.document;
  const frameEl = doc.querySelector("[data-panel-frames]");
  if (frameEl === null) found.push("no frame");
  const side = frameEl?.querySelector('[data-panel-frame="side"]')?.outerHTML ?? "";
  if (/<(button|input|select|textarea)\b|\stabindex=/.test(side)) found.push("a control in the side column's markup");
  if (/<[^>]*\sstyle\s*=/i.test(strip(html))) found.push("a style attribute");
  return found;
}

describe("the panel frame on the live graph (scenario GW)", () => {
  it("GW137: the side column holds the two panels in their order, each named and each empty in words; the live graph in the main area", async () => {
    const w = await world();
    const res = await request(w.app).get(PATH).set("Cookie", w.cookie);
    expect(res.status).toBe(200);
    expect(frameProblems(res.text, INSPECTOR)).toEqual([]);
    expect(LIVE_PANEL_WORDS.empty).toBe("Nothing to show here yet.");
  });

  it("GW138: with scripts off the two panels are open with no control, and the sentence and its way to the case's map are unchanged", async () => {
    const w = await world();
    const res = await request(w.app).get(PATH).set("Cookie", w.cookie);
    expect(markupProblems(res.text)).toEqual([]);
    expect(mainOf(res.text)).toContain('<p id="live-graph-scripts-off">');
    // FC1 (R96, C-0154 Q1): no saved view is named; the sentence's way is the case's map (R68).
    expect(mainOf(res.text)).toMatch(/<p id="live-graph-scripts-off">[^<]*<a href="\/cases\/map\?case=[^"&]+&amp;graph=now">the case(?:'|&#39;)s map<\/a>/);
    expect(mainOf(res.text)).not.toContain("Quay sketch");
  });

  it("GW139: a slot is filled through the one list, with no edit to the template", () => {
    const fillers: PanelFiller[] = [{ panel: "metrics", by: "a-test-part", scriptsOff: "The metrics of this case." }];
    expect(slotsOf(fillers)).toEqual({ inspector: null, metrics: "The metrics of this case.", "query-builder": null, connections: null });
    expect(slotsOf(PANEL_FILLERS)).toEqual({ inspector: null, metrics: null, "query-builder": null, connections: null });
    const template = read(PAGES_DIR, "tree-govuk", "live-graph.njk");
    expect(template).toContain("{{ slots[part] or panelWords.empty }}");
  });

  it("GW140: two fillers for one slot, or a filler for a panel not one of the four, are refused in words", () => {
    expect(() => slotsOf([{ panel: "metrics", by: "a", scriptsOff: "x" }, { panel: "metrics", by: "b", scriptsOff: "y" }])).toThrow("two parts fill the metrics panel: a and b");
    expect(() => slotsOf([{ panel: "notes" as never, by: "a", scriptsOff: "x" }])).toThrow("notes is not one of the side column's four panels");
  });

  it("GW141: the side column is its own scroll box on this page, and each panel's body is too", async () => {
    const w = await world();
    const html = (await request(w.app).get(PATH).set("Cookie", w.cookie)).text;
    expect([...mainOf(html).matchAll(/class="panel-frames__body panel-frames__scroll"/g)]).toHaveLength(2);
    expect(mainOf(html)).toMatch(/class="panel-frames__side" data-panel-frame="side" role="region" aria-label="Side column"/);
  });

  it("P5a: one Arrange control for the column, worded on the column itself; no panel's header carries its own", async () => {
    const w = await world();
    const html = mainOf((await request(w.app).get(PATH).set("Cookie", w.cookie)).text);
    expect(html).toMatch(/<div class="panel-frames__side"[^>]*data-label-arrange="Arrange" data-name-arrange="Arrange the column"/);
    expect([...html.matchAll(/data-label-arrange=/g)]).toHaveLength(1);
    // Each panel's header still names its own two moves, which the one Arrange control offers.
    expect([...html.matchAll(/data-name-up="Move up the (?:inspector|analyse)"/g)]).toHaveLength(2);
  });

  it("P5b: Metrics and Query are the Analyse panel's tabs, not panels of their own; the Inspector says what to do with nothing selected", async () => {
    const w = await world();
    const html = mainOf((await request(w.app).get(PATH).set("Cookie", w.cookie)).text);
    expect(html).not.toMatch(/data-panel-slot="(?:metrics|query-builder)"/);
    const analyse = /data-panel-slot="connections"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
    expect(analyse).toContain(">Query</a>");
    expect(analyse).toContain(">Metrics</a>");
    expect(html).toContain("Select an item or a link on the graph to see it here.");
  });

  it("P5c: the module on the page's own markup makes one Arrange control; Move up and Move down act on the two drawn panels, however the store's four are ordered", async () => {
    const w = await world();
    const html = (await request(w.app).get(PATH).set("Cookie", w.cookie)).text;
    const dom = new JSDOM(`<!doctype html><body>${mainOf(html)}</body>`, { url: "https://pages.example.org/cases/graph" });
    const win = dom.window as unknown as Window & typeof globalThis;
    for (const name of ["window", "document", "navigator", "Node", "Element", "HTMLElement", "SVGElement", "KeyboardEvent", "MouseEvent", "Event", "localStorage", "getComputedStyle", "requestAnimationFrame"]) {
      vi.stubGlobal(name, name === "window" ? win : (win as unknown as Record<string, unknown>)[name]);
    }
    // The store's own order, read from this browser's storage, has the two panels not drawn between the two that are: a move of one
    // beside the other would swap with a panel not drawn, and change nothing seen.
    win.localStorage.setItem("ospreyflow.side-panel-order", JSON.stringify(["inspector", "metrics", "query-builder", "connections"]));
    vi.resetModules();
    await import("../../modules/panel-frame.js");
    const doc = win.document;
    const order = (): string[] => [...doc.querySelectorAll("[data-panel-slot]")].map((el) => el.getAttribute("data-panel-slot") ?? "");
    // 0.7.5 N1: the one Arrange is a small link on the first drawn panel's heading, worded "Arrange" and named for the column.
    const summaries = [...doc.querySelectorAll('[data-panel-frame="side"] summary')].map((el) => [el.textContent, el.getAttribute("aria-label")]);
    expect(summaries).toEqual([["Arrange", "Arrange the column"]]);
    expect(doc.querySelectorAll('[data-panel-controls="side"] details, [data-panel-controls="side"] summary')).toHaveLength(0);
    expect(doc.querySelector("[data-panel-slot] > [data-panel-header] > details.panel-frames__arrange")?.closest("[data-panel-slot]")).toBe(doc.querySelector("[data-panel-slot]"));
    const move = (name: string): HTMLButtonElement => {
      const found = [...doc.querySelectorAll<HTMLButtonElement>("details.panel-frames__arrange button")].find((b) => b.textContent === name);
      if (!found) throw new Error(`no ${name}`);
      return found;
    };
    expect([...doc.querySelectorAll("details.panel-frames__arrange button")].map((b) => b.textContent)).toEqual([
      "Move up the inspector", "Move down the inspector", "Move up the analyse", "Move down the analyse",
    ]);
    expect(move("Move up the inspector").getAttribute("aria-disabled")).toBe("true");
    expect(move("Move down the analyse").getAttribute("aria-disabled")).toBe("true");
    expect(move("Move up the analyse").getAttribute("aria-disabled")).toBe("false");
    move("Move up the analyse").click();
    expect(order()).toEqual(["connections", "inspector"]);
    expect(move("Move up the analyse").getAttribute("aria-disabled")).toBe("true");
    expect(move("Move down the inspector").getAttribute("aria-disabled")).toBe("true");
    move("Move down the analyse").click();
    expect(order()).toEqual(["inspector", "connections"]);
    // A press at an end does nothing seen, and the next press the other way still moves at once.
    move("Move down the analyse").click();
    expect(order()).toEqual(["inspector", "connections"]);
    move("Move up the analyse").click();
    expect(order()).toEqual(["connections", "inspector"]);
  });

  it("GW142: the panel frame's module is on the page, with the graph's", async () => {
    const w = await world();
    const html = (await request(w.app).get(PATH).set("Cookie", w.cookie)).text;
    expect(html).toContain('src="/assets/pages/panel-frame-ABCD1234.js"');
    expect(html).toContain('src="/assets/pages/live-graph.page-ABCD1234.js"');
  });

  it("GW143: a stored order from another build is read as the store reads it: the unknown dropped, the missing appended", () => {
    // The frame's store reads the order through the shared package's own reader (`panelOrder.ts`), which the live page's frame uses.
    expect(normaliseSidePanelOrder(["notes", "metrics", "inspector"])).toEqual(["metrics", "inspector", "query-builder", "connections"]);
    expect(normaliseSidePanelOrder("not a list")).toEqual([...SIDE_PANEL_IDS]);
    expect(read(PAGES_DIR, "modules", "panel-frame.ts")).toContain("createPanelFrameStore");
  });

  it("GW144: the frame is given nothing of the case's: the page asks the Conduit what GG2e1's page asks, and the data block holds no panel", async () => {
    const w = await world();
    const html = (await request(w.app).get(PATH).set("Cookie", w.cookie)).text;
    // GG2e1's page reads, and since GG4i3 its match strictness: the frame adds none (this fixture answers no threshold, so no case list follows).
    expect(w.conduit.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      `GET /v1/investigations/${CASE}`,
      // FC1 (C-0154 Q1): the reader's rights, R103's gate, read once and first; the graph's own list of pages uses the same answer.
      "GET /v1/me/rights",
      `GET /v1/investigations/${CASE}/resolution/threshold`,
      // Batch 8 (R50 D): the timeline's histogram, which this fixture does not answer, so nothing more of it is read.
      "POST /v1/analytics/histogram",
      // 0.7.5 group 4 (f): the working set's members, as the person sees them, for the marking strip.
      `GET /v1/investigations/${CASE}/working-set/members`,
      // R201: no items on the graph, so the reader's own top five, once, from Where to start's route.
      `GET /v1/investigations/${CASE}/explore/most-connected?limit=5&offset=0`,
      ...FRAME_READS,
      // FC2: this fixture answers the members read (no items), so what the graph draws is read, and the strip asks no clearance.
    ]);
    expect(/<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1]).not.toMatch(/panel|inspector|metrics/);
  });

  it("GW145: no style attribute; each check is red against the real page with one thing changed", async () => {
    const w = await world();
    const html = (await request(w.app).get(PATH).set("Cookie", w.cookie)).text;
    expect(frameProblems(html, INSPECTOR)).toEqual([]);
    expect(markupProblems(html)).toEqual([]);
    expect(frameProblems(html.replace(/<section class="panel-frames__slot" data-panel-slot="connections"[\s\S]*?<\/section>/, ""))).not.toEqual([]);
    expect(frameProblems(html.replace("Nothing to show here yet.", "Metrics will be here."))).not.toEqual([]);
    expect(markupProblems(html.replace('data-panel-body="inspector">', 'data-panel-body="inspector"><button>Hide</button>'))).not.toEqual([]);
    expect(markupProblems(html.replace('<div class="panel-frames__canvas">', '<div class="panel-frames__canvas" style="height: 400px">'))).not.toEqual([]);
  });
});
