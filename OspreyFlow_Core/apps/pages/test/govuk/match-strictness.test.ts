/**
 * Match strictness and its explanation on the case's live graph page, with no browser in it (slice GG4i3; `spec/01_DOMAIN_MODEL.md` §4,
 * ADR-124 decision 1; scenario RS of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). `tests/glass_trees/test_govuk_resolution_scenario.py`
 * holds the scenario and this file in step, and holds the fixture's world to the real routes.
 *
 * The server half runs on the real service for the GOV.UK tree against the cases page's fixture Conduit, with the three resolution routes
 * answered by `resolutionConduit.ts` in front of it: the page reads the setting and the reader's level, draws the form, and makes the one
 * `PUT` itself, then `303`. The module's explanation call (`modules/graph/liveExplain.ts`) runs here over a fake forwarder, and the fixture
 * Conduit is held to each refusal the real routes made, asked as they were asked.
 */
import { FRAME_READS } from "../support/frameRead.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";
import { createWorkingSet } from "@ospreyflow/glass-shared";
import type { ClusterExplanation } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { MATCH_WORDS, STOPS } from "../../server/views/matchStrictnessWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { NOT_FOUND } from "../../server/views/notFoundWords.js";
import { EXPLAIN_WORDS, explainCalls, groupOf, pairRows } from "../../modules/graph/liveExplain.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduit, Level } from "./casesConduit.js";
import { RESOLUTION_WORLD, resolutionFixture, resolutionFront, resolutionSnapshot } from "./resolutionConduit.js";
import type { ResolutionFixture, ResolutionOptions } from "./resolutionConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CASE = "k-harbour";
const UNIT = "keyboard-unit";
const PATH = `/cases/graph?case=${CASE}`;
const W = RESOLUTION_WORLD;

// ------------------------------------------------------------------------------------------------ the server half

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

interface Env {
  app: ReturnType<typeof createApp>;
  conduit: CasesConduit;
  fixture: ResolutionFixture;
  cookie: string;
  csrf: string;
}

async function world(options: { reader?: string; stored?: number | null; resolution?: Partial<ResolutionOptions>; list_answer?: { status: number; body: unknown } } = {}): Promise<Env> {
  const reader = options.reader ?? "analyst";
  const token = bearer();
  const level = (W.readers[reader]?.level ?? "viewer") as Level;
  const cases = [{ id: CASE, name: W.case_name, created_at: "2026-10-02T09:05:00Z", created_by: "acct-analyst", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } }] as Case[];
  const conduit = await casesConduit(byRole({ readers: [{ token, unit: UNIT, rights: W.answers.rights[reader]?.rights ?? [], levels: { [CASE]: level } }], cases, views: [], ...(options.list_answer ? { list_answer: options.list_answer } : {}) }));
  stops.push(() => conduit.stop());
  const fixture = resolutionFixture({ caseId: CASE, tokens: [token], resolution: { readers: [reader], stored: options.stored ?? null, ...options.resolution } });
  const front = await resolutionFront(conduit.url, fixture);
  stops.push(front.stop);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: front.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    assets: { dir: PAGES_DIR, manifest: { "modules/graph/live-graph.page.ts": "live-graph.page-ABCD1234.js" } },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, fixture, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (e: Env, path = PATH) => request(e.app).get(path).set("Cookie", e.cookie);
const postAs = (e: Env, pairs: [string, string][], options: { token?: string | false; path?: string } = {}) => {
  const all: [string, string][] = options.token === false ? pairs : [["_csrf", options.token ?? e.csrf], ...pairs];
  return request(e.app).post(options.path ?? PATH).set("Cookie", e.cookie).type("form").send(new URLSearchParams(all).toString());
};
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const sectionOf = (html: string): string => /<section class="match-strictness" id="match-strictness"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const sectionText = (html: string): string => unescape(textOf(sectionOf(html)));
const mainText = (html: string): string => unescape(textOf(/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? ""));
const puts = (e: Env) => e.fixture.calls.filter((c) => c.method === "PUT");
const allCalls = (e: Env): string[] => [...e.conduit.calls.map((c) => `${c.method} ${c.url}`), ...e.fixture.calls.map((c) => `${c.method} ${c.path}`)];
const label = (stop: string): string => STOPS.find((s) => s.stop === stop)?.label ?? "";

