/**
 * The GOV.UK Home at the service's own `/` (slice HM1; through the pack's tiles and table since 0.7.5, slice H2; FUNCTIONS row `top-bar-home`; scenario HO, HO1 to HO9): a card for each place the
 * person's rights open with its figures, read through the shared `loadHome` with this service's own Conduit call, a 403 leaving a
 * figure out, and the recent cases.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a card for a place the rights do not open, or none for one they do             -> HO1
 *  - a 403 drawn as "could not be read" or as zero                                  -> HO2 (access control)
 *  - a card on no right                                                              -> HO3 (access control)
 *  - the page served before the session                                              -> HO4 (access control)
 *  - one failed figure turning the whole page into an error                          -> HO5
 *  - a case id in the visible text, or a case not a link                             -> HO6
 *  - a read made per card, or twice                                                  -> HO7
 *  - the GOV.UK handler run for the Default tree                                     -> HO8
 *  - a card needing a script                                                         -> HO9 (and `keyboard/home.spec.ts`)
 *
 * The fixture Conduit models the routes `loadHome` reads, as the real ones answer them: each route is a 404 when it is not one of
 * these, and a bearer it does not know is a 401; a route named in `refuse` answers 403 for that case, as the real gate does for a
 * reader whose level there does not reach it, and one named in `fail` answers 500.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import type * as Real from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { HOME_WORDS } from "../../server/home.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { loadConfig } from "../../server/config.js";

type Conforms<R, S> = R extends S ? true : never;
export const HM1_STUB_CONFORMS: [Conforms<typeof Real.HOME_CARD_WORDS, typeof Stub.HOME_CARD_WORDS>, Conforms<typeof Real.whenLabel, typeof Stub.whenLabel>] = [true, true];

interface Fixture {
  url: string;
  calls: string[];
  stop(): Promise<void>;
}

const CASES = [
  { id: "c-quay-0001", name: "Quay watch", level: "editor", created_at: "2026-11-20T09:00:00Z", created_by: "acct-1", dataset_ids: ["d-quay"] },
  { id: "c-ferry-0002", name: "Ferry routes", level: "viewer", created_at: "2026-11-25T09:00:00Z", created_by: "acct-2", dataset_ids: ["d-ferry"] },
];

async function homeConduit(token: string, rights: string[], options: { refuse?: string[]; fail?: string[] } = {}): Promise<Fixture> {
  const calls: string[] = [];
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://fixture").pathname;
    calls.push(`${req.method} ${path}`);
    const send = (status: number, body: unknown): void => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { detail: "Not authenticated" });
    const tail = path.replace(/^\/v1\/investigations\/[^/]+/, "");
    if (options.fail?.some((f) => path.endsWith(f))) return send(500, { detail: "boom" });
    if (options.refuse?.some((f) => path.endsWith(f))) return send(403, { detail: { error: "right_required" } });
    if (path === "/v1/me") return send(200, { id: "sub-home-synthetic", clearance: "OFFICIAL", org_unit: "unit-1", roles: [], receivable_handling_codes: [] });
    if (path === "/v1/me/rights") return send(200, { rights: [...rights].sort() });
    if (path === "/v1/handling-scheme") return send(200, { name: "synthetic", classification: ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] });
    if (path === "/v1/investigations") return send(200, CASES);
    if (tail === "/alert-queue") return send(200, []);
    if (tail === "/alert-queue/counts") return send(200, { open: 0, claimed: 0, closing: 0 });
    // Held rows are the dataset's, read through the dataset's own route (WP-DS item 3).
    if (/^\/v1\/datasets\/[^/]+\/held-rows$/.test(path)) return send(200, []);
    // A case's pipelines are its dataset's, read through the dataset (ADR-140 Amendment 25).
    if (/^\/v1\/datasets\/[^/]+\/ingest\/recipes$/.test(path)) return send(200, []);
    if (tail === "/explore/counts") return send(200, { nodes: { Person: 3, Vessel: 2 } });
    if (path === "/v1/admin/system") return send(200, { components: [{ name: "Graph store", ok: true }] });
    if (path === "/v1/admin/dashboards") return send(200, []);
    send(404, { detail: "Not Found" });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls, stop: () => new Promise((resolve) => server.close(() => resolve())) };
}

const fixtures: Fixture[] = [];
afterEach(async () => {
  while (fixtures.length > 0) await fixtures.pop()?.stop();
});

interface World {
  app: Express;
  cookie: string;
  conduit: Fixture;
}

async function world(rights: string[], options: { refuse?: string[]; fail?: string[]; tree?: "govuk" } = {}): Promise<World> {
  const token = bearer();
  const conduit = await homeConduit(token, rights, options);
  fixtures.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: options.tree ?? "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  conduit.calls.splice(0);
  return { app, cookie, conduit };
}

/** The calls a page made: the sign-in's own report (`POST /v1/session-events`, SE8c's, sent in the background) is not a page's. */
const pageCalls = (w: World): string[] => w.conduit.calls.filter((c) => c !== "POST /v1/session-events");
const home = (w: World) => request(w.app).get("/").set("Cookie", w.cookie);
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";
/** The places' cards (Needs you, a card of its own since R79 ruling 6, is `home-needs-you.test.ts`'s); each figure read with its words,
 * as a screen reader hears it, the figure drawn for the eye left out. */
