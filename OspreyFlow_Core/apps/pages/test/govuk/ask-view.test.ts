/**
 * A saved view's own conversation on the GOV.UK Ask & Chat page, scripts off (slice GA1d; ADR-144 decision 4; ADR-152 decisions 1, 4,
 * 5, 6 and 7; rules 3 and 5; FUNCTIONS row `ask-chat`, its fourth part; scenario AC's rows AC46 to AC57, written first). FC1 (the
 * owner's R96; the conductor's ruling C-0154, Q1 (a)) took the view's conversation away: rows AC46 to AC56 now prove it gone, and AC57
 * still holds the fixture to the real routes with a view.
 * `tests/glass_trees/test_govuk_ask_scenario.py` holds the rows and this file in step, and holds the fixture's answers and refusals with
 * a view to the real routes, run in its own process over the same world.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and GA1a's fixture Conduit (`askConduit.ts`), which now
 * holds the case's saved views, keeps each view's conversation apart from the case's, finds a view's proposal only with that view named,
 * and refuses with a view as the routes do, in their order. AC54 reads GR1d's list of saved views through GR1d's own fixture
 * (`casesConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a view's conversation still drawn, or anything asked for it                                               -> AC46
 *  - a post naming a view still sent                                                                          -> AC47
 *  - `view_id` sent by Ask or its check                                                                         -> AC48
 *  - `view_id` sent by a review                                                                                 -> AC49
 *  - a view's answers drawn on the case's page                                                                 -> AC50
 *  - the views, or a view's conversation, read by the case's page                                              -> AC51
 *  - a view's sentence said on the case's page                                                                 -> AC52
 *  - a marker in a view still answered                                                                         -> AC53
 *  - a link to a view's conversation on the case's page                                                        -> AC54
 *  - a view's id on the case's Ask page                                                                        -> AC55
 *  - a stop naming a view, or a script                                                                         -> AC56
 *  - a fixture that finds a view's proposal without the view, or says another's private view apart             -> AC57
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { FRAME_READS } from "../support/frameRead.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { askConduit, askWorld } from "./askConduit.js";
import type { AskConduit, AskConduitOptions, World } from "./askConduit.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { CasesConduit } from "./casesConduit.js";
import { FOOTER_TEXTS } from "../support/footerStops.js";
import { withoutCaseBar } from "../support/caseBar.js";

const WORLD: World = askWorld();
const CASE = WORLD.case_id;
const THE_PAGE = `/cases/ask?case=${CASE}`;
const viewPage = (view: string): string => `${THE_PAGE}&view=${encodeURIComponent(view)}`;
/** The senior's own private view, the junior's view shared with the case, and the junior's own private view. */
const OWN = "v-berths";
const SHARED = "v-crossings";
const HIDDEN = "v-notes";
const OWN_PAGE = viewPage(OWN);
const NOWHERE = "/nothing-is-served-here";
const QUESTIONS = `/v1/investigations/${CASE}/questions`;
const routeOf = (candidate: string, verb: "accept" | "reject"): string => `${QUESTIONS}/candidates/${candidate}/${verb}`;
const VIEW_CANDIDATE = "cand-view-pending";
const VIEW_NAMED = "Person · HOLT, Robin · 64%";
const ASKED = "Which berths does this view hold?";

// The page's words, written out here: not made by the page's own module.
const W = {
  heading: "Berth four watch",
  readsOnly: "Asked in the view “Berth four watch”: the model reads only this view's documents.",
  lede: "The view's own conversation: each question and the model's answer to it, oldest first.",
  caseLede: "The case's own conversation",
  about: "About: what this view holds, searched with your question's words",
  caseAbout: "About: the whole case, searched with your question's words",
  noQuestions: "Nobody has asked a question in this view yet.",
  caseNoQuestions: "Nobody has asked a question in this case yet.",
  privateView: "This view is private to you until you share it.",
  accepted: "Accepted, inferred: the proposal is in the case, marked as the model's, until a person confirms it.",
  rejected: "Rejected: nothing was added to the case.",
  stateAccepted: "accepted, inferred",
  notFound: "If you typed the web address, check it is correct.",
  unreadable: "could not be read just now",
  askAbout: "Ask about this view",
};

// ------------------------------------------------------------------------------------------------ the world

