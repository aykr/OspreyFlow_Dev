/**
 * The pathfinder on the live graph, its parts with no browser in them (slice GG4g2; scenario EX's rows EX33 to EX35): the one route
 * read through the `/v1` forwarder, which route is lit, what is said of an item the graph does not hold, and putting the drawing back.
 * The page module wires these to the canvas; the keyboard cases are `keyboard/live-graph.spec.ts`'s LF1 to LF4.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a body of anything but the four fields, a read without the page's token, a second read for Next route           -> EX33
 *  - an item the graph does not hold lit, drawn or added; the count of them not said; no way to the route as a table   -> EX34
 *  - the drawing not put back as it was when the routes are closed                                                     -> EX35
 */
import { describe, expect, it } from "vitest";

import { PATH_HOPS, PATH_ROUTES, PATH_WORDS, findPaths, lightRoute, routeCycle, routeSaid, tableHref } from "../../modules/graph/livePaths.js";
import type { LiveRoute } from "../../modules/graph/livePaths.js";
import { LIVE_WORDS } from "../../server/views/liveGraphWords.js";
import { wireEdge, wireNode } from "./exploreConduit.js";

const node = (id: string, name: string, type = "Site") => wireNode({ id, type, properties: { name } });
const edge = (id: string, type: string, source: string, target: string) => wireEdge({ id, type, source, target, occurrences: 1 });
/** Two routes from n0 to n3 as the route answers them: through a depot the graph does not hold, then along the graph's own line. */
const ANSWER = [
  { nodes: [node("n0", "Item n0"), node("x-depot", "Eastern Depot"), node("n3", "Item n3")], edges: [edge("xe-1", "DELIVERED_TO", "n0", "x-depot"), edge("xe-2", "SUPPLIES", "x-depot", "n3")], length: 2 },
  { nodes: [node("n0", "Item n0"), node("n1", "Item n1"), node("n2", "Item n2"), node("n3", "Item n3")], edges: [edge("ne0", "KNOWS", "n0", "n1"), edge("ne1", "KNOWS", "n1", "n2"), edge("ne2", "KNOWS", "n2", "n3")], length: 3 },
];

interface Sent {
  url: string;
  init: RequestInit;
}
const fetcherOf = (status: number, body: unknown, sent: Sent[]) => async (url: string, init: RequestInit): Promise<Response> => {
  sent.push({ url, init });
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
};

/** A graph as the live page's drawing is to this module: a colour and a highlight on each item. */
function fakeDrawing(ids: string[]) {
  const attrs = new Map(ids.map((id) => [id, { color: `#00${id.length}`, highlighted: false } as Record<string, unknown>]));
  return {
    attrs,
    hasNode: (id: string) => attrs.has(id),
    forEachNode: (cb: (id: string) => void) => attrs.forEach((_v, id) => cb(id)),
    getNodeAttribute: (id: string, key: string) => attrs.get(id)?.[key],
    setNodeAttribute: (id: string, key: string, value: unknown) => {
      const a = attrs.get(id);
      if (a) a[key] = value;
    },
  };
}

