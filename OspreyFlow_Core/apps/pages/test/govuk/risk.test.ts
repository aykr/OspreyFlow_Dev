/**
 * A node's neighbourhood risk as a GOV.UK page (slice GG3d3; scenario IN, rows IN34 to IN45, written first;
 * `tests/glass_trees/test_govuk_inspector_scenario.py` holds the scenario and this file in step). The owner's R1 (a): who may see it is
 * as the Conduit already decides; the page only hides the link from a reader the route would refuse.
 *
 * The real service for the GOV.UK tree, the real page list and the real forwarder, against `inspectorConduit.ts`'s risk route (which
 * refuses as `neighbourhood_risk_route` does, IN45) in front of the cases fixture (the reader's rights); and, for the saved view's rows,
 * `savedViewConduit.ts` with `GET /v1/me/rights`. Synthetic throughout (rule 9): suppliers, offices and deliveries.
 */
import { afterEach, describe, expect, it } from "vitest";

import { INSPECTOR_WORDS, nodeInspection } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { RISK_WORDS } from "../../server/views/riskWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, textOf } from "../support/studioWorld.js";
import { TOO_LARGE, inspectorFixture, riskOf } from "./inspectorConduit.js";
import type { InspectorWorld } from "./inspectorConduit.js";
import { CASE, PATH, getAs, signedIn, stopAll } from "./inspectorServer.js";
import { savedViewConduit } from "./savedViewConduit.js";
import type { SavedViewConduit } from "./savedViewConduit.js";

