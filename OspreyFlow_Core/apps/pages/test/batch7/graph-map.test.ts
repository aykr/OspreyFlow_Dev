/**
 * The Graph | Map switch and the map's "the graph now" mode (the owner's ruling R68, 4 December 2026, option (b); the plan,
 * `2026-12-04_0721_R68-graph-map-switch-plan.md`), and "Play on the map" from the graph (R32, R62). Through the kit, against recorded
 * Conduit answers of the shape the routes send (`support/graphMapWorld.ts`).
 *
 * Which test fails if it is broken (rule 12):
 *  - `graph=now` not reading the working set's members (or reading a view), its places not drawn, its items not all listed, an id
 *    in the page                                                                                                         -> GM1
 *  - a form of the page dropping `graph=now` (so the next page is a view's, or the 404), or keeping a `view`              -> GM2
 *  - a reader without `investigate` refused the page, shown an empty map as if nothing had a place, or not told the right -> GM3
 *  - a refusal of the case or of the members read told apart from a path nothing serves, a malformed `graph` accepted,
 *    a 401 not "sign in again", a failure drawn as an empty graph (rule 2)                                               -> GM4
 *  - the switch missing under the title of either page, not plain links, the wrong one marked as the page, the case bar lost -> GM5, GM6
 *  - Graph -> Map -> Graph not walkable with scripts off                                                                  -> GM6
 *  - "Play on the map" missing from an item's card with scripts off, or not choosing the subject on the graph's map      -> GM7
 *  - the members read's refusal of a view past the cap (a 409 `limit_exceeded`, ADR-124 decision 2) said as "could not be read",
 *    or as an empty or part graph, not in the cap's own words with its three options (rule 2; the review's M1b)        -> GM8
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { SAVED_VIEW_WORDS } from "../../server/views/savedViewWords.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer, Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { switchReads } from "../support/analyticsSeam.js";
import { CASE, CASE_NAME, GRAPH_MAP, MEMBERS, forCase, graphMapWorld, graphMapWorldNoInvestigate, withGraphNow } from "./support/graphMapWorld.js";
import { mapWorld } from "./support/mapWorld.js";
/** A saved view's map, as batch 6 addressed it: the page of a path nothing serves since C-0154, Q3 (GM9). */
const VIEW_MAP = `/cases/map?case=k-depots&view=k-twelve`;
import { csrfFromPage, request } from "../support/http.js";
import { VAN, trailWorld } from "./support/trailWorld.js";

afterEach(async () => {
  switchReads({});
  await closeAll();
});

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const mainText = (html: string): string => words(doc(html).querySelector("main"));
const answering = (rec: Recording, ...extra: Answer[]): Recording => ({ ...rec, answers: [...rec.answers.filter((a) => !extra.some((e) => e.request === a.request)), ...extra] });
const DEPOTS = Array.from({ length: 12 }, (_, i) => `Depot ${String.fromCharCode(65 + i)}`);
/** The depots' view holds two more items with no place of their own (`map-depots-heat`). */
const UNPLACED = ["Night driver", "Order 2042"];

/** The switch: the nav straight after the page's h1, its two links' words, addresses and which is marked as the page. */
/** The Graph | Map switch (R68), which the case's views' tabs are since FE2 (`views/case-tabs.njk`): Graph and Map, each its address, the
 * page the person is on said and not linked (`href` null, `current` "page"). */
function switchOf(html: string): { label: string; links: { text: string; href: string | null; current: string | null }[] } | undefined {
  const d = doc(html);
  const nav = d.querySelector("main nav[aria-label='Views of this case']");
  if (!nav) return undefined;
  return {
    label: nav.getAttribute("aria-label") ?? "",
    links: Array.from(nav.querySelectorAll("li"))
      .filter((li) => ["Graph", "Map"].includes(words(li)))
      .map((li) => ({ text: words(li), href: li.querySelector("a")?.getAttribute("href") ?? null, current: li.querySelector("[aria-current]")?.getAttribute("aria-current") ?? null })),
  };
}

