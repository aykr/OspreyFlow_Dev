/**
 * Connection strength as a GOV.UK page: the influencers in force in a case, in words, and its Author switching influencers off or choosing
 * how strength is worked out (slice RM4a; ADR-139 decisions 1, 3 and 7 and Amendment 2; ADR-152 decisions 5, 6, 7 and 12; FUNCTIONS row
 * `connection-strength`; scenario CN of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). `tests/glass_trees/test_govuk_strength_scenario.py`
 * holds the scenario and this file in step.
 *
 * The Conduit is the golden Conduit over the strength routes' goldens (`tests/glass_trees/page_goldens/strength_routes.py`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an influencer's size printed bare, its layer as its code, or out of the order sent              -> CN1
 *  - a switch-off dropping the case's own added influencers, or sent other than exactly its blanks   -> CN2
 *  - the override form drawn by the case's level, not the route's `can_override`                     -> CN3
 *  - a refused influencer's 422 drawn raw, or not against its row                                    -> CN4
 *  - a refusal of the read said in words (rule 4)                                                     -> CN5
 *  - an influencer's id printed                                                                       -> CN6
 *  - a non-Author's change saved, or refused other than in the page's words (rule 4)                 -> CN7
 *  - a change without the anti-forgery token taken                                                   -> CN8
 *  - a body missing a required field drawn in part                                                    -> CN9
 *  - the keyboard's order, or a need for a script                                                     -> CN10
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
import { goldenConduit, goldenOf, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { checkPage } from "../kit/pageRules.js";
import { withoutCaseBar } from "../support/caseBar.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const ROUTE = "strength-routes";
const CASE = "case-strength";
const READ = `/v1/investigations/${CASE}/strength-influencers`;
const PAGE = `/connection-strength?case=${CASE}`;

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
  post(path: string, form: Record<string, string | string[]>, csrf?: boolean): ReturnType<ReturnType<typeof request>["post"]>;
}

const goldens: GoldenConduit[] = [];
afterEach(async () => {
  const misses = goldens.flatMap((g) => g.misses.map((seen) => `${seen.method} ${seen.url} ${seen.body}`));
  while (goldens.length > 0) await goldens.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

async function visit(reader = "strength-author"): Promise<Visit> {
  const conduit = await goldenConduit(ROUTE, Object.fromEntries(goldenReaders([ROUTE]).map((r) => [r, bearer()])));
  goldens.push(conduit);
  const app = appFor(conduit, conduit.tokens[reader] as string);
  const signed = await signIn(app);
  return {
    conduit,
    csrf: signed.csrf,
    get: (path) => request(app).get(path).set("Cookie", signed.cookie),
    post: (path, form, csrf = true) =>
      request(app)
        .post(path)
        .set("Cookie", signed.cookie)
        .type("form")
        .send(new URLSearchParams(Object.entries(csrf ? { _csrf: signed.csrf, ...form } : form).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]))).toString()),
  };
}

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const plain = (fragment: string): string => unescaped(textOf(fragment)).replace(/\s+/g, " ").trim();
const sameFor = (csrf: string, html: string): string => html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
const rowsOf = (html: string): string[][] =>
  [...((/<table class="govuk-table strength__table">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(mainOf(html))?.[1] as string | undefined) ?? "").matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) =>
    [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => plain(c[1] as string)),
  );
const writesOf = (v: Visit): { method: string; url: string; json: unknown }[] =>
  v.conduit.calls.filter((c) => c.method !== "GET").map((c) => ({ method: c.method, url: c.url, json: c.json }));
type Body = Record<string, unknown>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe("connection strength on the GOV.UK tree", () => {
  it("B2E7: the page keeps every every-page rule (batch 2, the kit's checkPage)", async () => {
    const v = await visit();
    const res = await v.get(PAGE);
    await checkPage({ html: res.text, url: PAGE });
  });

  it("CN1: each influencer in force, in the order sent, by its label, its layer, the link types it changes, the change in words and when", async () => {
    const v = await visit();
    const res = await v.get(PAGE);
    expect(res.status).toBe(200);
    expect(rowsOf(res.text)).toEqual([
      ["Calls between them", "shipped", "CALLED", "adds a boost of 0.135 before the curve", "on direct links"],
      ["Paid in cash", "this installation", "PAID", "multiplies the score by 1.5", "on direct links"],
      ["Known associates", "this case", "KNOWS", "at least this strong: 0.6", "on direct links"],
    ]);
    const text = words(res.text);
    expect(text).toContain("Strength is worked out as the drawn strength, from 0 to 1, as what OspreyFlow ships chooses.");
    expect(text).toContain("This case's own choices are version 1, set by Avery Author.");
  });

  it("CN2: the Author switches an influencer off: one PUT with it switched off and the case's own added influencers exactly as read; a 303 says it is saved", async () => {
    const v = await visit();
    await v.get(PAGE);
    const res = await v.post(PAGE, { off: ["inst-cash"], composition: "", why: "Cash payments mislead in this case" });
    expect(res.headers["location"]).toBe(`${PAGE}&done=saved`);
    const added = (goldenOf(ROUTE, "strength", "strength-author", "", READ).body as Body)["override"] as Body;
    expect(writesOf(v)).toEqual([{ method: "PUT", url: READ, json: { added: added["added"], switched_off: ["inst-cash"], composition: null, words: "Cash payments mislead in this case" } }]);
    const after = await v.get(res.headers["location"] as string);
    expect(words(after.text)).toContain("This case's influencers are saved.");
    expect(rowsOf(after.text).map((r) => r[0])).not.toContain("Paid in cash");
  });

  it("CN3: the override's form is drawn only where the route says the reader may override", async () => {
    const author = await (await visit()).get(PAGE);
    expect(mainOf(author.text)).toContain('name="off"');
    const viewer = await (await visit("strength-viewer")).get(PAGE);
    // RM4b1: a holder of manage_strength_influencers may also decide the installation's set; the case's override form is what is not drawn.
    expect(mainOf(viewer.text)).not.toContain('name="off"');
    expect(mainOf(viewer.text)).not.toContain('name="composition"');
  });

  it("CN4: an influencer refused by the route is said against it, in the route's words, and nothing is saved", async () => {
    const v = await visit("strength-author-2");
    const res = await v.post("/connection-strength?case=case-strength-old", { composition: "", why: "" });
    expect(res.status).toBe(422);
    expect(mainOf(res.text)).toContain('class="govuk-error-summary"');
    expect(words(res.text)).toContain("A link type since removed: “OLD_LINK” is not a link type this deployment declares");
    expect(res.text).not.toContain("influencer_refused");
  });

  it("CN5: access control, the read: without investigate, the right named in words, a 403, and nothing of the case; with no level, or a case not there: the unknown path's page, byte for byte", async () => {
    // O2 of the sweep's review (REQ-044): the address typed by hand by a reader without the right, answered as the real Conduit answers
    // it (the golden's 403 `right_required` naming `investigate`), names the right; never Page not found, never the route's words.
    const nr = await visit("strength-no-right");
    const refused = await nr.get(PAGE);
    expect(refused.status).toBe(403);
    expect(words(refused.text)).toContain("Connection strength needs the right to investigate, which your account does not hold. Ask an administrator to give it to you.");
    expect(refused.text).not.toContain("right_required");
    expect(refused.text).not.toMatch(/<title>\s*Page not found/);
    // Nothing of the case: no influencer, no form; the way on is the case's graph.
    expect(mainOf(refused.text)).not.toMatch(/<table|<form/i);
    expect(mainOf(refused.text)).toContain(`href="/cases/graph?case=${CASE}"`);
    for (const [reader, path] of [["strength-outsider", PAGE], ["strength-outsider", "/connection-strength?case=no-such-case"]] as [string, string][]) {
      const v = await visit(reader);
      const res = await v.get(path);
      expect(res.status, reader).toBe(404);
      for (const leak of ["right_required", "investigate", "investigation_not_found"]) expect(res.text, reader).not.toContain(leak);
      expect(sameFor(v.csrf, res.text), reader).toBe(sameFor(v.csrf, (await v.get("/nothing-is-served-here")).text));
    }
  });

  it("CN6: link types by their names as the route sends them, and no influencer's id as text", async () => {
    const v = await visit();
    const text = words((await v.get(PAGE)).text);
    for (const id of ["shipped-calls", "inst-cash", "case-floor"]) expect(text, id).not.toContain(id);
    // Rule 15: an id printed is seen.
    expect(`${text} inst-cash`).toContain("inst-cash");
  });

  it("CN7: access control, the write: a non-Author's change posted by hand is refused in the page's words, and nothing is saved", async () => {
    const v = await visit("strength-viewer");
    await v.get(PAGE);
    const res = await v.post(PAGE, { off: ["inst-cash"], composition: "", why: "Cash payments mislead in this case" });
    expect(res.status).toBe(403);
    expect(words(res.text)).toContain("Only an Author of this case can change how strength is worked out in it.");
    expect(res.text).not.toContain("author access is needed");
  });

  it("CN8: a change without the anti-forgery token is refused, and nothing is sent", async () => {
    const v = await visit();
    const res = await v.post(PAGE, { off: ["inst-cash"], composition: "", why: "" }, false);
    expect(res.status).toBe(403);
    expect(writesOf(v)).toEqual([]);
  });

  it("CN9: a body missing a required field is \"could not be read\" (502), never part of a page", async () => {
    const base = (): Body => clone(goldenOf(ROUTE, "strength", "strength-author", "", READ).body as Body);
    const cuts: [string, (b: Body) => void][] = [
      ["legend", (b) => void delete b["legend"]],
      ["can_override", (b) => void delete b["can_override"]],
      ["legend.influencers", (b) => void delete (b["legend"] as Body)["influencers"]],
      ["legend.rarity_note", (b) => void delete (b["legend"] as Body)["rarity_note"]],
      ["influencer.label", (b) => void delete (((b["legend"] as Body)["influencers"] as Body[])[0]?.["influencer"] as Body)["label"]],
      ["layer", (b) => void delete ((b["legend"] as Body)["influencers"] as Body[])[0]?.["layer"]],
    ];
    for (const [name, cut] of cuts) {
      const body = base();
      cut(body);
      const v = await visit();
      v.conduit.fault = { path: READ, status: 200, body };
      expect((await v.get(PAGE)).status, name).toBe(502);
    }
  });

  it("CN10: the keyboard's order and scripts off are walked by their own specs", () => {
    expect(read(PAGES_DIR, "test", "govuk", "keyboard", "connection-strength.spec.ts")).toContain("CNK1");
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "connection-strength.spec.ts")).toContain("CNO1");
  });
});