const conduits: SavedViewConduit[] = [];
afterEach(async () => {
  await stopAll();
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const RISK = `/cases/risk?case=${CASE}&node=n-pier&name=${encodeURIComponent("Pier office")}`;
const TRACER = { level: "viewer" as const, rights: ["investigate", "trace_ownership"] };
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";
const text = (html: string): string => unescape(textOf(html)).replace(/\s+/g, " ").trim();
const rowsOf = (html: string): string[] => [...(/<tbody[^>]*>([\s\S]*?)<\/tbody>/.exec(mainOf(html))?.[1] ?? "").matchAll(/<tr\b[\s\S]*?<\/tr>/g)].map((m) => text(m[0]));

const TWO = riskOf("n-pier", [
  { name: "Night crew", hops: 1, contribution: 1, summaries: ["Deliveries at night to a closed office"] },
  { name: "Harbour Freight Ltd", hops: 2, contribution: 0.5, summaries: ["Orders split under the reporting line", "A new supplier paid in cash"] },
]);
const world = (over: Partial<InspectorWorld> = {}): InspectorWorld => ({
  links: [{}, {}],
  risk: [
    { "n-pier": TWO, "n-quiet": riskOf("n-quiet", []), "n-big": "too-large", "n-odd": riskOf("n-odd", [], { max_hops: 3, decay: 0.25, window_days: 30, as_of: "2026-02-01" }) },
    { "n-pier": riskOf("n-pier", [{ name: "Night crew", hops: 1, contribution: 1, summaries: ["Deliveries at night to a closed office"] }]) },
  ],
  ...over,
});

describe("the risk page", () => {
  it("IN34: one read; the score; the rule from the answer's own figures; a table of the two contributions", async () => {
    const [alex] = await signedIn(world(), [TRACER]);
    const res = await getAs(alex!, RISK);
    expect(res.status).toBe(200);
    const main = text(mainOf(res.text));
    expect(main).toContain("Neighbourhood risk");
    expect(main).toContain("Of the item you chose: Pier office.");
    expect(main).toContain("Score: 1.5");
    expect(main).toContain("Alerts in this case within 2 links of it, each counted at 0.5 of its weight for every link away, raised in the last 90 days, as at 12 March 2026.");
    expect(main).toContain(RISK_WORDS.yours);
    expect(rowsOf(res.text)).toEqual(["Night crew 1 1 Deliveries at night to a closed office", "Harbour Freight Ltd 2 0.5 Orders split under the reporting line; A new supplier paid in cash"]);
    expect(alex!.calls.map((c) => [c.path, c.token])).toEqual([[`/v1/investigations/${CASE}/risk/n-pier`, alex!.token]]);
    // The rule is the answer's: other figures, other words.
    const odd = await getAs(alex!, `/cases/risk?case=${CASE}&node=n-odd`);
    expect(text(mainOf(odd.text))).toContain("Alerts in this case within 3 links of it, each counted at 0.25 of its weight for every link away, raised in the last 30 days, as at 1 February 2026.");
    expect(text(mainOf(odd.text))).toContain("Of the item you chose.");
  });

  it("IN35: no contributions: no alerts near it, the score 0, and no table", async () => {
    const [alex] = await signedIn(world(), [TRACER]);
    const res = await getAs(alex!, `/cases/risk?case=${CASE}&node=n-quiet`);
    expect(res.status).toBe(200);
    expect(text(mainOf(res.text))).toContain("No alerts in this case near it.");
    expect(text(mainOf(res.text))).toContain("Score: 0");
    expect(mainOf(res.text)).not.toContain("<table");
  });

  it("IN36: a neighbourhood too large: not scored, the route's sentence, and no figure", async () => {
    const [alex] = await signedIn(world(), [TRACER]);
    const res = await getAs(alex!, `/cases/risk?case=${CASE}&node=n-big`);
    expect(res.status).toBe(409);
    expect(text(mainOf(res.text))).toContain(`Not scored: ${TOO_LARGE}.`);
    expect(text(mainOf(res.text))).not.toMatch(/Score:/);
    expect(mainOf(res.text)).not.toContain("<table");
  });

  it("IN37 (the page): a reader without trace_ownership who types the address is told so, a 403", async () => {
    const [casey] = await signedIn(world(), [{ level: "viewer", rights: ["investigate"] }]);
    const res = await getAs(casey!, RISK);
    expect(res.status).toBe(403);
    expect(text(mainOf(res.text))).toContain("You need the right to trace ownership to see a neighbourhood's risk.");
    expect(text(mainOf(res.text))).not.toMatch(/Score|right_required/);
  });

  it("IN38 and IN39: no level, a missing case, a node not visible, a missing node: the one 404 page, words and status", async () => {
    const [none] = await signedIn(world(), [{ level: null, rights: ["investigate", "trace_ownership"] }]);
    const nowhere = await getAs(none!, "/nothing-is-served-here");
    for (const path of [RISK, `/cases/risk?case=c-elsewhere&node=n-pier`]) {
      const res = await getAs(none!, path);
      expect(res.status, path).toBe(404);
      expect(text(res.text), path).toBe(text(nowhere.text));
    }
    await stopAll();
    const [alex] = await signedIn(world(), [TRACER]);
    const nowhere2 = await getAs(alex!, "/nothing-is-served-here");
    // A node Alex may not see (in Casey's world, not Alex's), and one that is nowhere: the same page, never "hidden".
    for (const path of [`/cases/risk?case=${CASE}&node=n-hidden`, `/cases/risk?case=${CASE}&node=n-missing`]) {
      const res = await getAs(alex!, path);
      expect(res.status, path).toBe(404);
      expect(text(res.text), path).toBe(text(nowhere2.text));
      expect(text(res.text)).not.toMatch(/hidden|may not see|not allowed/i);
    }
  });

  it("IN40: two readers each see only their own figure and rows, read with their own bearer", async () => {
    const [alex, casey] = await signedIn(world(), [TRACER, TRACER]);
    for (const round of [0, 1]) {
      const a = await getAs(alex!, RISK);
      const c = await getAs(casey!, RISK);
      expect(rowsOf(a.text), `round ${round}`).toHaveLength(2);
      expect(rowsOf(c.text), `round ${round}`).toEqual(["Night crew 1 1 Deliveries at night to a closed office"]);
      expect(text(mainOf(c.text))).toContain("Score: 1");
      expect(text(mainOf(c.text))).not.toContain("Harbour Freight Ltd");
    }
    expect(alex!.calls.map((c) => c.token)).toEqual([alex!.token, casey!.token, alex!.token, casey!.token]);
  });

  it("IN41: no node_id and no alert_ids anywhere in the page", async () => {
    const [alex] = await signedIn(world(), [TRACER]);
    const res = await getAs(alex!, RISK);
    expect(res.text).not.toMatch(/node-secret|alert-secret/);
  });

  it("IN42: a body missing a field, or of a wrong type: could not be read, a 502, never a part", async () => {
    const bad = [
      { ...TWO, score: "high" },
      (({ max_hops: _m, ...rest }) => rest)(TWO),
      { ...TWO, contributions: [{ ...TWO.contributions[0], hops: "one" }] },
      { ...TWO, contributions: [(({ name: _n, ...rest }) => rest)(TWO.contributions[0] as Record<string, unknown>)] },
      { ...TWO, as_of: "not a date" },
    ];
    for (const body of bad) {
      const w = world();
      (w.risk as Record<string, unknown>[])[0] = { "n-pier": body };
      const [alex] = await signedIn(w, [TRACER]);
      const res = await getAs(alex!, RISK);
      expect(res.status, JSON.stringify(body).slice(0, 80)).toBe(502);
      expect(text(mainOf(res.text))).toContain(RISK_WORDS.unreadable);
      expect(mainOf(res.text)).not.toContain("<table");
      expect(text(mainOf(res.text))).not.toMatch(/Score/);
      await stopAll();
    }
  });

  it("a malformed address is the 404 page, and nothing is asked", async () => {
    const [alex] = await signedIn(world(), [TRACER]);
    const nowhere = await getAs(alex!, "/nothing-is-served-here");
    // Batch 2 (0.7.5): the case alone is the page that finds the item (`test/batch2/risk-and-views.test.ts`), not a malformed address;
    // a repeated or unknown field beside it still is.
    for (const path of ["/cases/risk", `/cases/risk?case=${CASE}&q=ab&q=cd`, `/cases/risk?case=${CASE}&extra=1`, `/cases/risk?node=n-pier`, `/cases/risk?case=${CASE}&node=..`, `/cases/risk?case=${CASE}&node=a%2Fb`, `/cases/risk?case=${CASE}&node=n-pier&node=n-quiet`, `/cases/risk?case=${CASE}&node=n-pier&extra=1`, `/cases/risk?case=${CASE}&node=n-pier&name=${"x".repeat(201)}`]) {
      const res = await getAs(alex!, path);
      expect(res.status, path).toBe(404);
      expect(text(res.text), path).toBe(text(nowhere.text));
    }
    expect(alex!.calls).toEqual([]);
  });
});

describe("the link to it, offered only to a reader the route would answer", () => {
  it("IN37 (the inspector): a holder of trace_ownership is offered the link on &node=; another reader is not", async () => {
    const [alex, casey] = await signedIn(world(), [TRACER, { level: "viewer", rights: ["investigate"] }]);
    const a = await getAs(alex!, `${PATH}&node=n-pier`);
    expect(a.text).toContain(`href="/cases/risk?case=${CASE}&amp;node=n-pier"`);
    const c = await getAs(casey!, `${PATH}&node=n-pier`);
    expect(c.text).not.toContain("/cases/risk");
    // The module's half: the same view model, given the name the store holds.
    const offered = nodeInspection({ place: { caseId: CASE }, nodeId: "n-pier", details: { type: "Location", properties: { name: "Pier office" }, links: {} }, contactTypes: [], asks: [], risk: { may: true } });
    // PV-GRAPH item 5: the link is in the row under the item's heading, beside Show on the map and Relationships (IG5).
    expect(offered.jumps?.find((j) => j.kind === "risk")).toEqual({ kind: "risk", href: `/cases/risk?case=${CASE}&node=n-pier&name=Pier%20office`, words: "Neighbourhood risk", name: "Neighbourhood risk of Pier office" });
    const refused = nodeInspection({ place: { caseId: CASE }, nodeId: "n-pier", details: { type: "Location", properties: { name: "Pier office" }, links: {} }, contactTypes: [], asks: [], risk: { may: false } });
    expect(refused.jumps?.find((j) => j.kind === "risk")).toBeUndefined();
    expect(refused.parts.find((p) => p.id === "risk")).toBeUndefined();
  });

  it("IN43: the rights could not be read: no link, and the inspector says so", async () => {
    const view = nodeInspection({ place: { caseId: CASE }, nodeId: "n-pier", contactTypes: [], asks: [], risk: { unread: true } });
    const part = view.parts.find((p) => p.id === "risk");
    expect(part?.says).toEqual(["Whether you may see its neighbourhood risk could not be read."]);
    expect(part?.items).toEqual([]);
    expect(INSPECTOR_WORDS.riskUnread).toBe("Whether you may see its neighbourhood risk could not be read.");
  });

  it("IN37 (the saved view): each item row carries the link for a holder of the right, and for no one else", async () => {
    const make = async (rights: string[] | undefined, rightsAnswer?: { status: number; body: unknown }) => {
      const token = bearer();
      const conduit = await savedViewConduit({
        readers: [{ token, id: "acct-alex", unit: "u", cases: [CASE], clearance: "SECRET", ...(rights ? { rights } : {}) }],
        cases: [{ id: CASE, owning_unit: "u" }],
        views: [{ id: "v-pier", case_id: CASE, name: "Pier sketch", created_by: "acct-alex", created_at: "2026-03-01T09:00:00Z", shared: false, items: ["n-pier", "n-yard"], layout: {} }],
        items: [
          { id: "n-pier", type: "Location", properties: { name: "Pier office" }, marking: "OFFICIAL" },
          { id: "n-yard", type: "Location", properties: { name: "North yard" }, marking: "OFFICIAL" },
        ],
        links: [],
        ...(rightsAnswer ? { rightsAnswer } : {}),
      });
      conduits.push(conduit);
      const app = createApp({
        store: new MemorySessionStore({ clock: testClock() }),
        identityProvider: { async signIn() { return { subject: "sub-alex", displayName: "Alex Example", accessToken: token, refreshToken: "x", idpSessionExpiresAt: Date.now() + 3_600_000 }; } } as never,
        sessionSecret: generateSecret(48),
        pages: PAGES,
        tree: "govuk",
        sessionEvents: noSessionEvents,
        forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
        assets: { dir: "", manifest: {} },
      });
      const cookie = cookieFrom(await request(app).get("/session/sign-in"));
      return (await request(app).get(`/cases/views?case=${CASE}&view=v-pier`).set("Cookie", cookie)).text;
    };
    const holder = await make(["investigate", "trace_ownership"]);
    expect(holder).toContain(`href="/cases/risk?case=${CASE}&amp;node=n-pier&amp;name=Pier%20office"`);
    expect(holder).toContain(`href="/cases/risk?case=${CASE}&amp;node=n-yard&amp;name=North%20yard"`);
    expect(holder).toContain('aria-label="Neighbourhood risk of Pier office"');
    expect(await make(["investigate"])).not.toContain("/cases/risk");
    expect(await make(undefined)).not.toContain("/cases/risk");
    // The rights could not be read: no link (the page stands).
    const unread = await make(["investigate", "trace_ownership"], { status: 500, body: { detail: "Internal Server Error" } });
    expect(unread).not.toContain("/cases/risk");
    expect(unread).toContain("Pier office");
  });
});

describe("IN45: the fixture refuses as the route does", () => {
  it("IN45: right_required naming trace_ownership first, a 404 for a case or a node not held or not visible, the 409 with its sentence", async () => {
    const readers = [
      { token: "t-tracer", level: "viewer" as const, rights: ["investigate", "trace_ownership"] },
      { token: "t-plain", level: "viewer" as const, rights: ["investigate"] },
      { token: "t-none", rights: ["investigate", "trace_ownership"] },
    ];
    const fixture = inspectorFixture({ caseId: CASE, readers, world: world({ links: [{}, {}, {}] }) });
    const { createServer } = await import("node:http");
    const server = createServer((req, res) => void (fixture.handle(req, res) || res.writeHead(599).end()));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    const get = async (path: string, token: string, method = "GET"): Promise<[number, unknown]> => {
      const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { Authorization: `Bearer ${token}` } });
      return [r.status, await r.json()];
    };
    const risk = (node: string, caseId = CASE) => `/v1/investigations/${caseId}/risk/${node}`;
    expect(await get(risk("n-pier"), "t-plain")).toEqual([403, { detail: { error: "right_required", right: "trace_ownership" } }]);
    // The right before the case: a reader without it is refused it even for a case that is not there.
    expect((await get(risk("n-pier", "c-nowhere"), "t-plain"))[0]).toBe(403);
    expect((await get(risk("n-pier"), "t-none"))[0]).toBe(404);
    expect((await get(risk("n-pier", "c-nowhere"), "t-tracer"))[0]).toBe(404);
    expect(await get(risk("n-hidden"), "t-tracer")).toEqual([404, { error: "node_not_found" }]);
    expect(await get(risk("n-big"), "t-tracer")).toEqual([409, { error: "neighbourhood_too_large", detail: TOO_LARGE }]);
    expect((await get(risk("n-pier"), "t-tracer"))[0]).toBe(200);
    expect((await get(risk("n-pier"), "", "GET"))[0]).toBe(401);
    expect((await get(risk("n-pier"), "t-tracer", "POST"))[0]).toBe(405);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
});