describe("the map's \"the graph now\" mode (R68)", () => {
  it("GM1: reads the case and its working set's members, draws their places and lists every item, with no id in the page", async () => {
    const page = await openPage(GRAPH_MAP, { recording: graphMapWorld() });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(page.calls).toContain(MEMBERS);
    expect(page.calls).toContain(`GET /v1/investigations/${CASE}`);
    expect(page.calls.some((c) => c.includes("/views/"))).toBe(false);
    const d = doc(page.html);
    // PV-MAP item 5 (the owner's look at 17:08 on 6 December 2026): the case's heading and its tabs only, no second heading for the
    // map; the map's own name stays the page's title.
    expect(words(d.querySelector("title"))).toContain(CASE_NAME);
    for (const h of Array.from(d.querySelectorAll("main h2"))) expect(words(h)).not.toContain(CASE_NAME);
    // The places, as a view's map draws them.
    const places = Array.from(d.querySelectorAll("#case-map-places tbody tr th")).map(words);
    expect(places).toEqual(expect.arrayContaining(DEPOTS));
    // Every item on the graph now, placed or not, by name.
    const items = Array.from(d.querySelectorAll("#case-map-items tbody tr th")).map(words);
    expect(items.sort()).toEqual([...DEPOTS, ...UNPLACED].sort());
    for (const id of ["k-depot-0", "k-person-1", "k-order-1", "k-g-0"]) expect(page.html).not.toContain(id);
  }, 30_000);

  it("GM2: every form of the page keeps `graph=now` and no view, so its answer is the graph's map again", async () => {
    const page = await openPage(GRAPH_MAP, { recording: graphMapWorld() });
    const d = doc(page.html);
    const forms = Array.from(d.querySelectorAll<HTMLFormElement>("main form[action='/cases/map']"));
    expect(forms.length).toBeGreaterThanOrEqual(2);
    for (const form of forms) {
      expect(form.querySelector("input[name='graph']")?.getAttribute("value"), form.id).toBe("now");
      expect(form.querySelector("input[name='view']"), form.id).toBeNull();
    }
    const drawn = await submit(page, { button: "Draw boundary" }, { boundary: "51.42 -1.17\n51.44 -1.17\n51.44 -1.13\n51.42 -1.13" });
    expect(drawn.status).toBe(200);
    expect(drawn.url.startsWith(`${GRAPH_MAP}&boundary=`)).toBe(true);
    expect(drawn.calls).toContain(MEMBERS);
  }, 30_000);

  it("GM3: a reader without `investigate` is told in words the right the graph's map needs, with the way Home and no items (R103)", async () => {
    // R68 showed this reader the graph's items with no places. Since R103 (ADR-112 Amendment 10) the working set's members read asks
    // `investigate` too, so there are no items to show: the page is the right page, as the map's choice of a view is (the G4 map fix).
    const page = await openPage(GRAPH_MAP, { recording: graphMapWorldNoInvestigate() });
    expect(page.status).toBe(403);
    await checkPage(page);
    const d = doc(page.html);
    expect(mainText(page.html)).toContain("You need the right “Investigate” to open the case's map.");
    expect(mainText(page.html)).toMatch(/ask an administrator/i);
    expect(d.querySelector("#case-map-items")).toBeNull();
    expect(d.querySelector("#case-map-places")).toBeNull();
    const hrefs = Array.from(d.querySelectorAll("main a")).map((a) => a.getAttribute("href") ?? "");
    expect(hrefs).toContain("/");
    expect(hrefs.filter((href) => href.startsWith("/cases"))).toEqual([]);
    expect(page.text).not.toMatch(/page not found/i);
  }, 30_000);

  it("GM4: refusals are the page of a path nothing serves; a failure is could not be read; a malformed `graph` is the 404", async () => {
    const unknown = await openPage("/nothing-is-served-here", { recording: graphMapWorld() });
    const same = (text: string): string => text.replace(/\s+/g, " ");
    for (const refusal of [
      answering(graphMapWorld(), { request: MEMBERS, status: 404, body: { detail: { error: "investigation_not_found" } } }),
      answering(graphMapWorld(), { request: `GET /v1/investigations/${CASE}`, status: 404, body: { detail: { error: "investigation_not_found" } } }),
    ]) {
      const page = await openPage(GRAPH_MAP, { recording: refusal });
      expect(page.status).toBe(404);
      expect(same(page.text)).toBe(same(unknown.text));
    }
    const ended = await openPage(GRAPH_MAP, { recording: answering(graphMapWorld(), { request: MEMBERS, status: 401, body: { detail: "Not authenticated" } }) });
    expect(ended.status).toBe(401);
    for (const failure of [{ status: 500, body: {} }, { status: 200, body: { nodes: "many" } }, { status: 200, body: { nodes: [], edges: [], hidden: 2 } }]) {
      const page = await openPage(GRAPH_MAP, { recording: answering(graphMapWorld(), { request: MEMBERS, ...failure }) });
      expect(page.status, JSON.stringify(failure)).toBe(502);
      expect(doc(page.html).querySelector("#case-map-items")).toBeNull();
    }
    for (const path of [`/cases/map?case=${CASE}&graph=later`, `/cases/map?case=${CASE}&graph=now&graph=now`, `/cases/map?case=${CASE}&graph=now&view=k-twelve`, `/cases/map?case=${CASE}&graph=`]) {
      const page = await openPage(path, { recording: graphMapWorld() });
      expect(page.status, path).toBe(404);
      expect(same(page.text)).toBe(same(unknown.text));
    }
  }, 30_000);
});

