/**
 * Add many to the case's graph from a pasted list, scripts off (slice GG2f2; ADR-128 decision 1; FUNCTIONS row `working-set-add`;
 * scenario GW, written first). The server half runs on the real service for the GOV.UK tree against the cases page's fixture with
 * `add-by-identifiers` answered in front of it (`batchConduit.ts`, which refuses as the route does).
 */
import { countSentence } from "@ospreyflow/glass-shared";
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADD_WORDS, piecesOf } from "../../server/views/batchWords.js";
import { testClock } from "../support/clock.js";
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { batchConduit } from "./batchConduit.js";
import type { BatchWorld, Level, Recorded } from "./batchConduit.js";
import type { Case } from "./casesConduit.js";

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const PATH = "/cases/graph/add";
const NOWHERE = "/nothing-is-served-here";
const FORM = `${PATH}?case=${CASE}`;
const CASES: Case[] = [{ id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } }] as Case[];

type Fixture = Awaited<ReturnType<typeof batchConduit>>;
const fixtures: Fixture[] = [];
afterEach(async () => {
  while (fixtures.length > 0) await fixtures.pop()?.stop();
});

interface World {
  app: Express;
  fixture: Fixture;
  world: BatchWorld;
  cookie: string;
  csrf: string;
}

async function worldOf(options: { level?: Level; world?: Partial<BatchWorld> } = {}): Promise<World> {
  const token = bearer();
  const level = options.level ?? "editor";
  const world: BatchWorld = { jobs: [], ...options.world };
  const fixture = await batchConduit({
    caseId: CASE,
    readers: [{ token, level }],
    world,
    cases: { readers: [{ token, unit: UNIT, rights: ["investigate"], levels: { [CASE]: level } }], cases: CASES },
  });
  fixtures.push(fixture);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: fixture.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const signed = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(signed);
  const home = await request(app).get("/").set("Cookie", cookie);
  fixture.calls.splice(0);
  fixture.cases.calls.splice(0);
  return { app, fixture, world, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
function postAs(w: World, path: string, pairs: [string, string][], token = true) {
  const all: [string, string][] = token ? [["_csrf", w.csrf], ...pairs] : pairs;
  return request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams(all).toString());
}
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const adds = (calls: Recorded[]): unknown[] => calls.filter((c) => c.path.endsWith("/add-by-identifiers")).map((c) => c.body);
/** Forty synthetic identifiers, one to a line. */
const FORTY = Array.from({ length: 40 }, (_, i) => `07700900${String(100 + i)}`).join("\n");

describe("add many from a list", () => {
  it("GW54: the form: the case read through its gate once, a text box, the links box off, Count them; nothing else asked", async () => {
    const w = await worldOf();
    const res = await getAs(w, FORM);
    expect(res.status).toBe(200);
    expect(mainText(res.text)).toContain("Add many to the graph: Harbour watch");
    expect(res.text).toContain('<textarea class="govuk-textarea" id="add-identifiers" name="identifiers"');
    expect(res.text).toMatch(/<input type="checkbox" id="add-with-links" name="with_links" value="yes">/);
    expect(w.fixture.cases.calls.map((c) => `${c.method} ${c.url}`)).toEqual([`GET /v1/investigations/${CASE}`, ...CASE_FRAME_READS]);
    expect(w.fixture.calls).toEqual([]);
  });

  it("GW55: forty-one lines pasted and counted: one call with confirm false, the counts the route's, in countSentence's words exactly", async () => {
    const w = await worldOf({ world: { counts: { found: 38, repeated: 1 } } });
    // The last line holds two identifiers the route splits at its space: the page's own split would count 41, the route reads 42.
    const pasted = `${FORTY}\nx1 x2`;
    const counted = await postAs(w, FORM, [["step", "count"], ["identifiers", pasted]]);
    expect(counted.status).toBe(303);
    expect(counted.headers["location"]).toBe(`${PATH}?case=${CASE}&counted=1`);
    expect(adds(w.fixture.calls)).toEqual([{ identifiers: [pasted], confirm: false, with_links: false }]);
    const page = await getAs(w, counted.headers["location"] as string);
    const said = countSentence({ read: 42, found: 38, matched_nothing: 4, repeated: 1, undecided: 0, records: 38 });
    expect(said).toBe("42 identifiers read. 38 found. 4 matched nothing you can see. 1 repeated.");
    expect(mainText(page.text)).toContain(said);
    expect(mainText(page.text)).toContain("Add 38 to the graph");
  });

  it("G4 GRAPH: the form names the four kinds it reads, and that a name is not one (the preview's 'finds nothing for names or ids')", async () => {
    const w = await worldOf();
    const said = mainText((await getAs(w, FORM)).text);
    expect(said).toContain("Paste prison numbers, National Insurance numbers, phone numbers or account references");
    expect(said).toContain("A name or a record id finds nothing here: to add a person by name, search this case.");
  });

  it("G4 GRAPH: text that is none of the four kinds is said apart from a miss, in countSentence's words exactly", async () => {
    // The Conduit's own reading of these five: the two words of a name are unread; the record id has an account reference's shape.
    const w = await worldOf({ world: { counts: { found: 1, unread: 2 } } });
    const counted = await postAs(w, FORM, [["step", "count"], ["identifiers", "Vance\nCallum\n01M8TNJ6KGZ666J2C3PDDZBX9X\nZ9999ZZ\nZ1234ZZ"]]);
    const page = await getAs(w, counted.headers["location"] as string);
    const said = countSentence({ read: 5, found: 1, matched_nothing: 4, repeated: 0, undecided: 0, records: 1, unread: 2 });
    expect(said).toBe(
      "5 identifiers read. 1 found. 4 matched nothing you can see. 2 of those are not a prison number, National Insurance number, phone number or account reference, so they were not looked up. 0 repeated.",
    );
    expect(mainText(page.text)).toContain(said);
  });

  it("GW56: then Add: one call with confirm true carrying the session's copy exactly; no identifier anywhere in the HTML; 303 to the live page", async () => {
    const w = await worldOf({ world: { counts: { found: 40 } } });
    await postAs(w, FORM, [["step", "count"], ["identifiers", FORTY], ["with_links", "yes"]]);
    const page = await getAs(w, `${PATH}?case=${CASE}&counted=1`);
    for (const line of FORTY.split("\n")) expect(page.text).not.toContain(line);
    expect(page.text).not.toContain("07700");
    w.fixture.calls.splice(0);
    const added = await postAs(w, FORM, [["step", "add"]]);
    expect(added.status).toBe(303);
    expect(added.headers["location"]).toBe(`/cases/graph?case=${CASE}`);
    expect(adds(w.fixture.calls)).toEqual([{ identifiers: [FORTY], confirm: true, with_links: true }]);
    // Dropped after the add: a second add has nothing to send.
    expect((await postAs(w, FORM, [["step", "add"]])).status).toBe(404);
  });

  it("GW57: the page's own count splits as the route first splits, so more than 5,000 is refused with the figure and never cut", () => {
    expect(piecesOf(Array.from({ length: 5001 }, () => "x").join("\n"))).toHaveLength(5001);
    expect(piecesOf(' "a1" , b2\r\n\n,c3 d3,')).toEqual(["a1", "b2", "c3 d3"]);
    expect(ADD_WORDS.tooMany(5001)).toBe("You pasted 5,001 identifiers; at most 5,000 can be added at once. Nothing was added.");
  });

  it("GW57: 5,001 short identifiers reach the page's own check and are refused in words with the figure, with no call and nothing kept", async () => {
    const w = await worldOf();
    // 5,001 one-letter identifiers, one to a line, are 20 kB once the form encodes them: within `app.ts`'s 32 kB form reader.
    const res = await postAs(w, FORM, [["step", "count"], ["identifiers", Array.from({ length: 5001 }, () => "x").join("\n")]]);
    expect(res.status).toBe(422);
    expect(mainText(res.text)).toContain("You pasted 5,001 identifiers; at most 5,000 can be added at once. Nothing was added.");
    expect(w.fixture.calls).toEqual([]);
    expect((await postAs(w, FORM, [["step", "add"]])).status).toBe(404);
  });

  it("GW57: a longer paste is still refused by the page's 32 kB form reader first (413), and nothing is sent or kept (the owner's question in the slice's report)", async () => {
    const w = await worldOf();
    // The same 5,001 at twelve letters each are 75 kB: past the form reader, so the page's own words are never reached.
    const res = await postAs(w, FORM, [["step", "count"], ["identifiers", Array.from({ length: 5001 }, () => "x".repeat(12)).join("\n")]]);
    expect(res.status).toBe(413);
    expect(w.fixture.calls).toEqual([]);
    expect((await postAs(w, FORM, [["step", "add"]])).status).toBe(404);
  });

  it("GW57: the route's own 413 (a list the page split as fewer) is said the same way, with the route's figure", async () => {
    const w = await worldOf();
    // One piece at the commas and line breaks, 5,200 once the route splits it at its spaces.
    const spaced = Array.from({ length: 5200 }, () => "b").join(" ");
    const res = await postAs(w, FORM, [["step", "count"], ["identifiers", spaced]]);
    expect(res.status).toBe(422);
    expect(mainText(res.text)).toContain("You pasted 5,200 identifiers; at most 5,000 can be added at once. Nothing was added.");
    expect((await postAs(w, FORM, [["step", "add"]])).status).toBe(404);
  });

  it("GW58: a refusal page's heading is a whole title, never one that ends at its colon (GRAPH1 review)", async () => {
    const w = await worldOf({ world: { counts: { found: 40 }, addCap: { cap: 50000, wouldBe: 50038 } } });
    await postAs(w, FORM, [["step", "count"], ["identifiers", FORTY]]);
    const capped = await postAs(w, FORM, [["step", "add"]]);
    const tooMany = await postAs(w, FORM, [["step", "count"], ["identifiers", Array.from({ length: 5200 }, () => "b").join(" ")]]);
    for (const res of [capped, tooMany]) {
      const heading = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(res.text)?.[1]?.trim();
      expect(heading).toBe("Add many to the graph");
      expect(/<title>([\s\S]*?)<\/title>/.exec(res.text)?.[1]).not.toMatch(/:\s*·/);
    }
  });

  it("GW58: the add past the cap: the canvas's refusal in its words, no smaller view offered (R146), nothing added and the copy dropped", async () => {
    const w = await worldOf({ world: { counts: { found: 40 }, addCap: { cap: 50000, wouldBe: 50038 } } });
    await postAs(w, FORM, [["step", "count"], ["identifiers", FORTY]]);
    const res = await postAs(w, FORM, [["step", "add"]]);
    expect(res.status).toBe(409);
    const text = mainText(res.text);
    expect(text).toContain("Too many for the canvas: 50,038 nodes against a limit of 50,000.");
    expect(text).toContain("Nothing has been added.");
    expect(res.text).not.toContain("#saved-views");
    expect(res.text).not.toContain("Save a smaller view");
    expect((await postAs(w, FORM, [["step", "add"]])).status).toBe(404);
  });

  it("GW59: a Viewer's count is the route's 403 in the page's words; a case the reader may not open is the 404 page byte for byte", async () => {
    const w = await worldOf({ level: "viewer" });
    const res = await postAs(w, FORM, [["step", "count"], ["identifiers", "a1"]]);
    expect(res.status).toBe(403);
    expect(mainText(res.text)).toContain(ADD_WORDS.editorNeeded);
    const nowhere = withoutNonce((await getAs(w, NOWHERE)).text);
    for (const path of [`${PATH}?case=c-other`, `${PATH}?case=..`, PATH]) {
      const page = await getAs(w, path);
      expect(page.status, path).toBe(404);
      expect(withoutNonce(page.text), path).toBe(nowhere);
    }
  });

  it("GW59: no anti-forgery token: refused, nothing sent", async () => {
    const w = await worldOf();
    const res = await postAs(w, FORM, [["step", "count"], ["identifiers", "a1"]], false);
    expect(res.status).toBe(403);
    expect(w.fixture.calls).toEqual([]);
  });
});
