/**
 * Metrics on the case's live graph page, with no browser in it (slice GG4i2; ADR-029, ADR-139 decisions 6 and 7; scenario MT of
 * `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). `tests/glass_trees/test_govuk_metrics_scenario.py` holds the scenario and this file in
 * step, and holds the fixture's world to the real routes.
 *
 * The server half runs on the real service for the GOV.UK tree against the cases page's fixture Conduit: the page draws the panel folded
 * inside the canvas region, which stays hidden without scripts. The module's calls (`modules/graph/liveMetrics.ts`) run here over a fake
 * forwarder, and the fixture Conduit (`metricsConduit.ts`) is held to each refusal the real routes made, asked as they were asked.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";
import { createWorkingSet } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { LIVE_WORDS } from "../../server/views/liveGraphWords.js";
import { METRICS_WORDS, legendLines, metricsCalls } from "../../modules/graph/liveMetrics.js";
import { RANK_WORDS } from "@ospreyflow/glass-shared";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduit } from "./casesConduit.js";
import { METRICS_WORLD, metricsFixture, metricsSnapshot } from "./metricsConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CASE = "k-harbour";
const UNIT = "keyboard-unit";

// ------------------------------------------------------------------------------------------------ the server half

const conduits: CasesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

describe("the page the server draws", () => {
  it("MT1: the Ranking section is drawn folded, inside the canvas region that stays hidden without scripts, and the server asks no metric", async () => {
    const token = bearer();
    const cases = [{ id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } }] as Case[];
    const conduit = await casesConduit(byRole({ readers: [{ token, unit: UNIT, rights: ["investigate", "run_analysis"], levels: { [CASE]: "viewer" } }], cases, views: [] }));
    conduits.push(conduit);
    const app = createApp({
      store: new MemorySessionStore({ clock: testClock() }),
      identityProvider: providerFor(token),
      sessionSecret: generateSecret(48),
      pages: PAGES,
      tree: "govuk",
      sessionEvents: noSessionEvents,
      forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
      assets: { dir: PAGES_DIR, manifest: { "modules/graph/live-graph.page.ts": "live-graph.page-ABCD1234.js" } },
    });
    const cookie = cookieFrom(await request(app).get("/session/sign-in"));
    conduit.calls.splice(0);
    const res = await request(app).get(`/cases/graph?case=${CASE}`).set("Cookie", cookie);
    expect(res.status).toBe(200);
    const html = res.text;
    const region = /<div class="live-graph__graph" id="live-graph"[^>]*hidden>([\s\S]*?)<p id="live-graph-scripts-off">/.exec(html)?.[1] ?? "";
    expect(region).toContain('id="live-metrics"');
    // The owner's answer 2 (5 December 2026): Ranking is a display option in the toolbar beside Layout, outside the region, its
    // figures moved by the module to the side column's Metrics panel.
    const toolbar = /<div class="live-graph__toolbar-canvas" id="live-graph-toolbar-canvas" hidden>([\s\S]*?)<p id="graph-draw-hint"/.exec(html)?.[1] ?? "";
    expect(toolbar).toMatch(/<button type="button" class="govuk-button govuk-button--secondary" data-action="ranking-fold" aria-expanded="false" aria-controls="live-metrics-body">Ranking<\/button>/);
    expect(region).not.toContain('data-action="ranking-fold"');
    expect(region).toMatch(/<div id="live-metrics-body" hidden>/);
    // Batch 2 (0.7.5, REQ-006 and REQ-021): each list is named by its fieldset's legend, its choices drawn by the module as radios
    // when short (`modules/graph/choice.ts`).
    expect(region).toContain(`<legend class="govuk-fieldset__legend">${LIVE_WORDS.rankBy}</legend><div id="live-metrics-by"></div>`);
    expect(region).toContain(`<legend class="govuk-fieldset__legend">${LIVE_WORDS.compareWith}</legend><div id="live-metrics-compare"></div>`);
    expect(conduit.calls.map((c) => c.url).filter((u) => /compute|connection-strength|rarity/.test(u))).toEqual([]);
  });
});

// ------------------------------------------------------------------------------------------------ the module's calls

interface Asked {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

type Answer = { status: number; body: unknown } | "cut";
function forwarder(answer: (url: string) => Answer) {
  const asked: Asked[] = [];
  const fetcher = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>));
    asked.push({ url: input, method: init.method ?? "GET", headers, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const a = answer(input);
    if (a === "cut") throw new TypeError("Failed to fetch");
    return new Response(typeof a.body === "string" ? a.body : JSON.stringify(a.body), { status: a.status, headers: { "Content-Type": "application/json" } });
  };
  return { asked, fetcher };
}

function storeOf(reader = "analyst") {
  const ws = createWorkingSet();
  ws.store.getState().applyDelta(metricsSnapshot(reader) as never);
  return ws.graph;
}
function bigStore(count: number) {
  const ws = createWorkingSet();
  const at = "2026-01-01T00:00:00Z";
  const nodes = Array.from({ length: count }, (_, i) => ({ id: `h${i}`, type: "Person", properties: { name: `Item h${i}` }, provenance: { state: "asserted", sources: [], first_seen: at }, handling: { classification: "OFFICIAL", handling_code: "P", originator: "u", owning_unit: "u" }, audit: { created_at: at, created_by: "loader" } }));
  ws.store.getState().applyDelta({ seq: 1, op: "snapshot", withheld: false, nodes, edges: [] } as never);
  return ws.graph;
}

const A = METRICS_WORLD.answers;

describe("the module's calls", () => {
  it("MT12: each call goes to the page's own origin with the page's anti-forgery token and no credential", async () => {
    const f = forwarder((url) => (url.includes("connection-strength") ? { status: 200, body: A.strength["analyst"] } : url.includes("rarity") ? { status: 200, body: A.rarity["analyst"] } : url.endsWith("/v1/me/rights") ? { status: 200, body: A.rights["analyst"] } : { status: 200, body: A.compute["analyst|degree"] }));
    const calls = metricsCalls(CASE, "csrf-of-the-page", f.fetcher);
    const graph = storeOf();
    await calls.rights();
    await calls.values("degree", graph);
    await calls.values("connection_strength", graph);
    await calls.values("shared_attribute_rarity", graph);
    expect(f.asked.map((a) => `${a.method} ${a.url}`)).toEqual([
      "GET /v1/me/rights",
      `POST /v1/investigations/${CASE}/compute/degree`,
      `POST /v1/investigations/${CASE}/connection-strength`,
      `POST /v1/investigations/${CASE}/rarity`,
    ]);
    for (const a of f.asked.slice(1)) {
      expect(a.headers["X-CSRF-Token"]).toBe("csrf-of-the-page");
      expect(Object.keys(a.headers).map((h) => h.toLowerCase())).not.toContain("authorization");
    }
    expect(f.asked.slice(1).map((a) => a.body)).toEqual([{}, { edge_ids: null }, { scope: "dataset", pairs: [] }]);
  });

  it("MT1: the values are the route's, each strength the item's strongest link", async () => {
    const f = forwarder((url) => (url.includes("connection-strength") ? { status: 200, body: A.strength["analyst"] } : { status: 200, body: A.compute["analyst|clique_metric"] }));
    const calls = metricsCalls(CASE, "t", f.fetcher);
    const clique = await calls.values("clique_metric", storeOf());
    expect("values" in clique && clique.values).toEqual((A.compute["analyst|clique_metric"] as { values: Record<string, number> }).values);
    const strength = await calls.values("connection_strength", storeOf());
    expect("values" in strength && strength.values["p-hale"]).toBe(0.9);
    expect("values" in strength && strength.values["r-3"]).toBe(0.8);
  });

  it("MT7: at 20,000 items or more nothing is sent for a network measure, and a job answer is said the same way, never as values", async () => {
    const f = forwarder(() => ({ status: 200, body: A.huge["analyst|degree"] }));
    const calls = metricsCalls(CASE, "t", f.fetcher);
    expect(await calls.values("degree", bigStore(20_000))).toEqual({ refused: RANK_WORDS.tooLarge });
    expect(f.asked).toEqual([]);
    expect(await calls.values("degree", bigStore(19_999))).toEqual({ refused: RANK_WORDS.tooLarge });
    expect(f.asked).toHaveLength(1);
  });

  it("MT8: the rights are read from GET /v1/me/rights; a 403 is said in words, a reader without the right told which right", async () => {
    const calls = metricsCalls(CASE, "t", forwarder(() => ({ status: 200, body: A.rights["investigator"] })).fetcher);
    expect(await calls.rights()).toEqual(A.rights["investigator"]?.rights);
    expect(await metricsCalls(CASE, "t", forwarder(() => ({ status: 500, body: "Internal Server Error" })).fetcher).rights()).toBeNull();
    expect(await metricsCalls(CASE, "t", forwarder(() => ({ status: 200, body: { rights: "investigate" } })).fetcher).rights()).toBeNull();
    const refusedCompute = METRICS_WORLD.refusals["compute"]?.["no_right"];
    const refusedStrength = METRICS_WORLD.refusals["strength"]?.["no_right"];
    const compute = metricsCalls(CASE, "t", forwarder(() => ({ status: refusedCompute?.status ?? 0, body: refusedCompute?.body })).fetcher);
    expect(await compute.values("degree", storeOf())).toEqual({ refused: RANK_WORDS.needsRight });
    const strength = metricsCalls(CASE, "t", forwarder(() => ({ status: refusedStrength?.status ?? 0, body: refusedStrength?.body })).fetcher);
    expect(await strength.values("connection_strength", storeOf())).toEqual({ refused: METRICS_WORDS.noInvestigate });
  });

  it("MT18: a call that fails, a case gone, no answer or a body that is not the route's is said, never a part of a ranking", async () => {
    const answers: Answer[] = [
      { status: 500, body: { detail: "Internal Server Error" } },
      { status: 429, body: { detail: "slow down" } },
      "cut",
      { status: 200, body: { mode: "sync", values: { "p-hale": "twelve" } } },
      { status: 200, body: { mode: "sync" } },
      { status: 200, body: "not json at all" },
    ];
    for (const answer of answers) {
      const calls = metricsCalls(CASE, "t", forwarder(() => answer).fetcher);
      expect(await calls.values("degree", storeOf())).toEqual({ refused: METRICS_WORDS.failed });
    }
    const gone = METRICS_WORLD.refusals["compute"]?.["no_case"];
    const calls = metricsCalls(CASE, "t", forwarder(() => ({ status: gone?.status ?? 0, body: gone?.body })).fetcher);
    expect(await calls.values("degree", storeOf())).toEqual({ refused: METRICS_WORDS.caseGone });
    const rarity = metricsCalls(CASE, "t", forwarder(() => ({ status: 200, body: { scope: "dataset", node_values: [] } })).fetcher);
    expect(await rarity.values("shared_attribute_rarity", storeOf())).toEqual({ refused: METRICS_WORDS.failed });
    expect(METRICS_WORDS.failed).toBe("This could not be ranked just now. Nothing is shown. Try again in a few minutes.");
  });

  it("MT14: the strength legend in the React legend's words: the case's composition marked as its override, each influencer and its layer", () => {
    const legend = (A.strength["analyst"] as { legend: never }).legend;
    const lines = legendLines(legend);
    expect(lines.caseOverride).toBe(true);
    expect(lines.composition).toMatch(/^Composition: rarity plus adds \(this case's own\)/);
    const night = lines.influencers.find((i) => i.label === "Seen on the night shift");
    expect(night).toMatchObject({ caseOverride: true });
    expect(night?.words).toBe("Associate of: adds 0.2 to the score before the curve, always (these are direct links) (this case's own (version 2))");
    expect(lines.influencers).toHaveLength(3);
    expect(lines.direct).toMatch(/^Direct links: Associate of, /);
    expect(lines.rarity).toBe("Shared-attribute rarity is worked out over what you may see: two analysts with different access can see different rarity for the same pair.");
  });
});

// ------------------------------------------------------------------------------------------------ the fixture against the real routes

describe("the fixture Conduit", () => {
  it("MT17: answers each refusal the real routes made, asked as it was asked, and refuses in their order", async () => {
    const readers = Object.keys(METRICS_WORLD.readers);
    const tokens = readers.map(() => bearer());
    const fixture = metricsFixture({ caseId: CASE, tokens, metrics: { readers } });
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        if (!fixture.handle(req, res, Buffer.concat(chunks).toString("utf8"))) {
          res.statusCode = 599;
          res.end();
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      let asked = 0;
      for (const [route, refusals] of Object.entries(METRICS_WORLD.refusals)) {
        for (const [name, refusal] of Object.entries(refusals)) {
          const { reader, case: caseId, path, method, body } = refusal.asked;
          const answer = await realFetch(`${base}/v1/investigations/${caseId}/${path}`, {
            method,
            headers: { Authorization: `Bearer ${tokens[readers.indexOf(reader)]}`, "Content-Type": "application/json" },
            ...(body === null || method === "GET" ? {} : { body: JSON.stringify(body) }),
          });
          expect({ route, name, status: answer.status, body: await answer.json() }).toEqual({ route, name, status: refusal.status, body: refusal.body });
          asked += 1;
        }
      }
      expect(asked).toBeGreaterThanOrEqual(20);
      const none = await realFetch(`${base}/v1/investigations/${CASE}/compute/degree`, { method: "POST", body: "{}" });
      expect(none.status).toBe(401);
      const fine = await realFetch(`${base}/v1/investigations/${CASE}/compute/degree`, { method: "POST", headers: { Authorization: `Bearer ${tokens[0]}` }, body: "{}" });
      expect(await fine.json()).toEqual(A.compute["analyst|degree"]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