describe("the graph's map past the cap (the review's M1b)", () => {
  it("GM8: the members read's 409 is the too-large page: the reader's own figures, the cap and the three options in words, no map and no items", async () => {
    const overCap = { error: "limit_exceeded", cap_kind: "nodes", cap: 2, would_be: 3, options: ["save_as_view", "filter", "promote_to_batch"] };
    const page = await openPage(GRAPH_MAP, { recording: answering(graphMapWorld(), { request: MEMBERS, status: 409, body: overCap }) });
    expect(page.status).toBe(409);
    await checkPage(page);
    const d = doc(page.html);
    expect(words(d.querySelector("main h1"))).toBe("This case's graph is too large to show on a map");
    expect(page.text).toContain(SAVED_VIEW_WORDS.tooLarge(3, "nodes", 2));
    for (const option of Object.values(SAVED_VIEW_WORDS.optionWords)) expect(page.text).toContain(option);
    expect(d.querySelector("#case-map-items")).toBeNull();
    expect(d.querySelector("#case-map")).toBeNull();
    // Nothing past the members read is asked: no places, no heat, no search.
    expect(page.calls.some((c) => c.includes("/analytics/"))).toBe(false);
  }, 30_000);
});

describe("the Graph | Map switch (R68)", () => {
  it("GM5: the case's views' tabs are the switch (FE2): on the map, Graph a link and Map the page; a view's map is not a page (C-0154); the case bar kept", async () => {
    const now = await openPage(GRAPH_MAP, { recording: graphMapWorld() });
    expect(switchOf(now.html)).toEqual({
      label: "Views of this case",
      links: [
        { text: "Graph", href: `/cases/graph?case=${CASE}`, current: null },
        { text: "Map", href: null, current: "page" },
      ],
    });
    expect(doc(now.html).querySelector("[data-case-bar]")).not.toBeNull();
    // A saved view's map is no longer a page (C-0154, Q3; GM9).
    expect((await openPage(VIEW_MAP, { recording: graphMapWorld() })).status).toBe(404);
  }, 30_000);

  it("GM6: on the graph, Graph the page and Map the graph's map (R68); Graph -> Map -> Graph with scripts off", async () => {
    const both = { answers: [...recording("graph").answers, ...forCase(graphMapWorld(), "c-harbour").answers] } as Recording;
    const graph = await openPage("/cases/graph?case=c-harbour", { recording: both });
    expect(graph.status).toBe(200);
    expect(switchOf(graph.html)).toEqual({
      label: "Views of this case",
      links: [
        { text: "Graph", href: null, current: "page" },
        { text: "Map", href: "/cases/map?case=c-harbour&graph=now", current: null },
      ],
    });
    expect(doc(graph.html).querySelector("[data-case-bar]")).not.toBeNull();
    const map = await follow(graph, "Map");
    expect(map.url).toBe("/cases/map?case=c-harbour&graph=now");
    expect(map.status).toBe(200);
    expect(map.calls).toContain("GET /v1/investigations/c-harbour/working-set/members");
    const back = await follow(map, "Graph");
    expect(back.url).toBe("/cases/graph?case=c-harbour");
    expect(back.status).toBe(200);
  }, 30_000);
});

describe("Play on the map from the graph's item card (R32, R62)", () => {
  it("GM7: an item's card, with scripts off, links to the graph's map with the item to play, which chooses it there", async () => {
    const card = await openPage("/cases/graph?case=c-harbour&node=b7-v-van", { recording: "graph" });
    expect(card.status).toBe(200);
    const play = Array.from(doc(card.html).querySelectorAll("a")).find((a) => words(a) === "Play on the map");
    expect(play?.getAttribute("href")).toBe("/cases/map?case=c-harbour&graph=now&play=b7-v-van");
    // On the graph's map, the subject is chosen by its index, and the id stops on the server (MP32).
    switchReads({ trail: false });
    const map = await openPage(`${GRAPH_MAP}&play=${VAN.id as string}`, { recording: withGraphNow(trailWorld()) });
    expect(map.status).toBe(200);
    const ticked = Array.from(doc(map.html).querySelectorAll<HTMLInputElement>('#case-map-trail input[name="trail"]')).filter((b) => b.hasAttribute("checked"));
    // The members come sorted by id, so the subject's index is the graph's order, not the view's: one ticked, the van's.
    expect(ticked).toHaveLength(1);
    expect(words(doc(map.html).querySelector(`label[for="${ticked[0]?.id ?? ""}"]`))).toContain("ZZ26 VXA");
    expect(mainText(map.html)).toContain("ZZ26 VXA");
    expect(map.html).not.toContain(VAN.id as string);
    // The trail's form keeps the graph's map too.
    const form = doc(map.html).querySelector("#case-map-trail form");
    expect(form?.querySelector("input[name='graph']")?.getAttribute("value")).toBe("now");
    expect(form?.querySelector("input[name='view']")).toBeNull();
  }, 30_000);
});

