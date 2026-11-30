/**
 * The installation set of influencers on the GOV.UK connection strength page: its versions, and the one waiting decided by a second
 * person (slice RM4b1; ADR-139 decision 3, maker and checker; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row `connection-strength`;
 * scenario CN's rows from CN11, written first). `tests/glass_trees/test_govuk_strength_scenario.py` holds the scenario and this file in step.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a version's proposer printed by id, or its status by its code                                    -> CN11
 *  - an approval not asked first, or sent with a body                                                  -> CN12
 *  - a send-back sent other than exactly its words                                                     -> CN13
 *  - Approve or Send it back drawn for the version's own proposer                                      -> CN14
 *  - the proposer's own approval, posted by hand, taken or answered as the unknown path                -> CN15
 *  - a version no longer waiting decided, or its refusal drawn raw                                     -> CN16
 *  - the section drawn, or its route asked, for a reader without manage_strength_influencers (rule 4) -> CN17
 *  - a decision posted by hand by such a reader taken (rule 4)                                         -> CN18
 *  - a decision without the anti-forgery token taken                                                   -> CN19
 *  - no version approved not said                                                                      -> CN20
 *  - the keyboard's order, or a need for a script                                                      -> CN21
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { readHistory } from "../../server/views/strengthWords.js";
import { testClock } from "../support/clock.js";
import { goldenConduit, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const ROUTE = "strength-routes";
const PAGE = "/connection-strength?case=case-strength";
const HISTORY = "/v1/strength-influencers";
const WORDS = "Too strong a boost for cash in every case";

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

async function visit(reader: string): Promise<Visit> {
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
const versionsOf = (html: string): string[] =>
  [...((/<ol class="strength__versions">([\s\S]*?)<\/ol>/.exec(mainOf(html))?.[1] as string | undefined) ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) =>
    plain((m[1] as string).replace(/<form[\s\S]*?<\/form>/g, "")),
  );
const actionsOf = (html: string): string[] => [...mainOf(html).matchAll(/<input type="hidden" name="action" value="([^"]+)">/g)].map((m) => m[1] as string);
const writesOf = (v: Visit): { method: string; url: string; json: unknown }[] =>
  v.conduit.calls.filter((c) => c.method !== "GET").map((c) => ({ method: c.method, url: c.url, json: c.json }));

describe("the installation set on the GOV.UK connection strength page", () => {
  it("CN11: each version, newest first, by its number, its status in words, who proposed it by name, its words and its influencers in words", async () => {
    const v = await visit("set-checker");
    const res = await v.get(PAGE);
    const versions = versionsOf(res.text);
    // Catch-up, 29 November 2026: a word in the address that names no message of the page's (an object's own key) draws nothing.
    for (const key of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const junk = mainOf((await v.get(`${PAGE}&problem=${key}&done=${key}`)).text);
      for (const bad of ["native code", "[object Object]", "function"]) expect(junk, `${key}: ${bad}`).not.toContain(bad);
    }
    expect(versions[0]).toContain("Version 3: waiting for a second person. Proposed by Morgan Manager: Cash payments weigh more still.");
    expect(versions[0]).toContain("Paid in cash: multiplies the score by 2 on PAID");
    expect(versions[1]).toContain("Version 2: in force. Proposed by Morgan Manager: Cash payments weigh more. Approved by Quinn Approver.");
    expect(versions[2]).toContain("Version 1: sent back by Quinn Approver: Not yet.");
    expect(words(res.text)).toContain("What OspreyFlow ships: Calls between them: adds a boost of 0.135 before the curve on CALLED.");
    for (const id of ["analyst-set-manager", "analyst-set-approver", "inst-cash"]) expect(words(res.text), id).not.toContain(id);
  });

  it("CN12: Approve asks first, naming the version, then approves it once with no body; a 303 says it", async () => {
    const v = await visit("set-checker");
    await v.get(PAGE);
    const asked = await v.post({ action: "approve", version: "3" });
    expect(words(asked.text)).toContain("Approve version 3 of the installation's influencers?");
    expect(writesOf(v)).toEqual([]);
    const res = await v.post({ action: "approve", version: "3", confirm: "1" });
    expect(res.headers["location"]).toBe(`${PAGE}&done=approved`);
    expect(writesOf(v)).toEqual([{ method: "POST", url: `${HISTORY}/3/approve`, json: undefined }]);
    expect(words((await v.get(res.headers["location"] as string)).text)).toContain("Approved. It is the set in force now.");
  });

  it("CN13: Send it back sends exactly its words, then a 303 says it", async () => {
    const v = await visit("set-checker-2");
    await v.get(PAGE);
    const res = await v.post({ action: "send-back", version: "3", confirm: "1", words: WORDS });
    expect(res.headers["location"]).toBe(`${PAGE}&done=sentBack`);
    expect(writesOf(v)).toEqual([{ method: "POST", url: `${HISTORY}/3/send-back`, json: { words: WORDS } }]);
    expect(words((await v.get(res.headers["location"] as string)).text)).toContain("Sent back, with your words. The set in force is unchanged.");
  });

  it("CN14: the waiting version's own proposer is drawn no Approve and no Send it back", async () => {
    const res = await (await visit("set-manager")).get(PAGE);
    expect(actionsOf(res.text)).not.toContain("approve");
    expect(actionsOf(res.text)).not.toContain("send-back");
    const other = await (await visit("set-checker")).get(PAGE);
    expect(actionsOf(other.text)).toEqual(expect.arrayContaining(["approve", "send-back"]));
  });

  it("CN15: the proposer's own approval posted by hand is refused by the route and said in the page's words; nothing is decided", async () => {
    const v = await visit("set-manager");
    await v.get(PAGE);
    const res = await v.post({ action: "approve", version: "3", confirm: "1" });
    expect(res.headers["location"]).toBe(`${PAGE}&problem=ownChange`);
    const said = await v.get(res.headers["location"] as string);
    expect(words(said.text)).toContain("You proposed this version, so someone else must approve it.");
    expect(said.text).not.toContain("own_change");
  });

  it("CN16: a version no longer waiting is refused, and the page says so with the set as it is now", async () => {
    const v = await visit("set-checker-3");
    await v.get(PAGE);
    const res = await v.post({ action: "approve", version: "2", confirm: "1" });
    expect(res.headers["location"]).toBe(`${PAGE}&problem=notWaiting`);
    expect(words((await v.get(res.headers["location"] as string)).text)).toContain("This version is no longer waiting: here is the set now.");
  });

  it("CN17: access control, the read: a reader without manage_strength_influencers is drawn no section, and the set's route is never asked", async () => {
    const v = await visit("strength-engineer");
    const res = await v.get(PAGE);
    expect(res.status).toBe(200);
    expect(mainOf(res.text)).not.toContain('class="strength__versions"');
    expect(v.conduit.calls.map((c) => c.url)).not.toContain(HISTORY);
  });

  it("CN18: access control, the write: a decision posted by hand by such a reader is the unknown path's page, and nothing is decided", async () => {
    const v = await visit("strength-engineer");
    await v.get(PAGE);
    const res = await v.post({ action: "approve", version: "3", confirm: "1" });
    expect(res.status).toBe(404);
    expect(res.text).not.toContain("right_required");
  });

  it("CN19: a decision without the anti-forgery token is refused, and nothing is sent", async () => {
    const v = await visit("set-checker");
    const res = await v.post({ action: "approve", version: "3", confirm: "1" }, false);
    expect(res.status).toBe(403);
    expect(writesOf(v)).toEqual([]);
  });

  it("CN20: before any version is approved, the page says the shipped defaults are in force", async () => {
    const res = await (await visit("strength-fresh")).get(PAGE);
    expect(words(res.text)).toContain("No version approved yet: the shipped defaults are in force.");
    // Catch-up, 29 November 2026: whether one is in force is the version's own `in_force`, never its words: a version sent back with
    // words saying "in force" leaves none approved.
    const sentBack = { version: 1, status: "sent_back", proposed_by: "p-1", proposed_at: "2026-11-20T09:00:00Z", influencers: [],
                       decided_by: "p-2", decision_words: "Not while the old set is in force.", in_force: false };  // prettier-ignore
    expect(readHistory({ versions: [sentBack], defaults: [] }, "p-3")?.noneApproved).toBe(true);
    expect(readHistory({ versions: [{ ...sentBack, status: "approved", in_force: true }], defaults: [] }, "p-3")?.noneApproved).toBe(false);
  });

  it("CN21: the keyboard's order and scripts off are walked by their own specs", () => {
    expect(read(PAGES_DIR, "test", "govuk", "keyboard", "connection-strength.spec.ts")).toContain("CNK2");
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "connection-strength.spec.ts")).toContain("CNO2");
  });
});
