/**
 * The pathfinder as a GOV.UK page, read-only (slice GG4g2; ADR-033; B21; ADR-152 decisions 1, 5, 6, 7, 8 and 12; FUNCTIONS row
 * `pathfinder`; scenario EX's rows EX23 to EX32 and EX36, written first). `tests/glass_trees/test_govuk_explore_scenario.py` holds the
 * scenario and this file in step. The live graph's lit half is `live-paths.test.ts` and `keyboard/live-graph.spec.ts`.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the names, `_csrf` or anything but the four fields sent; routes out of the route's order; a step left out              -> EX23
 *  - an empty table for no route                                                                                              -> EX24
 *  - a figure past the ceilings sent, the route's 422 shown raw                                                               -> EX25
 *  - the same item sent                                                                                                       -> EX26
 *  - a route through a hidden item drawn, or a page that filters one out itself (the fixture finds none, as the adapter)    -> EX27
 *  - a hidden end told apart from an unknown one                                                                              -> EX28
 *  - a case refusal told apart; a bad query asked                                                                             -> EX29
 *  - the 403 left unsaid, or said with the case's facts                                                                       -> EX30
 *  - an id in the page's text; a short, misordered or over-long answer drawn; a failure drawn as no route                    -> EX31
 *  - a skipped heading, a table with no caption, an inline style; each check above shown red with one thing changed          -> EX32
 *  - B21's journey not run on this tree                                                                                       -> EX36
 */
import { FRAME_READS } from "../support/frameRead.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { afterEach, describe, expect, it } from "vitest";

import { PAGES } from "../../server/pageList.js";
import { PATHS_WORDS } from "../../server/views/pathsWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { request } from "../support/http.js";
import type { ExploreConduitOptions } from "./exploreConduit.js";
import { NOWHERE, ROUTE_CASE, calls, getAs, hopCase, stopAll, world } from "./exploreWorld.js";
import { closedAddress, focusable, itemsOf, linksOf, mainOf, mainText, paragraphsOf, refusalProblems, scriptsOffProblems, sectionOf, strip, structureProblems, tablesOf } from "./pageChecks.js";

afterEach(stopAll);

const PATH = "/cases/paths";
const FORM = "get /cases/paths";
const q = (caseId: string, extra: Record<string, string> = {}): string => `${PATH}?${new URLSearchParams({ case: caseId, ...extra }).toString()}`;
const FIND = (from: string, to: string, extra: Record<string, string> = {}): Record<string, string> => ({ step: "find", from, to, ...extra });
const PATHS = (caseId: string, body: Record<string, unknown>): string => `POST /v1/investigations/${caseId}/paths ${JSON.stringify(body)}`;
const SUGGEST = (caseId: string, query: string): string => `POST /v1/investigations/${caseId}/suggest ${JSON.stringify({ query, limit: 10, mode: "contains", ignore_case: true })}`;

/** The routes section's own sentences, without the page's ways back after it. */
const saidOf = (html: string): string[] => paragraphsOf(sectionOf(html, "routes")).filter((p) => p !== PATHS_WORDS.toCase && p !== PATHS_WORDS.back);

/** The routes table's rows, and each route's steps under it (EX23). */
function routesOf(html: string): { rows: string[][]; steps: { heading: string; steps: string[] }[] } {
  const block = sectionOf(html, "routes");
  const table = tablesOf(block)[0];
  const rows = (table?.rows ?? []).map((r) => [r.head, ...r.cells]);
  const steps = [...block.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>\s*<ol>([\s\S]*?)<\/ol>/g)].map((m) => ({ heading: mainText(`<main>${m[1] as string}</main>`), steps: itemsOf(m[2] as string) }));
  return { rows, steps };
}

/** The pathfinder's body: exactly the four fields, the figures as asked (EX23). */
function bodyProblems(sent: string[], expected: string[]): string[] {
  const posts = sent.filter((c) => c.includes("/paths "));
  const found: string[] = [];
  if (JSON.stringify(posts) !== JSON.stringify(expected)) found.push(`the paths calls are ${JSON.stringify(posts)}, not ${JSON.stringify(expected)}`);
  for (const p of posts) {
    const keys = Object.keys(JSON.parse(p.slice(p.indexOf(" {") + 1)) as Record<string, unknown>).sort();
    if (JSON.stringify(keys) !== '["k","max_hops","source","target"]') found.push(`a paths body has ${keys.join(", ")}`);
  }
  return found;
}

