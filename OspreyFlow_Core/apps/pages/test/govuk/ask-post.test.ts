/**
 * Asking a question on a case's GOV.UK Ask & Chat page, scripts off (slice GA1b; ADR-152 decisions 1, 4, 5, 6 and 7; ADR-135 Amendment
 * 13 (a); FUNCTIONS row `ask-chat`, its second part; scenario AC's rows AC19 to AC33 of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first).
 * `tests/glass_trees/test_govuk_ask_scenario.py` holds the rows and this file in step, and holds the fixture's refusals of a post, its
 * answer to a question and its words for the engine's bound to the real routes.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and the fixture Conduit of GA1a (`askConduit.ts`),
 * which records every call with its body and refuses a post as the asking routes do, in their order. The ask's own deadline is the page's
 * real call of the Conduit given a signal the test fires (a fake clock): `app.locals["askDeadline"]`, which the page asks for its signal
 * with the shared package's `MODEL_DEADLINE_MS`.
 *
 * Which test fails if the invariant is broken (rule 12), each with its planted fault (rule 15), at the call site it names:
 *  - the ask sent without `read_from`, or with anything but the question and it, or no 303                     -> AC19
 *  - the check sent to the ask's route, a model called by it, what it would read not said, the question lost  -> AC20
 *  - a question too long or empty sent, or the route's 422 shown; a long question counted in code units        -> AC21
 *  - a form drawn for a Viewer (from `ask_model` alone); a Viewer's post told apart from a refusal             -> AC22
 *  - a form drawn for an Editor without the right (from the level alone); rights unread offering a form        -> AC23
 *  - a model's refusal said as "something went wrong", or the question lost                                    -> AC24
 *  - the ask left on the upstream setting's bound: no deadline words, no link to the conversation              -> AC25
 *  - a proposal of the new answer drawn as a fact (rule 5)                                                     -> AC26
 *  - a post outside the anti-forgery check                                                                      -> AC27
 *  - "Your question was asked" on a 502; an ended session not said                                             -> AC28
 *  - a will-read sent along with every ask, or the ask sent twice                                               -> AC29
 *  - a button out of the tab order, a script, a form that posts elsewhere                                       -> AC30
 *  - a fixture that answers a Viewer, or takes a body before the level                                          -> AC31
 *  - the 16-minute signal given to every call; the ask's call left on `fetch`, which stops at 300 seconds       -> AC32
 *  - the asker's name printed                                                                                   -> AC33
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Express } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import type * as Real from "@ospreyflow/glass-shared";
import { MODEL_DEADLINE_MS, MODEL_DEADLINE_WORDS } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { conduitFor } from "../../server/conduit.js";
import type { Call } from "../../server/conduit.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { FOOTER_HREFS } from "../support/footerStops.js";
import { FRAME_READS, GLASS_PLACE_HREFS } from "../support/frameRead.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { askConduit, askWorld } from "./askConduit.js";
import type { AskConduit, AskConduitOptions, World } from "./askConduit.js";
import { withoutCaseBar } from "../support/caseBar.js";

// The compiled service is checked against `server/types/glassShared.d.ts`: this holds the two declarations the ask added to the package's
// own, so that a shape the package changes and the stub still has as it was fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
export const ASK_POST_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.MODEL_DEADLINE_MS, typeof Stub.MODEL_DEADLINE_MS>,
  Conforms<typeof Real.MODEL_DEADLINE_WORDS, typeof Stub.MODEL_DEADLINE_WORDS>,
] = [true, true];

const WORLD: World = askWorld();
const CASE = WORLD.case_id;
const THE_PAGE = `/cases/ask?case=${CASE}`;
const NOWHERE = "/nothing-is-served-here";
const ASK_ROUTE = `/v1/investigations/${CASE}/questions`;
const WILL_ROUTE = `/v1/investigations/${CASE}/questions/will-read`;
const READS = [`GET ${ASK_ROUTE}`, "GET /v1/me/rights", "GET /v1/investigations"];
const QUESTION = "Who rented the unit in March?";

// The page's words, written out here: not made by the page's own module.
const W = {
  heading: "Ask a question",
  about: "About: the whole case, searched with your question's words",
  label: "Your question",
  wait: "The model may take up to 15 minutes to answer. Keep this page open, and press Ask once.",
  check: "Check what will be read",
  ask: "Ask",
  problem: "There is a problem",
  enter: "Enter your question",
  tooLong: "Your question must be 2,000 characters or fewer",
  cannot: "You cannot ask questions in this case",
  notAsked: "may or may not have been asked",
  lookFirst: "Look at the case's conversation before you ask it again.",
  offerUnread: "Whether you may ask a question in this case could not be read just now. Try again in a few minutes.",
  pending: "proposed by the model, not yet reviewed",
  proposed: "Proposed by the model",
  willRead: "Will read: 2 matches found in the case: 1 document whole and 1 other record",
  answeredBy: "Will be answered by This deployment's own model (granite4-case-test)",
  unusable: "Anthropic: This case holds material that may not leave this deployment.",
  signIn: /sign in again/i,
};

// ------------------------------------------------------------------------------------------------ the world

const conduits: AskConduit[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface Options extends Partial<Omit<AskConduitOptions, "readers">> {
  as?: string;
  unknownBearer?: boolean;
  upstreamTimeoutSeconds?: number;
}

interface Signed {
  app: Express;
  conduit: AskConduit;
  token: string;
  cookie: string;
  csrf: string;
  /** Each bound the page asked the ask's signal for, and the signal's controller: firing it is the fake clock reaching it. */
  deadlines: { ms: number; controller: AbortController }[];
}

