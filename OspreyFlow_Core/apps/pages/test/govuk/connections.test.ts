/**
 * Find connections, read-only, on the GOV.UK tree (slice GG4g; ADR-116; ADR-152 decisions 1, 5, 6, 7, 8 and 12; FUNCTIONS row
 * `find-connections`; scenario EX of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). `tests/glass_trees/test_govuk_explore_scenario.py`
 * holds the scenario and this file in step. The Explore figures are `explore.test.ts`.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a name sent anywhere but the suggest, the form's own fields in the connections body, an id typed or shown           -> EX10
 *  - a degree's group dropped when the page is widened, a degree asked twice, a link past eight                           -> EX11
 *  - `more` dropped                                                                                                        -> EX12
 *  - `searched_to` replaced by a fixed figure                                                                              -> EX13
 *  - the 422 shown raw; a short name asked                                                                                  -> EX14
 *  - a refusal told apart; a bad query asked                                                                               -> EX15
 *  - a missing or wrong field read as empty                                                                                -> EX16
 *  - a failed read drawn as an empty answer                                                                                -> EX17
 *  - a radio outside a fieldset, an input with no label, an inline style, a stop out of order                              -> EX18
 *  - the page in the Default tree, left out of the lists, the case page's link gone                                       -> EX19
 *  - a read as anyone but the person; markup drawn as markup; a hidden end told apart from an unknown one                 -> EX20
 *  - each check above red against the real page with one thing changed                                                   -> EX21
 *  - a field neither drawn nor named as left out                                                                           -> EX22
 */
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";
import { casePartLinks } from "../../server/views/casePartsWords.js";

import { PAGES } from "../../server/pageList.js";
import { caseView } from "../../server/views/casesWords.js";
import { CENSUS, CONNECTIONS_WORDS, REQUIRED } from "../../server/views/exploreWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { request } from "../support/http.js";
import { SAME_NODE, wireNode } from "./exploreConduit.js";
import type { Canned, ExploreConduitOptions } from "./exploreConduit.js";
import { NOWHERE, ROUTE_CASE, UNIT, calls, getAs, stopAll, world } from "./exploreWorld.js";
import type { WorldOptions } from "./exploreWorld.js";
import {
  attr,
  closedAddress,
  focusable,
  itemsOf,
  linksOf,
  mainOf,
  mainText,
  paragraphsOf,
  refusalProblems,
  scriptsOffProblems,
  sectionOf,
  strip,
  structureProblems,
  withoutNonce,
} from "./pageChecks.js";

afterEach(stopAll);

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const PATH = "/cases/connections";
const FORM = "get /cases/connections";
const q = (caseId: string, extra: Record<string, string> = {}): string => `${PATH}?${new URLSearchParams({ case: caseId, ...extra }).toString()}`;
const SUGGEST = (caseId: string, query: string): string => `POST /v1/investigations/${caseId}/suggest ${JSON.stringify({ query, limit: 10, mode: "contains", ignore_case: true })}`;
const CONNECT = (caseId: string, source: string, target: string, degree?: number): string =>
  `POST /v1/investigations/${caseId}/connections ${JSON.stringify(degree === undefined ? { source, target } : { source, target, degree })}`;
const GATE = (caseId: string): string => `GET /v1/investigations/${caseId}`;
const FIND = (from: string, to: string, extra: Record<string, string> = {}): Record<string, string> => ({ from_name: "halloran", to_name: "clearwater", step: "find", from, to, ...extra });

const TWO = "R. Halloran → Communicated with → Northgate Depot → Supplies → Clearwater Freight";
const THREE = "R. Halloran → Delivered to → Pier Office → Delivered to → Quay Store → Supplies → Clearwater Freight";

/** The routes section: each degree's heading, its sentences and its routes, in order (EX10 to EX13). */
function routeGroups(html: string): { heading: string; said: string[]; routes: string[] }[] {
  return [...sectionOf(html, "routes").matchAll(/<div class="connections-degree">([\s\S]*?)<\/div>/g)].map((m) => {
    const part = m[1] as string;
    return {
      heading: mainText(`<main>${/<h3\b[^>]*>([\s\S]*?)<\/h3>/.exec(part)?.[1] ?? ""}</main>`),
      said: paragraphsOf(part),
      routes: itemsOf(part),
    };
  });
}
/** The sentence of how far the route looked, when it found none (EX13). */
const reachSaid = (html: string): string[] => paragraphsOf(sectionOf(html, "routes")).filter((p) => p.startsWith("No route was found"));

