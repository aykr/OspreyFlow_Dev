/**
 * A saved view's own conversation on the GOV.UK Ask & Chat page, scripts off (slice GA1d; ADR-144 decision 4; ADR-152 decisions 1, 4,
 * 5, 6 and 7; rules 3 and 5; FUNCTIONS row `ask-chat`, its fourth part; scenario AC's rows AC46 to AC57, written first).
 * `tests/glass_trees/test_govuk_ask_scenario.py` holds the rows and this file in step, and holds the fixture's answers and refusals with
 * a view to the real routes, run in its own process over the same world.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and GA1a's fixture Conduit (`askConduit.ts`), which now
 * holds the case's saved views, keeps each view's conversation apart from the case's, finds a view's proposal only with that view named,
 * and refuses with a view as the routes do, in their order. AC54 reads GR1d's list of saved views through GR1d's own fixture
 * (`casesConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12), each with its planted fault (rule 15):
 *  - the page reading both conversations and drawing them together                                             -> AC46
 *  - the case's heading or the whole case's words on a view's page                                             -> AC47
 *  - an ask sent without `view_id` (it would land in the case's conversation)                                  -> AC48
 *  - a review sent without `view_id` (the route answers 404), or its banner said on the case's page            -> AC49
 *  - another's private view said as private (an oracle that it exists), or any word of the Conduit's            -> AC50
 *  - a view deleted meanwhile drawn from the conversation's read alone                                         -> AC51
 *  - the private sentence missing on one's own private view, or said of a shared one                           -> AC52
 *  - a second conversation read, the view itself read, or the list not read                                    -> AC53
 *  - a row with no link, or one carrying the view's name in place of its id                                    -> AC54
 *  - the view's id in the heading or the words                                                                 -> AC55
 *  - a form or a button out of the tab order, or a script                                                      -> AC56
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
  notFound: "That page could not be found.",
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

describe("a saved view's own conversation on the GOV.UK Ask & Chat page, scripts off (scenario AC, slice GA1d)", () => {
  it("AC46: the view's page shows the view's two answers, the case's page its own, and no answer is on both", async () => {
    const w = await signedIn();
    const inView = await getAs(w);
    const onCase = await getAs(w, THE_PAGE);
    expect(inView.status).toBe(200);
    expect(questionsSent("senior", OWN)).toHaveLength(2);
    expect(conversationProblems(inView.text, questionsSent("senior", OWN), questionsSent("senior"))).toEqual([]);
    expect(conversationProblems(onCase.text, questionsSent("senior"), questionsSent("senior", OWN))).toEqual([]);
    // A view's proposal is never on the case's page, and the case's own never on the view's.
    expect(mainText(onCase.text)).not.toContain("HOLT");
    expect(mainText(inView.text)).not.toContain("MERCER");
    // A view shared with the case has its own conversation again.
    expect(conversationProblems((await getAs(w, viewPage(SHARED))).text, questionsSent("senior", SHARED), [...questionsSent("senior"), ...questionsSent("senior", OWN)])).toEqual([]);
    // The plant: the two conversations read and drawn together.
    const caseItems = /<ol>([\s\S]*?)<\/ol>/.exec(mainOf(onCase.text))?.[1] as string;
    const merged = planted(inView.text, "</ol>", `${caseItems}</ol>`);
    expect(conversationProblems(merged, questionsSent("senior", OWN), questionsSent("senior"))).not.toEqual([]);
  });

  it("AC47: the heading is the view's name, then what the model reads; the form says what the view holds; no question in its own words", async () => {
    const w = await signedIn();
    const res = await getAs(w);
    expect(h1Of(res.text)).toBe(W.heading);
    expect(/<title>([^<]*)<\/title>/.exec(res.text)?.[1]).toContain(W.heading);
    const text = mainText(res.text);
    expect(text).toContain(W.readsOnly);
    expect(text).toContain(W.lede);
    expect(text).toContain(W.about);
    expect(text).not.toContain(W.caseAbout);
    expect(text).not.toContain(W.caseLede);
    // The words come before the conversation.
    expect(text.indexOf(W.readsOnly)).toBeLessThan(text.indexOf(questionsSent("senior", OWN)[0] as string));
    const none = await getAs(await signedIn({ answer: { status: 200, body: [] } }));
    expect(mainText(none.text)).toContain(W.noQuestions);
    expect(mainText(none.text)).not.toContain(W.caseNoQuestions);
    // The plant: the case's own heading on a view's page.
    expect(h1Of(planted(res.text, `<h1>${W.heading}</h1>`, "<h1>Ask &amp; Chat</h1>"))).not.toBe(W.heading);
  });

  it("AC48: Ask in a view sends question, read_from and view_id, then a 303 to the view's page, where the answer is and the case's is not", async () => {
    const w = await signedIn();
    const check = await postAs(w, { action: "check", question: ASKED });
    expect(check.status).toBe(200);
    expect(h1Of(check.text)).toBe(W.heading);
    w.conduit.calls.splice(0);
    const res = await postAs(w, { action: "ask", question: ASKED });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(OWN_PAGE);
    expect(posts(w.conduit)).toEqual([{ url: QUESTIONS, body: { question: ASKED, read_from: "case", view_id: OWN } }]);
    expect(questionsOf((await getAs(w)).text)).toEqual([...questionsSent("senior", OWN), ASKED]);
    expect(questionsOf((await getAs(w, THE_PAGE)).text)).not.toContain(ASKED);
    // The check sent the same body to will-read.
    const checked = await signedIn();
    await postAs(checked, { action: "check", question: ASKED });
    expect(posts(checked.conduit)).toEqual([{ url: `${QUESTIONS}/will-read`, body: { question: ASKED, read_from: "case", view_id: OWN } }]);
    // The plant: the body without `view_id`, as the fixture keeps it, lands in the case's conversation and not the view's.
    const left = await signedIn();
    const sent = await fetch(`${left.conduit.url}${QUESTIONS}`, { method: "POST", headers: { Authorization: `Bearer ${left.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ question: ASKED, read_from: "case" }) });
    expect(sent.status).toBe(200);
    expect(questionsOf((await getAs(left, THE_PAGE)).text)).toContain(ASKED);
    expect(questionsOf((await getAs(left)).text)).not.toContain(ASKED);
  });

  it("AC49: a review in a view posts accept?view_id=, 303s to the view's answer, says it there once and not on the case's page", async () => {
    const w = await signedIn();
    const page = await getAs(w);
    expect(stopsOf(page.text)).toContain(`Accept as inferred ${VIEW_NAMED}`);
    w.conduit.calls.splice(0);
    const res = await postAs(w, { action: "accept", candidate: VIEW_CANDIDATE, answer: "1" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${OWN_PAGE}#answer-1`);
    expect(calls(w.conduit)).toEqual([`POST ${routeOf(VIEW_CANDIDATE, "accept")}?view_id=${OWN}`]);
    // The case's page says nothing of it, and keeps the banner for the view's.
    expect(bannerOf((await getAs(w, THE_PAGE)).text)).toEqual([]);
    const after = await getAs(w);
    expect(bannerOf(after.text)).toEqual([W.accepted]);
    expect(stateOf(after.text, VIEW_NAMED)).toBe(W.stateAccepted);
    const rejected = await signedIn();
    expect((await postAs(rejected, { action: "reject", candidate: VIEW_CANDIDATE, answer: "1" })).status).toBe(303);
    expect(calls(rejected.conduit)).toEqual([`POST ${routeOf(VIEW_CANDIDATE, "reject")}?view_id=${OWN}`]);
    expect(bannerOf((await getAs(rejected)).text)).toEqual([W.rejected]);
    // The plant: the review sent without the view's id, as the case's page sends one, is the route's 404 and the page of a path nothing
    // serves.
    const bare = await signedIn();
    const unknown = await getAs(bare, NOWHERE);
    const without = await postAs(bare, { action: "accept", candidate: VIEW_CANDIDATE, answer: "1" }, THE_PAGE);
    expect(calls(bare.conduit).filter((c) => c.startsWith("POST"))).toEqual([`POST ${routeOf(VIEW_CANDIDATE, "accept")}`]);
    expect(without.status).toBe(404);
    expect(steady(without.text)).toBe(steady(unknown.text));
  });

  it("AC50: another's private view, none at all, and an id the route refuses are the same 404 page, on the read and on every post", async () => {
    const w = await signedIn();
    const unknown = await getAs(w, NOWHERE);
    const long = "v".repeat(65);
    for (const view of [HIDDEN, "v-gone", long]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, viewPage(view));
      // An id longer than the routes take (64 characters) is no view's: nothing is asked (the page's own check, as for a slash).
      expect(calls(w.conduit).length > 0, view).toBe(view !== long);
      expect(res.status, view).toBe(404);
      expect(steady(res.text), view).toBe(steady(unknown.text));
      const forms: Record<string, string>[] = [{ action: "ask", question: ASKED }, { action: "check", question: ASKED }, { action: "accept", candidate: VIEW_CANDIDATE, answer: "1" }, { action: "reject", candidate: VIEW_CANDIDATE, answer: "1" }];
      for (const fields of forms) {
        const post = await postAs(w, fields, viewPage(view));
        expect(post.status, `${view} ${fields.action}`).toBe(404);
        expect(steady(post.text), `${view} ${fields.action}`).toBe(steady(unknown.text));
      }
    }
    // A view named twice, empty, or holding a slash: the same page, and nothing is asked.
    w.conduit.calls.splice(0);
    for (const path of [`${OWN_PAGE}&view=${SHARED}`, `${THE_PAGE}&view=`, `${THE_PAGE}&view=v%2Fberths`, `${THE_PAGE}&view=..`]) {
      const res = await getAs(w, path);
      expect(res.status, path).toBe(404);
      const post = await postAs(w, { action: "ask", question: ASKED }, path);
      expect(post.status, path).toBe(404);
    }
    expect(calls(w.conduit)).toEqual([]);
    // The plant: an oracle that the view exists.
    const hidden = await getAs(w, viewPage(HIDDEN));
    expect(steady(planted(hidden.text, W.notFound, "This view is private."))).not.toBe(steady(unknown.text));
  });

  it("AC51: a view deleted between the conversation's read and the list's is the same 404 page; a list that fails is could not be read", async () => {
    const without = WORLD.views_sent["senior"]?.filter((v) => v["id"] !== OWN);
    const w = await signedIn({ views_answer: { status: 200, body: without } });
    const unknown = await getAs(w, NOWHERE);
    w.conduit.calls.splice(0);
    const res = await getAs(w);
    expect(calls(w.conduit).slice(0, 2)).toEqual([`GET ${QUESTIONS}?view_id=${OWN}`, `GET /v1/investigations/${CASE}/views`]);
    expect(res.status).toBe(404);
    expect(steady(res.text)).toBe(steady(unknown.text));
    for (const fail of [{ views_no_answer: true }, { views_answer: { status: 500, body: { detail: "boom" } } }, { views_answer: { status: 200, body: [{ id: OWN }] } }]) {
      const f = await getAs(await signedIn(fail));
      expect(f.status, JSON.stringify(fail)).toBe(502);
      expect(mainText(f.text), JSON.stringify(fail)).toContain(W.unreadable);
      expect(questionsOf(f.text), JSON.stringify(fail)).toEqual([]);
    }
    // The plant: the page drawn from the conversation's read alone, as it was before the view was deleted.
    const stale = await getAs(await signedIn());
    expect(stale.status).toBe(200);
    expect(steady(stale.text)).not.toBe(steady(unknown.text));
  });

  it("AC52: one's own private view says it is private to you until you share it, above the form; a shared view does not", async () => {
    const w = await signedIn();
    const own = mainText((await getAs(w)).text);
    expect(own).toContain(W.privateView);
    expect(own.indexOf(W.privateView)).toBeLessThan(own.indexOf("Ask a question"));
    expect(own.indexOf(W.privateView)).toBeGreaterThan(own.indexOf(questionsSent("senior", OWN)[1] as string));
    expect(mainText((await getAs(w, viewPage(SHARED))).text)).not.toContain(W.privateView);
    expect(mainText((await getAs(w, THE_PAGE)).text)).not.toContain(W.privateView);
    // The junior's own private view: said to its creator too, though a Viewer is offered no form.
    const junior = mainText((await getAs(await signedIn({ as: "junior" }), viewPage(HIDDEN))).text);
    expect(junior).toContain(W.privateView);
    expect(junior).not.toContain("Ask a question");
    // The plant: the sentence left out.
    expect(mainText(planted((await getAs(w)).text, W.privateView, ""))).not.toContain(W.privateView);
  });

  it("AC53: one render asks the view's conversation, the views' list, the rights and the cases, once each, and nothing else", async () => {
    const w = await signedIn();
    await getAs(w);
    const want = [`GET ${QUESTIONS}?view_id=${OWN}`, `GET /v1/investigations/${CASE}/views`, "GET /v1/me/rights", "GET /v1/investigations", ...FRAME_READS];
    expect(calls(w.conduit)).toEqual(want);
    // Never the case's own conversation, and never the view itself.
    expect(calls(w.conduit)).not.toContain(`GET ${QUESTIONS}`);
    expect(calls(w.conduit).some((c) => c.includes(`/views/${OWN}`))).toBe(false);
    const readsProblems = (made: string[]): string[] => (JSON.stringify(made) === JSON.stringify(want) ? [] : [`the page asked ${JSON.stringify(made)}`]);
    expect(readsProblems(calls(w.conduit))).toEqual([]);
    // The plants: a second conversation read without the view, the view itself read, and the list not read.
    expect(readsProblems([...want.slice(0, 1), `GET ${QUESTIONS}`, ...want.slice(1)])).not.toEqual([]);
    expect(readsProblems([...want.slice(0, 2), `GET /v1/investigations/${CASE}/views/${OWN}`, ...want.slice(2)])).not.toEqual([]);
    expect(readsProblems([want[0] as string, ...want.slice(2)])).not.toEqual([]);
  });

  it("AC54: GR1d's list has Ask about this view on each row, to the view's conversation by its id, named for a screen reader", async () => {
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
    const links = (html: string): { href: string; name: string }[] =>
      [...strip(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
        .map((m) => ({ href: unescape(attr(m[1] as string, "href") ?? ""), name: unescape(textOf(m[2] as string)).replace(/\s+/g, " ").trim() }))
        .filter((l) => l.name.startsWith(W.askAbout));
    const want = [
      { href: viewPage(OWN), name: `${W.askAbout} Berth four watch` },
      { href: viewPage(SHARED), name: `${W.askAbout} Shared crossings` },
    ];
    expect(links(page.text)).toEqual(want);
    // Each in its own view's row.
    const rows = [...strip(page.text).matchAll(/<tr\b[^>]*>\s*<th scope="row"[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => unescape(m[1] as string));
    for (const v of want) expect(rows.filter((r) => r.includes(`href="${v.href}"`) && r.includes(`>${v.name.slice(W.askAbout.length + 1)}</a></th>`)), v.href).toHaveLength(1);
    // The plant: a link carrying the view's name in place of its id.
    const named = planted(page.text, `/cases/ask?case=${CASE}&amp;view=${OWN}"`, `/cases/ask?case=${CASE}&amp;view=Berth%20four%20watch"`);
    expect(links(named)).not.toEqual(want);
  });

  it("AC55: no view's id is in the page's words or heading, only in an address", async () => {
    const w = await signedIn();
    for (const path of [OWN_PAGE, viewPage(SHARED)]) {
      const res = await getAs(w, path);
      expect(viewIdProblems(res.text, path === OWN_PAGE ? OWN : SHARED), path).toEqual([]);
    }
    // An error page in a view links back to the view's conversation by its address alone.
    const failed = await postAs(await signedIn({ ask_no_answer: true }), { action: "ask", question: ASKED });
    expect(failed.status).toBe(502);
    expect(failed.text).toContain(`<a href="/cases/ask?case=${CASE}&amp;view=${OWN}">`);
    expect(viewIdProblems(failed.text, OWN)).toEqual([]);
    // The plant: the id in the heading.
    const real = (await getAs(w)).text;
    expect(viewIdProblems(planted(real, `<h1>${W.heading}</h1>`, `<h1>${W.heading} (${OWN})</h1>`), OWN)).not.toEqual([]);
  });

  it("AC56: the view's page is whole with scripts off, its forms post to its own address, and its stops come in order", async () => {
    const w = await signedIn();
    const res = await getAs(w);
    expect(scriptsOffProblems(res.text)).toEqual([]);
    expect(stopsOf(res.text)).toEqual(["Skip to main content", "Home", "Analyse networks", "Your account", "Sign out", `Accept as inferred ${VIEW_NAMED}`, `Reject ${VIEW_NAMED}`, "textarea", "Check what will be read", "Ask", "Back to the case", "Back to Home", "Accessibility statement", "Cookies", "About this service"]);
    // The plants: a form out of the tab order, and a form posting elsewhere.
    // In the pack's button's own shape (0.7.5 slice A1: its value is followed by its class).
    expect(stopsOf(planted(res.text, 'value="ask"', 'value="ask" tabindex="-1"'))).not.toContain("Ask");
    expect(scriptsOffProblems(planted(res.text, /<form method="post" novalidate>\n/, `<form method="post" action="${THE_PAGE}" novalidate>\n`))).not.toEqual([]);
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