async function signedIn(options: Options = {}): Promise<Signed> {
  const token = bearer();
  const { as = "senior", unknownBearer, upstreamTimeoutSeconds, ...answers } = options;
  const conduit = await askConduit({ ...answers, readers: unknownBearer === true ? [] : [{ token, key: as }] });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: upstreamTimeoutSeconds ?? 2 },
  });
  const deadlines: Signed["deadlines"] = [];
  app.locals["askDeadline"] = (ms: number): AbortSignal => {
    const controller = new AbortController();
    deadlines.push({ ms, controller });
    return controller.signal;
  };
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, token, cookie, csrf: csrfFromPage(home.text), deadlines };
}

const getAs = (w: Signed, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: Signed, fields: Record<string, string>, path = THE_PAGE) =>
  request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams({ _csrf: w.csrf, ...fields }).toString());
const calls = (c: AskConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const posts = (c: AskConduit): Call[] =>
  c.calls.filter((call) => call.method === "POST").map((call) => ({ method: "POST", path: call.url, json: call.body === "" ? undefined : (JSON.parse(call.body) as unknown) }));

// ------------------------------------------------------------------------------------------------ reading a page

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const unescape = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const fieldOf = (html: string): string | undefined => {
  const found = /<textarea\b[^>]*\sname="question"[^>]*>([\s\S]*?)<\/textarea>/.exec(strip(html));
  return found ? unescape((found[1] as string).replace(/^\n/, "")) : undefined;
};

interface Stop {
  tag: string;
  href: string | undefined;
  text: string;
}
function focusable(html: string): Stop[] {
  const stops: Stop[] = [];
  for (const m of strip(html).matchAll(/<(a|button|textarea)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|select)\b([^>]*)>/g)) {
    const tag = (m[1] ?? m[4]) as string;
    const attrs = (m[2] ?? m[5]) as string;
    if (tag === "input" && /\stype="hidden"/.test(attrs)) continue;
    if (tag === "a" && attr(attrs, "href") === undefined) continue;
    if (attr(attrs, "tabindex") === "-1" || /\sdisabled\b/.test(attrs)) continue;
    const href = attr(attrs, "href");
    // As a screen reader names it: its own label first (0.7.5 slice A1: the pack's button takes its words as text, so a control's
    // question is in its `aria-label`, where a visually hidden part of its words was before).
    const named = attr(attrs, "aria-label");
    stops.push({ tag, href: href === undefined ? undefined : unescape(href), text: tag === "textarea" ? `textarea:${attr(attrs, "name") ?? ""}` : unescape(named ?? textOf(m[3] ?? "")).replace(/\s+:/g, ":") });
  }
  return stops;
}

// ------------------------------------------------------------------------------------------------ the checks, each red against a plant

/** The form as it must be (AC30), or its absence (AC22, AC23): `true` when the page should offer it. */
function formProblems(html: string, offered: boolean): string[] {
  const page = strip(html);
  // A proposal's review forms (slice GA1c) are not the question's, nor an answer's actions (slice GA1e).
  const main = mainOf(html).replace(/<form\b[^>]*>(?:(?!<\/form>)[\s\S])*name="candidate"[\s\S]*?<\/form>/g, "").replace(/<form\b[^>]*>(?:(?!<\/form>)[\s\S])*name="answer_id"[\s\S]*?<\/form>/g, "");
  const forms = [...main.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)];
  if (!offered) return forms.length === 0 && !/<(textarea|button)\b/.test(main) ? [] : ["a question's form is drawn for a reader who may not ask"];
  const found: string[] = [];
  if (forms.length !== 1) return [`the main landmark holds ${forms.length} forms, not one`];
  const [, attrs, body] = forms[0] as RegExpMatchArray;
  if (attr(attrs as string, "method") !== "post") found.push("the form does not post");
  // No address of its own: it posts to the page's own (the case's id is said once, in the link back: AC12).
  if (attr(attrs as string, "action") !== undefined) found.push(`the form posts to ${attr(attrs as string, "action") ?? ""}, not the page's own address`);
  if (!new RegExp(`<input type="hidden" name="_csrf" value="[^"]+">`).test(body as string)) found.push("the form has no anti-forgery token");
  // The pack's components (0.7.5 slice A1) pad a label's and a button's words with white space, and write a button's attributes in
  // their own order.
  if (!/<label\b[^>]*\sfor="question"[^>]*>\s*Your question\s*<\/label>/.test(body as string)) found.push("the question's field has no label");
  if (!/<textarea\b[^>]*\sid="question"[^>]*\sname="question"/.test(body as string)) found.push("the form has no question field");
  for (const [value, words] of [["check", W.check], ["ask", W.ask]] as const) {
    if (!new RegExp(`<button\\b(?=[^>]*\\stype="submit")(?=[^>]*\\sname="action")(?=[^>]*\\svalue="${value}")[^>]*>\\s*${words}\\s*</button>`).test(body as string)) found.push(`the form has no ${words} button`);
  }
  const text = unescape(textOf(body as string));
  if (!text.includes(W.wait)) found.push("the form does not say the model may take 15 minutes, nor to press Ask once");
  // What the question is asked about is the help beside the form, not the form's own words (0.7.5 slice A1, REQ-034).
  if (!mainText(html).includes(W.about)) found.push("the page does not say the question reads the whole case");
  if (/<script\b(?![^>]*type="application\/json")/.test(page) || /\son[a-z]+\s*=/i.test(page) || /\sstyle\s*=/i.test(page)) found.push("the page needs a script or an inline style");
  return found;
}