const conduits: { stop(): Promise<void> }[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface Options extends Partial<Omit<AskConduitOptions, "readers">> {
  as?: string;
}

interface Signed {
  app: Express;
  conduit: AskConduit;
  token: string;
  cookie: string;
  csrf: string;
}

async function signedIn(options: Options = {}): Promise<Signed> {
  const token = bearer();
  const { as = "senior", ...answers } = options;
  const conduit = await askConduit({ ...answers, readers: [{ token, key: as }] });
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
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, token, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: Signed | { app: Express; cookie: string }, path = OWN_PAGE) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: Signed, fields: Record<string, string>, path = OWN_PAGE) =>
  request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams({ _csrf: w.csrf, ...fields }).toString());
const calls = (c: AskConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const posts = (c: AskConduit): { url: string; body: unknown }[] =>
  c.calls.filter((call) => call.method === "POST").map((call) => ({ url: call.url, body: call.body === "" ? "" : (JSON.parse(call.body) as unknown) }));

// ------------------------------------------------------------------------------------------------ reading a page

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const unescape = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const steady = (html: string): string =>
  html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=")[^"]*/g, "$1T").replace(/(name="_csrf" value=")[^"]*/g, "$1T");
const h1Of = (html: string): string => unescape(textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(mainOf(html))?.[1] ?? "")).trim();
/** The conversation's questions, in the order drawn: each answer's heading of the second level inside the list. */
const questionsOf = (html: string): string[] =>
  [...(/<ol>([\s\S]*?)<\/ol>/.exec(mainOf(html))?.[1] ?? "").matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => unescape(m[1] as string));
// The pack's success notification since 0.7.5 slice A1 (REQ-028), announced as it arrives.
const bannerOf = (html: string): string[] =>
  [...mainOf(html).matchAll(/<div class="govuk-notification-banner govuk-notification-banner--success" role="alert"[\s\S]*?<p class="govuk-notification-banner__heading">\s*([^<]*?)\s*<\/p>/g)].map((m) => unescape(m[1] as string));
const stateOf = (html: string, named: string): string | undefined => {
  const item = [...mainOf(html).matchAll(/<li><p>([^<]*)<\/p><p>([^<]*)<\/p>/g)].find((m) => unescape(m[1] as string) === named);
  return item ? unescape(item[2] as string) : undefined;
};
const planted = (html: string, from: string | RegExp, to: string): string => {
  const next = html.replace(from, to);
  expect(next, `the plant's anchor ${String(from)} is in the page`).not.toBe(html);
  return next;
};

/** The questions each conversation must draw, in the route's order. */
const questionsSent = (key: "senior" | "junior", view?: string): string[] =>
  (view === undefined ? WORLD.sent[key] : (WORLD.sent_in_view[key]?.[view] ?? [])).map((a) => a["question"] as string);

/** The conversation drawn is exactly what was sent for it, and holds nothing of the other conversation. */
function conversationProblems(html: string, want: string[], other: string[]): string[] {
  const drawn = questionsOf(html);
  const found: string[] = [];
  if (JSON.stringify(drawn) !== JSON.stringify(want)) found.push(`the conversation is ${JSON.stringify(drawn)}, not ${JSON.stringify(want)}`);
  for (const question of other) if (mainText(html).includes(question)) found.push(`the page holds the other conversation's ${JSON.stringify(question)}`);
  return found;
}

/** The stops of the page, in its order, as a reader hears each (a visually hidden part follows the words). */
const stopsOf = (html: string): string[] =>
  [...strip(html).matchAll(/<(a|button|textarea)\b([^>]*)>([\s\S]*?)<\/\1>/g)]
    .filter((m) => attr(m[2] as string, "tabindex") !== "-1" && !(m[1] === "a" && attr(m[2] as string, "href") === undefined))
    // A button as a reader hears it: its `aria-label` where the pack's button carries one (0.7.5 slice A1).
    .map((m) => (m[1] === "textarea" ? "textarea" : unescape(attr(m[2] as string, "aria-label") ?? textOf(m[3] as string)).replace(/\s+/g, " ").trim()));

/** Every thing that needs a script, an inline rule or a stop out of order (AC56). */
function scriptsOffProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) if (attr(s[1] as string, "type") !== "application/json") found.push("a script that is not a data block");
  if (/\son[a-z]+\s*=/i.test(page)) found.push("an event-handler attribute");
  if (/\sstyle\s*=/i.test(page)) found.push("an inline style attribute");
  for (const f of mainOf(page).matchAll(/<form\b([^>]*)>/g)) {
    if (attr(f[1] as string, "method") !== "post" || attr(f[1] as string, "action") !== undefined) found.push(`a form that does not post to the page's own address: <form${f[1] as string}>`);
  }
  return found;
}

