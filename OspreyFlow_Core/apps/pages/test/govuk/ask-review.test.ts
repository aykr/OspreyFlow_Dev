/**
 * Accepting or rejecting a model's proposal on a case's GOV.UK Ask & Chat page, scripts off (slice GA1c; ADR-152 decisions 1, 4, 5, 6
 * and 7; rule 5; FUNCTIONS row `ask-chat`, its third part; scenario AC's rows AC34 to AC45, written first).
 * `tests/glass_trees/test_govuk_ask_scenario.py` holds the rows and this file in step, and holds the fixture's refusals of a review and
 * its answers to one made to the real routes.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and GA1a's fixture Conduit (`askConduit.ts`), which now
 * refuses a review as the two routes do, in their order, and changes a proposal's state when one is made.
 *
 * Which test fails if the invariant is broken (rule 12), each with its planted fault (rule 15):
 *  - accept said as "confirmed", or the proposal not "accepted, inferred" after it (rule 5)                   -> AC34
 *  - reject calling the accept route, or saying something was added                                           -> AC35
 *  - buttons on a proposal already reviewed                                                                   -> AC36
 *  - buttons on a proposal already in the dataset, or its state not said (the owner's ruling of 9 December)   -> AC36b
 *  - the 409's body shown, or the state not read again                                                         -> AC37
 *  - another unit's candidate told apart from a missing one (an oracle that it exists)                         -> AC38
 *  - buttons drawn from the right alone, or from the level alone                                               -> AC39
 *  - a review outside the anti-forgery check                                                                   -> AC40
 *  - "accepted" said on a 502; an ended session not said                                                       -> AC41
 *  - no 303 (a reload posts again), a second post, a malformed form asked                                       -> AC42
 *  - a proposal's id in the page's words                                                                        -> AC43
 *  - a button out of the tab order                                                                              -> AC44
 *  - a fixture that lets a second review through, or reads the candidate before the level                     -> AC45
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
import { FOOTER_TEXTS } from "../support/footerStops.js";
import { withoutCaseBar } from "../support/caseBar.js";

const WORLD: World = askWorld();
const CASE = WORLD.case_id;
const THE_PAGE = `/cases/ask?case=${CASE}`;
const NOWHERE = "/nothing-is-served-here";
const routeOf = (candidate: string, verb: "accept" | "reject"): string => `/v1/investigations/${CASE}/questions/candidates/${candidate}/${verb}`;
const PENDING = "cand-pending";
/** The answer that holds the world's proposals is the second of the conversation. */
const AT = "2";
const NAMED = "Person · MERCER, Dana · 82%";

// The page's words, written out here: not made by the page's own module.
const W = {
  acceptSays: "Accept as inferred: it is added to the case marked as the model's, until a person confirms it.",
  rejectSays: "Reject: nothing is added.",
  accept: "Accept as inferred",
  reject: "Reject",
  accepted: "Accepted, inferred: the proposal is in the case, marked as the model's, until a person confirms it.",
  rejected: "Rejected: nothing was added to the case.",
  stateAccepted: "accepted, inferred",
  stateRejected: "rejected",
  inDataset: "already in the dataset",
  pending: "proposed by the model, not yet reviewed",
  already: "Someone has already reviewed this proposal",
  cannot: "You cannot review the model's proposals in this case",
  notMade: "may or may not have been made",
  lookFirst: "Look at the case's conversation before you try again.",
};

// ------------------------------------------------------------------------------------------------ the world

const conduits: AskConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface Options extends Partial<Omit<AskConduitOptions, "readers">> {
  as?: string;
  unknownBearer?: boolean;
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
  const { as = "senior", unknownBearer, ...answers } = options;
  const conduit = await askConduit({ ...answers, readers: unknownBearer === true ? [] : [{ token, key: as }] });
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

const getAs = (w: Signed, path = THE_PAGE) => request(w.app).get(path).set("Cookie", w.cookie);
const review = (w: Signed, action: "accept" | "reject", candidate = PENDING, answer = AT, path = THE_PAGE) =>
  request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams({ _csrf: w.csrf, action, candidate, answer }).toString());