const cardsOf = (html: string): { name: string; href: string | undefined; facts: string[] }[] =>
  [...mainOf(html).replace(/<span[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/span>/g, "").matchAll(/<li class="app-tile">([\s\S]*?)<\/section><\/li>/g)].map((m) => {
    const card = m[1] as string;
    const heading = /<h2[^>]*>([\s\S]*?)<\/h2>/.exec(card)?.[1] ?? "";
    // The heading's name is its link's (Admin's label sits beside it, ruling R18); the figures are the summary's lines.
    const link = /<a [^>]*>([\s\S]*?)<\/a>/.exec(heading)?.[1];
    return {
      name: textOf(link ?? heading.replace(/<strong[\s\S]*<\/strong>/, "")),
      href: /href="([^"]*)"/.exec(heading)?.[1],
      facts: [...card.matchAll(/<p class="govuk-body[^"]*"( data-part="line")?>([\s\S]*?)<\/p>/g)].filter((f) => /data-part="line"/.test(f[0])).map((f) => textOf(f[2] as string)),
    };
  }).filter((c) => c.name !== "Needs you");

describe("the GOV.UK Home", () => {
  it("HO1: a holder of investigate and manage_people sees the Glass's and Admin's cards with their figures, and no other", async () => {
    const w = await world(["investigate", "manage_people"]);
    const res = await home(w);
    expect(res.status).toBe(200);
    const cards = cardsOf(res.text);
    expect(cards.map((c) => [c.name, c.href])).toEqual([
      ["Analyse networks", "/cases"],
      ["Admin", "/admin"],
    ]);
    expect(cards[0]?.facts).toEqual(["2 cases open to you"]);
    expect(textOf(mainOf(res.text))).toContain("Signed in as Alex Example, with clearance OFFICIAL.");
  });

  it("HO2: access control: a 403 on a figure's read leaves that figure out, and the rest is drawn", async () => {
    const w = await world(["investigate", "read_alert_queue", "triage_alerts"], { refuse: ["/alert-queue", "/alert-queue/counts"] });
    const res = await home(w);
    expect(res.status).toBe(200);
    const rules = cardsOf(res.text).find((c) => c.name === "Rules and alerts");
    expect(rules).toBeDefined();
    expect(rules?.facts.join(" ")).not.toMatch(/could not be read|\b0 alerts?\b/);
    expect(cardsOf(res.text).find((c) => c.name === "Analyse networks")?.facts).toEqual(["2 cases open to you"]);
  });

  it("HO3: access control: with no rights there is no card; the identity line and the recent cases as the cases list allows", async () => {
    const w = await world([]);
    const res = await home(w);
    expect(res.status).toBe(200);
    expect(cardsOf(res.text)).toEqual([]);
    expect(textOf(mainOf(res.text))).toContain(HOME_WORDS.noPlace);
    expect(textOf(mainOf(res.text))).toContain("Signed in as Alex Example");
    expect(w.conduit.calls).not.toContain("GET /v1/investigations/c-quay-0001/alert-queue");
  });

  it("HO4: access control: unsigned, / sends the request to sign-in and asks nothing", async () => {
    const w = await world(["investigate"]);
    const res = await request(w.app).get("/");
    expect(res.status).toBe(302);
    expect(res.headers["location"]).toBe("/session/sign-in");
    expect(pageCalls(w)).toEqual([]);
  });

  it("HO5: a figure's read that fails says could not be read on its card alone; the page is drawn", async () => {
    // Since ruling R18 Load data summarises its held rows alone, so the held rows' read is the one that fails.
    const w = await world(["investigate", "edit_pipelines", "read_held_rows"], { fail: ["/held-rows"] });
    const res = await home(w);
    expect(res.status).toBe(200);
    const cards = cardsOf(res.text);
    expect(cards.find((c) => c.name === "Analyse networks")?.facts).toEqual(["2 cases open to you"]);
    expect(cards.find((c) => c.name === "Load data")?.facts.join(" ")).toMatch(/could not be read/);
    expect(res.text).not.toContain("boom");
  });

  it("HO6: the recent cases are links to each case's graph (R54), newest first as the shared summary orders them, with no id in the visible text", async () => {
    const w = await world(["investigate"]);
    const main = mainOf((await home(w)).text);
    const rows = [...main.matchAll(/<th scope="row"[^>]*>\s*<a href="([^"]*)">([\s\S]*?)<\/a>\s*<\/th>/g)].map((m) => [m[1], textOf(m[2] as string)]);
    expect(rows).toEqual([
      ["/cases/graph?case=c-ferry-0002", "Ferry routes"],
      ["/cases/graph?case=c-quay-0001", "Quay watch"],
    ]);
    expect(textOf(main)).not.toMatch(/c-quay-0001|c-ferry-0002/);
  });

  it("HO7: one render reads each route once overall, once per case, and a case's pipelines once through its dataset, as the person", async () => {
    const w = await world(["investigate", "read_alert_queue", "triage_alerts", "edit_pipelines"]);
    await home(w);
    const counts = new Map<string, number>();
    for (const call of w.conduit.calls) counts.set(call, (counts.get(call) ?? 0) + 1);
    // The page's own reads, each once; the frame's two reads after (the places' rights, HM2, and the scheme, SB2).
    expect(counts.get("GET /v1/me")).toBe(1);
    expect(counts.get("GET /v1/me/rights")).toBe(2);
    expect(counts.get("GET /v1/handling-scheme")).toBe(1);
    expect(counts.get("GET /v1/investigations")).toBe(1);
    for (const c of CASES) {
      for (const tail of ["/alert-queue", "/explore/counts"]) expect(counts.get(`GET /v1/investigations/${c.id}${tail}`), tail).toBe(1);
      expect(counts.get(`GET /v1/datasets/${c.dataset_ids[0]}/ingest/recipes`), c.id).toBe(1);
      expect(counts.has(`GET /v1/investigations/${c.id}/ingest/recipes`), c.id).toBe(false);
    }
    expect([...counts.values()].every((n) => n <= 2)).toBe(true);
  });

  it("HO9: every card's way in is a plain link; the page needs no script and holds no control of its own", async () => {
    const w = await world(["investigate", "manage_people"]);
    const main = mainOf((await home(w)).text);
    expect(main).not.toMatch(/<script|<form|<button|\son[a-z]+=/i);
    const cards = cardsOf(`<main>${main}</main>`);
    expect(cards.length).toBe(2);
    expect(cards.every((c) => c.href !== undefined)).toBe(true);
  });
});

describe("one tree (0.7.5, slice D4)", () => {
  it("HO8: there is one tree: the Default tree is gone, and a service asked for it refuses to start, in words", () => {
    expect(() => loadConfig({ OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_TREE: "default" })).toThrow(/the Default tree was removed in 0\.7\.5/);
    expect(loadConfig({ OSPREY_PAGES_SESSION_SECRET: generateSecret(48) }).tree).toBe("govuk");
  });
});