// ------------------------------------------------------------------------------------------------ Q3 (C-0154, Q3 (a)): the case's own map only

describe("the case map is the case's own map only (FC1; the conductor's ruling C-0154, Q3 (a))", () => {
  /** Calls a page made to the case's routes (the frame's own two reads are the frame's). */
  const caseCalls = (calls: string[]): string[] => calls.filter((c) => c.includes("/v1/investigations"));

  it("GM9 (MP110): a saved view's map (`view=`) is the page of a path nothing serves, with or without the graph's fields, and nothing is asked", async () => {
    const unknown = await openPage("/nothing-is-served-here", { recording: graphMapWorld() });
    const same = (text: string): string => text.replace(/\s+/g, " ");
    for (const path of [VIEW_MAP, `${VIEW_MAP}&from=2026-01-01&to=2026-02-01`, `/cases/map?case=${CASE}&view=k-twelve&play=b7-v-van`, `/cases/map/near?case=${CASE}&view=k-twelve`]) {
      const page = await openPage(path, { recording: graphMapWorld() });
      expect(page.status, path).toBe(404);
      expect(same(page.text), path).toBe(same(unknown.text));
      expect(caseCalls(page.calls), path).toEqual([]);
    }
  }, 30_000);

  it("GM10 (MP111): the case alone, and with `play`, is a 303 to the case's own map, and nothing is asked", async () => {
    const alone = await openPage(`/cases/map?case=${CASE}`, { recording: graphMapWorld() });
    expect(alone.status).toBe(303);
    expect(alone.res.headers["location"]).toBe(GRAPH_MAP);
    expect(caseCalls(alone.calls)).toEqual([]);
    const playing = await openPage(`/cases/map?case=${CASE}&play=b7-v-van`, { recording: graphMapWorld() });
    expect(playing.status).toBe(303);
    expect(playing.res.headers["location"]).toBe(`${GRAPH_MAP}&play=b7-v-van`);
    expect(caseCalls(playing.calls)).toEqual([]);
  }, 30_000);

  it("GM11 (MP112): a form posted with a view, and a place's Provenance named by a view, are the page of a path nothing serves; nothing is sent", async () => {
    const page = await openPage(GRAPH_MAP, { recording: graphMapWorld() });
    expect(page.status).toBe(200);
    const csrf = csrfFromPage(page.html);
    page.conduit.calls.splice(0);
    const posted = await request(page.app).post("/cases/map").set("Cookie", page.cookie).type("form").send({ _csrf: csrf, case: CASE, view: "k-twelve", action: "add", dataset: "ds-k", gazetteer: "gz-k" });
    expect(posted.status).toBe(404);
    expect(caseCalls(page.conduit.calls)).toEqual([]);
    const provenance = await request(page.app).get(`/cases/map/provenance?case=${CASE}&view=k-twelve&item=x`).set("Cookie", page.cookie);
    expect(provenance.status).toBe(404);
    expect(caseCalls(page.conduit.calls)).toEqual([]);
  }, 30_000);

  it("GM12 (MP113): the saved view's page (held with Q2) links to no map of the view", async () => {
    const page = await openPage("/cases/views?case=k-depots&view=k-twelve", { recording: mapWorld({ answers: [{ request: "POST /v1/analytics/first-seen", status: 403, body: { detail: { error: "right_required", right: "investigate" } } }] }) });
    expect(page.status).toBe(200);
    const maps = Array.from(doc(page.html).querySelectorAll("main a")).map((a) => a.getAttribute("href") ?? "").filter((href) => href.startsWith("/cases/map"));
    expect(maps.filter((href) => href.includes("view="))).toEqual([]);
    expect(mainText(page.html)).not.toContain("See this view's places on a map");
  }, 30_000);
});