/** The radios of one end: each label's words and its value (EX10). */
function radiosOf(html: string, name: string): { label: string; value: string }[] {
  const main = mainOf(html);
  return [...main.matchAll(/<input\b([^>]*)type="radio"([^>]*)>/g)]
    .map((m) => `${m[1] as string}${m[2] as string}`)
    .filter((a) => attr(a, "name") === name)
    .map((a) => {
      const id = attr(a, "id") as string;
      const label = new RegExp(`<label\\b[^>]*for="${id}"[^>]*>([\\s\\S]*?)</label>`).exec(main)?.[1] ?? "";
      return { label: mainText(`<main>${label}</main>`), value: attr(a, "value") ?? "" };
    });
}

/** The connections body sent: exactly the two ends, and the degree when one is asked (EX10, EX11). */
function bodyProblems(sent: string[], expected: string[]): string[] {
  const posts = sent.filter((c) => c.includes("/connections "));
  const found: string[] = [];
  if (JSON.stringify(posts) !== JSON.stringify(expected)) found.push(`the connections calls are ${JSON.stringify(posts)}, not ${JSON.stringify(expected)}`);
  for (const p of posts) {
    const body = JSON.parse(p.slice(p.indexOf(" {") + 1)) as Record<string, unknown>;
    const keys = Object.keys(body).sort();
    if (!(JSON.stringify(keys) === '["source","target"]' || JSON.stringify(keys) === '["degree","source","target"]')) found.push(`a connections body has ${keys.join(", ")}`);
  }
  return found;
}

