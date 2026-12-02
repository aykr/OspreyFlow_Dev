/**
 * A brief's requirement given what answers it, by form on the brief's page (slice GR1g2; ADR-128; FUNCTIONS row `cases-and-views`;
 * scenario CS's rows CS101 to CS110, written first). `tests/glass_trees/test_govuk_cases_scenario.py` holds the scenario and this file in
 * step. The proof is the real service for the GOV.UK tree against `caseBriefConduit.ts`, which refuses and lists as the routes do.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an attach's body anything but `{kind, id}` in the route's own words                                    -> CS101
 *  - a take-off sent to another address, or not sent                                                         -> CS102
 *  - a kind's list read when another kind is chosen, or every list on every render                            -> CS103
 *  - a thing the reader may not read offered, titled or counted                                              -> CS104
 *  - a missing and an unreadable target told apart                                                           -> CS105
 *  - *Attach* or *Take off* offered to an Editor or a Viewer; a 403 said otherwise                           -> CS106
 *  - *Attach* offered at ten                                                                                   -> CS107
 *  - a failed list read failing the page, or drawn as an empty list                                         -> CS108
 *  - an id said as a title                                                                                     -> CS109
 *  - a fixture that accepts what the route refuses                                                            -> CS110
 * Each check is a function of what the page answered and what the Conduit was asked, run on the real answer and on the real answer
 * with one thing changed (rule 15).
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { BRIEF_WORDS } from "../../server/views/caseBriefWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { FRAME_PATHS } from "../support/frameRead.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { briefConduit, briefWorld } from "./caseBriefConduit.js";
import type { BriefConduit, BriefConduitOptions, Call } from "./caseBriefConduit.js";

const CASE = "c-pier";
const BRIEF = `/cases?case=${CASE}&brief=1`;
const ATTACH = `${BRIEF}&attach=r-berth`;
const ROUTE = `/v1/investigations/${CASE}/brief/requirements/r-berth/attachments`;

const conduits: BriefConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface Signed {
  app: Express;
  conduit: BriefConduit;
  cookie: string;
  csrf: string;
  token: string;
}

async function signedIn(as = "author", options: Partial<Omit<BriefConduitOptions, "readers">> = {}): Promise<Signed> {
  const token = bearer();
  const conduit = await briefConduit({ ...options, readers: [{ token, key: as }] });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), token };
}

const getAs = (w: Signed, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: Signed, fields: [string, string][]) =>
  request(w.app).post("/cases").set("Cookie", w.cookie).type("form").send(new URLSearchParams([["_csrf", w.csrf], ["case", CASE], ...fields]).toString());
const attachAs = (w: Signed, kind: string, id: string) => postAs(w, [["action", "brief-attach"], ["requirement", "r-berth"], ["kind", kind], ["attachment", id]]);
const writes = (calls: Call[]): Call[] => calls.filter((c) => c.method !== "GET");
const reads = (calls: Call[]): string[] => calls.filter((c) => c.method === "GET").map((c) => c.url);

/** One write, to this route, with exactly this body (or none). */
function writeProblems(calls: Call[], method: string, path: string, body: unknown): string[] {
  const made = writes(calls);
  if (made.length !== 1) return [`${made.length} writes were sent, not one`];
  const [call] = made as [Call];
  const found: string[] = [];
  if (call.method !== method || call.url !== path) found.push(`the write was ${call.method} ${call.url}`);
  if (JSON.stringify(call.body) !== JSON.stringify(body)) found.push(`its body was ${JSON.stringify(call.body)}`);
  return found;
}

/** What the brief's page lists under the first requirement, in its words. */
const listedUnderFirst = (html: string): string[] => {
  const first = /<li><p>Which vessels berth[\s\S]*?<\/li>\n(?=<li>|<\/ol>)/.exec(html)?.[0] ?? "";
  return [...first.matchAll(/<ul><li>([^<]*)|<\/form><\/li>\n<li>([^<]*)/g)].map((m) => (m[1] ?? m[2] ?? "").trim());
};

/** The choices an attach page offers, by their labels. */
const offered = (html: string): string[] => [...html.matchAll(/name="attachment" type="radio" value="[^"]*"[^>]*>\s*<label class="govuk-label govuk-radios__label" for="[^"]*">\s*([^<]*?)\s*<\/label>/g)].map((m) => m[1] as string);