/** The view's id anywhere in the page but a link's query (AC55). */
const viewIdProblems = (html: string, view: string): string[] => {
  const page = strip(html).replace(/\shref="[^"]*"/g, (href) => (href.includes(`view=${view}`) ? "" : href));
  return page.includes(view) ? [`the page holds the view's id ${view} outside a link's address`] : [];
};

// ------------------------------------------------------------------------------------------------ the rows

describe("a saved view's own conversation is gone from the GOV.UK Ask & Chat page (scenario AC, slice GA1d; FC1, C-0154 Q1 (a))", () => {
  /** A page that is not there: the unknown path's page, byte for byte but for the session's tokens. */
  const isNowhere = async (w: Signed, res: { status: number; text: string }): Promise<boolean> => res.status === 404 && steady(res.text) === steady((await getAs(w, NOWHERE)).text);

  it("AC46: a view's conversation (`&view=`) is the page of a path nothing serves for any view, and nothing is asked", async () => {
    const w = await signedIn();
    for (const view of [OWN, SHARED, HIDDEN, "v-gone", "v".repeat(65)]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, viewPage(view));
      expect(await isNowhere(w, res), view).toBe(true);
      expect(calls(w.conduit).filter((c) => !(FRAME_READS as readonly string[]).includes(c)), view).toEqual([]);
    }
  });

  it("AC47: every post naming a view (ask, check, review, an answer's actions) is the same page, and nothing is sent", async () => {
    const w = await signedIn();
    const forms: Record<string, string>[] = [
      { action: "ask", question: ASKED },
      { action: "check", question: ASKED },
      { action: "accept", candidate: VIEW_CANDIDATE, answer: "1" },
      { action: "reject", candidate: VIEW_CANDIDATE, answer: "1" },
      { action: "show", answer_id: "a-1" },
    ];
    for (const fields of forms) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, fields, OWN_PAGE);
      expect(await isNowhere(w, res), fields["action"]).toBe(true);
      expect(posts(w.conduit), fields["action"]).toEqual([]);
    }
  });

  it("AC48: Ask and its check on the case's page send question and read_from alone, never a view's id", async () => {
    const w = await signedIn();
    expect((await postAs(w, { action: "check", question: ASKED }, THE_PAGE)).status).toBe(200);
    expect(posts(w.conduit)).toEqual([{ url: `${QUESTIONS}/will-read`, body: { question: ASKED, read_from: "case" } }]);
    w.conduit.calls.splice(0);
    expect((await postAs(w, { action: "ask", question: ASKED }, THE_PAGE)).status).toBe(303);
    expect(posts(w.conduit)).toEqual([{ url: QUESTIONS, body: { question: ASKED, read_from: "case" } }]);
  });

  it("AC49: a review on the case's page sends no view's id, so a view's proposal is the route's 404 and the page of a path nothing serves", async () => {
    const w = await signedIn();
    const res = await postAs(w, { action: "accept", candidate: VIEW_CANDIDATE, answer: "1" }, THE_PAGE);
    expect(calls(w.conduit).filter((c) => c.startsWith("POST"))).toEqual([`POST ${routeOf(VIEW_CANDIDATE, "accept")}`]);
    expect(await isNowhere(w, res)).toBe(true);
  });

  it("AC50: the case's page draws the case's own conversation and nothing of any view's", async () => {
    const w = await signedIn();
    const res = await getAs(w, THE_PAGE);
    const views = Object.values(WORLD.sent_in_view["senior"] ?? {}).flatMap((answers) => answers.map((a) => a["question"] as string));
    expect(views.length).toBeGreaterThan(0);
    expect(conversationProblems(res.text, questionsSent("senior"), views)).toEqual([]);
  });

  it("AC51: one render of the case's page asks its conversation, the rights and the cases, once each: never a view's conversation or the views", async () => {
    const w = await signedIn();
    await getAs(w, THE_PAGE);
    expect(calls(w.conduit)).toEqual([`GET ${QUESTIONS}`, "GET /v1/me/rights", "GET /v1/investigations", ...FRAME_READS]);
  });

  it("AC52: the case's page says nothing of a view: not what a view's model reads, nor that a view is private", async () => {
    const w = await signedIn();
    const text = mainText((await getAs(w, THE_PAGE)).text);
    expect(text).not.toContain(W.privateView);
    expect(text).not.toContain("Asked in the view");
    expect(text).not.toContain(W.about);
  });

  it("AC53: a marker chosen with a view named is the page of a path nothing serves, and nothing is asked", async () => {
    const w = await signedIn();
    w.conduit.calls.splice(0);
    const res = await getAs(w, `${OWN_PAGE}&answer=a-1&marker=g1`);
    expect(await isNowhere(w, res)).toBe(true);
    expect(calls(w.conduit).filter((c) => !(FRAME_READS as readonly string[]).includes(c))).toEqual([]);
  });

  it("AC54: the case's page links to no view's conversation (GR1d's list and its Ask about this view are gone)", async () => {
    const token = bearer();
    const cases: CasesConduit = await casesConduit(byRole({
      readers: [{ token, unit: WORLD.unit, rights: ["investigate"], levels: { [CASE]: "editor" }, account: "acct-senior" }],
      cases: [{ id: CASE, name: "Harbour watch", created_at: "2026-08-01T09:00:00Z", created_by: "acct-senior", owning_unit: WORLD.unit, domains: [], datasets: [], brief: { priority: "", requirements: [] } }],
      views: WORLD.saved_views.map((v) => ({ ...v, filter: v.filter as { entity_types: string[] | null; valid_from: string | null; valid_to: string | null } })),
    }));
    conduits.push(cases);
    const app = createApp({
      store: new MemorySessionStore({ clock: testClock() }),
      identityProvider: providerFor(token),
      sessionSecret: generateSecret(48),
      pages: PAGES,
      tree: "govuk",
      forward: { conduitUrl: cases.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    });
    const cookie = cookieFrom(await request(app).get("/session/sign-in"));
    const page = await request(app).get(`/cases?case=${CASE}`).set("Cookie", cookie);
    expect(page.status).toBe(200);
    expect(page.text).not.toContain(W.askAbout);
    expect(page.text).not.toMatch(/\/cases\/ask\?case=[^"]*(?:&amp;|&)view=/);
  });

  it("AC55: no view's id is anywhere on the case's page", async () => {
    const w = await signedIn();
    const res = await getAs(w, THE_PAGE);
    for (const view of [OWN, SHARED, HIDDEN]) expect(viewIdProblems(res.text, view), view).toEqual([]);
  });

  it("AC56: the case's page is whole with scripts off, its forms post to its own address, and its stops name no view", async () => {
    const w = await signedIn();
    const res = await getAs(w, THE_PAGE);
    expect(scriptsOffProblems(res.text)).toEqual([]);
    expect(stopsOf(res.text).filter((s) => s.startsWith(W.askAbout) || s.includes(W.heading))).toEqual([]);
  });

  it("AC57: the fixture refuses with a view as the routes do, keeps the conversations apart and finds a view's proposal only through it", async () => {
    const send = async (as: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; body: unknown }> => {
      const w = await signedIn({ as });
      const res = await fetch(`${w.conduit.url}${path}`, {
        method: init.method ?? "GET",
        headers: { Authorization: `Bearer ${w.token}`, "Content-Type": "application/json" },
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      });
      return { status: res.status, body: await res.json() };
    };
    const asSent = (value: unknown, view: string): unknown => JSON.parse(JSON.stringify(value).replaceAll('"<view as sent>"', JSON.stringify(view)));
    const long = "v".repeat(65);
    const read = WORLD.view_refusals;
    expect(await send("no-right", `${QUESTIONS}?view_id=${HIDDEN}`)).toEqual(read.no_right);
    expect(await send("unshared", `${QUESTIONS}?view_id=${OWN}`)).toEqual(read.unshared);
    expect(await send("senior", `/v1/investigations/c-no-such-case/questions?view_id=${OWN}`)).toEqual(read.no_case);
    expect(await send("senior", `${QUESTIONS}?view_id=${HIDDEN}`)).toEqual(read.hidden);
    expect(await send("senior", `${QUESTIONS}?view_id=v-gone`)).toEqual(read.gone);
    expect(await send("senior", `${QUESTIONS}?view_id=${long}`)).toEqual(asSent(read.too_long, long));
    // The conversations kept apart: each view's own, never the case's.
    expect(await send("senior", `${QUESTIONS}?view_id=${OWN}`)).toEqual({ status: 200, body: WORLD.sent_in_view["senior"]?.[OWN] });
    expect(await send("junior", `${QUESTIONS}?view_id=${HIDDEN}`)).toEqual({ status: 200, body: WORLD.sent_in_view["junior"]?.[HIDDEN] });
    // The list: `investigate` before the case (R103), then the Viewer's level.
    expect(await send("senior", `/v1/investigations/${CASE}/views`)).toEqual({ status: 200, body: WORLD.views_sent["senior"] });
    expect(await send("no-right", `/v1/investigations/${CASE}/views`)).toEqual(WORLD.views_refusals.no_right);
    expect(await send("no-right", "/v1/investigations/c-no-such-case/views")).toEqual(WORLD.views_refusals.no_right);
    expect(await send("unshared", `/v1/investigations/${CASE}/views`)).toEqual(WORLD.views_refusals.unshared);
    expect(await send("elsewhere", `/v1/investigations/${CASE}/views`)).toEqual(WORLD.views_refusals.elsewhere);
    // A post in a view: the level before the body, the body before the view.
    for (const [route, path] of [["ask", QUESTIONS], ["will_read", `${QUESTIONS}/will-read`]] as const) {
      const said = WORLD.asking.view_refusals[route];
      const body = (view: string, question = ASKED): unknown => ({ question, read_from: "case", view_id: view });
      expect(await send("unshared", path, { method: "POST", body: body(OWN) }), route).toEqual(said.unshared);
      expect(await send("junior", path, { method: "POST", body: body(HIDDEN) }), route).toEqual(said.viewer_hidden);
      const tooLong = await send("senior", path, { method: "POST", body: body(HIDDEN, "x".repeat(2001)) });
      expect(tooLong, route).toEqual(JSON.parse(JSON.stringify(said.hidden_too_long).replaceAll('"<as sent>"', JSON.stringify("x".repeat(2001)))));
      expect(await send("senior", path, { method: "POST", body: body(long) }), route).toEqual(asSent(said.too_long_view, long));
      expect(await send("senior", path, { method: "POST", body: body(HIDDEN) }), route).toEqual(said.hidden);
      expect(await send("senior", path, { method: "POST", body: body("v-gone") }), route).toEqual(said.gone);
    }
    // A review with a view; and a view's proposal without it, or through another view, is not found.
    for (const verb of ["accept", "reject"] as const) {
      const said = WORLD.reviewing.view_refusals[verb];
      const post = (as: string, view?: string): Promise<{ status: number; body: unknown }> =>
        send(as, `${routeOf(VIEW_CANDIDATE, verb)}${view === undefined ? "" : `?view_id=${view}`}`, { method: "POST" });
      expect(await post("unshared", OWN), verb).toEqual(said.unshared);
      expect(await post("junior", HIDDEN), verb).toEqual(said.viewer_hidden);
      expect(await post("senior", long), verb).toEqual(asSent(said.too_long_view, long));
      expect(await post("senior", HIDDEN), verb).toEqual(said.hidden);
      expect(await post("senior", "v-gone"), verb).toEqual(said.gone);
      expect(await post("senior"), verb).toEqual(said.without_view);
      expect(await post("senior", SHARED), verb).toEqual(said.other_view);
    }
    expect(await send("senior", `${routeOf(VIEW_CANDIDATE, "reject")}?view_id=${OWN}`, { method: "POST" })).toEqual(WORLD.reviewing.done_in_view);
    // A question asked in a view is kept with it, its proposals with it: found through the view, not without it.
    const w = await signedIn();
    const head = { Authorization: `Bearer ${w.token}`, "Content-Type": "application/json" };
    const asked = await fetch(`${w.conduit.url}${QUESTIONS}`, { method: "POST", headers: head, body: JSON.stringify({ question: ASKED, read_from: "case", view_id: OWN }) });
    const answer = (await asked.json()) as { candidates: { id: string; view_id: string | null }[] };
    expect(answer.candidates.map((c) => c.view_id)).toEqual([OWN]);
    const id = answer.candidates[0]?.id as string;
    expect((await fetch(`${w.conduit.url}${routeOf(id, "reject")}`, { method: "POST", headers: head })).status).toBe(404);
    expect((await fetch(`${w.conduit.url}${routeOf(id, "reject")}?view_id=${OWN}`, { method: "POST", headers: head })).status).toBe(200);
  });
});