describe("the pathfinder on the live graph (scenario EX)", () => {
  it("EX33: one POST of exactly the four fields through the forwarder with the page's token; the routes read in order; Next and Previous route move through that one answer", async () => {
    const sent: Sent[] = [];
    const read = await findPaths("k-harbour", "csrf-token-1", "n0", "n3", fetcherOf(200, ANSWER, sent));
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe("/v1/investigations/k-harbour/paths");
    expect(sent[0]?.init.method).toBe("POST");
    expect((sent[0]?.init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-token-1");
    expect(JSON.parse(String(sent[0]?.init.body))).toEqual({ source: "n0", target: "n3", max_hops: PATH_HOPS, k: PATH_ROUTES });
    expect(Object.keys(JSON.parse(String(sent[0]?.init.body))).sort()).toEqual(["k", "max_hops", "source", "target"]);
    expect("routes" in read).toBe(true);
    const routes = (read as { routes: LiveRoute[] }).routes;
    expect(routes.map((r) => r.nodes.map((n) => n.label))).toEqual([["Item n0", "Eastern Depot", "Item n3"], ["Item n0", "Item n1", "Item n2", "Item n3"]]);
    const cycle = routeCycle(routes.length);
    expect(cycle.at()).toBe(0);
    expect(cycle.next()).toBe(1);
    expect(cycle.next()).toBe(0);
    expect(cycle.previous()).toBe(1);
    expect(sent).toHaveLength(1);
    // A refusal, a failure and a broken answer each say so, in words, and light nothing.
    for (const [status, body] of [[403, { detail: { error: "right_required" } }], [404, { error: "investigation_not_found" }], [500, {}], [200, [{ nodes: [] }]]] as const) {
      const said = await findPaths("k-harbour", "t", "n0", "n3", fetcherOf(status, body, []));
      expect("says" in said, String(status)).toBe(true);
    }
    expect(await findPaths("k-harbour", "t", "n0", "n3", fetcherOf(200, [], []))).toEqual({ says: PATH_WORDS.none(PATH_HOPS) });
  });

  it("EX34: a route's item the graph does not hold is counted and said, never lit; the route as a table is a link to the paths page", async () => {
    const routes = ((await findPaths("k-harbour", "t", "n0", "n3", fetcherOf(200, ANSWER, []))) as { routes: LiveRoute[] }).routes;
    const drawing = fakeDrawing(["n0", "n1", "n2", "n3", "n4"]);
    const lit = lightRoute(drawing, routes[0] as LiveRoute, "#quiet");
    expect(lit.lit).toEqual(["n0", "n3"]);
    expect(lit.notHeld).toBe(1);
    expect(drawing.hasNode("x-depot")).toBe(false);
    expect(routeSaid(routes[0] as LiveRoute, 0, routes.length, lit.notHeld)).toEqual({
      route: "Route 1 of 2: 2 links. Item n0 → Delivered to → Eastern Depot → Supplies → Item n3",
      notHeld: "1 of this route's items is not on the graph.",
    });
    expect(routeSaid(routes[1] as LiveRoute, 1, routes.length, 0).notHeld).toBeNull();
    expect(PATH_WORDS.notHeld(2)).toBe("2 of this route's items are not on the graph.");
    // The page's dialogs say the module's words (the server draws them, the module fills them).
    expect([LIVE_WORDS.pathsTitle, LIVE_WORDS.pathsTo, LIVE_WORDS.pathsSend, LIVE_WORDS.pathsNext, LIVE_WORDS.pathsPrevious, LIVE_WORDS.pathsClose, LIVE_WORDS.pathsAsTable]).toEqual([PATH_WORDS.title, PATH_WORDS.to, PATH_WORDS.send, PATH_WORDS.next, PATH_WORDS.previous, PATH_WORDS.close, PATH_WORDS.asTable]);
    expect(tableHref("k-harbour", "n0", "n3")).toBe("/cases/paths?case=k-harbour&step=find&from=n0&to=n3&links=6&routes=3#routes");
    // Lit: the route's items held, highlighted; every other item drawn quiet.
    expect(drawing.attrs.get("n0")?.["highlighted"]).toBe(true);
    expect(drawing.attrs.get("n1")?.["color"]).toBe("#quiet");
    expect(drawing.attrs.get("n4")?.["color"]).toBe("#quiet");
  });

  it("EX35: closing the routes puts every item back as it was drawn, and a second route lit after the first is put back the same", async () => {
    const routes = ((await findPaths("k-harbour", "t", "n0", "n3", fetcherOf(200, ANSWER, []))) as { routes: LiveRoute[] }).routes;
    const drawing = fakeDrawing(["n0", "n1", "n2", "n3", "n4"]);
    const before = JSON.stringify([...drawing.attrs]);
    const first = lightRoute(drawing, routes[0] as LiveRoute, "#quiet");
    first.restore();
    expect(JSON.stringify([...drawing.attrs])).toBe(before);
    const second = lightRoute(drawing, routes[1] as LiveRoute, "#quiet");
    expect(second.lit).toEqual(["n0", "n1", "n2", "n3"]);
    expect(drawing.attrs.get("n4")?.["color"]).toBe("#quiet");
    second.restore();
    expect(JSON.stringify([...drawing.attrs])).toBe(before);
  });
});