const calls = (c: AskConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const posts = (c: AskConduit): string[] => c.calls.filter((call) => call.method === "POST").map((call) => `${call.url} ${JSON.stringify(call.body)}`);

// ------------------------------------------------------------------------------------------------ reading a page

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const unescape = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const steady = (html: string): string =>
  html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=")[^"]*/g, "$1T").replace(/(name="_csrf" value=")[^"]*/g, "$1T");

interface ReviewForm {
  action: string;
  candidate: string | undefined;
  answer: string | undefined;
  button: string;
  csrf: boolean;
  address: string | undefined;
}

/** Every review form of the page: its button's action, its hidden candidate and answer, its words and whether it carries the token. */
function reviewForms(html: string): ReviewForm[] {
  return [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)]
    .map(([, attrs, body]) => ({ attrs: attrs as string, body: body as string }))
    .filter((f) => /name="candidate"/.test(f.body))
    .map((f) => ({
      // The pack's button (0.7.5 slice A1): its attributes in its own order, and the proposal it reviews in its `aria-label`.
      action: /<button\b(?=[^>]*\stype="submit")(?=[^>]*\sname="action")[^>]*\svalue="([a-z]+)"/.exec(f.body)?.[1] ?? "",
      candidate: /<input type="hidden" name="candidate" value="([^"]*)">/.exec(f.body)?.[1],
      answer: /<input type="hidden" name="answer" value="([^"]*)">/.exec(f.body)?.[1],
      // As a reader hears it: its `aria-label`, the words then the proposal.
      button: unescape(attr(/<button\b([^>]*)>/.exec(f.body)?.[1] ?? "", "aria-label") ?? textOf(/<button\b[^>]*>([\s\S]*?)<\/button>/.exec(f.body)?.[1] ?? "")).replace(/\s+:/g, ":"),
      csrf: /<input type="hidden" name="_csrf" value="[^"]+">/.test(f.body),
      address: attr(f.attrs, "action"),
    }));
}

/** The review forms the page must draw: two for each pending proposal (accept, then reject), none for any other (AC36, AC39). */
function formsProblems(html: string, want: { candidate: string; answer: string; named: string }[]): string[] {
  const made = reviewForms(html);
  const expected = want.flatMap((w) => [
    { action: "accept", candidate: w.candidate, answer: w.answer, button: `${W.accept} ${w.named}`, csrf: true, address: undefined },
    { action: "reject", candidate: w.candidate, answer: w.answer, button: `${W.reject} ${w.named}`, csrf: true, address: undefined },
  ]);
  return JSON.stringify(made) === JSON.stringify(expected) ? [] : [`the review forms are ${JSON.stringify(made)}, not ${JSON.stringify(expected)}`];
}

/** A proposal's state, in the conversation's second answer (AC34, AC35). */
const stateOf = (html: string, named: string): string | undefined => {
  const item = [...mainOf(html).matchAll(/<li><p>([^<]*)<\/p><p>([^<]*)<\/p>/g)].find((m) => unescape(m[1] as string) === named);
  return item ? unescape(item[2] as string) : undefined;
};

/** Accept says inferred, never confirmed (rule 5). */
function confirmedProblems(html: string): string[] {
  // GA1a's note and the review's words say what accept is not: "not as confirmed", "until a person confirms it".
  const text = mainText(html).replace(/until a person confirms it|not as confirmed/g, "");
  return /\bconfirm(?:ed|s)?\b/i.test(text) ? ["the page says a proposal is confirmed"] : [];
}

/** The review's banner, once. */
// The pack's success notification since 0.7.5 slice A1 (REQ-028), announced as it arrives.
const bannerOf = (html: string): string[] =>
  [...mainOf(html).matchAll(/<div class="govuk-notification-banner govuk-notification-banner--success" role="alert"[\s\S]*?<p class="govuk-notification-banner__heading">\s*([^<]*?)\s*<\/p>/g)].map((m) => unescape(m[1] as string));