describe("Find connections on the GOV.UK tree (scenario EX)", () => {
  it("EX10: names matched by the case's suggest, the matches as radios; Find connections asks exactly the two ends and says the routes", async () => {
    const w = await world();
    const blank = await getAs(w, q(ROUTE_CASE));
    expect(blank.status).toBe(200);
    // The page's first render asks only for the case itself (its gate), and draws the form.
    expect(calls(w.conduit)).toEqual([GATE(ROUTE_CASE), ...CASE_FRAME_READS]);
    expect(focusable(blank.text).map((s) => `${s.tag}: ${s.text}`).slice(4 + GLASS_PLACE_STOPS.length)).toEqual(["input: ", "input: ", "button: Find matches", "a: Find paths", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS]);
    w.conduit.calls.splice(0);
    const matched = await getAs(w, q(ROUTE_CASE, { from_name: "halloran", to_name: "clearwater", step: "match" }));
    expect(matched.status).toBe(200);
    expect(calls(w.conduit)).toEqual([SUGGEST(ROUTE_CASE, "halloran"), SUGGEST(ROUTE_CASE, "clearwater"), ...CASE_FRAME_READS]);
    expect(radiosOf(matched.text, "from")).toEqual([
      { label: "R. Halloran (Endpoint)", value: "r-halloran" },
      { label: "Halloran Logistics (Person)", value: "r-halloran-2" },
    ]);
    expect(radiosOf(matched.text, "to")).toEqual([{ label: "Clearwater Freight (Organisation)", value: "r-clearwater" }]);
    // One match is chosen for the reader; two are not.
    expect(mainOf(matched.text)).toMatch(/<input\b[^>]*value="r-clearwater"[^>]*checked/);
    expect(mainOf(matched.text)).not.toMatch(/<input\b[^>]*value="r-halloran"[^>]*checked/);
    expect(focusable(matched.text).map((s) => `${s.tag}: ${s.text}`).at(-4 - FOOTER_TAB_STOPS.length)).toBe("button: Find connections");
    w.conduit.calls.splice(0);
    const found = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")));
    expect(found.status).toBe(200);
    expect(bodyProblems(calls(w.conduit), [CONNECT(ROUTE_CASE, "r-halloran", "r-clearwater")])).toEqual([]);
    expect(calls(w.conduit)).toHaveLength(1 + CASE_FRAME_READS.length);
    expect(mainText(found.text)).toContain("R. Halloran and Clearwater Freight are 2 degrees apart.");
    expect(routeGroups(found.text)).toEqual([{ heading: "At 2 degrees", said: [], routes: [TWO] }]);
    expect(linksOf(found.text).map((l) => l.text)).toContain("Show routes at 3 degrees");
    // Choosing nothing re-asks the matches and says which end is missing; nothing is sent to connections.
    w.conduit.calls.splice(0);
    const unchosen = await getAs(w, q(ROUTE_CASE, { from_name: "halloran", to_name: "clearwater", step: "find", to: "r-clearwater" }));
    expect(unchosen.status).toBe(400);
    expect(calls(w.conduit)).toEqual([SUGGEST(ROUTE_CASE, "halloran"), SUGGEST(ROUTE_CASE, "clearwater")]);
    expect(mainText(unchosen.text)).toContain("Choose which is From.");
    // A name nothing matches, and one with more matches than shown.
    const none = await getAs(w, q(ROUTE_CASE, { from_name: "zz", to_name: "clearwater", step: "match" }));
    expect(mainText(none.text)).toContain("Nothing you can see matches “zz”.");
    expect(focusable(none.text).map((s) => s.text)).not.toContain("Find connections");
    const many = await world({ answers: { suggest: (n) => (n === 0 ? { status: 200, body: { nodes: [wireNode({ id: "r-pier", type: "Site", properties: { name: "Pier Office" } })], more: true, source: "graph", limited: false, limited_why: null } } : undefined) } });
    expect(mainText((await getAs(many, q(ROUTE_CASE, { from_name: "pier", to_name: "clearwater", step: "match" }))).text)).toContain("More match than are shown; type more of the name.");
  });

  it("EX11: widened to 3 degrees, the groups at 2 and 3 are both drawn, one POST each, with a link to 4 and none past 8", async () => {
    const w = await world();
    const res = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater", { upto: "3" })));
    expect(res.status).toBe(200);
    expect(bodyProblems(calls(w.conduit), [CONNECT(ROUTE_CASE, "r-halloran", "r-clearwater"), CONNECT(ROUTE_CASE, "r-halloran", "r-clearwater", 3)])).toEqual([]);
    expect(routeGroups(res.text)).toEqual([
      { heading: "At 2 degrees", said: [], routes: [TWO] },
      { heading: "At 3 degrees", said: [], routes: [THREE] },
    ]);
    const next = linksOf(res.text).find((l) => l.text === "Show routes at 4 degrees");
    expect(next?.href).toBe(`${q(ROUTE_CASE, FIND("r-halloran", "r-clearwater", { upto: "4" }))}#routes`);
    w.conduit.calls.splice(0);
    const four = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater", { upto: "4" })));
    expect(calls(w.conduit)).toHaveLength(3 + CASE_FRAME_READS.length);
    expect(routeGroups(four.text).at(-1)).toEqual({ heading: "At 4 degrees", said: ["No route at exactly 4 degrees."], routes: [] });
    const eight = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater", { upto: "8" })));
    expect(routeGroups(eight.text).map((g) => g.heading)).toEqual(["At 2 degrees", "At 3 degrees", "At 4 degrees", "At 5 degrees", "At 6 degrees", "At 7 degrees", "At 8 degrees"]);
    expect(linksOf(eight.text).map((l) => l.text).filter((t) => t.startsWith("Show routes at"))).toEqual([]);
    // A widening no further than the fewest is the fewest alone.
    w.conduit.calls.splice(0);
    const same = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater", { upto: "2" })));
    expect(calls(w.conduit)).toHaveLength(1 + CASE_FRAME_READS.length);
    expect(routeGroups(same.text)).toHaveLength(1);
  });

  it("EX12: more routes at a degree than are shown is said", async () => {
    const w = await world();
    const res = await getAs(w, q("c-many", { from_name: "western", to_name: "eastern", step: "find", from: "m-from", to: "m-to" }));
    const groups = routeGroups(res.text);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.routes).toHaveLength(10);
    expect(groups[0]?.said).toEqual(["More routes at this degree than are shown (10 shown)."]);
    expect(groups[0]?.routes[0]).toBe("Western Gate → Delivered to → Halfway 01 → Delivered to → Eastern Gate");
  });

  it("EX13: no route up to the route's reach is said from searched_to, with a link to look one further", async () => {
    const w = await world();
    const res = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-lonely")));
    expect(reachSaid(res.text)).toEqual(["No route was found up to 6 degrees."]);
    expect(routeGroups(res.text)).toEqual([]);
    expect(linksOf(res.text).find((l) => l.text === "Look for routes at 7 degrees")?.href).toBe(`${q(ROUTE_CASE, FIND("r-halloran", "r-lonely", { upto: "7" }))}#routes`);
    // The figure is the route's: another reach is said as sent.
    const four = await world({ answers: { connections: { status: 200, body: { degree: null, paths: [], more: false, searched_to: 4 } } } });
    expect(reachSaid((await getAs(four, q(ROUTE_CASE, FIND("r-halloran", "r-lonely")))).text)).toEqual(["No route was found up to 4 degrees."]);
    const seven = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-lonely", { upto: "7" })));
    expect(routeGroups(seven.text)).toEqual([{ heading: "At 7 degrees", said: ["No route at exactly 7 degrees."], routes: [] }]);
  });

  it("EX14: the same node twice is said in the route's words; a name too short is said and nothing is asked", async () => {
    const w = await world();
    const res = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-halloran")));
    expect(res.status).toBe(400);
    expect(mainText(res.text)).toContain("From and To are the same node; choose two different ones");
    expect(mainText(res.text)).not.toContain("Value error");
    expect(strip(res.text)).not.toContain("value_error");
    w.conduit.calls.splice(0);
    const short = await getAs(w, q(ROUTE_CASE, { from_name: "h", to_name: "clearwater", step: "match" }));
    expect(short.status).toBe(400);
    expect(mainText(short.text)).toContain("Enter at least 2 letters of a name for From.");
    expect(calls(w.conduit)).toEqual([]);
    const blank = await getAs(w, q(ROUTE_CASE, { from_name: "halloran", to_name: "  ", step: "match" }));
    expect(mainText(blank.text)).toContain("Enter at least 2 letters of a name for To.");
    expect(calls(w.conduit)).toEqual([]);
  });

  it("EX15: no level, another unit, no such case, no right: the very page of a path nothing serves; a bad query asks nothing", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    for (const caseId of ["c-unshared", "c-away", "c-no-such-case"]) {
      for (const step of [{}, { from_name: "halloran", to_name: "clearwater", step: "match" }, FIND("r-halloran", "r-clearwater")]) {
        w.conduit.calls.splice(0);
        const res = await getAs(w, q(caseId, step));
        expect(refusalProblems(res, unknown), `${caseId} ${JSON.stringify(step)}`).toEqual([]);
        expect(calls(w.conduit), caseId).toHaveLength(1);
      }
    }
    // A reader of the case without the right to investigate (the routes' own 403 right_required): told which right, a 403, and shown
    // nothing the routes hold, no match and no route; never the 404 page (REQ-044; the sweep, B8S1). The case itself was already
    // answered for this reader (its gate), so saying the right tells nothing of it.
    const unrighted = await world({ rights: [] });
    for (const step of [{ from_name: "halloran", to_name: "clearwater", step: "match" }, FIND("r-halloran", "r-clearwater")]) {
      const res = await getAs(unrighted, q(ROUTE_CASE, step));
      expect(res.status, JSON.stringify(step)).toBe(403);
      expect(mainText(res.text)).toContain(CONNECTIONS_WORDS.noRight);
      expect(mainText(res.text)).not.toMatch(/Halloran|Clearwater|Which is From|degrees? apart/);
    }
    const queries = [
      "",
      "?case=",
      `?case=${ROUTE_CASE}&case=c-many`,
      "?case=..",
      `?case=${ROUTE_CASE}&step=jump`,
      `?case=${ROUTE_CASE}&from_name=a&from_name=b&to_name=c&step=match`,
      `?case=${ROUTE_CASE}&step=find&from=r-halloran&from=r-pier&to=r-clearwater&from_name=x&to_name=y`,
      `?case=${ROUTE_CASE}&step=find&from=r-halloran&to=r-clearwater&upto=9`,
      `?case=${ROUTE_CASE}&step=find&from=r-halloran&to=r-clearwater&upto=0`,
      `?case=${ROUTE_CASE}&step=find&from=r-halloran&to=r-clearwater&upto=three`,
      `?case=${ROUTE_CASE}&step=find&from=..&to=r-clearwater`,
      `?case=${ROUTE_CASE}&degree=3`,
      `?case=${ROUTE_CASE}&upto=3`,
    ];
    for (const query of queries) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, `${PATH}${query}`), unknown), query).toEqual([]);
      expect(calls(w.conduit), query).toEqual([]);
    }
  });

  it("EX16: a body missing any field the models send, or of the wrong shape, could not be read", async () => {
    const w = await world();
    const real = (await (await fetch(`${w.conduit.url}/v1/investigations/${ROUTE_CASE}/connections`, { method: "POST", headers: { Authorization: `Bearer ${w.reader.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ source: "r-halloran", target: "r-clearwater" }) })).json()) as Record<string, unknown>;
    const suggested = (await (await fetch(`${w.conduit.url}/v1/investigations/${ROUTE_CASE}/suggest`, { method: "POST", headers: { Authorization: `Bearer ${w.reader.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ query: "halloran", limit: 10, mode: "contains", ignore_case: true }) })).json()) as Record<string, unknown>;
    const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
    const broken: [string, "connections" | "suggest", unknown][] = [];
    for (const field of REQUIRED.Connections) {
      const b = copy(real);
      delete b[field];
      broken.push([`Connections.${field}`, "connections", b]);
    }
    for (const field of REQUIRED.Path) {
      const b = copy(real);
      delete (b["paths"] as Record<string, unknown>[])[0]![field];
      broken.push([`Path.${field}`, "connections", b]);
    }
    for (const field of REQUIRED.SuggestResponse) {
      const b = copy(suggested);
      delete b[field];
      broken.push([`SuggestResponse.${field}`, "suggest", b]);
    }
    const shaped = (change: (b: Record<string, unknown>) => void): Record<string, unknown> => {
      const b = copy(real);
      change(b);
      return b;
    };
    broken.push(["a degree that is text", "connections", shaped((b) => (b["degree"] = "2"))]);
    broken.push(["a route with a link short", "connections", shaped((b) => (b["paths"] as { edges: unknown[] }[])[0]!.edges.pop())]);
    broken.push(["a route of another degree", "connections", shaped((b) => (b["degree"] = 3))]);
    broken.push(["a route that ends elsewhere", "connections", shaped((b) => (b["paths"] as { nodes: unknown[] }[])[0]!.nodes.reverse())]);
    broken.push(["a node with no name or type", "connections", shaped((b) => delete ((b["paths"] as { nodes: Record<string, unknown>[] }[])[0]!.nodes[1]!["type"]))]);
    broken.push(["no route and a degree", "connections", shaped((b) => (b["paths"] = []))]);
    broken.push(["a match with no id", "suggest", { ...suggested, nodes: [{ type: "Site", properties: {} }] }]);
    broken.push(["a body that is not JSON", "connections", "not json"]);
    for (const [label, route, body] of broken) {
      w.fixture.answers = { [route]: { status: 200, body } } as ExploreConduitOptions["answers"];
      const at = route === "suggest" ? q(ROUTE_CASE, { from_name: "halloran", to_name: "clearwater", step: "match" }) : q(ROUTE_CASE, FIND("r-halloran", "r-clearwater"));
      const res = await getAs(w, at);
      expect(res.status, label).toBe(502);
      expect(failedProblems(res.text), label).toEqual([]);
    }
  }, 30_000);

  it("EX17: a failed read draws nothing (502); an ended session says to sign in again (401)", async () => {
    const failures: [WorldOptions, Record<string, string>][] = [
      [{ answers: { connections: { status: 500, body: {} } } }, FIND("r-halloran", "r-clearwater")],
      [{ answers: { connections: { status: 422, body: { detail: [{ msg: "Input should be less than or equal to 8" }] } } } }, FIND("r-halloran", "r-clearwater")],
      [{ answers: { connections: (n: number): Canned | undefined => (n === 1 ? { status: 500, body: {} } : undefined) } }, FIND("r-halloran", "r-clearwater", { upto: "3" })],
      [{ answers: { suggest: { status: 503, body: {} } } }, { from_name: "halloran", to_name: "clearwater", step: "match" }],
      [{ answers: { case: { status: 500, body: {} } } }, {}],
      [{ no_answer: "connections" }, FIND("r-halloran", "r-clearwater")],
    ];
    for (const [options, step] of failures) {
      const w = await world(options);
      const res = await getAs(w, q(ROUTE_CASE, step));
      expect(res.status, JSON.stringify(step)).toBe(502);
      expect(failedProblems(res.text)).toEqual([]);
    }
    const closed = await world({ conduitUrl: await closedAddress() });
    expect(failedProblems((await getAs(closed, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")))).text)).toEqual([]);
    const ended = await world({ answers: { suggest: { status: 401, body: { detail: "Not authenticated" } } } });
    const res = await getAs(ended, q(ROUTE_CASE, { from_name: "halloran", to_name: "clearwater", step: "match" }));
    expect(res.status).toBe(401);
    expect(mainText(res.text)).toContain(refusalWords(401, undefined, ""));
  });

  it("EX23 (PV-GRAPH item 5): the Inspector's Relationships: the form with From filled in, only the case's gate asked, nothing matched", async () => {
    const w = await world();
    w.conduit.calls.splice(0);
    const res = await getAs(w, q(ROUTE_CASE, { from_name: "R. Halloran" }));
    expect(res.status).toBe(200);
    expect(res.text).toContain('id="connections-from" name="from_name"');
    expect(res.text).toMatch(/id="connections-from"[^>]*value="R\. Halloran"/);
    expect(res.text).toMatch(/id="connections-to"[^>]*value=""/);
    expect(calls(w.conduit)).toEqual([GATE(ROUTE_CASE), ...CASE_FRAME_READS]);
    expect(structureProblems(res.text, [FORM])).toEqual([]);
    // A To alone, or a From with an end chosen, is still not an address the page takes.
    const unknown = await getAs(w, NOWHERE);
    for (const extra of [{ to_name: "clearwater" }, { from_name: "halloran", from: "r-halloran" }] as Record<string, string>[]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, q(ROUTE_CASE, extra)), unknown), JSON.stringify(extra)).toEqual([]);
      expect(calls(w.conduit), JSON.stringify(extra)).toEqual([]);
    }
  });

  it("EX18: each step is whole in structure, needs no script, and its stops come in order", async () => {
    const w = await world();
    for (const step of [{}, { from_name: "halloran", to_name: "clearwater", step: "match" }, FIND("r-halloran", "r-clearwater", { upto: "3" }), FIND("r-halloran", "r-lonely")]) {
      const res = await getAs(w, q(ROUTE_CASE, step));
      expect(structureProblems(res.text, [FORM]), JSON.stringify(step)).toEqual([]);
      expect(scriptsOffProblems(res.text), JSON.stringify(step)).toEqual([]);
    }
    const matched = await getAs(w, q(ROUTE_CASE, { from_name: "halloran", to_name: "clearwater", step: "match" }));
    expect(focusable(matched.text).map((s) => `${s.tag}: ${s.text}`)).toEqual([
      "a: Skip to main content",
      "a: Home",
      ...GLASS_PLACE_STOPS,
      "a: Your account",
      "button: Sign out",
      "input: ",
      "input: ",
      "button: Find matches",
      "input: ",
      "input: ",
      "input: ",
      "button: Find connections",
      "a: Find paths",
      "a: Back to the case",
      "a: Back to Home",
      ...FOOTER_TAB_STOPS,
    ]);
    const found = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")));
    expect(focusable(found.text).map((s) => `${s.tag}: ${s.text}`).slice(4 + GLASS_PLACE_STOPS.length)).toEqual(["input: ", "input: ", "button: Find matches", "a: Show routes at 3 degrees", "a: Find paths", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS]);
  });

  it("EX19: the GOV.UK tree serves the page; the lists and the case page name it", async () => {
    const page = PAGES.find((p) => p.path === PATH);
    expect(page?.id).toBe("find-connections");
    expect(page?.trees).toEqual(["govuk"]);
    expect(page?.methods).toEqual(["GET"]);
    expect(read(PAGES_DIR, "tree-govuk", "routes.yaml")).toMatch(/^ {2}- \/cases\/connections$/m);
    const view = caseView(
      ROUTE_CASE,
      { id: ROUTE_CASE, name: "Supplier routes", created_at: "2026-10-02T09:05:00Z", created_by: "acct", owning_unit: UNIT, domains: [], datasets: [] },
      { priority: "", requirements: [] },
      [],
      [{ id: ROUTE_CASE, name: "Supplier routes", created_at: "2026-10-02T09:05:00Z", created_by: "acct", domains: [], tab_hidden: false, datasets: [], dataset_ids: [], level: "viewer" }],
    );
    expect(view?.connections).toBe(q(ROUTE_CASE));
    // Slice C1: the case page's link comes from casePartsWords.ts and the pages served (case-parts.test.ts).
    expect(casePartLinks("c", new Set(["/cases/connections"])).flatMap((g) => g.links.map((l) => l.href))).toEqual(["/cases/connections?case=c"]);
    const g = await world();
    for (const method of ["post", "put", "patch", "delete"] as const) {
      const r = await request(g.app)[method](q(ROUTE_CASE)).set("Cookie", g.cookie).set("X-CSRF-Token", g.csrf).type("form").send({ _csrf: g.csrf, from: "r-halloran", to: "r-clearwater" });
      expect(r.status, method).toBe(404);
    }
    expect(calls(g.conduit)).toEqual([]);
  });

  it("EX20: each read as the person with nothing of the browser's; markup drawn as text; a hidden end answers as an unknown one", async () => {
    const w = await world();
    const res = await getAs(w, q(ROUTE_CASE, { from_name: "<b>hal</b>", to_name: "clearwater", step: "match" })).set("Origin", "http://example.invalid").set("Referer", "http://example.invalid/x");
    expect(w.conduit.calls).toHaveLength(2 + CASE_FRAME_READS.length);
    for (const call of w.conduit.calls) {
      expect(call.headers["authorization"]).toBe(`Bearer ${w.reader.token}`);
      for (const header of ["cookie", "origin", "referer", "x-csrf-token"]) expect(call.headers[header], header).toBeUndefined();
    }
    expect(mainOf(res.text)).toContain("&lt;b&gt;hal&lt;/b&gt;");
    // Rule 4: the route through the yard above the reader's clearance is not theirs; a reader cleared for it is shown it, by the route.
    const plain = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")));
    expect(strip(plain.text)).not.toContain("Marlow");
    const cleared = await world({ clearance: 5 });
    const theirs = await getAs(cleared, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")));
    expect(routeGroups(theirs.text)[0]?.routes).toEqual([TWO, "R. Halloran → Delivered to → Marlow Yard → Supplies → Clearwater Freight"]);
    // The hidden yard as an end answers exactly as an end that does not exist.
    const hidden = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-hidden")));
    const missing = await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-nothing")));
    expect(mainOf(hidden.text).replace(/r-hidden/g, "X")).toBe(mainOf(missing.text).replace(/r-nothing/g, "X"));
    // Suggest never offers what the reader may not see.
    expect(radiosOf((await getAs(w, q(ROUTE_CASE, { from_name: "marlow", to_name: "clearwater", step: "match" }))).text, "from")).toEqual([]);
  });

  describe("EX21: each check is red against the real page with one thing changed", () => {
    it("EX21: the body's check fails for _csrf or a name sent; the groups' for a degree dropped, more dropped, a fixed reach", async () => {
      const real = [CONNECT(ROUTE_CASE, "r-halloran", "r-clearwater")];
      expect(bodyProblems(real, real)).toEqual([]);
      const withCsrf = `POST /v1/investigations/${ROUTE_CASE}/connections ${JSON.stringify({ source: "r-halloran", target: "r-clearwater", _csrf: "t" })}`;
      expect(bodyProblems([withCsrf], [withCsrf])).not.toEqual([]);
      const withName = `POST /v1/investigations/${ROUTE_CASE}/connections ${JSON.stringify({ source: "r-halloran", target: "r-clearwater", from_name: "halloran" })}`;
      expect(bodyProblems([withName], real)).not.toEqual([]);
      const w = await world();
      const wide = (await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater", { upto: "3" })))).text;
      expect(routeGroups(wide)).toHaveLength(2);
      expect(routeGroups(wide.replace(/<div class="connections-degree"><h3>At 2 degrees<\/h3>[\s\S]*?<\/div>/, ""))).toHaveLength(1);
      const many = (await getAs(w, q("c-many", { from_name: "western", to_name: "eastern", step: "find", from: "m-from", to: "m-to" }))).text;
      expect(routeGroups(many)[0]?.said).toEqual(["More routes at this degree than are shown (10 shown)."]);
      expect(routeGroups(many.replace("<p>More routes at this degree than are shown (10 shown).</p>", ""))[0]?.said).toEqual([]);
      const none = (await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-lonely")))).text;
      expect(reachSaid(none)).toEqual(["No route was found up to 6 degrees."]);
      expect(reachSaid(none.replace("up to 6 degrees", "up to 8 degrees"))).not.toEqual(["No route was found up to 6 degrees."]);
    });

    it("EX21: the 422 shown raw and an empty answer for a failure are each found", async () => {
      const w = await world();
      const same = (await getAs(w, q(ROUTE_CASE, FIND("r-halloran", "r-halloran")))).text;
      expect(mainText(same)).not.toContain(SAME_NODE);
      expect(mainText(same.replace("From and To are the same node", "Value error, From and To are the same node"))).toContain(SAME_NODE);
      const failed = await world({ answers: { connections: { status: 500, body: {} } } });
      const res = (await getAs(failed, q(ROUTE_CASE, FIND("r-halloran", "r-clearwater")))).text;
      expect(failedProblems(res)).toEqual([]);
      expect(failedProblems(res.replace('<p role="alert">', '<p role="alert"></p><h2 id="routes">Routes</h2><p>No route was found up to 6 degrees.</p><p>'))).not.toEqual([]);
      expect(structureProblems(res.replace("<form", '<form method="post" action="/cases/connections"><input type="radio" name="x"></form><form'), [FORM])).not.toEqual([]);
    });
  });

  it("EX22: every field of each model is drawn or named as left out; a drawn field changes the page and a left-out one does not", async () => {
    const w = await world();
    const ask = async (route: "connections" | "suggest", body: unknown): Promise<string> => {
      w.fixture.answers = { [route]: { status: 200, body } } as ExploreConduitOptions["answers"];
      const at = route === "suggest" ? q(ROUTE_CASE, { from_name: "halloran", to_name: "clearwater", step: "match" }) : q(ROUTE_CASE, FIND("r-halloran", "r-clearwater"));
      const res = await getAs(w, at);
      return `${res.status} ${mainOf(res.text).replace(/nonce="[^"]*"/g, "")}`;
    };
    w.fixture.answers = {};
    const realConnections = (await (await fetch(`${w.conduit.url}/v1/investigations/${ROUTE_CASE}/connections`, { method: "POST", headers: { Authorization: `Bearer ${w.reader.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ source: "r-halloran", target: "r-clearwater" }) })).json()) as Record<string, unknown>;
    const realSuggest = (await (await fetch(`${w.conduit.url}/v1/investigations/${ROUTE_CASE}/suggest`, { method: "POST", headers: { Authorization: `Bearer ${w.reader.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ query: "halloran", limit: 10, mode: "contains", ignore_case: true }) })).json()) as Record<string, unknown>;
    const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
    const path0 = (b: Record<string, unknown>): Record<string, unknown> => (b["paths"] as Record<string, unknown>[])[0]!;
    const changes: Record<string, ["connections" | "suggest", Record<string, unknown>, (b: Record<string, unknown>) => Record<string, unknown>, Record<string, unknown>]> = {
      // `searched_to` is the degree whenever a route is found (`connections.py`'s `at`), and the reader holds it to that.
      Connections: ["connections", realConnections, (b) => b, { degree: 3, paths: [], more: true, searched_to: 5 }],
      Path: ["connections", realConnections, path0, { nodes: [(path0(realConnections)["nodes"] as unknown[])[0], wireNode({ id: "r-pier", type: "Site", properties: { name: "Pier Office" } }), (path0(realConnections)["nodes"] as unknown[])[2]], edges: [...(path0(realConnections)["edges"] as Record<string, unknown>[])].map((e) => ({ ...e, type: "MOORED_AT" })), length: 7 }],
      SuggestResponse: ["suggest", realSuggest, (b) => b, { nodes: [], more: true, source: "index", limited: true, limited_why: "unreachable" }],
    };
    const found: string[] = [];
    for (const [model, [route, real, inside, other]] of Object.entries(changes)) {
      const census = CENSUS[model as keyof typeof CENSUS];
      const base = await ask(route, real);
      expect(base.startsWith("200 "), model).toBe(true);
      for (const field of [...census.drawn, ...census.left]) {
        const body = copy(real);
        inside(body)[field] = other[field];
        const changed = (await ask(route, body)) !== base;
        const drawn = (census.drawn as readonly string[]).includes(field);
        if (drawn && !changed) found.push(`${model}.${field} is said to be drawn, but a new value changes nothing`);
        if (!drawn && changed) found.push(`${model}.${field} is said to be left out, but a new value changes the page`);
      }
    }
    expect(found).toEqual([]);
  }, 30_000);
});

/** A failed read: the alert, and no route or match drawn (EX17). */
function failedProblems(html: string): string[] {
  const found: string[] = [];
  const main = mainOf(html);
  if (!/<p role="alert">The connections could not be read just now\. Nothing is shown, and nothing has changed\. Try again in a few minutes\.<\/p>/.test(main)) found.push("the page does not say, as an alert, that the connections could not be read");
  if (/<(ol|fieldset)\b|id="routes"/.test(main)) found.push("a failed read draws routes or matches");
  return found;
}
