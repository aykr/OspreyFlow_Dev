/**
 * The case map's dates, their data side (0.7.5 group 4, the owner's point e, D: "a date strip under the map, like the graph's, with its
 * dates shared with the graph; places with events in the chosen dates drawn in full colour; places without, and the links touching them,
 * dimmed; the Places list and the count under the title follow the dates; the Trail's clock unchanged"). The dates are the graph
 * timeline's own `from` and `to` (GG3h, `windowOf`), carried by the case's Graph and Map tabs both ways (FE2's tabs replaced the Graph | Map switch). Which places have events in them is the
 * hotspot read asked again with the window (`EventFilter.window`, `intervalOf`): the categorical histogram of events by their place
 * (`target_id`), over the case and this render's own items, as the person; its access is the analytics adapter's `WHERE` (rule 3), proved
 * at the route by `tests/services/api/test_analytics_hidden_end_routes.py`'s date-strip cases, asked exactly as `caseMapDates.ts` sends it.
 *
 * Which test fails if it is broken (rule 12):
 *  - the windowed read not the hotspot read with the window, or not over this render's items (a place lit by another case's events)  -> MD1
 *  - a bucket for an item that is not a place, or a count of 0, lighting a place; a place with events left dim                      -> MD1
 *  - no dates asked and a read made anyway, or places dimmed                                                                        -> MD2
 *  - a failed read dimming every place (an empty answer said as "no events"), or a 401 not ending the session                       -> MD3
 *  - a link touching a dim place drawn in full                                                                                      -> MD4
 *  - the Places list or its count not following the dates; the module not told which places are lit                                -> MD5
 *  - a refused window dimming anything, or read                                                                                     -> MD5
 *  - the dates not carried by the Graph and Map tabs, either way                                                                     -> MD6
 *  - the trail's own clock (`trail_from`, `trail_to`) taken for the dates                                                           -> MD5
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { datesPart, dimmedLinks } from "../../server/caseMapDates.js";
import type { Call, Reply } from "../../server/conduit.js";
import type { Place } from "../../server/views/caseMapWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { switchReads } from "../support/analyticsSeam.js";
import { GRAPH_MAP, graphMapWorld } from "./support/graphMapWorld.js";
import { MAP, mapWorld } from "./support/mapWorld.js";

afterEach(async () => {
  switchReads({});
  await closeAll();
});

const place = (name: string): Place => ({ name, type: "Location", where: "", lat: 51.4, lng: -1.1, colour: "ch-1", shape: "circle" });
const PLACES = [place("Yard 03"), place("Gate"), place("Wing F")];
const INDEX = new Map([["n-yard", 0], ["n-gate", 1], ["n-wing", 2]]);
const NODES = ["n-wing", "n-yard", "n-person", "n-gate", "n-yard"];
const WINDOW = { from: "2026-03-08", to: "2026-03-21" };
const ended = (): never => {
  throw new Error("ended");
};

/** A stub Conduit that records each call and answers by its request. */
function stub(answer: (what: Call) => Reply): { call: (what: Call) => Promise<Reply>; calls: Call[] } {
  const calls: Call[] = [];
  return { calls, call: async (what) => (calls.push(what), answer(what)) };
}
const ok = (body: unknown): Reply => ({ status: 200, json: body }) as Reply;

describe("which places have events in the chosen dates (the data side)", () => {
  it("MD1: one read, the hotspot read with the window over this render's items; a place is lit by its own bucket alone", async () => {
    const conduit = stub(() => ok({ bucketing: "categorical", buckets: [{ label: "n-wing", count: 3 }, { label: "n-person", count: 9 }, { label: "n-gate", count: 0 }], total: 12 }));
    const part = await datesPart(conduit.call, "case-1", NODES, PLACES, INDEX, WINDOW, ended);
    expect(conduit.calls).toEqual([
      {
        method: "POST",
        path: "/v1/analytics/histogram",
        json: {
          filter: { investigation_scope: "case-1", node_ids: ["n-gate", "n-person", "n-wing", "n-yard"], window: { valid_from: "2026-03-08T00:00:00Z", valid_to: "2026-03-22T00:00:00Z" } },
          bucketing: "categorical",
          field: "target_id",
        },
      },
    ]);
    expect(part?.lit).toEqual([2]);
    expect(part?.says).toBe("1 of 3 places has events in these dates; the others are dimmed. The graph uses the same dates.");
    expect(part?.withEvents).toBe("1 with events 8 March 2026 to 21 March 2026");
  });

  it("MD2: no dates chosen: no read, and nothing is dimmed", async () => {
    const conduit = stub(() => ok({}));
    expect(await datesPart(conduit.call, "case-1", NODES, PLACES, INDEX, null, ended)).toBeUndefined();
    expect(conduit.calls).toEqual([]);
  });

  it("MD3: a read that fails dims nothing and says so; a 403 names the right; a 401 ends the session", async () => {
    const failed = await datesPart(stub(() => ({ status: 502, json: {} }) as Reply).call, "case-1", NODES, PLACES, INDEX, WINDOW, ended);
    expect(failed?.lit).toEqual([0, 1, 2]);
    expect(failed?.problem).toBe("Which places have events in these dates could not be read just now, so every place is shown in full. Try again in a few minutes.");
    const refused = await datesPart(stub(() => ({ status: 403, json: { detail: { error: "right_required", right: "investigate" } } }) as Reply).call, "case-1", NODES, PLACES, INDEX, WINDOW, ended);
    expect(refused?.lit).toEqual([0, 1, 2]);
    expect(refused?.problem).toBe("You need the right “Investigate” to see which places have events in these dates, so every place is shown in full. Ask an administrator to give it to you.");
    await expect(datesPart(stub(() => ({ status: 401, json: {} }) as Reply).call, "case-1", NODES, PLACES, INDEX, WINDOW, ended)).rejects.toThrow("ended");
  });

  it("MD4: a link is dimmed when either of its places is", () => {
    expect(dimmedLinks([{ from: 0, to: 2 }, { from: 2, to: 2 }, { from: 1, to: 2 }], [2])).toEqual([true, false, true]);
    expect(dimmedLinks([{ from: 0, to: 1 }], undefined)).toEqual([false]);
  });
});

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const pageData = (html: string): Record<string, unknown> => JSON.parse(doc(html).querySelector("#page-data")?.textContent ?? "{}") as Record<string, unknown>;
const DEPOT = (i: number): string => `Depot ${String.fromCharCode(65 + i)}`;

