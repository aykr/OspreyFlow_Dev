/**
 * The case's live working set on a GOV.UK page (slice GG2e1; ADR-152 decisions 1, 5, 6, 9 and 12; FUNCTIONS row `working-set`; scenario GW
 * of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). `tests/glass_trees/test_govuk_live_graph_scenario.py` holds the scenario and this
 * file in step.
 *
 * The server half runs on the real service for the GOV.UK tree against the cases page's fixture Conduit (`casesConduit.ts`, which models
 * the case's gate and its views' list as the real routes refuse and answer). The module's own logic (`modules/graph/liveLogic.ts`) runs
 * here over a fake socket shaped as the browser's: frames in, closes as the proxy gives them (1008 for every refusal before accept, 1013
 * for a Conduit it cannot reach), and a session check whose answer the test decides. The drawing, the real proxy and a fixture stream in a
 * browser are `live-graph.spec.ts`'s.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { LIVE_MODULE_WORDS, LIVE_WORDS } from "../../server/views/liveGraphWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { startLive } from "../../modules/graph/liveLogic.js";
import type { LiveState, SocketLike } from "../../modules/graph/liveLogic.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { NOT_FOUND_CASE, byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduit, Reader, View } from "./casesConduit.js";
import { closedAddress } from "./pageChecks.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const PATH = "/cases/graph";
const NOWHERE = "/nothing-is-served-here";
const CASE = "c-harbour";
const UNIT = "harbour-unit";
const MODULE_KEY = "modules/graph/live-graph.page.ts";

// ------------------------------------------------------------------------------------------------ the server half

const CASES: Case[] = [
  { id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } },
  { id: "c-empty", name: "Quiet case", created_at: "2026-10-03T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } },
  // R90: a case the reader holds no level on is another unit's (a same-unit case is the reader's role's level).
  { id: "c-nolevel", name: "Not yours", created_at: "2026-10-04T09:05:00Z", created_by: "acct-other", owning_unit: "third-unit", domains: [], datasets: [], brief: { priority: "", requirements: [] } },
  { id: "c-elsewhere", name: "Another unit's", created_at: "2026-10-05T09:05:00Z", created_by: "acct-other", owning_unit: "other-unit", domains: [], datasets: [], brief: { priority: "", requirements: [] } },
] as Case[];
const VIEWS: View[] = [
  { id: "v-quay", case_id: CASE, name: "Quay sketch", created_by: "acct-reader", created_at: "2026-11-10T09:30:00Z", shared: false, items: [{ label: "Morning Star" }] },
  { id: "v-night", case_id: CASE, name: "Night crossings", created_by: "acct-other", created_at: "2026-11-11T09:30:00Z", shared: true, items: [] },
  { id: "v-private", case_id: CASE, name: "Someone else's", created_by: "acct-other", created_at: "2026-11-12T09:30:00Z", shared: false, items: [] },
];

const conduits: CasesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: CasesConduit;
  cookie: string;
}

async function world(options: { tree?: "govuk"; conduitUrl?: string; views_answer?: { status: number; body: unknown }; rights?: string[]; rights_answer?: { status: number; body: unknown } } = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights: options.rights ?? ["investigate"], levels: { [CASE]: "viewer", "c-empty": "author" } };
  const conduit = await casesConduit(byRole({ readers: [reader], cases: CASES, views: VIEWS, ...(options.views_answer ? { views_answer: options.views_answer } : {}), ...(options.rights_answer ? { rights_answer: options.rights_answer } : {}) }));
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: options.tree ?? "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: options.conduitUrl ?? conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    assets: { dir: PAGES_DIR, manifest: { [MODULE_KEY]: "live-graph.page-ABCD1234.js" } },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  conduit.calls.splice(0);
  return { app, conduit, cookie };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const dataBlockOf = (html: string): string => /<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
const calls = (c: CasesConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);

// ------------------------------------------------------------------------------------------------ the module's logic

/** A browser socket as the proxy gives it to the page: opened, framed, closed with the proxy's codes. */
class FakeSocket implements SocketLike {
  onopen: (() => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  readonly sent: string[] = [];
  closed = false;
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.closed = true;
  }
  open(): void {
    this.onopen?.();
  }
  frame(value: unknown): void {
    this.onmessage?.({ data: JSON.stringify(value) });
  }
  end(code: number, reason = ""): void {
    this.onclose?.({ code, reason });
  }
}