describe("the Match strictness section the server draws", () => {
  it("RS1: the setting in words from one threshold read, what a group is, and for an Editor the three stops, the setting checked, the change said to reach everyone", async () => {
    const e = await world();
    const res = await getAs(e);
    expect(res.status).toBe(200);
    // The case, then the reader's rights (FC1 Q1: the saved views read is gone, and R103's gate is the rights read, once, straight after the
    // case), then the setting and the reader's level: each once.
    expect(e.conduit.calls.map((c) => `${c.method} ${c.url}`)).toEqual([`GET /v1/investigations/${CASE}`, "GET /v1/me/rights", "GET /v1/investigations", "POST /v1/analytics/histogram", `GET /v1/investigations/${CASE}/working-set/members`, `GET /v1/investigations/${CASE}/explore/most-connected?limit=5&offset=0`, ...FRAME_READS]);
    // FC2: the fixture answers the members read, so what the graph draws is read, and the strip asks no clearance (`GET /v1/me`).
    // Batch 8 (R50 D): the timeline's histogram read is between them; this world answers none, so nothing more of it is read.
    expect(e.fixture.calls.map((c) => `${c.method} ${c.path}`)).toEqual([`GET /v1/investigations/${CASE}/resolution/threshold`]);
    // Drawn after the canvas region and outside it (the region stays hidden without scripts).
    const html = res.text;
    expect(/<div class="live-graph__graph" id="live-graph"[^>]*hidden>[\s\S]*?<p id="live-graph-scripts-off">/.exec(html)?.[0] ?? "").not.toContain('id="match-strictness"');
    const text = sectionText(html);
    expect(text).toContain(MATCH_WORDS.heading);
    expect(text).toContain(MATCH_WORDS.now("Balanced"));
    expect(text).toContain(MATCH_WORDS.what);
    expect(text).toContain(MATCH_WORDS.everyone);
    const section = sectionOf(html);
    expect(section).toMatch(new RegExp(`<form method="post" action="${PATH.replace(/[?]/g, "\\?")}" novalidate>`));
    expect(section).toMatch(/<input type="hidden" name="_csrf" value="[^"]+">/);
    for (const stop of STOPS) {
      expect(section).toContain(`<input class="govuk-radios__input" id="strictness-${stop.stop}" name="strictness" type="radio" value="${stop.stop}" aria-describedby="strictness-${stop.stop}-hint"${stop.stop === "balanced" ? " checked" : ""}>`);
      expect(text).toContain(stop.says);
    }
    // The sentence that the change reaches every reader is the fieldset's description, read before the choice.
    expect(section).toMatch(/<fieldset class="govuk-fieldset" aria-describedby="match-strictness-everyone">/);
    expect(section.indexOf(MATCH_WORDS.everyone)).toBeLessThan(section.indexOf('id="strictness-strict"'));
    expect(text).not.toMatch(/confirmed/i);
  });

  it("RS1b: each stop the projection's, and the setting read never drawn from the page's own default", async () => {
    expect(STOPS.map((s) => [s.stop, s.threshold])).toEqual([["strict", 0.99], ["balanced", 0.95], ["broad", 0.8]]);
    const strict = await world({ stored: 0.99 });
    expect(sectionText((await getAs(strict)).text)).toContain(MATCH_WORDS.now("Strict"));
    const broad = await world({ stored: 0.8 });
    const html = (await getAs(broad)).text;
    expect(sectionText(html)).toContain(MATCH_WORDS.now("Broad"));
    expect(sectionOf(html)).toContain('value="broad" aria-describedby="strictness-broad-hint" checked>');
  });

  it("RS2: a setting of 0.9 is Custom (0.90), none checked; a post with none chosen is refused, nothing sent; the stop already set sends nothing", async () => {
    const e = await world({ stored: 0.9 });
    const html = (await getAs(e)).text;
    expect(sectionText(html)).toContain(MATCH_WORDS.now(MATCH_WORDS.custom(0.9)));
    expect(MATCH_WORDS.custom(0.9)).toBe("Custom (0.90)");
    expect(sectionText(html)).not.toContain(MATCH_WORDS.now("Balanced"));
    expect(sectionOf(html)).not.toContain(" checked");
    const none = await postAs(e, []);
    expect(none.status).toBe(422);
    expect(mainText(none.text)).toContain(MATCH_WORDS.choose);
    expect(none.text).toContain('<a href="#strictness-strict">');
    expect(puts(e)).toEqual([]);
    const same = await world({ stored: 0.99 });
    const again = await postAs(same, [["strictness", "strict"]]);
    expect(again.status).toBe(303);
    expect(puts(same)).toEqual([]);
    expect(mainText((await getAs(same)).text)).toContain(MATCH_WORDS.already("Strict"));
    // A stop that is not one of the three is a form the page does not make: the 404 page, nothing sent.
    expect((await postAs(same, [["strictness", "0.5"]])).status).toBe(404);
    expect((await postAs(same, [["strictness", "strict"], ["threshold", "0.5"]])).status).toBe(404);
    expect(puts(same)).toEqual([]);
  });

  it("RS3: a Viewer sees the setting and no form; a hand post is the route's 403, said in words, and nothing changed", async () => {
    const e = await world({ reader: "viewer", stored: 0.99 });
    const html = (await getAs(e)).text;
    expect(sectionText(html)).toContain(MATCH_WORDS.now("Strict"));
    expect(sectionText(html)).toContain(MATCH_WORDS.editorNeeded);
    expect(sectionOf(html)).not.toContain("<form");
    const posted = await postAs(e, [["strictness", "balanced"]]);
    expect(posted.status).toBe(403);
    expect(mainText(posted.text)).toContain(MATCH_WORDS.editorNeeded);
    expect(puts(e).map((c) => c.body)).toEqual([{ threshold: 0.95 }]);
    expect(e.fixture.state.stored).toBe(0.99);
    // An Editor's form is offered from the level, never from the right alone: the viewer holds `investigate`.
    expect(W.answers.rights["viewer"]?.rights).toContain("investigate");
  });

  it("RS4: one PUT with the stop's number, a 303 back, the banner once in the answer's own figures", async () => {
    const e = await world({ stored: 0.99 });
    const posted = await postAs(e, [["strictness", "balanced"]]);
    expect(posted.status).toBe(303);
    expect(posted.headers["location"]).toBe(PATH);
    expect(puts(e).map((c) => c.body)).toEqual([{ threshold: 0.95 }]);
    const answer = W.answers.put["analyst|0.99|0.95"] as { merged: number; split: number; affected: number };
    const banner = MATCH_WORDS.changed({ label: "Balanced", ...answer });
    expect(banner).toBe("Match strictness is now Balanced. 1 group was shown as one, 0 were split, 3 items were affected. Nothing was merged in storage; the matches are a model's and stay inferred until a person confirms them.");
    const after = await getAs(e);
    expect(mainText(after.text)).toContain(banner);
    expect(sectionText(after.text)).toContain(MATCH_WORDS.now("Balanced"));
    expect(mainText((await getAs(e)).text)).not.toContain(banner);
    expect(MATCH_WORDS.changed({ label: "Broad", merged: 2, split: 1, affected: 1 })).toContain("2 groups were shown as one, 1 was split, 1 item was affected.");
    // Another answer's figures are said as that answer's.
    const broad = await world({ stored: 0.99 });
    await postAs(broad, [["strictness", "broad"]]);
    expect(mainText((await getAs(broad)).text)).toContain(MATCH_WORDS.changed({ label: "Broad", ...(W.answers.put["analyst|0.99|0.8"] as { merged: number; split: number; affected: number }) }));
  });

  it("RS6: a post with no anti-forgery token, or the wrong one, is refused and nothing is sent", async () => {
    const e = await world({ stored: 0.99 });
    e.fixture.calls.splice(0);
    const none = await postAs(e, [["strictness", "balanced"]], { token: false });
    expect(none.status).toBe(403);
    // The page service's own refusal page (`csrf.ts`), not the strictness section: the post never reached the page.
    expect(none.text).toContain("Request not carried out");
    expect(none.text).not.toContain(MATCH_WORDS.failed);
    const wrong = await postAs(e, [["strictness", "balanced"]], { token: "not-the-token" });
    expect(wrong.status).toBe(403);
    expect(e.fixture.calls).toEqual([]);
    expect(e.conduit.calls).toEqual([]);
  });

  it("RS7: a threshold read that fails is said and offers no form; a change that fails is said, nothing changed; a 401 and a case gone", async () => {
    for (const readFails of [{ status: 500, body: { detail: "boom" } }, "cut" as const, { status: 200, body: { threshold: "high" } }, { status: 200, body: { threshold: 0.95, extra: 1 } }]) {
      const e = await world({ resolution: { readFails } });
      const res = await getAs(e);
      expect(res.status, JSON.stringify(readFails)).toBe(200);
      expect(sectionText(res.text)).toContain(MATCH_WORDS.unreadable);
      expect(sectionText(res.text)).not.toContain(MATCH_WORDS.now("Balanced"));
      expect(sectionOf(res.text)).not.toContain("<form");
    }
    const noRight = await world({ reader: "no-right" });
    const said = await getAs(noRight);
    // R151 (superseding R103 here): the page's own gate reads the rights first and, for a reader without investigate, answers with the
    // case's 404 page, never the graph or the section and no word of the right; so no form, and the threshold is not read.
    expect(said.status).toBe(404);
    expect(said.text).toContain(NOT_FOUND.message);
    expect(mainText(said.text)).not.toMatch(/investigate|right_required/i);
    expect(sectionOf(said.text)).toBe("");
    expect(mainText(said.text)).not.toContain(MATCH_WORDS.heading);
    expect(noRight.fixture.calls.map((c) => `${c.method} ${c.path}`)).toEqual([]);
    // The level that cannot be read offers no change, and says so.
    const unlisted = await world({ list_answer: { status: 500, body: {} } });
    const listed = await getAs(unlisted);
    expect(sectionText(listed.text)).toContain(MATCH_WORDS.levelUnread);
    expect(sectionOf(listed.text)).not.toContain("<form");
    for (const changeFails of [{ status: 500, body: {} }, { status: 422, body: { detail: [] } }, "cut" as const, { status: 200, body: { merged: "one" } }]) {
      const e = await world({ stored: 0.99, resolution: { changeFails } });
      const posted = await postAs(e, [["strictness", "balanced"]]);
      expect(posted.status, JSON.stringify(changeFails)).toBe(502);
      expect(mainText(posted.text)).toContain(MATCH_WORDS.failed);
      expect(mainText(posted.text)).not.toContain("Match strictness is now");
    }
    const ended = await world({ resolution: { readFails: { status: 401, body: { detail: "Not authenticated" } } } });
    const out = await getAs(ended);
    expect(out.status).toBe(401);
    expect(mainText(out.text)).toContain(refusalWords(401, undefined, ""));
    const gone = await world({ stored: 0.99, resolution: { changeFails: { status: 404, body: { error: "investigation_not_found" } } } });
    expect((await postAs(gone, [["strictness", "balanced"]])).status).toBe(404);
  });

  it("RS17: the explanation's place says it needs scripts, outside the canvas region", async () => {
    const e = await world();
    const html = (await getAs(e)).text;
    expect(sectionText(html)).toContain(MATCH_WORDS.explainScriptsOff);
    expect(sectionOf(html)).toMatch(/<p id="match-strictness-explain-scripts">/);
  });
});

