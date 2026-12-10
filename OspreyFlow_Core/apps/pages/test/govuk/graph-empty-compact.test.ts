/**
 * P4 of the 0.7.5 patterns (the owner's 7b and R225): the empty graph's top five is the prototype's compact list, inside the canvas
 * (the stage), never outside it; its zoom controls have a corner of their own. What the server draws is held here; where the browser puts
 * it is `graph-zoom-clear.spec.ts` (owed: no zoom control's box meets any other visible content's, at 1440, 1024 and 390).
 *
 * Which test fails if the invariant is broken (rules 12 and 15):
 *  - the list drawn outside the stage (the canvas), so past it onto the timeline                               -> CP1
 *  - a row that is not one line (item words then a small Put on graph), or Put on graph before the words      -> CP2
 *  - the list's box centred, uncapped or unscrolled, or the zoom a column that is not in its own reserved corner -> CP3
 *  - the zoom controls without their labels, or out of the keyboard's order (empty state, zoom, legend, canvas) -> CP4
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { EXPLORE_WORDS } from "../../server/views/exploreWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduit, CasesConduitOptions, Reader } from "./casesConduit.js";

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const GRAPH = `/cases/graph?case=${CASE}`;
const CASES = [
  { id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } },
] as Case[];
const handling = { classification: "OFFICIAL", handling_code: null, caveats: [] };
const node = (id: string, name: string, type = "Person") => ({ id, type, properties: { name }, handling, datasets: ["ds-a"] });
/** The reader's own ranking, most connected first: six readable items. */
const RANKED = [
  { node: node("n-ryan", "Vance, Ryan"), degree: 14 },
  { node: node("n-handset", "Seized handset", "Device"), degree: 11 },
  { node: node("n-callum", "Vance, Callum"), degree: 9 },
  { node: node("n-phone", "07700 900418", "Endpoint"), degree: 7 },
  { node: node("n-kestrel", "Kestrel Holdings", "Organisation"), degree: 5 },
  { node: node("n-quay", "Quay office", "Location"), degree: 3 },
];
const rowWords = (r: (typeof RANKED)[number]): string => EXPLORE_WORDS.nodeRow(r.node.properties.name, r.node.type, r.degree);

const conduits: CasesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  cookie: string;
  adds: unknown[];
  ranked: string[];
}

async function world(level: "viewer" | "editor" = "editor", more: Partial<CasesConduitOptions> = {}, rights: string[] = ["investigate"]): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights, levels: { [CASE]: level } };
  const adds: unknown[] = [];
  const ranked: string[] = [];
  const conduit = await casesConduit(
    byRole({ readers: [reader], cases: CASES, most_connected: { [CASE]: RANKED }, most_connected_calls: ranked, add_calls: adds, ...more }),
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
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  return { app, cookie, adds, ranked };
}

const open = async (w: World): Promise<{ text: string; d: Document }> => {
  const res = await request(w.app).get(GRAPH).set("Cookie", w.cookie);
  expect(res.status).toBe(200);
  return { text: res.text, d: new JSDOM(res.text).window.document };
};
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const emptyOf = (d: Document): Element | null => d.getElementById("live-graph-empty");


describe("the empty graph's compact list (P4, R223 7b)", () => {
  it("CP1: with scripts off the list is where it was, outside the canvas region that needs a script (R201); the module takes it into the stage (`graph-empty-adopt.test.ts`)", async () => {
    const { d } = await open(await world());
    const empty = emptyOf(d);
    expect(empty?.closest("#live-graph"), "outside the hidden canvas region").toBeNull();
    expect(empty?.hasAttribute("hidden")).toBe(false);
  });

  it("CP2: each row is one line, the words then a small secondary Put on graph at its end; the way to the full list is a link under the list", async () => {
    const { d } = await open(await world());
    const empty = emptyOf(d);
    const rows = Array.from(empty?.querySelectorAll("ol > li") ?? []);
    expect(rows).toHaveLength(5);
    for (const li of rows) {
      expect(Array.from(li.children).map((c) => c.tagName.toLowerCase() + (c.getAttribute("data-part") === "item" ? "[item]" : ""))).toEqual(["span[item]", "form"]);
      expect(li.querySelector("button")?.className).toContain("govuk-button--secondary");
    }
    const list = empty?.querySelector("ol");
    const full = Array.from(empty?.querySelectorAll("a") ?? []).find((a) => words(a) === EXPLORE_WORDS.fullList);
    expect(full, "See them all link").toBeDefined();
    // Under the list: after it in the document.
    expect(((list as Node).compareDocumentPosition(full as Node) & 4) === 4).toBe(true);
  });

  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "packages", "themes", "govuk", "plain.css"), "utf8");
  const rule = (selector: string): string => {
    const found = css.split("\n").join(" ").match(new RegExp(`(?:^|\\}|\\*\\/)\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`));
    return found?.[1] ?? "";
  };

  it("CP3: the list is at the canvas's top left, capped to the canvas less the zoom's corner, with its own scroll; the zoom is a row in its own reserved corner", () => {
    const list = rule(".govuk-template .live-graph__stage > .live-graph__empty");
    expect(rule(".govuk-template .live-graph__empty"), "not centred").not.toMatch(/translate\(-50%/);
    expect(list).toMatch(/top:\s*var\(--sp-16\)/);
    expect(list).toMatch(/max-height:\s*calc\(100% - [^;]*--zoom-reserve/);
    expect(list).toMatch(/overflow-y:\s*auto/);
    expect(rule(".govuk-template .live-graph__empty")).toMatch(/text-align:\s*left/);
    const zoom = rule(".govuk-template .live-graph__zoom");
    expect(zoom).toMatch(/flex-direction:\s*row/);
    expect(zoom).toMatch(/bottom:\s*var\(--sp-8\)/);
    expect(rule(".govuk-template .live-graph__stage")).toMatch(/--zoom-reserve:/);
  });

  it("CP4: the zoom keeps its three labelled buttons, in the stage before the legend and the canvas", async () => {
    const { d } = await open(await world());
    const stage = d.querySelector(".live-graph__stage");
    const order = Array.from(stage?.children ?? []).map((c) => c.id || c.className.split(" ")[0]);
    expect(order.slice(0, 2)).toEqual(["live-graph__zoom", "live-graph-legend"]);
    expect(Array.from(stage?.querySelectorAll(".live-graph__zoom button") ?? []).map((b) => words(b))).toEqual(["Zoom in", "Zoom out", "Fit to view"]);
    expect(stage?.querySelector(".live-graph__zoom")?.getAttribute("aria-label")).toBe("Zoom");
  });
});