const node = (id: string, type = "Person", properties: Record<string, unknown> = { name: id }) => ({
  id,
  type,
  properties,
  provenance: { state: "asserted", sources: [], first_seen: "2026-01-01T00:00:00Z" },
  handling: { classification: "OFFICIAL", handling_code: "P", originator: "u", owning_unit: "u" },
  audit: { created_at: "2026-01-01T00:00:00Z", created_by: "loader" },
});
const edge = (id: string, source: string, target: string) => ({
  id,
  type: "KNOWS",
  source,
  target,
  provenance: { state: "asserted", sources: [], first_seen: "2026-01-01T00:00:00Z" },
  handling: { classification: "OFFICIAL", handling_code: "P", originator: "u", owning_unit: "u" },
  audit: { created_at: "2026-01-01T00:00:00Z", created_by: "loader" },
});
const snapshot = (seq: number, n: number) => ({ seq, op: "snapshot", withheld: false, nodes: Array.from({ length: n }, (_, i) => node(`n${i}`)), edges: [] });
const LIMIT = { error: "limit_exceeded", cap_kind: "nodes", cap: 50_000, would_be: 61_000, options: ["filter", "promote_to_batch"] };

function live(sessionStands: () => Promise<boolean> = async () => true) {
  const sockets: FakeSocket[] = [];
  const states: LiveState[] = [];
  let changes = 0;
  const handle = startLive({
    createSocket: () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
    sessionStands,
    onState: (state) => states.push(state),
    onChange: () => {
      changes += 1;
    },
    words: LIVE_MODULE_WORDS,
  });
  return { handle, sockets, states, changes: () => changes };
}
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

// ------------------------------------------------------------------------------------------------ the cases