// ------------------------------------------------------------------------------------------------ the fixture held to the real routes

describe("the fixture Conduit refuses as the real routes refused", () => {
  it("RS18: each refusal the world recorded is the fixture's answer, asked as it was asked", async () => {
    const readers = Object.keys(W.readers);
    const tokens = readers.map(() => bearer());
    for (const [route, refusals] of Object.entries(W.refusals)) {
      for (const [name, refusal] of Object.entries(refusals)) {
        const fixture = resolutionFixture({ caseId: CASE, tokens, resolution: { readers, stored: refusal.asked.stored } });
        const conduit = await casesConduit(byRole({ readers: [], cases: [] }));
        stops.push(() => conduit.stop());
        const front = await resolutionFront(conduit.url, fixture);
        stops.push(front.stop);
        const token = tokens[readers.indexOf(refusal.asked.reader)] as string;
        const sent = refusal.asked.body === null ? undefined : JSON.stringify(refusal.asked.body);
        const answer = await fetch(`${front.url}/v1/investigations/${refusal.asked.case}/${refusal.asked.path}`, {
          method: refusal.asked.method,
          headers: { Authorization: `Bearer ${token}`, ...(sent ? { "Content-Type": "application/json" } : {}) },
          ...(sent ? { body: sent } : {}),
        });
        expect(answer.status, `${route} ${name}`).toBe(refusal.status);
        expect(await answer.json(), `${route} ${name}`).toEqual(refusal.body);
        expect(fixture.calls.filter((c) => c.method === "PUT").length === 0 || refusal.status !== 200).toBe(true);
      }
    }
  });
});

