/**
 * The cap's third choice on the GOV.UK pages: a batch expansion started, followed and opened (slice GG2f2; ADR-151; FUNCTIONS row
 * `working-set-batch`; scenario GW, written first). The server half runs on the real service for the GOV.UK tree against the cases
 * page's fixture with the batch routes answered in front of it (`batchConduit.ts`, which refuses as the routes do). The page module's
 * reading every two seconds, in a browser, is `batch-expansion.spec.ts`'s.
 */
import type * as Real from "@ospreyflow/glass-shared";
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { BATCH_WORDS } from "../../server/views/batchWords.js";
import type * as Stub from "../../server/types/glassShared.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { FAILED_WORDS, QUEUED_WORDS, RUNNING_WORDS, batchConduit } from "./batchConduit.js";
import type { BatchWorld, Job, Level, Recorded } from "./batchConduit.js";
import type { Case } from "./casesConduit.js";
import { checkPage } from "../kit/pageRules.js";

// The compiled service is checked against `server/types/glassShared.d.ts`, not the package's source (`tsconfig.build.json`); this holds
// the batch and add-by-list words' declarations there to the package's own types (`npm run typecheck` fails when either side moves).
type Conforms<A, B> = A extends B ? true : never;
export const BATCH_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.capSentence, typeof Stub.capSentence>,
  Conforms<typeof Stub.capSentence, typeof Real.capSentence>,
  Conforms<Real.IdentifierCounts, Stub.IdentifierCounts>,
  Conforms<Stub.IdentifierCounts, Real.IdentifierCounts>,
  Conforms<typeof Real.countSentence, typeof Stub.countSentence>,
] = [true, true, true, true, true];

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const PATH = "/cases/graph/batch";
const NOWHERE = "/nothing-is-served-here";
const START = `${PATH}?case=${CASE}`;
const CASES: Case[] = [{ id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } }] as Case[];

type Fixture = Awaited<ReturnType<typeof batchConduit>>;
const fixtures: Fixture[] = [];
afterEach(async () => {
  while (fixtures.length > 0) await fixtures.pop()?.stop();
});

interface World {
  app: Express;
  fixture: Fixture;
  world: BatchWorld;
  token: string;
  cookie: string;
  csrf: string;
}