describe("the case map with dates chosen", () => {
  it("MD5: the windowed read is sent as the person; the places' caption and rows follow the dates; the module is told which are lit", async () => {
    const page = await openPage(`${MAP}&from=2026-03-08&to=2026-03-21`, { recording: mapWorld() });
    expect(page.status).toBe(200);
    // The hotspot read and its windowed twin; the date strip's own read of the events by day (F04c) is not one of them (`map-strip.test.ts`).
    const hotspots = (sent: { request: string; body: string }[]): { filter: { window?: unknown } }[] =>
      sent.filter((s) => s.request === "POST /v1/analytics/histogram").map((s) => JSON.parse(s.body) as { bucketing: string; filter: { window?: unknown } }).filter((b) => b.bucketing === "categorical");
    const windowed = hotspots(page.conduit.sent);
    expect(windowed.map((b) => b.filter.window ?? null)).toEqual([null, { valid_from: "2026-03-08T00:00:00Z", valid_to: "2026-03-22T00:00:00Z" }]);
    const table = doc(page.html).querySelector("#case-map-places table");
    expect(words(table?.querySelector("caption"))).toBe("4 of 12 places have events in these dates; the others are dimmed. The graph uses the same dates.");
    const rows = Array.from(table?.querySelectorAll("tbody tr") ?? []).map((r) => [words(r.querySelector("th")), words(r.querySelector("td:last-child"))]);
    const lit = [0, 2, 7, 11].map(DEPOT);
    for (const [name, said] of rows) expect([name, said]).toEqual([name, lit.includes(name as string) ? "Events" : "None (dimmed)"]);
    const dates = pageData(page.html)["dates"] as { lit: number[]; from: string; to: string };
    expect(dates.from).toBe("2026-03-08");
    expect(dates.to).toBe("2026-03-21");
    expect(dates.lit.map((i) => rows[i]?.[0])).toEqual(expect.arrayContaining(lit));
    expect(dates.lit).toHaveLength(4);
    // Without dates, no windowed read and no column; a refused window is said and dims nothing.
    const whole = await openPage(MAP, { recording: mapWorld() });
    expect(hotspots(whole.conduit.sent)).toHaveLength(1);
    expect(pageData(whole.html)["dates"]).toBeUndefined();
    const reversed = await openPage(`${MAP}&from=2026-03-21&to=2026-03-08`, { recording: mapWorld() });
    expect(reversed.status).toBe(200);
    expect(hotspots(reversed.conduit.sent)).toHaveLength(1);
    expect(words(doc(reversed.html).querySelector("main"))).toContain("The window ends before it starts.");
    // The trail's clock is its own: its fields light nothing.
    const trail = await openPage(`${MAP}&trail_from=2026-03-08T00:00&trail_to=2026-03-21T00:00`, { recording: mapWorld() });
    expect(pageData(trail.html)["dates"]).toBeUndefined();
  }, 60_000);

  it("MD6: the case's Graph and Map tabs carry the dates both ways", async () => {
    const map = await openPage(`${GRAPH_MAP}&from=2026-03-08&to=2026-03-21`, { recording: graphMapWorld() });
    expect(map.status).toBe(200);
    const graphLink = Array.from(doc(map.html).querySelectorAll("main nav a")).find((a) => words(a) === "Graph");
    expect(graphLink?.getAttribute("href")).toBe("/cases/graph?case=k-depots&from=2026-03-08&to=2026-03-21");
    const graph = await openPage("/cases/graph?case=c-harbour&from=2026-03-01&to=2026-03-31", { recording: "graph-timeline" });
    expect(graph.status).toBe(200);
    const mapLink = Array.from(doc(graph.html).querySelectorAll("main nav a")).find((a) => words(a) === "Map");
    expect(mapLink?.getAttribute("href")).toBe("/cases/map?case=c-harbour&graph=now&from=2026-03-01&to=2026-03-31");
  }, 60_000);
});