// ------------------------------------------------------------------------------------------------ the module's explanation

interface Asked {
  url: string;
  method: string;
  headers: Record<string, string>;
}
function fakeFetch(answer: { status: number; body: unknown } | "throw") {
  const asked: Asked[] = [];
  const fetcher = async (url: string, init: RequestInit): Promise<Response> => {
    asked.push({ url, method: init.method ?? "GET", headers: init.headers as Record<string, string> });
    if (answer === "throw") throw new TypeError("network");
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "Content-Type": "application/json" } });
  };
  return { asked, fetcher };
}

function storeOf(reader: string, stored: number | null = null) {
  const working = createWorkingSet();
  working.store.getState().applyDelta(resolutionSnapshot(reader, stored) as never);
  return working.graph;
}
const named = (graph: ReturnType<typeof storeOf>) => (id: string): string => String((graph.getNodeAttribute(id, "data").properties as Record<string, unknown>)["name"] ?? "");

describe("the explanation's call and its table", () => {
  it("RS9: one GET of the group from the store, with the page's token and no credential; each pair's labels, link, basis, setting and comparisons", async () => {
    const explanation = W.answers.explain["analyst|0.95|p-dana-1"] as unknown as ClusterExplanation;
    const { asked, fetcher } = fakeFetch({ status: 200, body: explanation });
    const answer = await explainCalls(CASE, "the-token", fetcher).explain("p-dana-1");
    expect(asked).toHaveLength(1);
    expect(asked[0]?.url).toBe(`/v1/investigations/${CASE}/resolution/explain/p-dana-1`);
    expect(asked[0]?.method).toBe("GET");
    expect(asked[0]?.headers["X-CSRF-Token"]).toBe("the-token");
    expect(Object.keys(asked[0]?.headers ?? {}).map((h) => h.toLowerCase())).not.toContain("authorization");
    expect("explanation" in answer).toBe(true);
    const graph = storeOf("analyst");
    const rows = pairRows((answer as { explanation: ClusterExplanation }).explanation, graph, named(graph));
    expect(rows).toEqual([
      {
        items: ["Dana Whitlock", "Dana Whitlok"],
        link: EXPLAIN_WORDS.same,
        basis: "A model's score: 0.97, model supplier-match-v3, inferred",
        meets: EXPLAIN_WORDS.yes,
        comparisons: [
          { name: "Given name", weight: "4.20" },
          { name: "Family name", weight: "2.90" },
          { name: "Postcode", weight: "3.10" },
        ],
      },
      { items: ["Dana Whitlok", "D. Whitlock"], link: EXPLAIN_WORDS.same, basis: EXPLAIN_WORDS.person, meets: EXPLAIN_WORDS.holds, comparisons: [] },
    ]);
    // A pair a person refused is "not the same as".
    const split = pairRows({ ...explanation, pairs: [{ ...explanation.pairs[1]!, edge_type: "NOT_SAME_AS" }] }, graph, named(graph));
    expect(split[0]?.link).toBe(EXPLAIN_WORDS.notSame);
  });

  it("RS11: a person's pair says so, with no score and no comparisons, never a blank score as 0", () => {
    const explanation = W.answers.explain["analyst|0.95|p-dana-1"] as unknown as ClusterExplanation;
    const graph = storeOf("analyst");
    const blank = { ...explanation, pairs: [{ ...explanation.pairs[1]!, score: null }] };
    const [row] = pairRows(blank, graph, named(graph));
    expect(row?.basis).toBe("Asserted by a person");
    expect(JSON.stringify(row)).not.toMatch(/\b0(\.00)?\b/);
    // A model's pair with no score recorded is said so, not as 0.
    const unscored = { ...explanation, pairs: [{ ...explanation.pairs[0]!, score: null }] };
    expect(pairRows(unscored, graph, named(graph))[0]?.basis).toBe(EXPLAIN_WORDS.model(null, "supplier-match-v3"));
    expect(EXPLAIN_WORDS.model(null, "supplier-match-v3")).not.toMatch(/\b0\b/);
  });

  it("RS12: a model's pair is inferred, and no word of the part says confirmed", () => {
    expect(EXPLAIN_WORDS.model(0.97, "supplier-match-v3")).toMatch(/, inferred$/);
    const words = JSON.stringify(EXPLAIN_WORDS) + JSON.stringify(MATCH_WORDS) + STOPS.map((s) => s.says).join(" ");
    expect(words).not.toMatch(/confirmed(?! them)/i);
    expect(MATCH_WORDS.what).toContain("stay inferred until a person confirms them");
  });

  it("RS13: a group gone since is said as no longer shown as one; other refusals in words, nothing shown", async () => {
    const gone = await explainCalls(CASE, "t", fakeFetch({ status: 404, body: { error: "cluster_not_found" } }).fetcher).explain("p-dana-1");
    expect(gone).toEqual({ gone: EXPLAIN_WORDS.gone });
    expect(EXPLAIN_WORDS.gone).toBe("These are no longer shown as one. The graph has changed since.");
    expect(EXPLAIN_WORDS.gone).not.toMatch(/try again|failed/i);
    const cases: [{ status: number; body: unknown } | "throw", string][] = [
      [{ status: 404, body: { error: "investigation_not_found" } }, EXPLAIN_WORDS.caseGone],
      [{ status: 403, body: { detail: { error: "right_required", right: "investigate" } } }, EXPLAIN_WORDS.noRight],
      [{ status: 500, body: {} }, EXPLAIN_WORDS.failed],
      ["throw", EXPLAIN_WORDS.failed],
      [{ status: 200, body: { cluster_id: "p-other", member_node_ids: [], pairs: [] } }, EXPLAIN_WORDS.failed],
      [{ status: 200, body: { cluster_id: "p-dana-1", member_node_ids: ["p-dana-1"], pairs: [{ node_a: "p-dana-1" }] } }, EXPLAIN_WORDS.failed],
    ];
    for (const [answer, words] of cases) expect(await explainCalls(CASE, "t", fakeFetch(answer).fetcher).explain("p-dana-1"), JSON.stringify(answer)).toEqual({ refused: words });
  });

  it("RS8: an item's group is read from the store: the other members by label; an item in no group has none", () => {
    const graph = storeOf("analyst");
    expect(groupOf(graph, "p-dana-2")).toEqual({ clusterId: "p-dana-1", others: ["p-dana-1", "p-dana-3"] });
    expect(groupOf(graph, "p-dara")).toBeNull();
    expect(groupOf(graph, "o-northgate")).toBeNull();
    const strict = storeOf("analyst", 0.99);
    expect(groupOf(strict, "p-dana-1")).toBeNull();
    expect(groupOf(strict, "p-dana-3")).toEqual({ clusterId: "p-dana-2", others: ["p-dana-2"] });
  });
});