describe("a brief's requirement given what answers it (scenario CS, GR1g2)", () => {
  it("CS101: attach a saved trend: the kind, then the trend; one POST of exactly {kind: trend, id}; a 303; listed by its title", async () => {
    const w = await signedIn();
    const kinds = await getAs(w, ATTACH);
    expect(kinds.status).toBe(200);
    // The pack's radios (slice C6): the group's id is the first choice's, then -2, -3 and -4.
    expect(kinds.text).toMatch(/for="kind">\s*A saved trend\s*<\/label>/);
    expect(kinds.text).toMatch(/for="kind-4">\s*A case\s*<\/label>/);
    const trends = await getAs(w, `${ATTACH}&kind=trend`);
    expect(offered(trends.text)).toEqual(["Night arrivals", "Day departures"]);
    w.conduit.calls.splice(0);
    const res = await attachAs(w, "trend", "t-night");
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(BRIEF);
    expect(writeProblems(w.conduit.calls, "POST", ROUTE, { kind: "trend", id: "t-night" })).toEqual([]);
    const page = await getAs(w, BRIEF);
    expect(textOf(page.text)).toContain(BRIEF_WORDS.done.attached);
    expect(listedUnderFirst(page.text)).toContain("A saved trend: Night arrivals");
    // Planted: the kind sent in the page's own word.
    const call = writes(w.conduit.calls)[0]!;
    expect(writeProblems([{ ...call, body: { kind: "Trend", id: "t-night" } }], "POST", ROUTE, { kind: "trend", id: "t-night" })).not.toEqual([]);
  });

  it("CS102: take it off: one DELETE of the attachment's own address; a 303; it is gone", async () => {
    const world = briefWorld();
    world.cases[0]!.requirements[0]!.attachments = [{ kind: "trend", id: "t-night" }];
    const w = await signedIn("author", { world });
    const page = await getAs(w, BRIEF);
    // Slice C4: a GOV.UK button, its words whole (the pack's button takes text alone).
    expect(page.text).toMatch(/<button type="submit"[^>]*class="govuk-button govuk-button--secondary"[^>]*>\s*Take off: Night arrivals\s*<\/button>/);
    w.conduit.calls.splice(0);
    const res = await postAs(w, [["action", "brief-detach"], ["requirement", "r-berth"], ["kind", "trend"], ["attachment", "t-night"]]);
    expect(res.status).toBe(303);
    expect(writeProblems(w.conduit.calls, "DELETE", `${ROUTE}/trend/t-night`, undefined)).toEqual([]);
    expect(listedUnderFirst((await getAs(w, BRIEF)).text)).not.toContain("A saved trend: Night arrivals");
  });

  it("CS103: each kind's list read once, as the person, only when that kind is chosen", async () => {
    const w = await signedIn();
    await getAs(w, ATTACH);
    expect(reads(w.conduit.calls)).toEqual([`/v1/investigations/${CASE}`, `/v1/investigations/${CASE}/brief`, "/v1/investigations", "/v1/me/rights", ...FRAME_PATHS]);
    const expected: Record<string, string> = { trend: `/v1/investigations/${CASE}/trends`, pattern: `/v1/investigations/${CASE}/patterns`, assessment: `/v1/investigations/${CASE}/judgements`, view: "/v1/investigations" };
    for (const [kind, path] of Object.entries(expected)) {
      w.conduit.calls.splice(0);
      const page = await getAs(w, `${ATTACH}&kind=${kind}`);
      expect(page.status, kind).toBe(200);
      const asked = reads(w.conduit.calls).slice(4);
      expect(asked, kind).toEqual([path, ...FRAME_PATHS]);
      for (const call of w.conduit.calls) expect(call.headers["authorization"]).toBe(`Bearer ${w.token}`);
    }
    // The brief's page itself reads no list.
    w.conduit.calls.splice(0);
    await getAs(w, BRIEF);
    expect(reads(w.conduit.calls)).toHaveLength(4 + FRAME_PATHS.length);
    // Planted: all four lists read on every render.
    expect([...reads(w.conduit.calls), ...Object.values(expected)].length).not.toBe(4);
  });

  it("CS104: access control, the reads: what the reader may not read is not offered, titled or counted", async () => {
    const w = await signedIn();
    expect(offered((await getAs(w, `${ATTACH}&kind=pattern`)).text)).toEqual(["Crates moved twice"]);
    expect(offered((await getAs(w, `${ATTACH}&kind=view`)).text)).toEqual(["Pier deliveries", "Quay stores"]);
    // r-berth holds another's pattern the Author may not read: no title, no count, no trace.
    const page = await getAs(w, BRIEF);
    expect(page.text).not.toContain("Another's pattern");
    expect(page.text).not.toContain("p-hidden");
    expect(listedUnderFirst(page.text)).toEqual([]);
    // The editor, who may read it, sees its title.
    const editor = await signedIn("editor");
    expect(textOf((await getAs(editor, BRIEF)).text)).toContain("A saved pattern: Another's pattern");
    // Planted: a list read once and shared between readers.
    expect(offered((await getAs(editor, `${ATTACH}&kind=pattern`)).text)).toEqual([]);
  });

  it("CS105: access control, the refusal: a missing target and an unreadable one are the same words", async () => {
    const w = await signedIn();
    const missing = await attachAs(w, "pattern", "p-none");
    const unreadable = await attachAs(w, "pattern", "p-hidden");
    const sealed = await attachAs(w, "view", "c-sealed");
    for (const res of [missing, unreadable, sealed]) {
      expect(res.status).toBe(404);
      expect(textOf(res.text)).toContain("That cannot be attached to this brief.");
    }
    const said = (html: string): string => textOf(html).replace(/\s+/g, " ");
    expect(said(missing.text)).toBe(said(unreadable.text));
    // Planted: the page saying more for the second.
    expect(said(unreadable.text.replace("That cannot be attached to this brief.", "You may not see that pattern."))).not.toBe(said(missing.text));
  });

  it("CS106: access control, the writes: no Attach or Take off for an Editor or a Viewer; a hand post is the route's 403 in words", async () => {
    for (const who of ["editor", "viewer"]) {
      const w = await signedIn(who);
      const page = await getAs(w, BRIEF);
      expect(page.text, who).not.toContain("&amp;attach=");
      expect(page.text, who).not.toContain('value="brief-detach"');
      const asked = await getAs(w, `${ATTACH}&kind=trend`);
      expect(asked.text, who).not.toContain('value="brief-attach"');
      w.conduit.calls.splice(0);
      const res = await attachAs(w, "trend", "t-night");
      expect(writes(w.conduit.calls)).toHaveLength(1);
      expect(res.status).toBe(403);
      expect(textOf(res.text)).toContain("Only the case's Authors can change its brief.");
    }
  });

  it("CS107: at ten no Attach, and the reason said; the route's 409 for a hand post is that sentence", async () => {
    const world = briefWorld();
    for (let i = 0; i < 10; i += 1) world.things.push({ kind: "trend", id: `t-${i}`, title: `Trend ${i}`, readers: ["author"] });
    world.cases[0]!.requirements[0]!.attachments = [{ kind: "pattern", id: "p-hidden" }, ...Array.from({ length: 10 }, (_, i) => ({ kind: "trend" as const, id: `t-${i}` }))];
    const w = await signedIn("author", { world });
    const page = await getAs(w, BRIEF);
    expect(page.text).not.toContain("&amp;attach=r-berth");
    expect(textOf(page.text)).toContain("A requirement can have at most 10 attachments.");
    expect(textOf((await getAs(w, ATTACH)).text)).toContain("A requirement can have at most 10 attachments.");
    const res = await attachAs(w, "trend", "t-night");
    expect(res.status).toBe(409);
    expect(textOf(res.text)).toContain("A requirement can have at most 10 attachments.");
    // Nine the Author may read and one they may not: the cap counts what they may read, so Attach is offered.
    world.cases[0]!.requirements[0]!.attachments = world.cases[0]!.requirements[0]!.attachments!.slice(0, 10);
    expect((await getAs(w, BRIEF)).text).toContain("&amp;attach=r-berth");
  });

  it("CS108: a kind's list that cannot be read says so on the attach page alone; nothing is offered", async () => {
    for (const answer of [{ status: 500, body: {} }, "no-answer" as const, { status: 200, body: { not: "a list" } }]) {
      const w = await signedIn("author", { listAnswer: { kind: "trend", answer } });
      const page = await getAs(w, `${ATTACH}&kind=trend`);
      expect(page.status).toBe(200);
      expect(textOf(page.text)).toContain("Your saved trends could not be read just now");
      expect(offered(page.text)).toEqual([]);
      expect((await getAs(w, `${ATTACH}&kind=pattern`)).status).toBe(200);
      expect((await getAs(w, BRIEF)).status).toBe(200);
    }
    const none = await signedIn("author", { listAnswer: { kind: "trend", answer: { status: 200, body: [] } } });
    expect(textOf((await getAs(none, `${ATTACH}&kind=trend`)).text)).toContain("There are no saved trends you may attach.");
    // Nothing chosen: said, nothing sent.
    const w = await signedIn();
    w.conduit.calls.splice(0);
    const res = await postAs(w, [["action", "brief-attach"], ["requirement", "r-berth"], ["kind", "trend"]]);
    expect(res.status).toBe(422);
    expect(res.text).toContain('<a href="#attach">Choose one to attach.</a>');
    expect(writes(w.conduit.calls)).toEqual([]);
  });

  it("CS109: no id in the page's words: titles only, ids only in values and addresses", async () => {
    const w = await signedIn();
    await attachAs(w, "trend", "t-night");
    await attachAs(w, "view", "c-quay");
    const pages = [(await getAs(w, BRIEF)).text, (await getAs(w, `${ATTACH}&kind=trend`)).text, (await getAs(w, `${ATTACH}&kind=view`)).text];
    const problems = (html: string): string[] => ["t-night", "t-day", "c-quay", "p-crates", "j-berth", "r-berth"].filter((id) => textOf(html).includes(id));
    for (const html of pages) expect(problems(html)).toEqual([]);
    expect(textOf(pages[0]!)).toContain("A case: Quay stores");
    // Planted: an id as a fallback title.
    expect(problems(pages[0]!.replace("Quay stores", "c-quay"))).not.toEqual([]);
    // Bad addresses: the 404 page, nothing asked.
    w.conduit.calls.splice(0);
    for (const address of [`${BRIEF}&kind=trend`, `${ATTACH}&kind=board`, `${ATTACH}&change=r-berth`, `${BRIEF}&attach=..`]) expect((await getAs(w, address)).status, address).toBe(404);
    expect(w.conduit.calls).toEqual([]);
  });

  it("CS110: the fixture refuses as the routes do", async () => {
    const w = await signedIn();
    const call = (method: string, path: string, body?: unknown, token = w.token) =>
      fetch(`${w.conduit.url}${path}`, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    expect((await call("POST", ROUTE, { kind: "trend", id: "t-night", title: "x" })).status).toBe(422);
    expect((await call("POST", ROUTE, { kind: "board", id: "t-night" })).status).toBe(422);
    expect((await call("POST", ROUTE, { kind: "trend", id: "" })).status).toBe(422);
    expect((await call("POST", ROUTE, { kind: "pattern", id: "p-hidden" })).status).toBe(404);
    expect((await call("POST", ROUTE, { kind: "pattern", id: "p-none" })).status).toBe(404);
    expect((await call("DELETE", `${ROUTE}/board/x`)).status).toBe(422);
    expect((await call("POST", `/v1/investigations/${CASE}/brief/requirements/r-none/attachments`, { kind: "trend", id: "t-night" })).status).toBe(404);
    const editor = await signedIn("editor");
    expect((await fetch(`${editor.conduit.url}${ROUTE}`, { method: "POST", headers: { Authorization: `Bearer ${editor.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ kind: "trend", id: "t-night" }) })).status).toBe(403);
    const viewer = await signedIn("viewer");
    // Each list is its bearer's: the viewer, without the right to run analyses, is refused the trends.
    expect((await fetch(`${viewer.conduit.url}/v1/investigations/${CASE}/trends`, { headers: { Authorization: `Bearer ${viewer.token}` } })).status).toBe(403);
  });
});