const ROUTES_TWO = [
  ["Route 1", "2", "R. Halloran", "Clearwater Freight"],
  ["Route 2", "3", "R. Halloran", "Clearwater Freight"],
];
const STEPS_TWO = [
  { heading: "Route 1: 2 links", steps: ["R. Halloran (Endpoint)", "Communicated with", "Northgate Depot (Site)", "Supplies", "Clearwater Freight (Organisation)"] },
  { heading: "Route 2: 3 links", steps: ["R. Halloran (Endpoint)", "Delivered to", "Pier Office (Site)", "Delivered to", "Quay Store (Site)", "Supplies", "Clearwater Freight (Organisation)"] },
];

describe("the pathfinder page on the GOV.UK tree (scenario EX)", () => {
  it("EX23: From and To by name, the links and routes asked; one POST of exactly the four fields; the routes as a table, shortest first, each with its steps", async () => {
    const w = await world();
    const blank = await getAs(w, q(ROUTE_CASE));
    expect(blank.status).toBe(200);
    expect(calls(w.conduit)).toEqual([`GET /v1/investigations/${ROUTE_CASE}`, ...FRAME_READS]);
    w.conduit.calls.splice(0);
    const matched = await getAs(w, q(ROUTE_CASE, { from_name: "halloran", to_name: "clearwater", links: "6", routes: "3", step: "match" }));
    expect(matched.status).toBe(200);
    expect(calls(w.conduit)).toEqual([SUGGEST(ROUTE_CASE, "halloran"), SUGGEST(ROUTE_CASE, "clearwater"), ...FRAME_READS]);
    // The figures typed are kept in the form, and the matches are radios.
    expect(mainOf(matched.text)).toMatch(/name="links"[^>]*value="6"/);
    expect(mainOf(matched.text)).toMatch(/name="routes"[^>]*value="3"/);
    expect(mainOf(matched.text)).toMatch(/<input\b[^>]*type="radio"[^>]*name="from"[^>]*value="r-halloran"/);
    w.conduit.calls.splice(0);
    const found = await getAs(w, q(ROUTE_CASE, { from_name: "halloran", to_name: "clearwater", links: "6", routes: "3", ...FIND("r-halloran", "r-clearwater") }));
    expect(found.status).toBe(200);
    expect(bodyProblems(calls(w.conduit), [PATHS(ROUTE_CASE, { source: "r-halloran", target: "r-clearwater", max_hops: 6, k: 3 })])).toEqual([]);
    expect(paragraphsOf(sectionOf(found.text, "routes"))[0]).toBe("The 3 shortest routes you asked for, over the case's data as you may see it: 2 found.");
    expect(routesOf(found.text)).toEqual({ rows: ROUTES_TWO, steps: STEPS_TWO });
    expect(tablesOf(sectionOf(found.text, "routes"))[0]?.caption).toBe("Routes from R. Halloran to Clearwater Freight");
    // No figure typed: 6 links and 1 route, the route's own defaults, and the sentence for one.
    w.conduit.calls.splice(0);
    const one = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")));
    expect(bodyProblems(calls(w.conduit), [PATHS(ROUTE_CASE, { source: "r-halloran", target: "r-clearwater", max_hops: 6, k: 1 })])).toEqual([]);
    expect(paragraphsOf(sectionOf(one.text, "routes"))[0]).toBe("The shortest route you asked for, over the case's data as you may see it: 1 found.");
  });

  it("EX24: no route is said, with no table", async () => {
    const w = await world();
    const res = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-lonely", { links: "4" })));
    expect(res.status).toBe(200);
    expect(saidOf(res.text)).toEqual(["No route of at most 4 links between them."]);
    expect(sectionOf(res.text, "routes")).not.toMatch(/<(table|ol)\b/);
  });

  it("EX25: 9 links, 11 routes or a figure that is not a whole number is the page's own error summary, and nothing is sent", async () => {
    const w = await world();
    for (const [extra, said] of [
      [{ links: "9" }, "Enter a whole number of links from 1 to 8."],
      [{ links: "0" }, "Enter a whole number of links from 1 to 8."],
      [{ links: "2.5" }, "Enter a whole number of links from 1 to 8."],
      [{ routes: "11" }, "Enter a whole number of routes from 1 to 10."],
      [{ routes: "three" }, "Enter a whole number of routes from 1 to 10."],
    ] as const) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater", extra)));
      expect(res.status, JSON.stringify(extra)).toBe(400);
      expect(itemsOf(/<div class="govuk-error-summary"[\s\S]*?<\/div>/.exec(mainOf(res.text))?.[0] ?? "")).toEqual([said]);
      expect(calls(w.conduit), JSON.stringify(extra)).toEqual([]);
    }
  });

  it("EX26: From and To the same item is said, and nothing is sent", async () => {
    const w = await world();
    const res = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-halloran")));
    expect(res.status).toBe(400);
    expect(mainText(res.text)).toContain("From and To are the same item; choose two different ones.");
    expect(calls(w.conduit)).toEqual([]);
  });

  it("EX27: a shorter route through an item the reader may not see is not theirs: the longer one alone, its length as in a graph without the item", async () => {
    const w = await world();
    const res = await getAs(w, q("c-hop", FIND("h-ada", "h-pier", { routes: "5" })));
    expect(routesOf(res.text).rows).toEqual([["Route 1", "3", "Ada Volkov", "Pier Office"]]);
    expect(paragraphsOf(sectionOf(res.text, "routes"))[0]).toBe("The 5 shortest routes you asked for, over the case's data as you may see it: 1 found.");
    expect(strip(res.text)).not.toContain("Marlow");
    // The same page as for a graph with no such item: the hidden one changes nothing a reader can see.
    const hop = hopCase();
    const without = await world({ cases: [{ ...hop, nodes: hop.nodes.filter((n) => n.id !== "h-yard"), edges: hop.edges.filter((e) => !["he-4", "he-5"].includes(e.id)) }] });
    expect(mainOf((await getAs(without, q("c-hop", FIND("h-ada", "h-pier", { routes: "5" })))).text)).toBe(mainOf(res.text));
    // A reader cleared to see it is shown it, by the route.
    const cleared = await world({ clearance: 5 });
    expect(routesOf((await getAs(cleared, q("c-hop", FIND("h-ada", "h-pier", { routes: "5" })))).text).rows).toEqual([
      ["Route 1", "2", "Ada Volkov", "Pier Office"],
      ["Route 2", "3", "Ada Volkov", "Pier Office"],
    ]);
  });

  it("EX28: an end the reader may not see, by a hand-made id, answers exactly as an id that does not exist", async () => {
    const w = await world();
    const hidden = await getAs(w, q("c-hop", FIND("h-ada", "h-yard")));
    const missing = await getAs(w, q("c-hop", FIND("h-ada", "h-nothing")));
    expect(hidden.status).toBe(missing.status);
    expect(mainOf(hidden.text).replace(/h-yard/g, "X")).toBe(mainOf(missing.text).replace(/h-nothing/g, "X"));
    expect(saidOf(hidden.text)).toEqual(["No route of at most 6 links between them."]);
  });

  it("EX29: no level, another unit, no such case: the very page of a path nothing serves, after one call; a bad query asks nothing", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    for (const caseId of ["c-unshared", "c-away", "c-no-such-case"]) {
      for (const step of [{}, { from_name: "halloran", to_name: "clearwater", step: "match" }, FIND("r-halloran", "r-clearwater")]) {
        w.conduit.calls.splice(0);
        expect(refusalProblems(await getAs(w, q(caseId, step)), unknown), `${caseId} ${JSON.stringify(step)}`).toEqual([]);
        expect(calls(w.conduit)).toHaveLength(1);
      }
    }
    for (const query of ["", "?case=", `?case=${ROUTE_CASE}&case=c-hop`, `?case=${ROUTE_CASE}&step=go`, `?case=${ROUTE_CASE}&max_hops=3`, `?case=${ROUTE_CASE}&step=find&from=..&to=r-clearwater`, `?case=${ROUTE_CASE}&step=find&from=r-halloran&from=r-pier&to=r-clearwater`, `?case=${ROUTE_CASE}&links=3`]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, `${PATH}${query}`), unknown), query).toEqual([]);
      expect(calls(w.conduit), query).toEqual([]);
    }
  });

  it("EX30: a reader without the right to investigate is told in words that finding routes needs it, and nothing of the case is shown", async () => {
    const w = await world({ rights: [] });
    for (const step of [{ from_name: "halloran", to_name: "clearwater", step: "match" }, FIND("r-halloran", "r-clearwater")]) {
      const res = await getAs(w, q(ROUTE_CASE, step));
      expect(res.status, JSON.stringify(step)).toBe(403);
      expect(paragraphsOf(mainOf(res.text))).toContain("Finding routes needs the right to investigate, which you do not hold.");
      expect(mainOf(res.text)).not.toMatch(/<(table|fieldset|ol)\b/);
      expect(strip(res.text)).not.toMatch(/right_required|Halloran|Clearwater/);
    }
  });

  it("EX31: no id in the page's text; a short, misordered, over-long or broken answer could not be read; a failure 502; a 401 to sign in again", async () => {
    const w = await world();
    const found = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater", { routes: "3" })));
    // The ids are only in the form's hidden fields and the links' queries, never as text.
    const outside = mainOf(found.text).replace(/<input type="hidden"[^>]*>/g, "").replace(/\shref="[^"]*"/g, "");
    for (const id of ["r-halloran", "r-clearwater", "r-northgate", "re-1", "re-2"]) expect(outside, id).not.toContain(id);
    const real = (await (await fetch(`${w.conduit.url}/v1/investigations/${ROUTE_CASE}/paths`, { method: "POST", headers: { Authorization: `Bearer ${w.reader.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ source: "r-halloran", target: "r-clearwater", max_hops: 6, k: 3 }) })).json()) as Record<string, unknown>[];
    const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
    const broken: [string, unknown][] = [];
    for (const field of ["nodes", "edges", "length"]) {
      const b = copy(real);
      delete b[0]![field];
      broken.push([`Path.${field}`, b]);
    }
    broken.push(["shortest not first", copy(real).reverse()]);
    broken.push(["more routes than asked", [...copy(real), ...copy(real)]]);
    broken.push(["a route ending elsewhere", (() => { const b = copy(real); (b[0]!["nodes"] as unknown[]).reverse(); return b; })()]);
    broken.push(["a length that is not its links", (() => { const b = copy(real); b[0]!["length"] = 5; return b; })()]);
    broken.push(["a route longer than asked", (() => { const b = copy(real); b[1]!["length"] = 9; return b; })()]);
    broken.push(["not a list", { paths: real }]);
    for (const [label, body] of broken) {
      w.fixture.answers = { paths: { status: 200, body } } as ExploreConduitOptions["answers"];
      const res = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater", { routes: "3", links: label === "a route longer than asked" ? "3" : "6" })));
      expect(res.status, label).toBe(502);
      expect(failedProblems(res.text), label).toEqual([]);
    }
    w.fixture.answers = { paths: { status: 500, body: {} } };
    expect(failedProblems((await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")))).text)).toEqual([]);
    w.fixture.answers = { paths: { status: 422, body: { detail: [{ msg: "Input should be less than or equal to 8" }] } } };
    expect(failedProblems((await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")))).text)).toEqual([]);
    const closed = await world({ conduitUrl: await closedAddress() });
    expect(failedProblems((await getAs(closed, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")))).text)).toEqual([]);
    const ended = await world({ answers: { paths: { status: 401, body: { detail: "Not authenticated" } } } });
    const res = await getAs(ended, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")));
    expect(res.status).toBe(401);
    expect(mainText(res.text)).toContain(refusalWords(401, undefined, ""));
  }, 30_000);

  it("EX32: each step is whole in structure and needs no script; its stops come in order; each check is red with one thing changed", async () => {
    const w = await world();
    const steps = [{}, { from_name: "halloran", to_name: "clearwater", step: "match" }, FIND("r-halloran", "r-clearwater", { routes: "3" }), FIND("r-halloran", "r-lonely")];
    for (const step of steps) {
      const res = await getAs(w, q(ROUTE_CASE, step));
      expect(structureProblems(res.text, [FORM]), JSON.stringify(step)).toEqual([]);
      expect(scriptsOffProblems(res.text), JSON.stringify(step)).toEqual([]);
    }
    const blank = await getAs(w, q(ROUTE_CASE));
    expect(focusable(blank.text).map((s) => `${s.tag}: ${s.text}`).slice(3)).toEqual(["input: ", "input: ", "input: ", "input: ", "button: Find matches", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS]);
    // The planted faults, each at the real page or the real calls.
    const found = (await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater", { routes: "3" })))).text;
    expect(routesOf(found)).toEqual({ rows: ROUTES_TWO, steps: STEPS_TWO });
    expect(routesOf(found.replace("<li>Supplies</li>", ""))).not.toEqual({ rows: ROUTES_TWO, steps: STEPS_TWO });
    expect(routesOf(found.replace(/<tbody>[\s\S]*?<\/tbody>/, "<tbody></tbody>"))).not.toEqual({ rows: ROUTES_TWO, steps: STEPS_TWO });
    const real = [PATHS(ROUTE_CASE, { source: "r-halloran", target: "r-clearwater", max_hops: 6, k: 3 })];
    expect(bodyProblems(real, real)).toEqual([]);
    const named = [PATHS(ROUTE_CASE, { source: "r-halloran", target: "r-clearwater", max_hops: 6, k: 3, from_name: "halloran" })];
    expect(bodyProblems(named, named)).not.toEqual([]);
    expect(structureProblems(found.replace(/<caption\b[^>]*>[^<]*<\/caption>/, ""), [FORM])).not.toEqual([]);
    expect(scriptsOffProblems(found.replace("<table", '<table style="width: 50%"'))).not.toEqual([]);
    const none = (await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-lonely")))).text;
    expect(sectionOf(none, "routes")).not.toMatch(/<table\b/);
    expect(sectionOf(none.replace("<p>No route", "<table><caption>Routes</caption></table><p>No route"), "routes")).toMatch(/<table\b/);
    const failed = await world({ answers: { paths: { status: 500, body: {} } } });
    const fail = (await getAs(failed, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")))).text;
    expect(failedProblems(fail)).toEqual([]);
    expect(failedProblems(fail.replace('<p role="alert">', '<h2 id="routes">Routes</h2><p>No route of at most 6 links between them.</p><p role="alert">'))).not.toEqual([]);
  });

  it("EX36: B21 on the GOV.UK tree: the service started for it serves the page, the Default tree does not, and the page finds the routes end to end", async () => {
    const d = await world({ tree: "default" });
    expect((await getAs(d, q(ROUTE_CASE))).status).toBe(404);
    expect(calls(d.conduit)).toEqual([]);
    const page = PAGES.find((p) => p.path === PATH);
    expect(page?.id).toBe("pathfinder");
    expect(page?.trees).toEqual(["govuk"]);
    expect(page?.methods).toEqual(["GET"]);
    const g = await world();
    for (const method of ["post", "put", "patch", "delete"] as const) {
      expect((await request(g.app)[method](q(ROUTE_CASE)).set("Cookie", g.cookie).set("X-CSRF-Token", g.csrf).type("form").send({ _csrf: g.csrf })).status, method).toBe(404);
    }
    // The explore and connections pages each link here.
    for (const from of ["/cases/explore", "/cases/connections"]) {
      const res = await getAs(g, `${from}?case=${ROUTE_CASE}`);
      expect(linksOf(res.text).find((l) => l.text === PATHS_WORDS.title)?.href, from).toBe(q(ROUTE_CASE));
    }
    const res = await getAs(g, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater", { routes: "3" })));
    expect(routesOf(res.text).rows).toEqual(ROUTES_TWO);
  });
});

/** A failed read: the alert, and no route or match drawn. */
function failedProblems(html: string): string[] {
  const found: string[] = [];
  const main = mainOf(html);
  if (!/<p role="alert">The routes could not be read just now\. Nothing is shown, and nothing has changed\. Try again in a few minutes\.<\/p>/.test(main)) found.push("the page does not say, as an alert, that the routes could not be read");
  if (/<(table|ol|fieldset)\b|id="routes"/.test(main)) found.push("a failed read draws routes or matches");
  return found;
}