/** The stops of the Editor's page, in order (AC30). */
// The world's one pending proposal carries its two review buttons (slice GA1c), before the question's form.
// Then each answer's actions that stands for items (slice GA1e): *Show all on graph*, the view's name and *Save as a view*. A pin added
// to, not rewritten (the owner's rule 5 widening).
// 0.7.5 slice A1: the view's name is named for a screen reader by its question too (the pack's field, its `aria-label`).
// FC1 (C-0154, Q1 (a)): *Show all on graph* alone; *Save as a view* is the cap page's.
const ACTIONS = (question: string): string[] => [`Show all on graph for “${question}”`];
// 0.7.5 slice A3 (REQ-004): each answer's marker that acts is a link, before its answer's actions.
const MARKER = (answer: string, code: string): string => `/cases/ask?case=${CASE}&answer=${answer}&marker=${code}#marker`;
const EDITOR_STOPS = ["#main", "/", ...GLASS_PLACE_HREFS, "/account", "Sign out", "Accept as inferred Person · MERCER, Dana · 82%", "Reject Person · MERCER, Dana · 82%", MARKER("q-graph-in", "g1"), ...ACTIONS("Who is Vance linked to?"), MARKER("q-case", "s1"), ...ACTIONS("Where is the Kestrel mentioned?"), "textarea:question", W.check, W.ask, `/cases?case=${CASE}`, "/", ...FOOTER_HREFS];
const stopProblems = (html: string): string[] => {
  const made = focusable(html).map((s) => s.href ?? s.text);
  return JSON.stringify(made) === JSON.stringify(EDITOR_STOPS) ? [] : [`the page's stops are ${JSON.stringify(made)}, not ${JSON.stringify(EDITOR_STOPS)}`];
};

/** A post's call, as the route takes it: exactly the question and the whole case (AC19, AC20). */
function bodyProblems(call: Call | undefined, path: string, question: string): string[] {
  if (call === undefined) return [`nothing was posted to ${path}`];
  const found: string[] = [];
  if (call.path !== path) found.push(`the post went to ${call.path}, not ${path}`);
  if (JSON.stringify(call.json) !== JSON.stringify({ question, read_from: "case" })) found.push(`the body is ${JSON.stringify(call.json)}, not the question and read_from "case" alone`);
  return found;
}

/** Nothing sent: no post of either route (AC21, AC27). */
const nothingSentProblems = (made: Call[]): string[] => (made.length === 0 ? [] : [`${made.length} posts were sent: ${made.map((c) => c.path).join(", ")}`]);

/** One press, one post (AC29): the ask's route once and the will-read's not at all. */
const onePostProblems = (made: Call[]): string[] => {
  const asks = made.filter((c) => c.path === ASK_ROUTE).length;
  const checks = made.filter((c) => c.path === WILL_ROUTE).length;
  return asks === 1 && checks === 0 ? [] : [`an ask sent ${asks} questions and ${checks} will-reads`];
};

/** The error summary, with a problem's words and the question kept (AC21, AC24). */
function summaryProblems(res: { status: number; text: string }, words: string, kept: string): string[] {
  const found: string[] = [];
  const main = mainOf(res.text);
  const summary = /<div role="alert"[^>]*>([\s\S]*?)<\/div>/.exec(main)?.[1];
  if (summary === undefined) return ["there is no error summary"];
  if (!unescape(textOf(summary)).includes(W.problem)) found.push("the summary does not say there is a problem");
  if (!unescape(textOf(summary)).includes(words)) found.push(`the summary does not say ${JSON.stringify(words)}`);
  if (!/<title>Error: /.test(res.text)) found.push("the page's title does not begin with Error:");
  if (fieldOf(res.text) !== kept) found.push("the question is not kept in its field");
  if (/something went wrong/i.test(unescape(textOf(main)))) found.push("the page says something went wrong");
  return found;
}

/** No answer in 16 minutes (AC25): the shared package's words and a link to the conversation. */
function deadlineProblems(res: { status: number; text: string }): string[] {
  const found: string[] = [];
  if (res.status !== 504) found.push(`the deadline answered ${res.status}, not 504`);
  if (!mainText(res.text).includes(MODEL_DEADLINE_WORDS)) found.push("the deadline's words are not said");
  if (!new RegExp(`<a href="/cases/ask\\?case=${CASE}">`).test(mainOf(res.text))) found.push("there is no link to the conversation");
  return found;
}

