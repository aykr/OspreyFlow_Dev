/**
 * R201 (the owner's, an exception to the freeze; the 5 December prototype's graph empty state): when the case's graph holds nothing, the
 * live graph's page draws, without a script, the reader's own top five from `GET …/explore/most-connected` (their name, type and link
 * count, in Where to start's own words), each with **Put on graph** for an Editor or Author, a link to Where to start for the full list,
 * and the empty sentence linking to Where to start rather than naming it.
 *
 * Put on graph is the graph page's existing POST taking one `node` with the anti-forgery token, through the search page's own add
 * (`graphSeed.ts`'s `seedPost`, called, not copied): one `POST …/working-set/add-by-ids` of exactly that node, as the person; then back
 * to the graph, which says once what happened.
 *
 * Rule 3: the five are exactly the reader's own read; no count beyond each row's own link count; an item hidden from the reader is not
 * told of. Rule 4: the read and the add run as the person; a Viewer is shown the five and offered no button; the add's refusals are the
 * search add's own.
 */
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

describe("the empty graph's top five (R201)", () => {
  it("RG1: the graph holds nothing: the reader's own top five, each by Where to start's words with Put on graph; the sentence links to Where to start; a link to the full list", async () => {
    const w = await world();
    const { d } = await open(w);
    const block = emptyOf(d);
    expect(block?.hasAttribute("hidden")).toBe(false);
    // One read, as the person, of five.
    expect(w.ranked).toEqual([`/v1/investigations/${CASE}/explore/most-connected?limit=5&offset=0`]);
    const rows = Array.from(block?.querySelectorAll("ol > li") ?? []);
    expect(rows.map((li) => words(li.querySelector("[data-part='item']")))).toEqual(RANKED.slice(0, 5).map(rowWords));
    for (const [n, li] of rows.entries()) {
      const form = li.querySelector("form");
      expect(form?.getAttribute("method")).toBe("post");
      expect(form?.getAttribute("action")).toBe(GRAPH);
      const fields = Array.from(form?.querySelectorAll("input") ?? []).map((i) => i.getAttribute("name"));
      expect(fields).toEqual(["_csrf", "node"]);
      expect((form?.querySelector("input[name='node']") as HTMLInputElement | null)?.value).toBe(RANKED[n]?.node.id);
      expect(words(form?.querySelector("button"))).toBe(`${EXPLORE_WORDS.putItemOnGraph}: ${RANKED[n]?.node.properties.name}`);
    }
    const links = Array.from(block?.querySelectorAll("a") ?? []).map((a) => [words(a), a.getAttribute("href")]);
    expect(links).toContainEqual(["Where to start", `/cases/explore?case=${CASE}#starters`]);
    expect(links).toContainEqual([EXPLORE_WORDS.fullList, `/cases/explore?case=${CASE}#top`]);
  });

  it("RG2 (rule 3): an item hidden from the reader is not told of: the next readable one comes first, and no count but each row's own", async () => {
    // The reader's own read leaves the hidden item out, as the adapter does; the page shows that read and says no total of it.
    const hidden = { node: node("n-secret", "Hidden person"), degree: 40 };
    // The case's ranking has the hidden item first; the reader's own read (the fake, as the adapter) leaves it out, and its total.
    const w = await world("editor", { most_connected: { [CASE]: [hidden, ...RANKED] }, most_connected_hidden: [hidden.node.id] });
    const { d, text } = await open(w);
    const block = emptyOf(d);
    expect(words(block?.querySelector("ol > li [data-part='item']"))).toBe(rowWords(RANKED[0] as (typeof RANKED)[number]));
    expect(text).not.toContain(hidden.node.properties.name);
    // No total of the ranking (6) and no "first 5 of" sentence: the only numbers are the rows' own link counts.
    // The items' own names are left out of the count (one is a phone number).
    const said = RANKED.reduce((text, r) => text.replaceAll(r.node.properties.name, ""), words(block));
    const numbers = (said.match(/\d+/g) ?? []).map(Number);
    expect(numbers).toEqual(RANKED.slice(0, 5).map((r) => r.degree));
  });

  it("RG3: a graph that holds items draws no top five and asks for none", async () => {
    const w = await world("editor", { members: { [CASE]: { nodes: [node("n-ryan", "Vance, Ryan")], edges: [] } } });
    const { d } = await open(w);
    expect(emptyOf(d)?.hasAttribute("hidden")).toBe(true);
    expect(emptyOf(d)?.querySelector("ol")).toBeNull();
    expect(w.ranked).toEqual([]);
  });

  it("RG4 (rule 4): a Viewer is shown the five and offered no Put on graph", async () => {
    const w = await world("viewer");
    const { d } = await open(w);
    expect(emptyOf(d)?.querySelectorAll("ol > li")).toHaveLength(5);
    expect(emptyOf(d)?.querySelector("form")).toBeNull();
  });

  it("RG5: Put on graph sends exactly that node, as the person, through the search page's add, and the graph says once what it did", async () => {
    const w = await world();
    const page = await open(w);
    const res = await request(w.app).post(GRAPH).set("Cookie", w.cookie).type("form")
      .send(new URLSearchParams({ _csrf: csrfFromPage(page.text), node: "n-handset" }).toString());
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(GRAPH);
    expect(w.adds).toEqual([{ node_ids: ["n-handset"], link_ids: [] }]);
    // The page's text, as a person reads it (the HTML escapes the apostrophe).
    const textOf = async (): Promise<string> => words(new JSDOM((await request(w.app).get(GRAPH).set("Cookie", w.cookie)).text).window.document.body);
    expect(await textOf()).toContain(EXPLORE_WORDS.putSaid);
    expect(await textOf()).not.toContain(EXPLORE_WORDS.putSaid);
  });

  it("RG6: without the page's anti-forgery token nothing is added", async () => {
    const w = await world();
    const res = await request(w.app).post(GRAPH).set("Cookie", w.cookie).type("form").send(new URLSearchParams({ node: "n-handset" }).toString());
    expect(res.status).toBe(403);
    expect(w.adds).toEqual([]);
  });

  it("RG7: a post that is not the form's (another field, or an empty node) is the 404 page and nothing is asked", async () => {
    const w = await world();
    const page = await open(w);
    const csrf = csrfFromPage(page.text);
    const posts: Record<string, string>[] = [{ _csrf: csrf, node: "n-handset", extra: "x" }, { _csrf: csrf, node: "" }];
    for (const fields of posts) {
      const res = await request(w.app).post(GRAPH).set("Cookie", w.cookie).type("form").send(new URLSearchParams(fields).toString());
      expect(res.status).toBe(404);
    }
    expect(w.adds).toEqual([]);
  });

  it("RG8 (rule 4): the add's refusal is the search add's own: a Viewer's post is told the Editor level is needed, and nothing is added", async () => {
    const w = await world("viewer");
    const page = await open(w);
    const res = await request(w.app).post(GRAPH).set("Cookie", w.cookie).type("form")
      .send(new URLSearchParams({ _csrf: csrfFromPage(page.text), node: "n-handset" }).toString());
    expect(res.status).toBe(403);
    expect(res.text).toContain("You need the Editor level on this case to change its graph.");
    expect(w.adds).toEqual([]);
  });

  // The review of 246b75b2a, S4: the graph route for a reader without the right to investigate, and a forged post of a hidden id.
  it("RG9 (rules 3 and 4; R151): a reader without the right to investigate is shown no five and no button, and their ranking is never read", async () => {
    const w = await world("editor", {}, []);
    const res = await request(w.app).get(GRAPH).set("Cookie", w.cookie);
    // R151: the case's own 404 page, the same as a case they cannot see.
    expect(res.status).toBe(404);
    const d = new JSDOM(res.text).window.document;
    expect(emptyOf(d)).toBeNull();
    expect(d.querySelector(`form[action='${GRAPH}']`)).toBeNull();
    expect(res.text).not.toContain(EXPLORE_WORDS.putItemOnGraph);
    for (const r of RANKED) expect(res.text).not.toContain(r.node.properties.name);
    expect(w.ranked).toEqual([]);
  });

  it("RG10 (rule 4): that reader's forged Put on graph is told the right to investigate is needed, and nothing is added", async () => {
    const w = await world("editor", {}, []);
    // The anti-forgery token from the page they are shown (the 404 page's own Sign out form): a forger has one.
    const shown = await request(w.app).get(GRAPH).set("Cookie", w.cookie);
    const res = await request(w.app).post(GRAPH).set("Cookie", w.cookie).type("form")
      .send(new URLSearchParams({ _csrf: csrfFromPage(shown.text), node: "n-handset" }).toString());
    expect(res.status).toBe(403);
    expect(words(new JSDOM(res.text).window.document.body)).toContain("You need the right to investigate");
    expect(w.adds).toEqual([]);
  });

  it("RG11 (rule 3): a forged Put on graph of an item hidden from the reader is said in the same words as one of an item that is not there", async () => {
    const hidden = { node: node("n-secret", "Hidden person"), degree: 40 };
    const w = await world("editor", { most_connected: { [CASE]: [hidden, ...RANKED] }, most_connected_hidden: [hidden.node.id] });
    const csrf = csrfFromPage((await open(w)).text);
    const told: { status: number; location: string | undefined; said: string }[] = [];
    for (const id of [hidden.node.id, "n-not-there"]) {
      const res = await request(w.app).post(GRAPH).set("Cookie", w.cookie).type("form").send(new URLSearchParams({ _csrf: csrf, node: id }).toString());
      const page = await request(w.app).get(GRAPH).set("Cookie", w.cookie);
      const said = words(new JSDOM(page.text).window.document.querySelector("[role='status']"));
      told.push({ status: res.status, location: res.headers["location"], said });
      expect(page.text).not.toContain(hidden.node.properties.name);
    }
    expect(told[0]).toEqual(told[1]);
    expect(told[0]?.said).toContain(EXPLORE_WORDS.putNotSaid);
    // Both were sent as asked; the Conduit counted each as not shown, and named neither.
    expect(w.adds).toEqual([{ node_ids: [hidden.node.id], link_ids: [] }, { node_ids: ["n-not-there"], link_ids: [] }]);
  });
});
