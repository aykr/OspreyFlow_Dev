/**
 * Hotlists on the GOV.UK watches page: the reader's own hotlists, a new one, and who its alerts reach (slice RM3b; ADR-038; ADR-133
 * ruling 3; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row `alert-watches`, closed here; scenario WH's rows from WH12, written first).
 * `tests/glass_trees/test_govuk_watches_scenario.py` holds the scenario and this file in step.
 *
 * The Conduit is the golden Conduit over the hotlists routes' goldens (`tests/glass_trees/page_goldens/hotlists_routes.py`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a hotlist's audience printed as its code, or another's drawn                                     -> WH12, WH18
 *  - a new hotlist sent other than exactly its three blanks, or its date as three fields              -> WH13
 *  - the audience field drawn, or sent, where the deployment fixes it                                 -> WH14
 *  - a date in the past or not a date sent                                                            -> WH15
 *  - an audience change not sent once, or its refusal drawn raw                                       -> WH16, WH17
 *  - another's hotlist changed by hand, or answered other than as missing (rule 4)                    -> WH19
 *  - the page drawn without keep_watches (rule 4)                                                     -> WH20
 *  - a write without the anti-forgery token taken                                                     -> WH21
 *  - the row without its route                                                                        -> WH22
 *  - the keyboard's order, or a need for a script                                                     -> WH23
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { goldenConduit, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const ROUTE = "hotlists-routes";
const CASE = "case-watching";
const HOTLISTS = `/v1/investigations/${CASE}/hotlists`;
const PAGE = `/watches?case=${CASE}`;
const NEW = { action: "hotlist", identifier: "07700 900111", "review-day": "1", "review-month": "3", "review-year": "2027" };

function appFor(conduit: { url: string }, token: string): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: () => undefined,
  });
}

interface Visit {
  conduit: GoldenConduit;
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(form: Record<string, string>, csrf?: boolean): ReturnType<ReturnType<typeof request>["post"]>;
}

const goldens: GoldenConduit[] = [];
afterEach(async () => {
  const misses = goldens.flatMap((g) => g.misses.map((seen) => `${seen.method} ${seen.url} ${seen.body}`));
  while (goldens.length > 0) await goldens.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

async function visit(reader = "watch-owner"): Promise<Visit> {
  const conduit = await goldenConduit(ROUTE, Object.fromEntries(goldenReaders([ROUTE]).map((r) => [r, bearer()])));
  goldens.push(conduit);
  const app = appFor(conduit, conduit.tokens[reader] as string);
  const signed = await signIn(app);
  return {
    conduit,
    csrf: signed.csrf,
    get: (path) => request(app).get(path).set("Cookie", signed.cookie),
    post: (form, csrf = true) => request(app).post(PAGE).set("Cookie", signed.cookie).type("form").send(csrf ? { _csrf: signed.csrf, ...form } : form),
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const plain = (fragment: string): string => unescaped(textOf(fragment)).replace(/\s+/g, " ").trim();
const sameFor = (csrf: string, html: string): string => html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
// Batch 4 (0.7.5): the pack's table, found by its caption; its rows and body carry the pack's classes.
const hotlistsOf = (html: string): string[][] =>
  [...((new RegExp("<caption\\b[^>]*>\\s*Your hotlists\\s*<\\/caption>[\\s\\S]*?<tbody\\b[^>]*>([\\s\\S]*?)<\\/tbody>").exec(mainOf(html))?.[1] as string | undefined) ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) =>
    [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].slice(0, 6).map((c) => plain((c[1] as string).replace(/<form[\s\S]*?<\/form>/g, ""))),
  );
const writesOf = (v: Visit): { method: string; url: string; json: unknown }[] =>
  v.conduit.calls.filter((c) => c.method !== "GET").map((c) => ({ method: c.method, url: c.url, json: c.json }));

describe("hotlists on the GOV.UK watches page", () => {
  it("WH12: each of the reader's hotlists by its value as typed, how it matches, where it looks, React's audience words, its review date and its state", async () => {
    const v = await visit();
    const res = await v.get(PAGE);
    // Batch 9 (R53): a hotlist made before `match` and `look_in` is matched exactly, in any identifier.
    expect(hotlistsOf(res.text)).toEqual([
      ["07700 900222", "Exactly", "Any identifier", "Alerts reach only you.", "15 January 2027", "Active"],
      ["orders@example.org", "Exactly", "Any identifier", "Alerts reach you and your team.", "1 February 2027", "Active"],
    ]);
    expect(words(res.text)).not.toContain("only_me");
  });

  it("WH13: a new hotlist, the audience the owner's to choose, sends exactly its identifier, review date and audience", async () => {
    const v = await visit();
    await v.get(PAGE);
    const res = await v.post({ ...NEW, audience: "team" });
    // Batch 4, REQ-026: the new hotlist's id goes back with the page, so its row is pointed out.
    expect((res.headers["location"] as string).startsWith(`${PAGE}&done=hotlist&added=`)).toBe(true);
    expect(res.headers["location"]).toMatch(/&added=[A-Za-z0-9._-]+$/);
    expect(writesOf(v)).toEqual([{ method: "POST", url: HOTLISTS, json: { identifier: "07700 900111", review_date: "2027-03-01", audience: "team" } }]);
    const after = await v.get(res.headers["location"] as string);
    // Batch 4, REQ-026: the number named.
    expect(words(after.text)).toContain("07700 900111 is on your hotlists. Its alerts reach whom you chose.");
    // Batch 4, REQ-026: the new row is the one marked "Just added".
    expect(hotlistsOf(after.text).map((r) => r[0])).toContain("07700 900111 Just added");
  });

  it("WH14: where the deployment fixes the audience, no audience field is drawn and none is sent", async () => {
    const v = await visit("watch-fixed");
    const page = await v.get(PAGE);
    expect(mainOf(page.text)).not.toContain('name="audience"');
    expect(words(page.text)).toContain("This deployment fixes who a hotlist's alerts reach.");
    const res = await v.post(NEW);
    // Batch 4, REQ-026: the new hotlist's id goes back with the page, so its row is pointed out.
    expect((res.headers["location"] as string).startsWith(`${PAGE}&done=hotlist&added=`)).toBe(true);
    expect(res.headers["location"]).toMatch(/&added=[A-Za-z0-9._-]+$/);
    expect(writesOf(v)).toEqual([{ method: "POST", url: HOTLISTS, json: { identifier: "07700 900111", review_date: "2027-03-01" } }]);
  });

  it("WH15: a review date that is not a date, or in the past, is said in an error summary, and nothing is sent", async () => {
    const v = await visit();
    await v.get(PAGE);
    for (const [change, said] of [
      [{ "review-day": "30", "review-month": "2" }, "Enter a real review date"],
      // Catch-up, 29 November 2026: a month or day no calendar has is the same error summary, never the service's 500.
      [{ "review-day": "1", "review-month": "13" }, "Enter a real review date"],
      [{ "review-day": "32", "review-month": "1" }, "Enter a real review date"],
      [{ "review-day": "00", "review-month": "1" }, "Enter a real review date"],
      [{ "review-year": "2020" }, "Enter a review date in the future"],
      [{ identifier: " " }, "Enter the value"],
    ] as [Record<string, string>, string][]) {
      const res = await v.post({ ...NEW, audience: "team", ...change });
      expect(res.status, said).toBe(400);
      expect(mainOf(res.text), said).toContain('class="govuk-error-summary"');
      expect(words(res.text), said).toContain(said);
    }
    expect(writesOf(v)).toEqual([]);
  });

  it("WH16: who a hotlist's alerts reach is changed with one PUT, then a 303 says it", async () => {
    const v = await visit();
    await v.get(PAGE);
    await v.post({ ...NEW, audience: "team" });
    await v.get(PAGE);
    const res = await v.post({ action: "audience", hotlist: "h-mine", audience: "team" });
    expect(res.headers["location"]).toBe(`${PAGE}&done=audience`);
    expect(writesOf(v).at(-1)).toEqual({ method: "PUT", url: `${HOTLISTS}/h-mine/audience`, json: { audience: "team" } });
    expect(words((await v.get(res.headers["location"] as string)).text)).toContain("Alerts from that hotlist now reach whom you chose.");
  });

  it("WH17: an audience change posted by hand where the deployment fixes it is said in the page's own words", async () => {
    const v = await visit("watch-fixed");
    await v.get(PAGE);
    await v.post(NEW);
    await v.get(PAGE);
    const res = await v.post({ action: "audience", hotlist: "h-fixed", audience: "team" });
    expect(res.headers["location"]).toBe(`${PAGE}&problem=audienceFixed`);
    const said = await v.get(res.headers["location"] as string);
    expect(words(said.text)).toContain("This deployment fixes who a hotlist's alerts reach, so it was not changed.");
    expect(said.text).not.toContain("hotlist_audience_fixed");
  });

  it("WH18: access control, the read: each reader is drawn their own hotlists alone, never another's identifier", async () => {
    const owner = words((await (await visit()).get(PAGE)).text);
    const other = await visit("watch-other");
    const theirs = await other.get(PAGE);
    expect(owner).not.toContain("07700 900333");
    expect(hotlistsOf(theirs.text).map((r) => r[0])).toEqual(["07700 900333"]);
  });

  it("WH19: access control, the write: another's hotlist posted by hand is the route's missing hotlist, and the page's unknown path", async () => {
    const v = await visit("watch-other");
    await v.get(PAGE);
    const res = await v.post({ action: "audience", hotlist: "h-mine", audience: "team" });
    expect(res.status).toBe(404);
    expect(sameFor(v.csrf, res.text)).toBe(sameFor(v.csrf, (await v.get("/nothing-is-served-here")).text));
    expect(res.text).not.toContain("hotlist_not_found");
  });

  it("WH20: access control: without keep_watches, the right is named and no hotlist form is drawn (batch 4, REQ-044; was the unknown path's page)", async () => {
    const v = await visit("watch-no-right");
    const res = await v.get(PAGE);
    expect(res.status).toBe(403);
    expect(res.text).toContain("You need the right");
    expect(res.text).not.toContain('name="identifier"');
  });

  it("WH21: a write without the anti-forgery token is refused, and nothing is sent", async () => {
    const v = await visit();
    const res = await v.post({ ...NEW, audience: "team" }, false);
    expect(res.status).toBe(403);
    expect(writesOf(v)).toEqual([]);
  });

  it("WH22: the row's route is written: the function is whole", () => {
    const row = /\n  - id: alert-watches\n([\s\S]*?)\n  (?:- id|#)/.exec(read(PAGES_DIR, "FUNCTIONS.yaml"))?.[1] ?? "";
    expect(row).toMatch(/\n    route: "\/watches"(\n|$)/);
  });

  it("WH23: the keyboard's order and scripts off are walked by their own specs", () => {
    expect(read(PAGES_DIR, "test", "govuk", "keyboard", "watches.spec.ts")).toContain("WHK2");
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "watches.spec.ts")).toContain("WHO2");
  });
});