/** No answer from the Conduit (AC28): may or may not have been asked; never that it was. */
function notAskedProblems(res: { status: number; text: string }): string[] {
  const found: string[] = [];
  const text = mainText(res.text);
  if (res.status !== 502) found.push(`no answer answered ${res.status}, not 502`);
  if (!text.includes(W.notAsked) || !text.includes(W.lookFirst)) found.push("the page does not say the question may not have been asked, and to look first");
  if (/your question was asked|has been asked/i.test(text.replace(W.notAsked, ""))) found.push("the page says the question was asked");
  if (!new RegExp(`<a href="/cases/ask\\?case=${CASE}">`).test(mainOf(res.text))) found.push("there is no link to the conversation");
  return found;
}

/** The new answer's proposal: under its own heading with its state, and its name nowhere else (AC26, rule 5). */
function proposalProblems(html: string, named: string): string[] {
  const entries = mainOf(html).split(/<li>(?=\s*<h2)/).slice(1);
  const entry = entries.find((e) => unescape(textOf(e)).includes(QUESTION));
  if (entry === undefined) return ["the new answer is not in the conversation"];
  const [before, after] = entry.split(/<h3>Proposed by the model<\/h3>/);
  if (after === undefined) return ["the new answer's proposal is not under its own heading"];
  const found: string[] = [];
  if (unescape(textOf(before as string)).includes(named)) found.push("the proposal is said among the answer's facts");
  // Its review forms (slice GA1c) are not its words.
  if (!new RegExp(`<li><p>${named}</p><p>${W.pending}</p></li>`).test(unescape(after).replace(/<form\b[\s\S]*?<\/form>/g, ""))) found.push("the proposal is not drawn with its state, pending");
  return found;
}

const askerProblems = (html: string): string[] => (/Seniorname|acct-senior/.test(strip(html)) ? ["the asker is on the page"] : []);

const planted = (html: string, from: string | RegExp, to: string): string => {
  const next = html.replace(from, to);
  expect(next, `the plant's anchor ${String(from)} is in the page`).not.toBe(html);
  return next;
};