describe("the live graph page (scenario GW)", () => {
  it("GW1: a snapshot of 40 items is applied to the store and drawn; the page loads the module alone, its data block the case and the words", async () => {
    const w = await world();
    const res = await getAs(w, `${PATH}?case=${CASE}`);
    expect(res.status).toBe(200);
    // GG4i3 adds the Match strictness section's read (the threshold, which this fixture does not model, so the section says it could not be
    // read and asks no more; `match-strictness.test.ts` RS1 holds its reads, the reader's level among them).
    // FC2: the fixture answers the working set's members as the Conduit does (an empty case's `Subgraph`), so what the graph draws is
    // read and the strip asks no `GET /v1/me` (it did only while the fixture answered no members, which the real route never does).
    // FC1 (R96, C-0154 Q1): the case's saved views are not read; R103's gate is the rights read, made once, straight after the case.
    // R201: an empty case's members, so the page asks the reader's own top five once, from Where to start's route.
    expect(calls(w.conduit)).toEqual([`GET /v1/investigations/${CASE}`, "GET /v1/me/rights", `GET /v1/investigations/${CASE}/resolution/threshold`, "POST /v1/analytics/histogram", `GET /v1/investigations/${CASE}/working-set/members`, `GET /v1/investigations/${CASE}/explore/most-connected?limit=5&offset=0`, ...FRAME_READS]);
    // Batch 8 (R50 D): the timeline under the canvas reads the case's histogram; this fixture answers none, so nothing more is read.
    const data = JSON.parse(dataBlockOf(res.text)) as Record<string, unknown>;
    // The R54 fixes' review (N2): and whether the reader holds the right to investigate, which the expansion's routes need.
    // FC9 (R94 (2)): and whether the reader may submit data (this reader investigates but does not hold Submit data), which the canvas's Add to a board and Attach evidence… need.
    expect(Object.keys(data).sort()).toEqual(["case", "investigates", "page", "submits", "words"]);
    expect(data).toMatchObject({ page: "live-graph", case: CASE, words: LIVE_MODULE_WORDS, investigates: true, submits: false });
    const nonce = /'nonce-([^']+)'/.exec(String(res.headers["content-security-policy"]))?.[1];
    expect(res.text).toContain(`<script type="module" src="/assets/pages/live-graph.page-ABCD1234.js" nonce="${nonce}"></script>`);
    // GG2g3 adds the groups worker's address, from the page's own asset list; the region stays hidden until the module shows it.
    expect(res.text).toMatch(/<div class="live-graph__graph" id="live-graph" data-groups-worker="[^"]*" hidden>/);
    const { handle, sockets, states } = live();
    sockets[0]!.open();
    expect(JSON.parse(sockets[0]!.sent[0] as string)).toEqual({ last_acknowledged_seq: null });
    sockets[0]!.frame(snapshot(1, 40));
    expect(handle.workingSet.graph.order).toBe(40);
    expect(states.at(-1)).toEqual({ kind: "live" });
  });

  it("GW2: an add through the stream reaches the store, and the drawing is told, without a reload", () => {
    const { handle, sockets, changes } = live();
    sockets[0]!.open();
    sockets[0]!.frame(snapshot(1, 3));
    const before = changes();
    sockets[0]!.frame({ seq: 2, op: "add", nodes: [node("n-new")], edges: [edge("e-new", "n0", "n-new")] });
    expect(handle.workingSet.graph.hasNode("n-new")).toBe(true);
    expect(handle.workingSet.graph.size).toBe(1);
    expect(changes()).toBe(before + 1);
  });

  it("GW3: a delta that skips one asks for a resync with the last seq, and the snapshot that answers makes the store the server's", () => {
    const { handle, sockets } = live();
    sockets[0]!.open();
    sockets[0]!.frame(snapshot(1, 3));
    sockets[0]!.frame({ seq: 3, op: "add", nodes: [node("n-skipped")], edges: [] });
    expect(handle.workingSet.graph.hasNode("n-skipped")).toBe(false);
    expect(JSON.parse(sockets[0]!.sent.at(-1) as string)).toEqual({ last_acknowledged_seq: 1 });
    sockets[0]!.frame(snapshot(3, 5));
    expect(handle.workingSet.graph.order).toBe(5);
  });

  it("GW4: two readers, two sockets and two stores: each holds only what its own stream sent", () => {
    const a = live();
    const b = live();
    a.sockets[0]!.open();
    b.sockets[0]!.open();
    a.sockets[0]!.frame(snapshot(1, 40));
    b.sockets[0]!.frame(snapshot(1, 3));
    expect(a.handle.workingSet.graph.order).toBe(40);
    expect(b.handle.workingSet.graph.order).toBe(3);
    // The proxy opens one upstream socket for each browser socket, with that person's own bearer (CO3's X2 tests).
    const stream = read(PAGES_DIR, "test", "server", "stream.test.ts");
    expect(stream).toContain("test_the_stream_through_pages_carries_only_what_the_person_may_read");
  });

  it("GW5: the module opens its socket on the page's own origin alone; the proxy refuses another origin before any upgrade (CO3's X2 test)", () => {
    const source = read(PAGES_DIR, "modules", "graph", "live-graph.page.ts");
    expect(source).toMatch(/new WebSocket\(`\$\{location\.protocol === "https:" \? "wss" : "ws"\}:\/\/\$\{location\.host\}\/v1\/investigations\/\$\{encodeURIComponent\(data\.case\)\}\/stream`\)/);
    // No credential and no address of its own: no ticket, no bearer or access token, no host written in (the page's anti-forgery token,
    // which GG2e2's sort sends on its POST, is the page service's own and no credential to the Conduit).
    expect(source).not.toMatch(/\bticket\b|bearer|access_?token|127\.0\.0\.1|localhost|conduit/i);
    expect(read(PAGES_DIR, "test", "server", "stream.test.ts")).toContain("test_an_upgrade_from_another_origin_is_refused_by_pages");
  });

  it("GW6: a close asks once whether the session stands: ended says sign in again; standing says could not be reached, one retry, never a loop", async () => {
    // The session has ended: "Sign in again", and no retry.
    const ended = live(async () => false);
    ended.sockets[0]!.open();
    ended.sockets[0]!.end(1008, "the Conduit refused the connection");
    await settle();
    expect(ended.states.at(-1)).toEqual({ kind: "ended", says: LIVE_MODULE_WORDS.ended });
    expect(ended.sockets).toHaveLength(1);
    // The session stands (the Conduit is down: 1013): could not be reached, one retry, then the sentence stays.
    let asked = 0;
    const down = live(async () => {
      asked += 1;
      return true;
    });
    down.sockets[0]!.end(1013, "the Conduit could not be reached");
    await settle();
    expect(down.states.at(-1)).toEqual({ kind: "unreachable", says: LIVE_MODULE_WORDS.retrying });
    expect(down.sockets).toHaveLength(2);
    down.sockets[1]!.end(1013, "the Conduit could not be reached");
    await settle();
    expect(down.states.at(-1)).toEqual({ kind: "unreachable", says: LIVE_MODULE_WORDS.unreachable });
    expect(down.sockets).toHaveLength(2);
    expect(asked).toBe(2);
    // A 1008 with the session standing is the Conduit's refusal, never "Sign in again".
    const refused = live(async () => true);
    refused.sockets[0]!.end(1008, "the Conduit refused the connection");
    await settle();
    expect(refused.states.map((s) => s.kind)).not.toContain("ended");
  });

  it("GW7: view_over_cap is said with its three options, and the store is left as it was", () => {
    const { handle, sockets, states } = live();
    sockets[0]!.open();
    sockets[0]!.frame(snapshot(1, 7));
    sockets[0]!.frame({ seq: 2, op: "view_over_cap", would_be: LIMIT });
    expect(handle.workingSet.graph.order).toBe(7);
    const said = states.at(-1) as Extract<LiveState, { kind: "too-large" }>;
    expect(said.kind).toBe("too-large");
    expect(said.says).toBe("Too many for the canvas: 61,000 nodes against a limit of 50,000. Nothing on the graph has changed.");
    expect(said.options).toEqual(Object.values(LIVE_MODULE_WORDS.options));
  });

  // FC1 (the owner's R96; the conductor's ruling C-0154, Q1 (a)): the graph lists and links no saved view, and reads none; with scripts off
  // its sentence points at the case's map, which lists every item on the graph by name (R68).
  it("GW8: scripts off, the sentence points at the case's map; no saved view is listed, linked or read", async () => {
    const w = await world();
    const res = await getAs(w, `${PATH}?case=${CASE}`);
    const text = mainText(res.text);
    expect(text).toContain("The live graph needs scripts switched on.");
    expect(text).toContain("Without scripts, the case's map lists every item on its graph by name.");
    const links = [...mainOf(res.text).matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)].map((m) => [unescape(m[1] as string), unescape(m[2] as string)]);
    expect(links).toContainEqual([`/cases/map?case=${CASE}&graph=now`, "the case's map"]);
    expect(links.filter(([href]) => (href as string).startsWith("/cases/views"))).toEqual([]);
    expect(text).not.toMatch(/saved view/i);
    expect(res.text).not.toContain("graph-below-views");
    expect(calls(w.conduit).filter((c) => c.includes("/views"))).toEqual([]);
    // The review's S1: no state names saved views either, the sections hidden (`&below=hidden`) nor the module's own words (its
    // unreachable sentence among them, said when the stream cannot be reached).
    const hidden = await getAs(w, `${PATH}?case=${CASE}&below=hidden`);
    expect(mainText(hidden.text)).not.toMatch(/saved view/i);
    // The module's sentences for those states (the cap's own options, held for the owner with Q2, are not these and still name a view).
    for (const said of [LIVE_MODULE_WORDS.unreachable, LIVE_MODULE_WORDS.showBelowSays]) expect(said).not.toMatch(/saved view/i);
    expect(LIVE_MODULE_WORDS.unreachable).toContain("the case's map");
  });

  // R151 (superseding R103 here) on the rights read (FC1, C-0154 Q1): a reader without the right to investigate is given the case's
  // 404 page, with no word of the right, and nothing more of the case is asked; rights that cannot be read are the page's
  // could-not-be-read, never a missing right (rule 4).
  it("GW8b: without the right to investigate, the case's 404 page (R151), nothing more asked; rights unread, the graph drawn and no right said missing", async () => {
    const w = await world({ rights: ["read_cases"] });
    const res = await getAs(w, `${PATH}?case=${CASE}`);
    expect(res.status).toBe(404);
    expect(mainText(res.text)).toContain("If you typed the web address, check it is correct.");
    expect(mainText(res.text)).not.toMatch(/investigate|right/i);
    expect(calls(w.conduit)).toEqual([`GET /v1/investigations/${CASE}`, "GET /v1/me/rights"]);
    const unread = await world({ rights_answer: { status: 500, body: { detail: "boom" } } });
    const broken = await getAs(unread, `${PATH}?case=${CASE}`);
    expect(broken.status).toBe(200);
    expect(mainText(broken.text)).not.toContain("You need the right “Investigate” to open the case's graph.");
    // The review's S2: never shown as if allowed: none of the tools that ask the right, the rights said unread, no About this case.
    const hrefs = [...mainOf(broken.text).matchAll(/href="([^"]*)"/g)].map((m) => unescape(m[1] as string));
    for (const tool of ["/cases/explore", "/cases/connections", "/cases/paths", "/cases/graph/add", "/cases/history"]) {
      expect(hrefs.filter((h) => h.startsWith(`${tool}?`)), tool).toEqual([]);
    }
    expect(mainText(broken.text)).toContain(LIVE_WORDS.toolsUnread);
    expect(hrefs.filter((h) => h === `/cases?case=${CASE}` || h.startsWith(`/cases?case=${CASE}#`))).toEqual([]);
  });

  it("GW9: a case the reader may not open, another unit's, none, a malformed address: the 404 page; the rights not asked; no module", async () => {
    const w = await world();
    const nowhere = withoutNonce((await getAs(w, NOWHERE)).text);
    for (const path of [`${PATH}?case=c-nolevel`, `${PATH}?case=c-elsewhere`, `${PATH}?case=c-missing`]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, path);
      expect(res.status, path).toBe(404);
      expect(withoutNonce(res.text), path).toBe(nowhere);
      expect(calls(w.conduit), path).toHaveLength(1);
      expect(res.text).not.toContain(NOT_FOUND_CASE.error);
    }
    for (const path of [PATH, `${PATH}?case=`, `${PATH}?case=.`, `${PATH}?case=a&case=b`, `${PATH}?case=c%2Fviews`]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, path);
      expect(res.status, path).toBe(404);
      expect(calls(w.conduit), path).toEqual([]);
    }
    const closed = await world({ conduitUrl: await closedAddress() });
    expect((await getAs(closed, `${PATH}?case=${CASE}`)).status).toBe(502);
  });

  it("GW10: no internal id in the markup: no saved view's id anywhere, in a link or not; the canvas names an item by its label, never its id", async () => {
    const w = await world();
    const res = await getAs(w, `${PATH}?case=${CASE}`);
    expect(res.text.replace(dataBlockOf(res.text), "")).not.toMatch(/\bv-quay\b|\bv-night\b/);
    const source = read(PAGES_DIR, "modules", "graph", "live-graph.page.ts");
    expect(source).toContain("labelOf: (id) =>");
    expect(source).not.toMatch(/labelOf: \(id\) => id\b/);
  });

  it("GW11: the policy: script and connect from the page's own origin alone; no inline style or script but the data block", async () => {
    const w = await world();
    const res = await getAs(w, `${PATH}?case=${CASE}`);
    const policy = String(res.headers["content-security-policy"]);
    expect(policy).toContain("connect-src 'self'");
    expect(policy).not.toContain("unsafe-inline");
    expect(res.text).not.toMatch(/\sstyle="/);
    const inline = [...res.text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/\ssrc="/.test(m[1] as string));
    expect(inline.map((m) => /id="([^"]*)"/.exec(m[1] as string)?.[1])).toEqual(["page-data"]);
  });

  it("GW12: the budget's own spec, under GG2a's CI gate, measured on the owner's Mac", () => {
    const spec = read(PAGES_DIR, "test", "perf", "live-graph.spec.ts");
    expect(spec).toContain("FIRST_FRAME_GATE_MS = 30_000");
    expect(spec).toContain("FIXTURE_NODE_COUNT");
  });

  it("GW14: /cases/graph is in the route list once; the GOV.UK tree serves it", async () => {
    const routes = (read(PAGES_DIR, "tree-govuk", "routes.yaml").match(/^\s*-\s*(\S+)\s*$/gm) ?? []).map((l) => l.replace(/^\s*-\s*/, "").trim());
    expect(routes.filter((r) => r === PATH)).toHaveLength(1);
    // GG3d2: the inspector's note forms, and GG4i3: the Match strictness form (`match-strictness.test.ts`), post to the page's own path.
    expect(PAGES.find((p) => p.path === PATH)).toMatchObject({ id: "working-set", methods: ["GET", "POST"], trees: ["govuk"] });
    const ended = await world();
    expect(mainText((await request(ended.app).get(`${PATH}?case=${CASE}`)).text)).not.toContain(refusalWords(401, undefined, ""));
  });
});
