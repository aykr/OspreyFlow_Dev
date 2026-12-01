/**
 * The sign-in and session words on the GOV.UK tree (slice SI2; ADR-148 Amendments 8, 15, 17 and 18; the owner's O-S1 (a); scenario SG,
 * SG8 to SG16): a disabled account, an account not yet set up and the other actionable refusals each said in their own words, only on
 * the Conduit's own 401; an ended session a page of its own with *Sign in again*, in place of a silent redirect.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the disabled detail matched by anything but its exact words                    -> SG8
 *  - the disabled words for every 401                                               -> SG9
 *  - an actionable refusal said by anything but the Conduit's own words for its tag  -> SG10
 *  - the disabled words from a 403, a 5xx or a body that is not JSON                 -> SG11 (access control)
 *  - an ended session sent away in silence, or a returnTo passed that safeReturnTo refuses -> SG12
 *  - a script's call given the page                                                 -> SG13
 *  - a recent sign-in refused shown the ended page, or the Default tree's redirect changed -> SG14
 *  - the sign-in-session row's route left empty                                     -> SG15 (`test_govuk_account_scenario.py`)
 *  - Sign in again needing a script                                                  -> SG16
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import type * as Real from "@ospreyflow/glass-shared";
import { CONDUIT_DISABLED_DETAIL, DISABLED_ACCOUNT_WORDS } from "@ospreyflow/glass-shared";

import { SESSION_ENDED_PAGE, createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { SESSION_ENDED_WORDS, refusalWords } from "../../server/views/studioWords.js";
import { captureOutput } from "../support/capture.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { generateSecret } from "../support/secret.js";
import { rig, signInAs, stopRigs } from "../support/providerRig.js";

type Conforms<R, S> = R extends S ? true : never;
export const SI2_STUB_CONFORMS: [
  Conforms<typeof Real.isDisabledAnswer, typeof Stub.isDisabledAnswer>,
  Conforms<typeof Real.actionableAnswerWords, typeof Stub.actionableAnswerWords>,
  Conforms<typeof Real.ACTIONABLE_REFUSALS, typeof Stub.ACTIONABLE_REFUSALS>,
] = [true, true, true];

afterEach(async () => {
  await stopRigs();
});

const LIFE = 300;
const MARGIN = 60;

describe("a page's Conduit 401, in words", () => {
  it("SG8: the Conduit's disabled detail, exactly, is the disabled words; the detail near it is not", () => {
    expect(refusalWords(401, { detail: CONDUIT_DISABLED_DETAIL }, "")).toBe(DISABLED_ACCOUNT_WORDS);
    expect(DISABLED_ACCOUNT_WORDS).toBe("Your account is disabled in this deployment. Ask an administrator.");
    expect(DISABLED_ACCOUNT_WORDS).not.toMatch(/sign in again/i);
    // Planted: the detail matched by its start, or with anything added, is not the disabled refusal.
    for (const near of [`${CONDUIT_DISABLED_DETAIL}.`, CONDUIT_DISABLED_DETAIL.slice(0, 30), ` ${CONDUIT_DISABLED_DETAIL}`, CONDUIT_DISABLED_DETAIL.toUpperCase()]) {
      expect(refusalWords(401, { detail: near }, ""), near).toBe(SESSION_ENDED_WORDS);
    }
  });

  it("SG9: every other 401, with any other detail or none, keeps the session's words", () => {
    for (const body of [undefined, null, {}, { detail: "Not authenticated" }, { detail: "token is missing required claim: subject ('sub')" }, "not json"]) {
      expect(refusalWords(401, body, ""), JSON.stringify(body)).toBe(SESSION_ENDED_WORDS);
    }
  });

  it("SG10: each actionable refusal is said in the Conduit's own words for it; an untagged detail is not", () => {
    for (const error of ["access_not_set", "token_version", "guest_not_admitted"]) {
      const detail = `Synthetic words for ${error}: ask the person who manages your access.`;
      expect(refusalWords(401, { error, detail }, ""), error).toBe(detail);
    }
    expect(refusalWords(401, { error: "something_else", detail: "Raw words." }, "")).toBe(SESSION_ENDED_WORDS);
    expect(refusalWords(401, { detail: "Raw words." }, "")).toBe(SESSION_ENDED_WORDS);
    expect(refusalWords(401, { error: "access_not_set", detail: "  " }, "")).toBe(SESSION_ENDED_WORDS);
  });

  it("SG8 on a page: the account page's Conduit 401 with the disabled detail says the disabled words, keeps the sign-out, and never says sign in again", async () => {
    // A Conduit whose every answer is the given status and body (the real `principal_auth` answers a disabled person so on every route).
    const answers: { status: number; body: string }[] = [];
    const server = createServer((_req, res) => {
      const said = answers[0] ?? { status: 500, body: "{}" };
      res.writeHead(said.status, { "content-type": "application/json" });
      res.end(said.body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const token = bearer();
      const app = createApp({
        store: new MemorySessionStore({ clock: testClock() }),
        identityProvider: providerFor(token),
        sessionSecret: generateSecret(48),
        pages: PAGES,
        tree: "govuk",
        forward: { conduitUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
      });
      const cookie = cookieFrom(await request(app).get("/session/sign-in"));
      answers[0] = { status: 401, body: JSON.stringify({ detail: CONDUIT_DISABLED_DETAIL }) };
      const disabled = await request(app).get("/account").set("Cookie", cookie);
      expect(disabled.status).toBe(401);
      expect(textOf(disabled.text)).toContain(DISABLED_ACCOUNT_WORDS);
      expect(textOf(disabled.text)).not.toMatch(/sign in again/i);
      expect(disabled.text).toMatch(/<form class="app-account__sign-out" method="post" action="\/session\/sign-out">/);
      // Planted: the same 401 with the words near the disabled ones, and the page keeps the session's words.
      answers[0] = { status: 401, body: JSON.stringify({ detail: `${CONDUIT_DISABLED_DETAIL}!` }) };
      expect(textOf((await request(app).get("/account").set("Cookie", cookie)).text)).toContain(SESSION_ENDED_WORDS);
      // And a 403 with the disabled detail is not the disabled refusal: the page's own could-not-be-read words.
      answers[0] = { status: 403, body: JSON.stringify({ detail: CONDUIT_DISABLED_DETAIL }) };
      expect(textOf((await request(app).get("/account").set("Cookie", cookie)).text)).not.toContain(DISABLED_ACCOUNT_WORDS);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("SG11: access control: the disabled words are never said without the Conduit's 401", () => {
    for (const status of [403, 404, 500, 502, 503]) {
      expect(refusalWords(status, { detail: CONDUIT_DISABLED_DETAIL }, "Your account"), String(status)).not.toBe(DISABLED_ACCOUNT_WORDS);
      expect(refusalWords(status, { error: "access_not_set", detail: "Synthetic words." }, "Your account"), String(status)).not.toBe("Synthetic words.");
    }
  });
});

/** A rig on the GOV.UK tree whose provider will not renew the person's tokens (their provider session ended elsewhere). */
async function ended(): Promise<{ r: Awaited<ReturnType<typeof rig>>; cookie: string }> {
  const r = await rig({ tree: "govuk", renewal: { sleep: () => Promise.resolve() } });
  const person = await signInAs(r);
  r.fake.endSession(person.sid);
  r.advance(LIFE - MARGIN);
  return { r, cookie: person.cookie };
}