async function silentAddress(): Promise<{ url: string; stop(): Promise<void>; seen: () => number }> {
  let seen = 0;
  const server = createServer(() => {
    seen += 1;
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    seen: () => seen,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/** Whether `promise` settles within `ms`, and how. */
async function within(promise: Promise<unknown>, ms: number): Promise<"pending" | { ok: true; value: unknown } | { ok: false; error: unknown }> {
  let timer: NodeJS.Timeout | undefined;
  const waited = new Promise<"pending">((resolve) => {
    timer = setTimeout(() => resolve("pending"), ms);
  });
  const settled = promise.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  try {
    return await Promise.race([waited, settled]);
  } finally {
    clearTimeout(timer);
  }
}

const auth = { subject: "s", displayName: "d", accessToken: "t", refreshToken: "r", accessExpiresAt: Date.now() + 3_600_000, refreshExpiresAt: Date.now() + 3_600_000, idpSessionExpiresAt: Date.now() + 3_600_000, csrfToken: "c" } as unknown as Parameters<typeof conduitFor>[1];

// ------------------------------------------------------------------------------------------------ the rows

describe("asking a question on a case's GOV.UK Ask & Chat page, scripts off (scenario AC, slice GA1b)", () => {
  it("AC19: an Editor with ask_model asks: one POST of exactly the question and the whole case, a 303 to the conversation, the answer there", async () => {
    const w = await signedIn();
    const page = await getAs(w, THE_PAGE);
    expect(formProblems(page.text, true)).toEqual([]);
    w.conduit.calls.splice(0);
    const res = await postAs(w, { question: QUESTION, action: "ask" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(THE_PAGE);
    // The post asks the ask's route and nothing else: no read is made to answer a 303.
    expect(calls(w.conduit)).toEqual([`POST ${ASK_ROUTE}`]);
    const made = posts(w.conduit);
    expect(bodyProblems(made[0], ASK_ROUTE, QUESTION)).toEqual([]);
    expect(w.conduit.calls[0]?.headers["content-type"]).toBe("application/json");
    const after = await getAs(w, THE_PAGE);
    expect(after.status).toBe(200);
    expect(mainText(after.text)).toContain(QUESTION);
    expect(mainText(after.text)).toContain("The lease ledger names Harbour Holdings as the tenant of unit seven from March [S-1].");
    // The plant: read_from left out, as the route would read the working set; and anything more than the two fields.
    const { read_from: _left, ...without } = made[0]?.json as Record<string, unknown>;
    expect(bodyProblems({ ...(made[0] as Call), json: without }, ASK_ROUTE, QUESTION)).not.toEqual([]);
    expect(bodyProblems({ ...(made[0] as Call), json: { ...without, read_from: "case", engine: "local" } }, ASK_ROUTE, QUESTION)).not.toEqual([]);
  });

  it("AC20: Check what will be read posts the will-read alone, says what it would read above the form, and keeps the question", async () => {
    const w = await signedIn();
    const res = await postAs(w, { question: QUESTION, action: "check" });
    expect(res.status).toBe(200);
    const made = posts(w.conduit);
    expect(made.map((c) => c.path)).toEqual([WILL_ROUTE]);
    expect(bodyProblems(made[0], WILL_ROUTE, QUESTION)).toEqual([]);
    // The page is drawn again from its reads, after the will-read.
    expect(calls(w.conduit)).toEqual([`POST ${WILL_ROUTE}`, ...READS, ...FRAME_READS]);
    const text = mainText(res.text);
    for (const said of [W.willRead, W.answeredBy, W.unusable]) expect(text, said).toContain(said);
    // Above the form: what it would read comes before the question's field.
    expect(text.indexOf(W.willRead)).toBeLessThan(text.indexOf(W.label));
    expect(fieldOf(res.text)).toBe(QUESTION);
    expect(formProblems(res.text, true)).toEqual([]);
    // The plant: the check sent to the ask's route.
    expect(bodyProblems({ ...(made[0] as Call), path: ASK_ROUTE }, WILL_ROUTE, QUESTION)).not.toEqual([]);
  });

  it("AC21: a question of 2,001 characters, empty or of spaces: the error summary, the words kept, nothing sent; 2,000 wide ones are sent", async () => {
    const w = await signedIn();
    for (const [question, words] of [["x".repeat(2001), W.tooLong], ["", W.enter], ["   \r\n  ", W.enter]] as const) {
      for (const action of ["ask", "check"]) {
        w.conduit.calls.splice(0);
        const res = await postAs(w, { question, action });
        expect(res.status, `${action} ${question.length}`).toBe(422);
        expect(summaryProblems(res, words, question), `${action} ${question.length}`).toEqual([]);
        expect(/<a href="#question">/.test(mainOf(res.text)), "the summary links to the field").toBe(true);
        expect(nothingSentProblems(posts(w.conduit))).toEqual([]);
      }
    }
    // Counted as the Conduit counts: by code point. 2,000 characters each two UTF-16 units long is 2,000, and is sent.
    w.conduit.calls.splice(0);
    const wide = "\u{1F4E6}".repeat(2000);
    expect(wide.length).toBe(4000);
    const res = await postAs(w, { question: wide, action: "ask" });
    expect(res.status).toBe(303);
    expect(bodyProblems(posts(w.conduit)[0], ASK_ROUTE, wide)).toEqual([]);
    // The plant: the post sent and the route's 422 shown.
    w.conduit.calls.splice(0);
    await fetch(`${w.conduit.url}${ASK_ROUTE}`, { method: "POST", headers: { Authorization: `Bearer ${w.token}` }, body: JSON.stringify({ question: "x".repeat(2001), read_from: "case" }) });
    expect(nothingSentProblems(posts(w.conduit))).not.toEqual([]);
  });

  it("AC22: a Viewer sees no form; their post by hand is 'You cannot ask questions in this case', refused by the route too; no level is a 404", async () => {
    const w = await signedIn({ as: "junior" });
    const page = await getAs(w, THE_PAGE);
    expect(page.status).toBe(200);
    expect(formProblems(page.text, false)).toEqual([]);
    for (const action of ["ask", "check"]) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, { question: QUESTION, action });
      expect(res.status, action).toBe(403);
      expect(mainText(res.text), action).toContain(W.cannot);
      // The route refused it all the same: the page sent it, once, and drew no form after it.
      expect(posts(w.conduit).length, action).toBe(1);
      expect(formProblems(res.text, false), action).toEqual([]);
    }
    // No level, another unit, no such case: the page of a path nothing serves, as GA1a's refusals are.
    for (const [as, path] of [["unshared", THE_PAGE], ["elsewhere", THE_PAGE], ["senior", "/cases/ask?case=c-no-such-case"]] as const) {
      const other = await signedIn({ as });
      const unknown = await getAs(other, NOWHERE);
      const res = await postAs(other, { question: QUESTION, action: "ask" }, path);
      expect(res.status, as).toBe(404);
      expect(res.text.replace(/nonce="[^"]*"/g, "").replace(/content="[^"]*"/g, ""), as).toBe(unknown.text.replace(/nonce="[^"]*"/g, "").replace(/content="[^"]*"/g, ""));
    }
    // The plant: the form drawn from `ask_model` alone, which a Viewer holds.
    const senior = await getAs(await signedIn(), THE_PAGE);
    const form = /<h2 id="ask">Ask a question<\/h2>[\s\S]*?<\/form>/.exec(senior.text)?.[0] as string;
    expect(form).toBeDefined();
    expect(formProblems(planted(page.text, "</main>", `${form}</main>`), false)).not.toEqual([]);
  });

  it("AC23: an Editor without ask_model sees no form and is refused the same; rights or cases unread offer no form and say so", async () => {
    const w = await signedIn({ as: "engineer" });
    // The engineer reads no conversation in the fixture's world, so the page is drawn from an empty one.
    const empty = await signedIn({ as: "engineer", answer: { status: 200, body: [] } });
    const page = await getAs(empty, THE_PAGE);
    expect(page.status).toBe(200);
    expect(formProblems(page.text, false)).toEqual([]);
    const res = await postAs(w, { question: QUESTION, action: "ask" });
    expect(res.status).toBe(403);
    expect(mainText(res.text)).toContain(W.cannot);
    // Rights, or cases, that cannot be read: the conversation, no form, and why.
    for (const fail of [{ rights_no_answer: true }, { list_no_answer: true }, { rights_answer: { status: 200, body: { rights: "ask_model" } } }, { list_answer: { status: 500, body: "no" } }]) {
      const unread = await signedIn(fail);
      const drawn = await getAs(unread, THE_PAGE);
      expect(drawn.status, JSON.stringify(fail)).toBe(200);
      expect(formProblems(drawn.text, false), JSON.stringify(fail)).toEqual([]);
      expect(mainText(drawn.text), JSON.stringify(fail)).toContain(W.offerUnread);
      expect(mainText(drawn.text), JSON.stringify(fail)).toContain("Which berths does the ledger name?");
    }
    // The plant: the form drawn from the level alone, which the engineer holds.
    const senior = await getAs(await signedIn(), THE_PAGE);
    const form = /<h2 id="ask">Ask a question<\/h2>[\s\S]*?<\/form>/.exec(senior.text)?.[0] as string;
    expect(form).toBeDefined();
    expect(formProblems(planted(page.text, "</main>", `${form}</main>`), false)).not.toEqual([]);
  });

  it("AC24: the engine's bound reached, and the routes' own refusals: the error summary in the Conduit's words, the question kept", async () => {
    const bound = WORLD.asking.bound;
    const words = (bound.body as { detail: string }).detail;
    const w = await signedIn({ ask_answer: bound });
    const res = await postAs(w, { question: QUESTION, action: "ask" });
    expect(res.status).toBe(504);
    expect(summaryProblems(res, words, QUESTION)).toEqual([]);
    expect(formProblems(res.text, true)).toEqual([]);
    // The routes' own refusals in words, for an ask and for a check.
    const refusals = [
      { status: 422, body: { error: "nothing_to_read", detail: "This case holds nothing you can see to read." } },
      { status: 409, body: { error: "model_egress_refused", detail: "This case holds material that may not leave this deployment, and no local model is set up." } },
      { status: 429, body: { error: "model_limit_reached", detail: "This deployment's limit for this model was reached; it resets at 18:00." } },
    ];
    for (const refusal of refusals) {
      const asked = await signedIn({ ask_answer: refusal, will_answer: refusal });
      for (const action of ["ask", "check"]) {
        const said = await postAs(asked, { question: QUESTION, action });
        expect(said.status, `${action} ${refusal.body.error}`).toBe(refusal.status);
        expect(summaryProblems(said, refusal.body.detail, QUESTION), `${action} ${refusal.body.error}`).toEqual([]);
      }
    }
    // The plant: a generic sentence in place of the Conduit's words.
    expect(summaryProblems({ ...res, text: planted(res.text, "did not answer within the time this deployment allows (900 seconds)", "Something went wrong.") }, words, QUESTION)).not.toEqual([]);
  });

  it("AC25: no answer in 16 minutes (a fake clock): the deadline's words and a link to the conversation; the bound asked is 16 minutes", async () => {
    const w = await signedIn({ ask_silent: true, upstreamTimeoutSeconds: 1 });
    // Started now (supertest sends a request only once it is awaited or `then` is called), and held.
    const pending = postAs(w, { question: QUESTION, action: "ask" }).then((res) => res);
    // The fixture has the question and holds it; the upstream setting (1 second here) does not cut the ask's call.
    await vi.waitFor(() => expect(posts(w.conduit).length).toBe(1), { timeout: 5000 });
    expect(w.deadlines.map((d) => d.ms)).toEqual([MODEL_DEADLINE_MS]);
    expect(MODEL_DEADLINE_MS).toBe(16 * 60 * 1000);
    expect(await within(pending, 1500)).toBe("pending");
    // The fake clock reaches 16 minutes.
    w.deadlines[0]?.controller.abort(new DOMException("The operation timed out.", "TimeoutError"));
    const res = await pending;
    expect(deadlineProblems(res)).toEqual([]);
    // The plant: the call left on the upstream setting, which ends as a Conduit that gave no answer (502), not as the deadline.
    const left = await signedIn({ ask_no_answer: true });
    const cut = await postAs(left, { question: QUESTION, action: "ask" });
    expect(deadlineProblems(cut)).not.toEqual([]);
  }, 30_000);

  it("AC26: the new answer's proposals are drawn as GA1a draws them, 'proposed by the model, not yet reviewed', never as a fact", async () => {
    const w = await signedIn();
    await postAs(w, { question: QUESTION, action: "ask" });
    const after = await getAs(w, THE_PAGE);
    const named = "Organisation · Harbour Holdings · 67%";
    expect(proposalProblems(after.text, named)).toEqual([]);
    // The plant: the proposal drawn among the answer's words.
    expect(proposalProblems(planted(after.text, "from March [S-1].", `from March [S-1].</p><p>${named}`), named)).not.toEqual([]);
    expect(proposalProblems(planted(after.text, `<li><p>${named}</p><p>${W.pending}</p><form`, `<li><p>${named}</p><form`), named)).not.toEqual([]);
  });

  it("AC27: a post with no _csrf, or another session's, is refused and sends nothing (I17)", async () => {
    const w = await signedIn();
    const other = await signedIn();
    for (const token of [undefined, "", other.csrf]) {
      w.conduit.calls.splice(0);
      const body = new URLSearchParams({ question: QUESTION, action: "ask", ...(token === undefined ? {} : { _csrf: token }) }).toString();
      const res = await request(w.app).post(THE_PAGE).set("Cookie", w.cookie).type("form").send(body);
      expect(res.status, String(token)).toBe(403);
      expect(res.text).toMatch(/could not be checked/i);
      expect(calls(w.conduit), String(token)).toEqual([]);
    }
    // The plant: the post outside the check, which would have sent the question.
    w.conduit.calls.splice(0);
    await postAs(w, { question: QUESTION, action: "ask" });
    expect(nothingSentProblems(posts(w.conduit))).not.toEqual([]);
  });

  it("AC28: no answer, or one that cannot be read: a 502 that says the question may not have been asked and to look first; a 401 says sign in", async () => {
    for (const fail of [{ ask_no_answer: true }, { ask_answer: { status: 500, body: "Internal Server Error" } }, { ask_answer: { status: 502, body: { detail: "Bad gateway" } } }]) {
      const w = await signedIn(fail);
      const res = await postAs(w, { question: QUESTION, action: "ask" });
      expect(notAskedProblems(res), JSON.stringify(fail)).toEqual([]);
    }
    // A check with no answer: nothing was asked of a model, and the page says what it could not do.
    const check = await signedIn({ will_no_answer: true });
    const checked = await postAs(check, { question: QUESTION, action: "check" });
    expect(checked.status).toBe(502);
    expect(mainText(checked.text)).toContain("Nothing was sent to the model.");
    const ended = await signedIn({ unknownBearer: true });
    const res = await postAs(ended, { question: QUESTION, action: "ask" });
    expect(res.status).toBe(401);
    expect(mainText(res.text)).toMatch(W.signIn);
    // The plant: "Your question was asked" on the 502.
    const w = await signedIn({ ask_no_answer: true });
    const said = await postAs(w, { question: QUESTION, action: "ask" });
    expect(notAskedProblems({ ...said, text: planted(said.text, "</main>", "<p>Your question was asked.</p></main>") })).not.toEqual([]);
  });

  it("AC29: one question is one post: the ask's route once, and no will-read sent with it", async () => {
    const w = await signedIn();
    await postAs(w, { question: QUESTION, action: "ask" });
    expect(onePostProblems(posts(w.conduit))).toEqual([]);
    // A reload of the conversation sends nothing again.
    w.conduit.calls.splice(0);
    await getAs(w, THE_PAGE);
    await getAs(w, THE_PAGE);
    expect(posts(w.conduit)).toEqual([]);
    // A post that is neither button's, or names a field twice: the page of a path nothing serves, and nothing is asked.
    const unknown = await getAs(w, NOWHERE);
    for (const body of [`question=${QUESTION}`, `question=${QUESTION}&action=send`, `question=a&question=b&action=ask`, `question=${QUESTION}&action=ask&action=check`]) {
      w.conduit.calls.splice(0);
      const res = await request(w.app).post(THE_PAGE).set("Cookie", w.cookie).type("form").send(`_csrf=${w.csrf}&${body}`);
      expect(res.status, body).toBe(unknown.status);
      expect(calls(w.conduit), body).toEqual([]);
    }
    // The plant: a will-read sent along with every ask.
    w.conduit.calls.splice(0);
    await postAs(w, { question: QUESTION, action: "check" });
    await postAs(w, { question: QUESTION, action: "ask" });
    expect(onePostProblems(posts(w.conduit))).not.toEqual([]);
  });

  it("AC30: the Editor's page has one form beside the sign-out's, posting to its own address, and its stops in order; no script", async () => {
    const w = await signedIn();
    const page = await getAs(w, THE_PAGE);
    expect(formProblems(page.text, true)).toEqual([]);
    expect(stopProblems(page.text)).toEqual([]);
    const headings = [...strip(mainOf(page.text)).matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
    expect(headings.filter((h) => h === 1)).toHaveLength(1);
    headings.forEach((h, i) => expect(h, `heading ${i}`).toBeLessThanOrEqual((headings[i - 1] ?? 0) + 1));
    // After a check the stops are the same, the field holding the question.
    const checked = await postAs(w, { question: QUESTION, action: "check" });
    expect(stopProblems(checked.text)).toEqual([]);
    // The plants: a button out of the tab order, a script, a form that posts elsewhere.
    // The plant in the pack's button's own shape (0.7.5 slice A1: its value is followed by its class).
    expect(stopProblems(planted(page.text, 'value="check"', 'value="check" tabindex="-1"'))).not.toEqual([]);
    expect(formProblems(planted(page.text, "</main>", '<script src="/x.js"></script></main>'), true)).not.toEqual([]);
    expect(formProblems(planted(page.text, '<form method="post" novalidate>\n', '<form method="post" action="/elsewhere" novalidate>\n'), true)).not.toEqual([]);
  });

  it("AC31: the fixture refuses a post as the routes do, in their order: the right, the case's gate and level, the body", async () => {
    const refusals = WORLD.asking.refusals;
    const send = async (as: string, path: string, body: unknown): Promise<{ status: number; body: unknown }> => {
      const w = await signedIn({ as });
      const res = await fetch(`${w.conduit.url}${path}`, { method: "POST", headers: { Authorization: `Bearer ${w.token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json() };
    };
    const good = { question: QUESTION, read_from: "case" };
    for (const [route, path] of [["ask", ASK_ROUTE], ["will_read", WILL_ROUTE]] as const) {
      const said = refusals[route];
      expect(await send("no-right", path, good), route).toEqual(said.no_right);
      expect(await send("no-right", path.replace(CASE, "c-no-such-case"), good), route).toEqual(said.no_right);
      expect(await send("engineer", path, good), route).toEqual(said.engineer);
      expect(await send("unshared", path, good), route).toEqual(said.unshared);
      expect(await send("junior", path, good), route).toEqual(said.viewer);
      // The level before the body.
      expect(await send("junior", path, { question: "", read_from: "board" }), route).toEqual(said.viewer);
      expect(await send("senior", path, { question: QUESTION, read_from: "board" }), route).toEqual(said.bad_read_from);
      expect((await send("senior", path, { question: "x".repeat(2001), read_from: "case" })).status, route).toBe(422);
    }
    expect(await send("senior", ASK_ROUTE, { question: "", read_from: "case" })).toEqual({ status: 422, body: { detail: [{ ...(refusals.ask.too_short.body as { detail: Record<string, unknown>[] }).detail[0], input: "" }] } });
    // What passes is the route's model, its proposal pending (rule 5), and will-read takes an empty question.
    const asked = await send("senior", ASK_ROUTE, good);
    expect(asked.status).toBe(200);
    expect((asked.body as { candidates: { status: string }[] }).candidates.map((c) => c.status)).toEqual(["pending"]);
    expect((await send("senior", WILL_ROUTE, { question: "", read_from: "case" })).status).toBe(200);
    // The plant: a fixture that answers a Viewer is told apart by the same comparison.
    expect({ status: 200, body: asked.body }).not.toEqual(refusals.ask.viewer);
  });

  it("AC32: every other call keeps the upstream setting's bound; only the ask's call has its own, and it is not sent by fetch", async () => {
    const silent = await silentAddress();
    try {
      const conduit = await conduitFor({ conduitUrl: silent.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 1 }, auth);
      // A plain call is cut by the upstream setting, as it always was, and is not said as the deadline.
      const plain = await within(conduit({ path: "/v1/me/rights" }), 4000);
      expect(plain).not.toBe("pending");
      expect((plain as { ok: boolean; error: Error }).ok).toBe(false);
      expect((plain as { error: Error }).error.name).toBe("ConduitUnreachable");
      // The ask's call is not cut by the upstream setting (a whole-call bound, here 1 second; 3,600 by default)...
      const controller = new AbortController();
      const asked = conduit({ method: "POST", path: ASK_ROUTE, json: { question: QUESTION, read_from: "case" }, deadline: controller.signal });
      expect(await within(asked, 2500)).toBe("pending");
      // ...but by its own deadline, said as such.
      controller.abort(new DOMException("The operation timed out.", "TimeoutError"));
      const ended = await within(asked, 2000);
      expect(ended).not.toBe("pending");
      expect((ended as { error: Error }).error.name).toBe("ConduitDeadline");
    } finally {
      await silent.stop();
    }
    // Not by `fetch`, which stops waiting for an answer's headers after 300 seconds whatever it is given (undici's own bound).
    const w = await signedIn();
    const real = globalThis.fetch;
    let fetched = 0;
    vi.stubGlobal("fetch", (...args: Parameters<typeof fetch>) => {
      const target = String(args[0] instanceof Request ? args[0].url : args[0]);
      if (target.endsWith("/questions")) fetched += 1;
      return real(...args);
    });
    const res = await postAs(w, { question: QUESTION, action: "ask" });
    expect(res.status).toBe(303);
    expect(fetched).toBe(0);
    // ...while the page's reads are fetched as before.
    await getAs(w, THE_PAGE);
    expect(fetched).toBe(1);
    // The plant: a call given the 16-minute signal is no longer cut by the upstream setting.
    const again = await silentAddress();
    try {
      const conduit = await conduitFor({ conduitUrl: again.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 1 }, auth);
      const given = new AbortController();
      const read = conduit({ path: "/v1/me/rights", deadline: given.signal });
      expect(await within(read, 2500)).toBe("pending");
      given.abort();
      await within(read, 2000);
    } finally {
      await again.stop();
    }
  }, 30_000);

  it("AC33: the asker is not shown after asking, though the route sends their name", async () => {
    const w = await signedIn();
    const res = await postAs(w, { question: QUESTION, action: "ask" });
    expect(res.status).toBe(303);
    // The route resolves and sends who asked (`author_name`): left out, as GA1a leaves it.
    expect(JSON.stringify(WORLD.asking.answer)).toContain("Sam Seniorname");
    const after = await getAs(w, THE_PAGE);
    expect(askerProblems(after.text)).toEqual([]);
    // The plant: the answer's `author_name` printed.
    expect(askerProblems(planted(after.text, "</main>", "<p>Asked by Sam Seniorname</p></main>"))).not.toEqual([]);
  });
});