async function worldOf(options: { level?: Level; rights?: string[]; jobs?: (token: string) => Job[]; readAnswer?: BatchWorld["readAnswer"] } = {}): Promise<World> {
  const token = bearer();
  const level = options.level ?? "editor";
  const world: BatchWorld = { jobs: options.jobs?.(token) ?? [], ...(options.readAnswer ? { readAnswer: options.readAnswer } : {}) };
  const fixture = await batchConduit({
    caseId: CASE,
    readers: [{ token, level, rights: options.rights ?? ["investigate"] }],
    world,
    cases: { readers: [{ token, unit: UNIT, rights: options.rights ?? ["investigate"], levels: { [CASE]: level } }], cases: CASES },
  });
  fixtures.push(fixture);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: fixture.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const signed = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(signed);
  const home = await request(app).get("/").set("Cookie", cookie);
  fixture.calls.splice(0);
  return { app, fixture, world, token, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
function postAs(w: World, path: string, pairs: [string, string][], token = true) {
  const all: [string, string][] = token ? [["_csrf", w.csrf], ...pairs] : pairs;
  return request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams(all).toString());
}
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const starts = (calls: Recorded[]): unknown[] => calls.filter((c) => c.method === "POST").map((c) => c.body);
const job = (token: string, more: Partial<Job>): Job => ({ id: "bj-7", owner: token, caseId: CASE, state: "queued", words: QUEUED_WORDS, ...more });

describe("starting a batch expansion", () => {
  it("GW42: Run as a batch job on a refusal by ASSOCIATE_OF at depth 2 sends exactly that request, then 303 to the job's page", async () => {
    const w = await worldOf();
    const res = await postAs(w, START, [["node", "n-hale"], ["depth", "2"], ["type", "ASSOCIATE_OF"]]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${PATH}?case=${CASE}&job=bj-1`);
    expect(starts(w.fixture.calls)).toEqual([{ request: { node_ids: ["n-hale"], depth: 2, edge_types: ["ASSOCIATE_OF"] } }]);
    // The anti-forgery token never reaches the Conduit.
    expect(JSON.stringify(w.fixture.calls)).not.toContain(w.csrf);
  });

  it("GW42: an expansion by every type sends edge_types null, as the workspace's client does", async () => {
    const w = await worldOf();
    await postAs(w, START, [["node", "n-hale"], ["depth", "1"]]);
    expect(starts(w.fixture.calls)).toEqual([{ request: { node_ids: ["n-hale"], depth: 1, edge_types: null } }]);
  });

  it("GW43: no name is asked or sent (R146: no view is saved); a name posted by hand is no field of the form's, the 404 page, nothing sent", async () => {
    const w = await worldOf();
    await postAs(w, START, [["node", "n-hale"], ["depth", "1"]]);
    expect(starts(w.fixture.calls)).toEqual([{ request: { node_ids: ["n-hale"], depth: 1, edge_types: null } }]);
    w.fixture.calls.splice(0);
    const named = await postAs(w, START, [["node", "n-hale"], ["depth", "1"], ["name", "Night crossings"]]);
    expect(named.status).toBe(404);
    expect(w.fixture.calls).toEqual([]);
    // The fixture refuses a name as the route does: an unknown key of `BatchExpansionInput` (`extra="forbid"`).
    const refused = await fetch(`${w.fixture.url}/v1/investigations/${CASE}/batch-expansions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${w.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ request: { node_ids: ["n-hale"], depth: 1 }, name: "Night crossings" }),
    });
    expect(refused.status).toBe(422);
  });

  it("B2E10: a job's page keeps every every-page rule (batch 2, the kit's checkPage)", async () => {
    const w = await worldOf({ jobs: (token) => [job(token, { id: "bj-running", state: "running", words: "Expanding from 12 nodes." })] });
    const res = await getAs(w, `${PATH}?case=${CASE}&job=bj-running`);
    await checkPage({ html: res.text, url: `${PATH}?case=${CASE}&job=bj-running` });
  });

  it("GW44: one already running: 303 to the running job's page, where the route's words are said once", async () => {
    const w = await worldOf({ jobs: (token) => [job(token, { id: "bj-running", state: "running", words: "Expanding from 12 nodes." })] });
    const res = await postAs(w, START, [["node", "n-hale"], ["depth", "1"]]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${PATH}?case=${CASE}&job=bj-running`);
    const first = await getAs(w, res.headers["location"] as string);
    expect(first.status).toBe(200);
    expect(mainText(first.text).split(RUNNING_WORDS)).toHaveLength(2);
    const second = await getAs(w, res.headers["location"] as string);
    expect(mainText(second.text)).not.toContain(RUNNING_WORDS);
  });

  it("GW52: a Viewer's start posted by hand gets the route's 403, said in the page's words, and nothing is queued", async () => {
    const w = await worldOf({ level: "viewer" });
    const res = await postAs(w, START, [["node", "n-hale"], ["depth", "1"]]);
    expect(res.status).toBe(403);
    expect(mainText(res.text)).toContain(BATCH_WORDS.editorNeeded);
    expect(w.world.jobs).toEqual([]);
  });

  it("GW53: a start with no anti-forgery token, or another's, is refused and nothing is sent", async () => {
    const w = await worldOf();
    const none = await postAs(w, START, [["node", "n-hale"], ["depth", "1"]], false);
    expect(none.status).toBe(403);
    const wrong = await postAs(w, START, [["_csrf", "not-the-token"], ["node", "n-hale"], ["depth", "1"]], false);
    expect(wrong.status).toBe(403);
    expect(w.fixture.calls).toEqual([]);
  });

  it("GW53: a start that is none of the page's forms (no node, a depth of 5, a type with a slash) is the 404 page and nothing is sent", async () => {
    const w = await worldOf();
    for (const pairs of [[["depth", "1"]], [["node", "n-hale"], ["depth", "5"]], [["node", "n-hale"], ["depth", "1"], ["type", "A/B"]]] as [string, string][][]) {
      expect((await postAs(w, START, pairs)).status).toBe(404);
    }
    expect(w.fixture.calls).toEqual([]);
  });
});

describe("following a batch expansion", () => {
  const at = `${PATH}?case=${CASE}&job=bj-7`;

  it("GW45: queued, then running: the route's words each time, Check again, and no automatic reload", async () => {
    const w = await worldOf({ jobs: (token) => [job(token, {})] });
    const queued = await getAs(w, at);
    expect(queued.status).toBe(200);
    expect(mainText(queued.text)).toContain(QUEUED_WORDS);
    expect(queued.text).toContain(`<a href="${PATH}?case=${CASE}&amp;job=bj-7">Check again</a>`);
    expect(queued.text).not.toMatch(/http-equiv/i);
    (w.world.jobs[0] as Job).state = "running";
    (w.world.jobs[0] as Job).words = "Expanding from 12 nodes.";
    const running = await getAs(w, at);
    expect(mainText(running.text)).toContain("Expanding from 12 nodes.");
    expect(w.fixture.calls.filter((c) => c.method === "GET")).toHaveLength(2);
  });

  it("GW46: done: the route's words say what was found and kept for the reader alone; no view is linked or named (R146)", async () => {
    const said = "The batch expansion found 1,204 nodes and 3,310 links you may see. They are kept with this job for you alone for a day; nothing was added to the case's graph and no view was saved.";
    const w = await worldOf({ jobs: (token) => [job(token, { state: "done", words: said, nodes: 1204, links: 3310 })] });
    const res = await getAs(w, at);
    expect(mainText(res.text)).toContain(said);
    expect(res.text).not.toContain("/cases/views");
    expect(mainText(res.text)).not.toContain("Open the view");
    expect(mainText(res.text)).not.toContain("Check again");
  });

  it("GW47: refused past the cap: the route's words with the figures, and Nothing was kept. said once", async () => {
    const said = "The expansion found 63,412 nodes, more than the limit of 50,000, so nothing was kept. Narrow it by link type, depth or dates and try again.";
    const w = await worldOf({ jobs: (token) => [job(token, { state: "refused", words: said, refusal: { code: "too_many_nodes", cap_kind: "nodes", cap: 50000, would_be: 63412 } })] });
    const text = mainText((await getAs(w, at)).text);
    expect(text).toContain(said);
    expect(text.match(/nothing was kept/gi)).toHaveLength(1);
    // Words that do not say it get the page's sentence once.
    (w.world.jobs[0] as Job).words = "The expansion found nothing to keep.";
    const other = mainText((await getAs(w, at)).text);
    expect(other).toContain("The expansion found nothing to keep. Nothing was kept.");
  });

  it("GW48: failed: ADR-151's sentence; Start it again posts the request the job was started with", async () => {
    const w = await worldOf();
    const started = await postAs(w, START, [["node", "n-hale"], ["depth", "2"], ["type", "ASSOCIATE_OF"]]);
    const there = started.headers["location"] as string;
    const made = w.world.jobs[0] as Job;
    made.state = "failed";
    made.words = FAILED_WORDS;
    const page = await getAs(w, there);
    expect(mainText(page.text)).toContain(FAILED_WORDS);
    expect(page.text).toContain('name="again" value="bj-1"');
    expect(page.text).not.toContain("Exception");
    w.fixture.calls.splice(0);
    const again = await postAs(w, START, [["again", "bj-1"]]);
    expect(again.status).toBe(303);
    expect(starts(w.fixture.calls)).toEqual([{ request: { node_ids: ["n-hale"], depth: 2, edge_types: ["ASSOCIATE_OF"] } }]);
  });

  it("GW49: another person's job, a made-up one and another case's are the 404 page of a path nothing serves, byte for byte", async () => {
    const w = await worldOf({ jobs: () => [{ id: "bj-theirs", owner: "someone-else", caseId: CASE, state: "running", words: "Expanding." }] });
    const nowhere = withoutNonce((await getAs(w, NOWHERE)).text);
    for (const path of [`${PATH}?case=${CASE}&job=bj-theirs`, `${PATH}?case=${CASE}&job=bj-made-up`, `${PATH}?case=c-other&job=bj-theirs`, `${PATH}?case=${CASE}`, `${PATH}?case=${CASE}&job=..`]) {
      const res = await getAs(w, path);
      expect(res.status, path).toBe(404);
      expect(withoutNonce(res.text), path).toBe(nowhere);
    }
  });

  it("GW50: a job body missing a field the route always sends is could not be read (502), each field in turn", async () => {
    for (const missing of ["id", "state", "words"]) {
      const body: Record<string, unknown> = { id: "bj-7", state: "running", words: "Expanding.", nodes: null, links: null, refusal: null };
      delete body[missing];
      const w = await worldOf({ readAnswer: { status: 200, body } });
      const res = await getAs(w, at);
      expect(res.status, missing).toBe(502);
      expect(mainText(res.text), missing).toContain(BATCH_WORDS.unreadable);
    }
  });

  it("GW51: with scripts the page loads the module only while the job is not final; it never reloads itself", async () => {
    const w = await worldOf({ jobs: (token) => [job(token, { state: "running", words: "Expanding." })] });
    const running = await getAs(w, at);
    expect(running.text).toMatch(/<script type="application\/json" id="page-data"[^>]*>\{"page":"batch-expansion","case":"c-harbour","job":"bj-7"/);
    (w.world.jobs[0] as Job).state = "done";
    const done = await getAs(w, at);
    expect(done.text).not.toContain('"job":"bj-7"');
    expect(done.text).not.toContain("modules/batch-expansion");
    for (const html of [running.text, done.text]) expect(html).not.toMatch(/http-equiv="?refresh/i);
  });
});