describe("an ended session (the owner's O-S1 (a))", () => {
  it("SG12: a page GET meets the page Your session has ended, with Sign in again back to the page, and nothing is asked of the Conduit", async () => {
    const { r, cookie } = await ended();
    const before = r.upstream.calls.length;
    const captured = captureOutput();
    let res;
    try {
      res = await request(r.app).get("/_test/echo?x=1").set("Cookie", cookie);
    } finally {
      captured.restore();
    }
    expect(res.status).toBe(401);
    expect(res.headers["location"]).toBeUndefined();
    expect(res.text).toContain(`<h1>${SESSION_ENDED_PAGE.title}</h1>`);
    expect(res.text).toContain(SESSION_ENDED_PAGE.message);
    expect(res.text).toContain(`<a class="govuk-button" href="/session/sign-in?returnTo=%2F_test%2Fecho%3Fx%3D1">${SESSION_ENDED_PAGE.signIn}</a>`);
    expect(r.upstream.calls.length).toBe(before);
    // A returnTo safeReturnTo refuses is never passed on: an address of another site goes to the start.
    const second = await ended();
    const away = await request(second.r.app).get("//elsewhere.example.test/x").set("Cookie", second.cookie);
    if (away.status === 401) expect(away.text).toContain('href="/session/sign-in"');
  });

  it("SG13: a script's call with an ended session is answered 401 in words, as JSON, and never given the page", async () => {
    const { r, cookie } = await ended();
    const res = await request(r.app).get("/_test/echo").set("Cookie", cookie).set("Accept", "application/json");
    expect(res.status).toBe(401);
    expect(res.headers["content-type"]).toMatch(/json/);
    expect(res.text).not.toContain(SESSION_ENDED_PAGE.title);
  });

  it("SG14: a sign-in refused moments after it was made is still Sign-in refused, never the ended page", async () => {
    const r = await rig({ tree: "govuk", fake: { accessTokenSeconds: 30 } });
    const person = await signInAs(r);
    r.fake.clientSecret = generateSecret();
    r.advance(5);
    const page = await request(r.app).get("/_test/echo").set("Cookie", person.cookie);
    expect(page.status).toBe(403);
    expect(page.text).toContain("Sign-in was refused. Nothing about your access has changed.");
    expect(page.text).not.toContain(SESSION_ENDED_PAGE.title);
  });

  it("SG14: on the Default tree a page GET is still sent to sign in, as before", async () => {
    const r = await rig({ renewal: { sleep: () => Promise.resolve() } });
    const person = await signInAs(r);
    r.fake.endSession(person.sid);
    r.advance(LIFE - MARGIN);
    const res = await request(r.app).get("/_test/echo?x=1").set("Cookie", person.cookie);
    expect(res.status).toBe(302);
    expect(res.headers["location"]).toBe("/session/sign-in?returnTo=%2F_test%2Fecho%3Fx%3D1");
  });

  it("SG16: Sign in again is a plain link: no form, no script and no handler on the page", async () => {
    const { r, cookie } = await ended();
    const res = await request(r.app).get("/_test/echo").set("Cookie", cookie);
    const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(res.text)?.[1] ?? "";
    expect(main).toMatch(/<a class="govuk-button" href="\/session\/sign-in(\?returnTo=[^"]*)?">Sign in again<\/a>/);
    expect(main).not.toMatch(/<form|<script|<button|\son[a-z]+=/i);
  });
});