/** Every candidate's id: none may be in the page's words, only a review form's hidden field (AC43). */
const idProblems = (html: string): string[] => {
  const page = strip(html).replace(/<input type="hidden" name="candidate" value="[^"]*">/g, "");
  return [...WORLD.candidates.map((c) => c.id), "cand-missing", "cand-asked"].filter((id) => page.includes(id)).map((id) => `the page holds ${id}`);
};

const planted = (html: string, from: string | RegExp, to: string): string => {
  const next = html.replace(from, to);
  expect(next, `the plant's anchor ${String(from)} is in the page`).not.toBe(html);
  return next;
};

// ------------------------------------------------------------------------------------------------ the rows

describe("reviewing a model's proposal on a case's GOV.UK Ask & Chat page, scripts off (scenario AC, slice GA1c)", () => {
  it("AC34: an Editor with extract_files accepts a pending proposal: one POST, a 303 to the answer, 'accepted, inferred', never 'confirmed'", async () => {
    const w = await signedIn();
    const page = await getAs(w);
    expect(formsProblems(page.text, [{ candidate: PENDING, answer: AT, named: NAMED }])).toEqual([]);
    expect(mainText(page.text)).toContain(W.acceptSays);
    expect(mainText(page.text)).toContain(W.rejectSays);
    expect(page.text).toContain(`<p id="answer-${AT}" tabindex="-1">`);
    w.conduit.calls.splice(0);
    const res = await review(w, "accept");
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${THE_PAGE}#answer-${AT}`);
    expect(calls(w.conduit)).toEqual([`POST ${routeOf(PENDING, "accept")}`]);
    expect(w.conduit.calls[0]?.body).toBe("");
    const after = await getAs(w);
    expect(stateOf(after.text, NAMED)).toBe(W.stateAccepted);
    expect(bannerOf(after.text)).toEqual([W.accepted]);
    expect(confirmedProblems(after.text)).toEqual([]);
    // Said once: the next view has no banner.
    expect(bannerOf((await getAs(w)).text)).toEqual([]);
    // The plant: "Confirmed" (rule 5).
    expect(confirmedProblems(planted(after.text, `<p>${W.stateAccepted}</p>`, "<p>Confirmed</p>"))).not.toEqual([]);
  });

  it("AC35: reject posts the reject route alone; nothing is added; the proposal now 'rejected'", async () => {
    const w = await signedIn();
    const res = await review(w, "reject");
    expect(res.status).toBe(303);
    expect(posts(w.conduit)).toEqual([`${routeOf(PENDING, "reject")} ""`]);
    const after = await getAs(w);
    expect(stateOf(after.text, NAMED)).toBe(W.stateRejected);
    expect(bannerOf(after.text)).toEqual([W.rejected]);
    // The plant: the accept route called for a reject.
    expect(posts(w.conduit)).not.toContain(`${routeOf(PENDING, "accept")} ""`);
    const wrong = await signedIn();
    await review(wrong, "accept");
    expect(posts(wrong.conduit)).not.toEqual([`${routeOf(PENDING, "reject")} ""`]);
  });

  it("AC36: a proposal already accepted or rejected has no buttons", async () => {
    const w = await signedIn();
    const page = await getAs(w);
    // The world's answer holds three proposals: one pending (two forms), one accepted and one rejected (none).
    expect(reviewForms(page.text).map((f) => f.candidate)).toEqual([PENDING, PENDING]);
    await review(w, "accept");
    expect(formsProblems((await getAs(w)).text, [])).toEqual([]);
    // The plant: buttons drawn whatever the state.
    const form = /<form method="post" novalidate><input type="hidden" name="_csrf"[^>]*><input type="hidden" name="candidate"[\s\S]*?<\/form>/.exec(page.text)?.[0] as string;
    expect(form).toBeDefined();
    expect(formsProblems(planted(page.text, `<p>${W.stateAccepted}</p>`, `<p>${W.stateAccepted}</p>${form}`), [{ candidate: PENDING, answer: AT, named: NAMED }])).not.toEqual([]);
  });

  it("AC36b: a pending proposal already in the dataset, as the route says for this reader (FC10; the owner's ruling of 9 December), says so and has no buttons", async () => {
    const world = askWorld();
    const holding = world.sent.senior.find((a) => a.candidates.some((c) => c["id"] === PENDING));
    expect(holding).toBeDefined();
    (holding as Record<string, unknown>)["in_dataset"] = [PENDING];
    const w = await signedIn({ world });
    const page = await getAs(w);
    expect(page.status).toBe(200);
    expect(reviewForms(page.text)).toEqual([]);
    expect(mainText(page.text)).toContain(`${NAMED.split(" · ")[1]}`);
    expect(mainText(page.text)).toContain(W.inDataset);
    expect(mainText(page.text)).not.toContain(W.pending);
    // Nothing is left to review in that answer, so its review note is not said either.
    expect(mainText(page.text)).not.toContain(W.acceptSays);
  });

  it("AC37: reviewed meanwhile (the route's 409): 'Someone has already reviewed this proposal', the state read again, no body shown", async () => {
    const w = await signedIn();
    const stale = await getAs(w);
    expect(formsProblems(stale.text, [{ candidate: PENDING, answer: AT, named: NAMED }])).toEqual([]);
    // Someone else reviews it first (the same fixture, the same proposal).
    expect((await review(w, "accept")).status).toBe(303);
    w.conduit.calls.splice(0);
    const res = await review(w, "reject");
    expect(res.status).toBe(409);
    expect(mainText(res.text)).toContain(W.already);
    expect(stateOf(res.text, NAMED)).toBe(W.stateAccepted);
    expect(res.text).not.toContain("candidate_not_pending");
    // The page was read again after the refusal.
    expect(calls(w.conduit)).toEqual([`POST ${routeOf(PENDING, "reject")}`, `GET /v1/investigations/${CASE}/questions`, "GET /v1/me/rights", "GET /v1/investigations"]);
    // The plant: the 409's body shown in place of the words.
    const shown = planted(res.text, W.already, "candidate_not_pending");
    expect(mainText(shown).includes(W.already) && !shown.includes("candidate_not_pending")).toBe(false);
  });

  it("AC38: another unit's candidate posted by hand is the same 404 page as a missing one, and as a path nothing serves", async () => {
    const w = await signedIn();
    const unknown = await getAs(w, NOWHERE);
    const foreign = await review(w, "accept", "cand-foreign");
    const missing = await review(w, "reject", "cand-missing");
    for (const res of [foreign, missing]) {
      expect(res.status).toBe(404);
      expect(steady(res.text)).toBe(steady(unknown.text));
    }
    // The plant: an oracle that the candidate exists.
    expect(steady(planted(foreign.text, "If you typed the web address, check it is correct.", "You cannot review this."))).not.toBe(steady(unknown.text));
  });

  it("AC39: a Viewer, or an Editor without extract_files: no buttons; a post by hand is 'You cannot review…' (403), refused by the route too", async () => {
    for (const as of ["junior", "engineer"]) {
      const w = await signedIn({ as, answer: { status: 200, body: WORLD.sent.senior } });
      const page = await getAs(w);
      expect(formsProblems(page.text, []), as).toEqual([]);
      w.conduit.calls.splice(0);
      const res = await review(w, "accept");
      expect(res.status, as).toBe(403);
      expect(mainText(res.text), as).toContain(W.cannot);
      expect(posts(w.conduit), as).toEqual([`${routeOf(PENDING, "accept")} ""`]);
    }
    // The plant: the forms drawn from one of the two alone (the junior holds the right, the engineer the level).
    const senior = await getAs(await signedIn());
    const junior = await getAs(await signedIn({ as: "junior" }));
    expect(formsProblems(senior.text, [])).not.toEqual([]);
    expect(formsProblems(junior.text, [])).toEqual([]);
  });

  it("AC40: a review with no _csrf, or another session's, is refused and sends nothing (I17)", async () => {
    const w = await signedIn();
    const other = await signedIn();
    for (const token of [undefined, "", other.csrf]) {
      w.conduit.calls.splice(0);
      const body = new URLSearchParams({ action: "accept", candidate: PENDING, answer: AT, ...(token === undefined ? {} : { _csrf: token }) }).toString();
      const res = await request(w.app).post(THE_PAGE).set("Cookie", w.cookie).type("form").send(body);
      expect(res.status, String(token)).toBe(403);
      expect(calls(w.conduit), String(token)).toEqual([]);
    }
    // The plant: with the token, it is sent.
    w.conduit.calls.splice(0);
    await review(w, "accept");
    expect(calls(w.conduit)).not.toEqual([]);
  });

  it("AC41: no answer or one that cannot be read: a 502 saying the review may not have been made; a 401 says sign in", async () => {
    for (const fail of [{ review_no_answer: true }, { review_answer: { status: 500, body: "Internal Server Error" } }]) {
      const w = await signedIn(fail);
      const res = await review(w, "accept");
      expect(res.status, JSON.stringify(fail)).toBe(502);
      const text = mainText(res.text);
      expect(text).toContain(W.notMade);
      expect(text).toContain(W.lookFirst);
      expect(text).not.toMatch(/\baccepted\b/i);
      expect(res.text).toContain(`<a href="${THE_PAGE}">`);
    }
    const ended = await signedIn({ unknownBearer: true });
    const res = await review(ended, "reject");
    expect(res.status).toBe(401);
    expect(mainText(res.text)).toMatch(/sign in again/i);
    // The plant: "Accepted" said on the 502.
    const w = await signedIn({ review_no_answer: true });
    const said = await review(w, "accept");
    expect(mainText(planted(said.text, "</main>", "<p>Accepted.</p></main>"))).toMatch(/\baccepted\b/i);
  });

  it("AC42: one review is one post and a 303; a reload sends nothing; a form that is not a review's asks nothing", async () => {
    const w = await signedIn();
    await review(w, "accept");
    expect(posts(w.conduit)).toHaveLength(1);
    w.conduit.calls.splice(0);
    await getAs(w, `${THE_PAGE}#answer-${AT}`);
    await getAs(w);
    expect(posts(w.conduit)).toEqual([]);
    const unknown = await getAs(w, NOWHERE);
    for (const body of [
      `action=accept&answer=${AT}`,
      `action=accept&candidate=${PENDING}`,
      `action=accept&candidate=${PENDING}&answer=0`,
      `action=accept&candidate=${PENDING}&answer=two`,
      `action=accept&candidate=a%2Fb&answer=${AT}`,
      `action=accept&candidate=${PENDING}&candidate=cand-foreign&answer=${AT}`,
      `action=confirm&candidate=${PENDING}&answer=${AT}`,
      `action=accept&candidate=${PENDING}&answer=${AT}&question=Why`,
    ]) {
      w.conduit.calls.splice(0);
      const res = await request(w.app).post(THE_PAGE).set("Cookie", w.cookie).type("form").send(`_csrf=${w.csrf}&${body}`);
      expect(res.status, body).toBe(unknown.status);
      expect(calls(w.conduit), body).toEqual([]);
    }
  });

  it("AC43: no proposal's id is in the page's words, only a review form's hidden field", async () => {
    const page = await getAs(await signedIn());
    expect(reviewForms(page.text).every((f) => f.candidate === PENDING)).toBe(true);
    expect(idProblems(page.text)).toEqual([]);
    // The plant: an id printed.
    expect(idProblems(planted(page.text, `<p>${W.pending}</p>`, `<p>${W.pending} (${PENDING})</p>`))).not.toEqual([]);
  });

  it("AC44: each review button is a stop in the page's order, with its proposal named for a screen reader", async () => {
    const page = await getAs(await signedIn());
    // Slice GA1e: each answer's actions that stands for items (its *Show all on graph* and *Save as a view*) come between the review
    // buttons and the question (the view's name, an input, is not walked here). A pin added to, not rewritten.
    const stops = [...strip(page.text).matchAll(/<(a|button|textarea)\b([^>]*)>([\s\S]*?)<\/\1>/g)]
      .filter((m) => attr(m[2] as string, "tabindex") !== "-1" && !(m[1] === "a" && attr(m[2] as string, "href") === undefined))
      // A button as a reader hears it: its `aria-label` where the pack's button carries one (0.7.5 slice A1).
      .map((m) => (m[1] === "textarea" ? "textarea" : unescape(attr(m[2] as string, "aria-label") ?? textOf(m[3] as string)).replace(/\s+:/g, ":")));
    // FC1 (C-0154, Q1 (a)): *Show all on graph* alone under an answer.
    const acts = (q: string): string[] => [`Show all on graph for “${q}”`];
    // 0.7.5 slice A3 (REQ-004): each answer's marker that acts is a link, before its answer's actions.
    expect(stops).toEqual(["Skip to main content", "Home", "Analyse networks", "Your account", "Sign out", `${W.accept} ${NAMED}`, `${W.reject} ${NAMED}`, "[G-1] VANCE, Callum, associate of, MARCHBANK, Lewis", ...acts("Who is Vance linked to?"), "[S-1] VANCE, Callum", ...acts("Where is the Kestrel mentioned?"), "textarea", "Check what will be read", "Ask", "Back to the case", "Back to Home", "Accessibility statement", "Cookies", "About this service"]);
    // The plant: a review button out of the tab order (of the page's seven buttons: the sign-out, two reviews, two actions, two asks).
    // In the pack's button's own shape (0.7.5 slice A1: its value is followed by its class).
    const out = planted(page.text, 'value="accept"', 'value="accept" tabindex="-1"');
    expect([...strip(out).matchAll(/<button\b([^>]*)>/g)].filter((m) => attr(m[1] as string, "tabindex") !== "-1")).toHaveLength(6);
  });

  it("AC45: the fixture refuses a review as the routes do, in their order: the right, the level, the candidate, then not pending", async () => {
    const said = WORLD.reviewing.refusals;
    const send = async (as: string, path: string): Promise<{ status: number; body: unknown }> => {
      const w = await signedIn({ as });
      const res = await fetch(`${w.conduit.url}${path}`, { method: "POST", headers: { Authorization: `Bearer ${w.token}` } });
      return { status: res.status, body: await res.json() };
    };
    for (const verb of ["accept", "reject"] as const) {
      expect(await send("no-right", routeOf(PENDING, verb)), verb).toEqual(said[verb].no_right);
      expect(await send("no-right", routeOf(PENDING, verb).replace(CASE, "c-no-such-case")), verb).toEqual(said[verb].no_right_no_case);
      expect(await send("engineer", routeOf(PENDING, verb)), verb).toEqual(said[verb].engineer);
      expect(await send("unshared", routeOf(PENDING, verb)), verb).toEqual(said[verb].unshared);
      expect(await send("elsewhere", routeOf(PENDING, verb)), verb).toEqual(said[verb].elsewhere);
      expect(await send("junior", routeOf(PENDING, verb)), verb).toEqual(said[verb].viewer);
      expect(await send("junior", routeOf("cand-foreign", verb)), verb).toEqual(said[verb].viewer_foreign);
      expect(await send("senior", routeOf("cand-foreign", verb)), verb).toEqual(said[verb].foreign);
      expect(await send("senior", routeOf("cand-missing", verb)), verb).toEqual(said[verb].missing);
      expect(await send("senior", routeOf("cand-accepted", verb)), verb).toEqual(said[verb].not_pending);
      expect(await send("senior", routeOf("cand-rejected", verb)), verb).toEqual(said[verb].rejected_not_pending);
    }
    // Reviewed exactly once: the second review of the same proposal in one fixture is the 409.
    const w = await signedIn();
    const first = await fetch(`${w.conduit.url}${routeOf(PENDING, "accept")}`, { method: "POST", headers: { Authorization: `Bearer ${w.token}` } });
    expect(first.status).toBe(200);
    const second = await fetch(`${w.conduit.url}${routeOf(PENDING, "reject")}`, { method: "POST", headers: { Authorization: `Bearer ${w.token}` } });
    expect({ status: second.status, body: await second.json() }).toEqual(said.reject.not_pending);
  });
});
